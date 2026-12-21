"""Tankerkoenig CC BY 4.0 live fuel price harvester for Ulm & Neu-Ulm (0 EUR free API key)."""

from __future__ import annotations

import json
import os
import statistics
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
import pyarrow as pa
from pydantic import BaseModel, Field

from ulm_mining.storage import _append_dedup_parquet, _iso

TANKERKOENIG_LIST_URL = "https://creativecommons.tankerkoenig.de/json/list.php"
ULM_LAT = 48.4011
ULM_LON = 9.9876
SEARCH_RADIUS_KM = 8

FUEL_SCHEMA = pa.schema(
    [
        ("snapshot_ts_utc", pa.timestamp("us", tz="UTC")),
        ("station_id", pa.string()),
        ("name", pa.string()),
        ("brand", pa.string()),
        ("place", pa.string()),
        ("is_open", pa.bool_()),
        ("e5", pa.float32()),
        ("e10", pa.float32()),
        ("diesel", pa.float32()),
    ]
)


class FuelStation(BaseModel):
    id: str
    name: str
    brand: str
    street: str
    place: str
    lat: float
    lon: float
    is_open: bool
    e5: float | None = None
    e10: float | None = None
    diesel: float | None = None


class FuelSnapshot(BaseModel):
    updated_at_iso: str
    status: str  # "live" | "key_required" | "error"
    station_count: int = 0
    open_count: int = 0
    median_e5: float | None = None
    median_e10: float | None = None
    median_diesel: float | None = None
    cheapest_e5: float | None = None
    cheapest_e10: float | None = None
    cheapest_diesel: float | None = None
    spread_e10_ct: int | None = None
    spread_diesel_ct: int | None = None
    stations: list[FuelStation] = Field(default_factory=list)


def _valid_price(val: Any) -> float | None:
    if isinstance(val, bool) or val is None:
        return None
    try:
        p = float(val)
    except (TypeError, ValueError):
        return None
    return round(p, 3) if 0.5 <= p <= 4.0 else None


def _spread_ct(vals: list[float]) -> int | None:
    if len(vals) < 2:
        return None
    return max(0, round((max(vals) - min(vals)) * 100))


def parse_tankerkoenig_response(payload: dict[str, Any], now: datetime) -> FuelSnapshot:
    if not payload.get("ok"):
        return FuelSnapshot(updated_at_iso=_iso(now), status="error")

    stations: list[FuelStation] = []
    for raw in payload.get("stations") or []:
        lat = raw.get("lat")
        lon = raw.get("lng")
        if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
            continue
        stations.append(
            FuelStation(
                id=str(raw.get("id") or ""),
                name=str(raw.get("name") or "Tankstelle").strip(),
                brand=str(raw.get("brand") or "").strip(),
                street=f"{raw.get('street', '')} {raw.get('houseNumber', '')}".strip(),
                place=str(raw.get("place") or "").strip(),
                lat=round(float(lat), 5),
                lon=round(float(lon), 5),
                is_open=bool(raw.get("isOpen")),
                e5=_valid_price(raw.get("e5")),
                e10=_valid_price(raw.get("e10")),
                diesel=_valid_price(raw.get("diesel")),
            )
        )

    open_stations = [s for s in stations if s.is_open]
    pool = open_stations or stations
    e5_vals = [s.e5 for s in pool if s.e5 is not None]
    e10_vals = [s.e10 for s in pool if s.e10 is not None]
    diesel_vals = [s.diesel for s in pool if s.diesel is not None]

    stations.sort(key=lambda s: (not s.is_open, s.e10 or 9.9, s.diesel or 9.9))
    return FuelSnapshot(
        updated_at_iso=_iso(now),
        status="live",
        station_count=len(stations),
        open_count=len(open_stations),
        median_e5=round(statistics.median(e5_vals), 3) if e5_vals else None,
        median_e10=round(statistics.median(e10_vals), 3) if e10_vals else None,
        median_diesel=round(statistics.median(diesel_vals), 3) if diesel_vals else None,
        cheapest_e5=min(e5_vals) if e5_vals else None,
        cheapest_e10=min(e10_vals) if e10_vals else None,
        cheapest_diesel=min(diesel_vals) if diesel_vals else None,
        spread_e10_ct=_spread_ct(e10_vals),
        spread_diesel_ct=_spread_ct(diesel_vals),
        stations=stations,
    )


async def write_fuel_snapshot(data_dir: Path, now: datetime) -> int:
    api_key = os.environ.get("TANKERKOENIG_API_KEY", "").strip()
    data_dir.mkdir(parents=True, exist_ok=True)
    out = data_dir / "fuel.json"

    if not api_key:
        if out.exists():
            return 0
        stub = FuelSnapshot(updated_at_iso=_iso(now), status="key_required")
        out.write_text(json.dumps(stub.model_dump(mode="json"), ensure_ascii=False, indent=2), encoding="utf-8")
        return 0

    params = {
        "lat": ULM_LAT,
        "lng": ULM_LON,
        "rad": SEARCH_RADIUS_KM,
        "sort": "dist",
        "type": "all",
        "apikey": api_key,
    }
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            res = await client.get(TANKERKOENIG_LIST_URL, params=params)
            if res.status_code >= 400:
                raise RuntimeError(f"Tankerkoenig HTTP {res.status_code}")
            snap = parse_tankerkoenig_response(res.json(), now)
    except httpx.HTTPError as exc:
        # Never propagate raw httpx exception messages containing ?apikey=...
        raise RuntimeError(f"Tankerkoenig network error: {type(exc).__name__}") from None

    if snap.status != "live" or not snap.stations:
        raise RuntimeError("Tankerkoenig returned empty or error payload")

    out.write_text(json.dumps(snap.model_dump(mode="json"), ensure_ascii=False, indent=2), encoding="utf-8")

    ts = now.astimezone(UTC).replace(second=0, microsecond=0)
    rows = [
        {
            "snapshot_ts_utc": ts,
            "station_id": s.id,
            "name": s.name,
            "brand": s.brand,
            "place": s.place,
            "is_open": s.is_open,
            "e5": s.e5,
            "e10": s.e10,
            "diesel": s.diesel,
        }
        for s in snap.stations
    ]
    month_dir = data_dir / ts.strftime("%Y-%m")
    _append_dedup_parquet(month_dir / "fuel.parquet", rows, FUEL_SCHEMA, ("snapshot_ts_utc", "station_id"))
    return len(snap.stations)
