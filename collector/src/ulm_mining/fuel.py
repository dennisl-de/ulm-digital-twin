"""Tankerkoenig CC BY 4.0 live fuel price harvester for Ulm & Neu-Ulm."""

from __future__ import annotations

import os
import statistics
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
import pyarrow as pa
from pydantic import BaseModel, Field

from ulm_mining.storage import USER_AGENT, _append_dedup_parquet, _iso, safe_float, write_snapshot

TANKERKOENIG_LIST_URL = "https://creativecommons.tankerkoenig.de/json/list.php"
ULM_LAT, ULM_LON, SEARCH_RADIUS_KM = 48.4011, 9.9876, 8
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
    price = safe_float(val)
    return round(price, 3) if price is not None and 0.5 <= price <= 4.0 else None


def _spread_ct(vals: list[float]) -> int | None:
    return max(0, round((max(vals) - min(vals)) * 100)) if len(vals) >= 2 else None


def _median(vals: list[float]) -> float | None:
    return round(statistics.median(vals), 3) if vals else None


def parse_tankerkoenig_response(payload: dict[str, Any], now: datetime) -> FuelSnapshot:
    if not payload.get("ok"):
        return FuelSnapshot(updated_at_iso=_iso(now), status="error")
    stations: list[FuelStation] = []
    for raw in payload.get("stations") or []:
        if not isinstance(raw, dict):
            continue
        lat, lon = safe_float(raw.get("lat")), safe_float(raw.get("lng"))
        if lat is None or lon is None:
            continue
        stations.append(
            FuelStation(
                id=str(raw.get("id") or ""),
                name=str(raw.get("name") or "Tankstelle").strip(),
                brand=str(raw.get("brand") or "").strip(),
                street=f"{raw.get('street', '')} {raw.get('houseNumber', '')}".strip(),
                place=str(raw.get("place") or "").strip(),
                lat=round(lat, 5),
                lon=round(lon, 5),
                is_open=bool(raw.get("isOpen")),
                e5=_valid_price(raw.get("e5")),
                e10=_valid_price(raw.get("e10")),
                diesel=_valid_price(raw.get("diesel")),
            )
        )
    open_stations = [s for s in stations if s.is_open]
    pool = open_stations or stations
    e5 = [s.e5 for s in pool if s.e5 is not None]
    e10 = [s.e10 for s in pool if s.e10 is not None]
    diesel = [s.diesel for s in pool if s.diesel is not None]
    stations.sort(key=lambda s: (not s.is_open, s.e10 or 9.9, s.diesel or 9.9))
    return FuelSnapshot(
        updated_at_iso=_iso(now),
        status="live",
        station_count=len(stations),
        open_count=len(open_stations),
        median_e5=_median(e5),
        median_e10=_median(e10),
        median_diesel=_median(diesel),
        cheapest_e5=min(e5) if e5 else None,
        cheapest_e10=min(e10) if e10 else None,
        cheapest_diesel=min(diesel) if diesel else None,
        spread_e10_ct=_spread_ct(e10),
        spread_diesel_ct=_spread_ct(diesel),
        stations=stations,
    )


async def write_fuel_snapshot(data_dir: Path, now: datetime) -> int:
    api_key = os.environ.get("TANKERKOENIG_API_KEY", "").strip()
    data_dir.mkdir(parents=True, exist_ok=True)
    out = data_dir / "fuel.json"
    if not api_key:
        if out.exists():
            return 0
        write_snapshot(
            out,
            FuelSnapshot(updated_at_iso=_iso(now), status="key_required").model_dump(mode="json"),
        )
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
        async with httpx.AsyncClient(timeout=12.0, headers={"User-Agent": USER_AGENT}) as client:
            res = await client.get(TANKERKOENIG_LIST_URL, params=params)
            if res.status_code >= 400:
                raise RuntimeError(f"Tankerkoenig HTTP {res.status_code}")
            payload = res.json()
            if not isinstance(payload, dict):
                raise TypeError("Tankerkoenig returned invalid JSON")
            snap = parse_tankerkoenig_response(payload, now)
    except httpx.HTTPError as exc:
        # Never propagate raw httpx exception messages containing ?apikey=...
        raise RuntimeError(f"Tankerkoenig network error: {type(exc).__name__}") from None
    except (ValueError, TypeError):
        raise RuntimeError("Tankerkoenig returned invalid JSON") from None
    if snap.status != "live" or not snap.stations:
        raise RuntimeError("Tankerkoenig returned empty or error payload")
    write_snapshot(out, snap.model_dump(mode="json"))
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
    _append_dedup_parquet(
        data_dir / ts.strftime("%Y-%m") / "fuel.parquet",
        rows,
        FUEL_SCHEMA,
        ("snapshot_ts_utc", "station_id"),
    )
    return len(snap.stations)
