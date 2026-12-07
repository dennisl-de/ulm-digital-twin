"""Idempotent Zstd Parquet archive writer & compact JSON summary generator."""

from __future__ import annotations

import json
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pyarrow as pa
import pyarrow.parquet as pq

from ulm_mining.models import HarvestBundle

PARKING_SCHEMA = pa.schema(
    [
        ("snapshot_ts_utc", pa.timestamp("us", tz="UTC")),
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
        ("snapshot_ts_utc", pa.timestamp("us", tz="UTC")),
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
        ("snapshot_ts_utc", pa.timestamp("us", tz="UTC")),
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


def _append_dedup_parquet(
    path: Path,
    new_rows: list[dict[str, Any]],
    schema: pa.Schema,
    key_fields: tuple[str, ...],
) -> int:
    """Append rows into a monthly Zstd Parquet file with deterministic key deduplication."""
    if not new_rows:
        return 0

    path.parent.mkdir(parents=True, exist_ok=True)
    merged: dict[tuple[Any, ...], dict[str, Any]] = {}

    if path.exists():
        existing_table = pq.read_table(path)
        for row in existing_table.to_pylist():
            key = tuple(row[k] for k in key_fields)
            merged[key] = row

    for row in new_rows:
        key = tuple(row[k] for k in key_fields)
        merged[key] = row

    ordered = sorted(merged.values(), key=lambda r: tuple(r[k] for k in key_fields))
    table = pa.Table.from_pylist(ordered, schema=schema)
    pq.write_table(table, path, compression="zstd", compression_level=9)
    return len(ordered)


def _read_all_parquet(data_dir: Path, filename: str) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for file_path in sorted(data_dir.glob(f"????-??/{filename}")):
        table = pq.read_table(file_path)
        rows.extend(table.to_pylist())
    return rows


def _iso(dt: datetime) -> str:
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


def build_archive_summary(
    data_dir: Path, latest_feed_status: dict[str, str] | None = None
) -> dict[str, Any]:
    """Build a compact JSON summary (<60 KB) directly consumable by the Next.js web app."""
    parking_rows = _read_all_parquet(data_dir, "parking.parquet")
    transit_rows = _read_all_parquet(data_dir, "transit.parquet")
    env_rows = _read_all_parquet(data_dir, "environment.parquet")

    parquet_files: list[dict[str, Any]] = []
    total_bytes = 0
    for fp in sorted(data_dir.glob("????-??/*.parquet")):
        size = fp.stat().st_size
        total_bytes += size
        rel = fp.relative_to(data_dir).as_posix()
        parquet_files.append({"path": rel, "bytes": size})

    all_ts = sorted({r["snapshot_ts_utc"] for r in env_rows})
    first_iso = _iso(all_ts[0]) if all_ts else None
    last_iso = _iso(all_ts[-1]) if all_ts else None

    # 1. SWU-Mining: city comparison (Ulm vs Neu-Ulm) + per-hub leaderboard
    city_acc: dict[str, dict[str, list[float]]] = {
        "ulm": {"punctual": [], "delay": [], "bus_delay": []},
        "neu-ulm": {"punctual": [], "delay": [], "bus_delay": []},
    }
    hub_acc: dict[str, dict[str, Any]] = {}

    for r in transit_rows:
        city = r["city"]
        if city in city_acc and r["total_departures"] > 0:
            city_acc[city]["punctual"].append(float(r["punctual_pct"]))
            city_acc[city]["delay"].append(float(r["avg_delay_sec"]))
            if r["bus_avg_delay_sec"] is not None:
                city_acc[city]["bus_delay"].append(float(r["bus_avg_delay_sec"]))

        code = r["stop_code"]
        entry = hub_acc.setdefault(
            code,
            {
                "stopCode": code,
                "stopName": r["stop_name"],
                "city": city,
                "samples": 0,
                "punctualSum": 0.0,
                "delaySum": 0.0,
                "busDelaySum": 0.0,
                "busSamples": 0,
                "maxDelaySec": 0,
            },
        )
        if r["total_departures"] > 0:
            entry["samples"] += 1
            entry["punctualSum"] += float(r["punctual_pct"])
            entry["delaySum"] += float(r["avg_delay_sec"])
            entry["maxDelaySec"] = max(entry["maxDelaySec"], int(r["max_delay_sec"]))
            if r["bus_avg_delay_sec"] is not None:
                entry["busDelaySum"] += float(r["bus_avg_delay_sec"])
                entry["busSamples"] += 1

    def _avg(vals: list[float]) -> float | None:
        return round(sum(vals) / len(vals), 1) if vals else None

    hub_ranking = []
    for entry in hub_acc.values():
        if entry["samples"] == 0:
            continue
        hub_ranking.append(
            {
                "stopCode": entry["stopCode"],
                "stopName": entry["stopName"],
                "city": entry["city"],
                "samples": entry["samples"],
                "avgPunctualPct": round(entry["punctualSum"] / entry["samples"], 1),
                "avgDelaySec": round(entry["delaySum"] / entry["samples"], 1),
                "busAvgDelaySec": (
                    round(entry["busDelaySum"] / entry["busSamples"], 1)
                    if entry["busSamples"] > 0
                    else None
                ),
                "maxDelaySec": entry["maxDelaySec"],
            }
        )
    hub_ranking.sort(key=lambda h: h["avgDelaySec"], reverse=True)

    # 2. Parking-Mining: per-garage average & peak occupancy
    garage_acc: dict[str, dict[str, Any]] = {}
    parking_by_ts: dict[datetime, list[dict[str, Any]]] = defaultdict(list)
    for r in parking_rows:
        parking_by_ts[r["snapshot_ts_utc"]].append(r)
        g = garage_acc.setdefault(
            r["garage_id"],
            {
                "garageId": r["garage_id"],
                "name": r["name"],
                "source": r["source"],
                "total": int(r["total"]),
                "samples": 0,
                "occSum": 0.0,
                "maxOccPct": 0,
                "minVacant": int(r["total"]),
            },
        )
        g["samples"] += 1
        g["occSum"] += float(r["occupancy_pct"])
        g["maxOccPct"] = max(g["maxOccPct"], int(r["occupancy_pct"]))
        g["minVacant"] = min(g["minVacant"], int(r["vacant"]))

    parking_ranking = [
        {
            "garageId": g["garageId"],
            "name": g["name"],
            "source": g["source"],
            "total": g["total"],
            "samples": g["samples"],
            "avgOccupancyPct": round(g["occSum"] / g["samples"], 1),
            "maxOccupancyPct": g["maxOccPct"],
            "minVacant": g["minVacant"],
        }
        for g in garage_acc.values()
        if g["samples"] > 0
    ]
    parking_ranking.sort(key=lambda g: g["avgOccupancyPct"], reverse=True)

    # 3. Rolling 24h timeline (up to 96 snapshots)
    transit_by_ts: dict[datetime, list[dict[str, Any]]] = defaultdict(list)
    for r in transit_rows:
        transit_by_ts[r["snapshot_ts_utc"]].append(r)

    timeline = []
    for env in env_rows[-96:]:
        ts = env["snapshot_ts_utc"]
        p_snap = parking_by_ts.get(ts, [])
        t_snap = transit_by_ts.get(ts, [])

        inner = [p for p in p_snap if p["source"] == "parken-in-ulm" and not p["is_stale"]]
        open_inner = [p for p in inner if p["vacant"] > 0]
        open_cap = sum(p["total"] for p in open_inner)
        open_occ = sum(p["total"] - p["vacant"] for p in open_inner)
        occ_pct = round((open_occ / open_cap) * 100) if open_cap > 0 else None

        active_hubs = [t for t in t_snap if t["total_departures"] > 0]
        bus_hubs = [t for t in active_hubs if t["bus_avg_delay_sec"] is not None]

        timeline.append(
            {
                "timestampIso": _iso(ts),
                "totalVacant": sum(p["vacant"] for p in p_snap) if p_snap else None,
                "openOccupancyPct": occ_pct,
                "avgDelaySec": (
                    round(sum(t["avg_delay_sec"] for t in active_hubs) / len(active_hubs), 1)
                    if active_hubs
                    else None
                ),
                "busAvgDelaySec": (
                    round(sum(t["bus_avg_delay_sec"] for t in bus_hubs) / len(bus_hubs), 1)
                    if bus_hubs
                    else None
                ),
                "tempC": round(float(env["temp_c"]), 1) if env["temp_c"] is not None else None,
                "roadSurfaceTempC": (
                    round(float(env["road_surface_temp_c"]), 1)
                    if env["road_surface_temp_c"] is not None
                    else None
                ),
                "pm25Mean": (
                    round(float(env["pm25_mean"]), 1) if env["pm25_mean"] is not None else None
                ),
                "lhpMaxClass": env["lhp_max_class"],
            }
        )

    return {
        "generatedAtIso": _iso(datetime.now(UTC)),
        "archiveStats": {
            "totalSnapshots": len(all_ts),
            "parkingRows": len(parking_rows),
            "transitRows": len(transit_rows),
            "environmentRows": len(env_rows),
            "firstSnapshotIso": first_iso,
            "lastSnapshotIso": last_iso,
            "totalParquetBytes": total_bytes,
            "files": parquet_files,
        },
        "latestFeedStatus": latest_feed_status or {},
        "swuMining": {
            "ulm": {
                "avgPunctualPct": _avg(city_acc["ulm"]["punctual"]),
                "avgDelaySec": _avg(city_acc["ulm"]["delay"]),
                "busAvgDelaySec": _avg(city_acc["ulm"]["bus_delay"]),
            },
            "neuUlm": {
                "avgPunctualPct": _avg(city_acc["neu-ulm"]["punctual"]),
                "avgDelaySec": _avg(city_acc["neu-ulm"]["delay"]),
                "busAvgDelaySec": _avg(city_acc["neu-ulm"]["bus_delay"]),
            },
            "hubs": hub_ranking,
        },
        "parkingMining": parking_ranking,
        "recentTimeline": timeline,
    }


def write_harvest_bundle(bundle: HarvestBundle, data_dir: Path) -> dict[str, Any]:
    """Persist a HarvestBundle into monthly Zstd Parquet files and regenerate latest-summary.json."""
    month_dir = data_dir / bundle.snapshot_ts_utc.strftime("%Y-%m")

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

    summary = build_archive_summary(data_dir, latest_feed_status=bundle.feed_status)
    summary_path = data_dir / "latest-summary.json"
    summary_path.parent.mkdir(parents=True, exist_ok=True)
    summary_path.write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return summary
