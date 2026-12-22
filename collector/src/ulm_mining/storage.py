"""Idempotent Zstd Parquet archive writers and shared snapshot storage helpers."""

from __future__ import annotations

import json
import math
import re
import xml.etree.ElementTree as ET
from datetime import UTC, datetime
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import TYPE_CHECKING, Any
from zoneinfo import ZoneInfo

import httpx
import pyarrow as pa
import pyarrow.parquet as pq

from ulm_mining.models import HarvestBundle

if TYPE_CHECKING:
    from ulm_mining.roadworks import RoadworkRecord

BERLIN = ZoneInfo("Europe/Berlin")
USER_AGENT = "UlmMining/2.0 (+https://github.com/dennisl-de/ulm-digital-twin)"
_UNSAFE_XML_RE = re.compile(r"<!\s*(?:DOCTYPE|ENTITY)\b", re.IGNORECASE)
TS = ("snapshot_ts_utc", pa.timestamp("us", tz="UTC"))
PARKING_SCHEMA = pa.schema(
    [
        TS,
        ("garage_id", pa.string()),
        ("name", pa.string()),
        ("source", pa.string()),
        ("vacant", pa.int32()),
        ("total", pa.int32()),
        ("occupancy_pct", pa.int16()),
        ("status", pa.string()),
        ("age_minutes", pa.int32()),
        ("is_stale", pa.bool_()),
    ]
)
TRANSIT_SCHEMA = pa.schema(
    [
        TS,
        ("stop_number", pa.int32()),
        ("stop_code", pa.string()),
        ("stop_name", pa.string()),
        ("city", pa.string()),
        ("total_departures", pa.int16()),
        ("tram_count", pa.int16()),
        ("bus_count", pa.int16()),
        ("avg_delay_sec", pa.int32()),
        ("bus_avg_delay_sec", pa.int32()),
        ("max_delay_sec", pa.int32()),
        ("punctual_pct", pa.int16()),
        ("delayed_over_2m", pa.int16()),
    ]
)
ENVIRONMENT_SCHEMA = pa.schema(
    [
        TS,
        ("temp_c", pa.float32()),
        ("condition", pa.string()),
        ("precipitation_mm", pa.float32()),
        ("wind_kmh", pa.float32()),
        ("visibility_m", pa.int32()),
        ("road_surface_temp_c", pa.float32()),
        ("weinhof_temp_c", pa.float32()),
        ("water_temp_c", pa.float32()),
        ("flood_ultrasonic_mm", pa.int32()),
        ("lhp_neu_ulm_class", pa.int16()),
        ("lhp_wiblingen_class", pa.int16()),
        ("lhp_max_class", pa.int16()),
        ("aqi_eu", pa.int16()),
        ("pm25_mean", pa.float32()),
        ("pm10_mean", pa.float32()),
        ("sensor_community_count", pa.int16()),
        ("weinhof_pax_wifi", pa.int32()),
        ("a7_a8_roadworks", pa.int16()),
        ("a7_a8_warnings", pa.int16()),
    ]
)
ROADWORKS_SCHEMA = pa.schema(
    [
        ("date", pa.date32()),
        ("total_count", pa.int32()),
        ("closure_count", pa.int32()),
        ("major_count", pa.int32()),
        ("bw_count", pa.int32()),
        ("by_count", pa.int32()),
    ]
)
BBOX = {"lat_min": 48.33, "lat_max": 48.46, "lon_min": 9.88, "lon_max": 10.10}


def safe_float(val: Any) -> float | None:
    """Convert value to a finite float, rejecting bool, NaN, Inf, and non-numeric input."""
    if val is None or isinstance(val, bool):
        return None
    try:
        parsed = float(val)
    except (TypeError, ValueError):
        return None
    return parsed if math.isfinite(parsed) else None


def reject_unsafe_xml(head: bytes | str) -> None:
    """Reject XML containing DOCTYPE or ENTITY declarations."""
    if isinstance(head, str):
        text = head
    elif head.startswith((b"\xff\xfe\x00\x00", b"\x00\x00\xfe\xff")):
        text = head.decode("utf-32", errors="ignore")
    elif head.startswith((b"\xff\xfe", b"\xfe\xff")):
        text = head.decode("utf-16", errors="ignore")
    else:
        text = head.decode("utf-8", errors="ignore")
    if _UNSAFE_XML_RE.search(text):
        raise ValueError("Unsafe XML declaration (DOCTYPE/ENTITY) rejected")
    if (
        isinstance(head, bytes)
        and b"\x00" in head
        and _UNSAFE_XML_RE.search(head.replace(b"\x00", b"").decode("latin-1", errors="ignore"))
    ):
        raise ValueError("Unsafe XML declaration (DOCTYPE/ENTITY) rejected")


