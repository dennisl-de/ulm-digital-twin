"""Atomic snapshot and monthly Parquet writers for regional datasets."""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import TYPE_CHECKING, Any
from zoneinfo import ZoneInfo

import pyarrow as pa

from ulm_mining.storage import _append_dedup_parquet

if TYPE_CHECKING:
    from ulm_mining.roadworks import RoadworkRecord


def write_snapshot(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    with NamedTemporaryFile(dir=path.parent, delete=False) as file:
        temporary = Path(file.name)
        try:
            file.write((data + "\n").encode())
            file.flush()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


SAMPLE = ("snapshot_ts_utc", pa.timestamp("us", tz="UTC"))
ROADWORKS_SCHEMA = pa.schema([
    ("date", pa.date32()), ("total_count", pa.int32()), ("closure_count", pa.int32()),
    ("major_count", pa.int32()), ("bw_count", pa.int32()), ("by_count", pa.int32()),
])


def write_roadwork_stats(data_dir: Path, records: list[RoadworkRecord], now: datetime) -> None:
    day = now.astimezone(ZoneInfo("Europe/Berlin")).date()
    unique = {record.id: record for record in records}.values()
    rows = [{
        "date": day,
        "total_count": len(unique),
        "closure_count": sum(record.severity == "closure" for record in unique),
        "major_count": sum(record.is_major_bottleneck for record in unique),
        "bw_count": sum(record.source == "mobidata-bw-bemas" for record in unique),
        "by_count": sum(record.source == "mobilithek" for record in unique),
    }]
    _append_dedup_parquet(data_dir / f"{day:%Y-%m}" / "roadworks_stats.parquet",
                         rows, ROADWORKS_SCHEMA, ("date",))


def archive_rows(
    data_dir: Path, name: str, now: datetime, rows: list[dict[str, Any]],
    schema: pa.Schema, keys: tuple[str, ...],
) -> None:
    _append_dedup_parquet(data_dir / f"{now:%Y-%m}" / f"{name}.parquet", rows, schema, keys)
