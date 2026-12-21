"""CLI entry point for UlmMining (`ulm-mining harvest` & `ulm-mining stats`)."""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from collections.abc import Awaitable, Callable
from datetime import datetime
from pathlib import Path

from ulm_mining.analytics import write_analytics_json
from ulm_mining.bike_counters import write_bike_counters
from ulm_mining.civic_feeds import write_civic_sensors
from ulm_mining.ev_chargers import write_ev_chargers
from ulm_mining.events import write_city_events
from ulm_mining.fetchers import harvest_live_bundle
from ulm_mining.fuel import write_fuel_snapshot
from ulm_mining.gauges_hnd import write_gauges_hnd
from ulm_mining.rail import write_rail_snapshot
from ulm_mining.roadworks import write_baustellen_geojson
from ulm_mining.sharing import write_sharing
from ulm_mining.storage import build_archive_summary, write_harvest_bundle


async def _write_detail_snapshots(data_dir: Path, now: datetime) -> list[bool]:
    async def write(filename: str, writer: Callable[[Path, datetime], Awaitable[int]]) -> bool:
        try:
            count = await writer(data_dir, now)
        except Exception as exc:  # noqa: BLE001 - feeds fail independently
            print(f"[WARN] {filename}: {type(exc).__name__} (non-fatal)", file=sys.stderr)
            return False
        print(f"[OK] {filename}: {count}")
        return True

    async def roadworks_writer(target: Path, ts: datetime) -> int:
        payload = await write_baustellen_geojson(target, now=ts)
        return len(payload.get("features") or [])

    return await asyncio.gather(
        write("baustellen.geojson", roadworks_writer),
        write("gauges-hnd.json", write_gauges_hnd),
        write("ev-chargers.json", write_ev_chargers),
        write("sharing.json", write_sharing),
        write("events.json", write_city_events),
        write("bike-counters.json", write_bike_counters),
        write("civic-sensors.json", write_civic_sensors),
        write("fuel.json", write_fuel_snapshot),
        write("rail.json", write_rail_snapshot),
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="ulm-mining",
        description="0-EUR Open-Data Harvester for Ulm & Neu-Ulm (Zstd Parquet + JSON analytics)",
    )
    sub = parser.add_subparsers(dest="command", required=True)
    for cmd, help_text in (
        ("harvest", "Fetch all live feeds and append to Parquet archive"),
        ("stats", "Print archive summary stats from existing Parquet files"),
    ):
        p = sub.add_parser(cmd, help=help_text)
        p.add_argument("--data-dir", type=Path, default=Path("../data"))

    args = parser.parse_args(argv)

    if args.command == "harvest":
        bundle = asyncio.run(harvest_live_bundle())
        summary = write_harvest_bundle(bundle, args.data_dir)
        stats = summary["archiveStats"]
        print(
            f"[OK] Harvest {bundle.snapshot_ts_utc.isoformat()} | "
            f"parking={len(bundle.parking)} transit_hubs={len(bundle.transit)} | "
            f"feeds={bundle.feed_status}"
        )
        print(
            f"[ARCHIVE] snapshots={stats['totalSnapshots']} | "
            f"parquet_bytes={stats['totalParquetBytes']} ({stats['totalParquetBytes'] / 1024:.1f} KB)"
        )
        details = asyncio.run(_write_detail_snapshots(args.data_dir, bundle.snapshot_ts_utc))
        try:
            snap_count = write_analytics_json(args.data_dir, bundle.snapshot_ts_utc)
            print(f"[OK] analytics.json: {snap_count} snapshots aggregated")
        except Exception as exc:  # noqa: BLE001
            print(f"[WARN] analytics.json: {type(exc).__name__} (non-fatal)", file=sys.stderr)
        if all(v == "error" for v in bundle.feed_status.values()) and not any(details):
            print("[ERROR] All feeds failed during harvest.", file=sys.stderr)
            return 1
        return 0

    if args.command == "stats":
        print(json.dumps(build_archive_summary(args.data_dir)["archiveStats"], indent=2))
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