def parse_safe_xml(data: bytes | str, max_bytes: int = 5_000_000) -> ET.Element:
    """Parse XML after enforcing a byte-size limit and blocking DOCTYPE/ENTITY."""
    byte_len = len(data.encode("utf-8")) if isinstance(data, str) else len(data)
    if byte_len > max_bytes:
        raise ValueError(f"XML payload exceeds limit ({byte_len} > {max_bytes} bytes)")
    reject_unsafe_xml(data)
    return ET.fromstring(data)


def in_bbox(lat: float, lon: float) -> bool:
    return BBOX["lat_min"] <= lat <= BBOX["lat_max"] and BBOX["lon_min"] <= lon <= BBOX["lon_max"]


def detail_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=15, headers={"User-Agent": USER_AGENT})


def write_snapshot(path: Path, payload: dict[str, Any]) -> None:
    """Write a compact JSON snapshot atomically."""
    path.parent.mkdir(parents=True, exist_ok=True)
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    with NamedTemporaryFile(dir=path.parent, delete=False) as file:
        temporary = Path(file.name)
    try:
        temporary.write_text(data + "\n", encoding="utf-8")
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def _append_dedup_parquet(
    path: Path, new_rows: list[dict[str, Any]], schema: pa.Schema, key_fields: tuple[str, ...]
) -> int:
    """Append rows to a Zstd Parquet file atomically, replacing rows with identical keys."""
    if not new_rows:
        return 0
    path.parent.mkdir(parents=True, exist_ok=True)
    merged: dict[tuple[Any, ...], dict[str, Any]] = {}
    if path.exists():
        merged = {tuple(r[k] for k in key_fields): r for r in pq.read_table(path).to_pylist()}
    merged.update({tuple(r[k] for k in key_fields): r for r in new_rows})
    ordered = sorted(merged.values(), key=lambda r: tuple(r[k] for k in key_fields))
    with NamedTemporaryFile(dir=path.parent, delete=False, suffix=".parquet") as file:
        temporary = Path(file.name)
    try:
        pq.write_table(
            pa.Table.from_pylist(ordered, schema=schema),
            temporary,
            compression="zstd",
            compression_level=9,
        )
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)
    return len(ordered)


def _read_all_parquet(data_dir: Path, filename: str) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for file_path in sorted(data_dir.glob(f"????-??/{filename}")):
        rows.extend(pq.read_table(file_path).to_pylist())
    return rows


def _iso(dt: datetime) -> str:
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


def write_roadwork_stats(data_dir: Path, records: list[RoadworkRecord], now: datetime) -> None:
    day = now.astimezone(BERLIN).date()
    unique = list({record.id: record for record in records}.values())
    rows = [
        {
            "date": day,
            "total_count": len(unique),
            "closure_count": sum(r.severity == "closure" for r in unique),
            "major_count": sum(r.is_major_bottleneck for r in unique),
            "bw_count": sum(r.source == "mobidata-bw-bemas" for r in unique),
            "by_count": sum(r.source == "mobilithek" for r in unique),
        }
    ]
    _append_dedup_parquet(
        data_dir / f"{day:%Y-%m}" / "roadworks_stats.parquet", rows, ROADWORKS_SCHEMA, ("date",)
    )


def archive_rows(
    data_dir: Path,
    name: str,
    now: datetime,
    rows: list[dict[str, Any]],
    schema: pa.Schema,
    keys: tuple[str, ...],
) -> None:
    month = now.astimezone(UTC).strftime("%Y-%m")
    _append_dedup_parquet(data_dir / month / f"{name}.parquet", rows, schema, keys)


def write_harvest_bundle(bundle: HarvestBundle, data_dir: Path) -> dict[str, int]:
    """Persist a HarvestBundle into monthly Zstd Parquet files."""
    month_dir = data_dir / bundle.snapshot_ts_utc.astimezone(UTC).strftime("%Y-%m")
    _append_dedup_parquet(
        month_dir / "parking.parquet",
        [r.model_dump() for r in bundle.parking],
        PARKING_SCHEMA,
        ("snapshot_ts_utc", "garage_id"),
    )
    _append_dedup_parquet(
        month_dir / "transit.parquet",
        [r.model_dump() for r in bundle.transit],
        TRANSIT_SCHEMA,
        ("snapshot_ts_utc", "stop_number"),
    )
    _append_dedup_parquet(
        month_dir / "environment.parquet",
        [bundle.environment.model_dump()],
        ENVIRONMENT_SCHEMA,
        ("snapshot_ts_utc",),
    )
    return {
        "parkingRows": len(bundle.parking),
        "transitRows": len(bundle.transit),
        "environmentRows": 1,
    }
