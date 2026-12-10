"""Regional bicycle counter and climate observation snapshots."""

from __future__ import annotations

import asyncio
import logging
import os
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Literal
from zoneinfo import ZoneInfo

import httpx
import pyarrow as pa
from pydantic import AwareDatetime, BaseModel, Field, FiniteFloat, TypeAdapter, ValidationError

from ulm_mining.mobility_hubs import in_region
from ulm_mining.stage2_storage import archive_rows, write_snapshot

logger = logging.getLogger(__name__)
SENSOR_URL = "https://data.sensor.community/airrohr/v1/filter/area=48.398,9.995,8"
ULM_COUNTER_URL = (
    "https://datenhub.ulm.de/api/v1/datasets/fahrradzahler_lupferbruecke"
    "/resources/Fahrradzaehler_Lupferbruecke"
)


class BikeCount(BaseModel):
    station_id: str
    city: Literal["ulm", "neu-ulm"]
    timestamp: AwareDatetime
    count_hour: int | None = Field(default=None, ge=0)
    count_day: int | None = Field(default=None, ge=0)
    lat: FiniteFloat
    lon: FiniteFloat


class SensorLocation(BaseModel):
    latitude: FiniteFloat
    longitude: FiniteFloat


class SensorId(BaseModel):
    id: int


class SensorValue(BaseModel):
    value_type: str
    value: FiniteFloat


class SensorSample(BaseModel):
    sensor: SensorId
    location: SensorLocation
    timestamp: datetime
    sensordatavalues: list[SensorValue]


class ClimateReading(BaseModel):
    station_id: str
    timestamp: AwareDatetime
    lat: FiniteFloat
    lon: FiniteFloat
    temperature_c: FiniteFloat | None = None
    pm25: FiniteFloat | None = Field(default=None, ge=0)
    pm10: FiniteFloat | None = Field(default=None, ge=0)
    source: str


def parse_sensor_community(payload: object) -> list[ClimateReading]:
    rows = TypeAdapter(list[object]).validate_python(payload)
    result = []
    for raw in rows:
        try:
            item = SensorSample.model_validate(raw)
        except ValidationError:
            continue
        lat, lon = item.location.latitude, item.location.longitude
        if not in_region(lat, lon):
            continue
        values = {row.value_type: row.value for row in item.sensordatavalues}
        data = {"temperature_c": values.get("temperature"), "pm10": values.get("P1"),
                "pm25": values.get("P2")}
        if data["pm10"] is not None and data["pm10"] < 0:
            data["pm10"] = None
        if data["pm25"] is not None and data["pm25"] < 0:
            data["pm25"] = None
        if all(value is None for value in data.values()):
            continue
        time = item.timestamp if item.timestamp.tzinfo else item.timestamp.replace(tzinfo=UTC)
        result.append(ClimateReading(station_id=str(item.sensor.id), timestamp=time,
                      lat=lat, lon=lon, source="Sensor.Community", **data))
    return result


def _records(payload: object) -> list[dict]:
    value = payload.get("records") if isinstance(payload, dict) else payload
    return TypeAdapter(list[dict]).validate_python(value)


COORDS = [("lat", pa.float64()), ("lon", pa.float64())]
STATION = [("station_id", pa.string()), ("timestamp", pa.timestamp("us", tz="UTC")), *COORDS]
BIKE_SCHEMA = pa.schema([*STATION, ("city", pa.string()), ("count_hour", pa.int32()),
                        ("count_day", pa.int32())])
CLIMATE_SCHEMA = pa.schema([*STATION, ("source", pa.string()), ("temperature_c", pa.float64()),
                           ("pm25", pa.float64()), ("pm10", pa.float64())])


async def collect_bikes_climate(client: httpx.AsyncClient, data_dir: Path, now: datetime) -> bool:
    async def load(label: str, url: str, parse):
        if not url.startswith("https://"):
            return None
        try:
            response = await client.get(url, timeout=12)
            response.raise_for_status()
            return parse(response.json())
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            logger.warning("%s unavailable: %s", label, type(exc).__name__)
            return None

    def parse_bikes(city: str, payload: object) -> list[BikeCount]:
        rows = [BikeCount.model_validate(dict(row, city=city)) for row in _records(payload)]
        return [row for row in rows if in_region(row.lat, row.lon)]

    def parse_eselsberg(payload: object) -> list[ClimateReading]:
        rows = [ClimateReading.model_validate(dict(row, source="Ulm / Eselsberg"))
                for row in _records(payload)]
        return [row for row in rows if in_region(row.lat, row.lon)]

    ulm, neu_ulm, community, eselsberg = await asyncio.gather(
        load("Bikes Ulm", os.getenv("BIKE_ULM_URL") or ULM_COUNTER_URL,
             lambda payload: parse_bikes("ulm", payload)),
        load("Bikes Neu-Ulm", os.getenv("BIKE_NEU_ULM_URL", ""),
             lambda payload: parse_bikes("neu-ulm", payload)),
        load("Sensor.Community", SENSOR_URL, parse_sensor_community),
        load("Eselsberg", os.getenv("CLIMATE_ESELSBERG_URL", ""), parse_eselsberg),
    )
    if all(part is None for part in (ulm, neu_ulm, community, eselsberg)):
        return False

    bikes = (ulm or []) + (neu_ulm or [])
    climate = (community or []) + (eselsberg or [])
    berlin = ZoneInfo("Europe/Berlin")
    for name, rows, schema, keys in (
        ("bikes", bikes, BIKE_SCHEMA, ("city", "station_id", "timestamp")),
        ("climate", climate, CLIMATE_SCHEMA, ("source", "station_id", "timestamp")),
    ):
        periods = {row.timestamp.astimezone(berlin).strftime("%Y-%m") for row in rows}
        for period in periods:
            archive_rows(data_dir, name, datetime.strptime(period, "%Y-%m"),
                         [row.model_dump() for row in rows
                          if row.timestamp.astimezone(berlin).strftime("%Y-%m") == period],
                         schema, keys)

    def fresh(rows):
        latest = {}
        for row in sorted(rows, key=lambda row: row.timestamp):
            if now - timedelta(hours=24) <= row.timestamp <= now:
                key = (getattr(row, "city", getattr(row, "source", "")), row.station_id)
                latest[key] = row.model_dump(mode="json")
        return list(latest.values())

    write_snapshot(data_dir / "bikes_climate_latest.json", {
        "generatedAtIso": now.isoformat(), "bikes": fresh(bikes), "climate": fresh(climate),
        "sources": {"ulm": ulm is not None, "neuUlm": neu_ulm is not None,
                    "sensorCommunity": community is not None, "eselsberg": eselsberg is not None},
    })
    return True
