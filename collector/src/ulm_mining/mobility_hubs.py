"""Regional GBFS stations and optional verified charging availability."""

from __future__ import annotations

import asyncio
import logging
import os
from datetime import datetime
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

import httpx
import pyarrow as pa
from pydantic import BaseModel, Field, TypeAdapter

from ulm_mining.stage2_storage import SAMPLE, archive_rows, write_snapshot

logger = logging.getLogger(__name__)
# Public feed discovery URLs from the MobilityData GBFS systems catalog.
GBFS = {
    "Conficars": "https://api.mobidata-bw.de/sharing/gbfs/v3/conficars_ulm/gbfs",
    "swu2go": "https://ixsi.swu.de/gbfs.json",
}
REGION = (48.28, 48.50, 9.80, 10.18)


def in_region(lat: float, lon: float) -> bool:
    south, north, west, east = REGION
    return south <= lat <= north and west <= lon <= east


class Station(BaseModel):
    station_id: str
    name: str
    lat: float
    lon: float


class StationStatus(BaseModel):
    station_id: str
    num_vehicles_available: int | None = Field(default=None, ge=0)
    num_bikes_available: int | None = Field(default=None, ge=0)
    is_renting: bool | None = None


class ChargingSite(BaseModel):
    id: str
    name: str
    lat: float
    lon: float
    status: Literal["available", "occupied", "out_of_service", "unknown"] = "unknown"


class Feed(BaseModel):
    name: str
    url: str


def parse_discovery(payload: dict) -> dict[str, str]:
    data = TypeAdapter(dict[str, object]).validate_python(payload["data"])
    groups = [data] if "feeds" in data else list(data.values())
    result: dict[str, str] = {}
    for group in groups:
        if not isinstance(group, dict):
            continue
        for feed in TypeAdapter(list[Feed]).validate_python(group.get("feeds", [])):
            url = urlsplit(feed.url)
            if url.scheme == "https" and url.hostname and not url.username and not url.password:
                result.setdefault(feed.name, feed.url)
    return result


def parse_stations(info: dict, status: dict, provider: str) -> list[dict]:
    stations = TypeAdapter(list[Station]).validate_python(info["data"]["stations"])
    states = TypeAdapter(list[StationStatus]).validate_python(status["data"]["stations"])
    by_id = {entry.station_id: entry for entry in states}
    result = []
    for station in stations:
        if not in_region(station.lat, station.lon):
            continue
        state = by_id.get(station.station_id)
        available = None
        if state is not None:
            available = state.num_vehicles_available
            if available is None:
                available = state.num_bikes_available
            if state.is_renting is False:
                available = 0
        result.append({"id": f"{provider}:{station.station_id}", "kind": "sharing",
                       "name": station.name, "source": provider, "lat": station.lat,
                       "lon": station.lon, "available": available, "status": None})
    return result


SCHEMA = pa.schema([SAMPLE, ("id", pa.string()), ("kind", pa.string()), ("name", pa.string()),
    ("source", pa.string()), ("lat", pa.float64()), ("lon", pa.float64()),
    ("available", pa.int32()), ("status", pa.string())])


async def collect_mobility(client: httpx.AsyncClient, data_dir: Path, now: datetime) -> bool:
    async def get(url: str) -> dict:
        response = await client.get(url, timeout=9)
        response.raise_for_status()
        return response.json()

    async def sharing(provider: str, url: str) -> list[dict] | None:
        try:
            feeds = parse_discovery(await get(url))
            info, status = await asyncio.gather(get(feeds["station_information"]),
                                                 get(feeds["station_status"]))
            return parse_stations(info, status, provider)
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            logger.warning("GBFS %s unavailable: %s", provider, type(exc).__name__)
            return None

    async def charging() -> list[dict] | None:
        url = os.environ.get("MOBIDATA_CHARGING_URL", "")
        if not url.startswith("https://"):
            return None
        try:
            data = await get(url)
            sites = TypeAdapter(list[ChargingSite]).validate_python(data["items"])
            return [dict(site.model_dump(), kind="charging", source="MobiData BW",
                         available=None) for site in sites if in_region(site.lat, site.lon)]
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            logger.warning("Charging availability unavailable: %s", type(exc).__name__)
            return None

    parts = await asyncio.gather(charging(), *(sharing(*item) for item in GBFS.items()))
    if all(part is None for part in parts):
        return False
    rows = list({row["id"]: row for part in parts if part is not None for row in part}.values())
    archive_rows(data_dir, "mobility_hubs", now, [dict(row, snapshot_ts_utc=now) for row in rows],
                 SCHEMA, ("snapshot_ts_utc", "id"))
    features = [{"type": "Feature", "geometry": {"type": "Point",
                 "coordinates": [row["lon"], row["lat"]]}, "properties": row} for row in rows]
    write_snapshot(data_dir / "mobility_hubs.geojson", {
        "type": "FeatureCollection", "generatedAtIso": now.isoformat(), "features": features,
        "chargingAvailable": parts[0] is not None,
    })
    return True
