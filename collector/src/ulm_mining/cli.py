"""CLI entry point for UlmMining (`ulm-mining harvest` & `ulm-mining stats`)."""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
from pathlib import Path

from ulm_mining.fetchers import harvest_live_bundle
from ulm_mining.roadworks import write_baustellen_geojson
from ulm_mining.storage import build_archive_summary, write_harvest_bundle
from ulm_mining.swu_gtfs import SWU_GTFS_URL, write_swu_network


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="ulm-mining",
        description="0-EUR Open-Data Harvester for Ulm & Neu-Ulm (Zstd Parquet + JSON summary)",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_harvest = sub.add_parser("harvest", help="Fetch all live feeds and append to Parquet archive")
    p_harvest.add_argument(
        "--data-dir",
        type=Path,
        default=Path("../data"),
        help="Target archive directory (default: ../data)",
    )

    p_stats = sub.add_parser("stats", help="Print archive summary stats from existing Parquet files")
    p_stats.add_argument(
        "--data-dir",
        type=Path,
        default=Path("../data"),
        help="Archive directory (default: ../data)",
    )

    p_swu = sub.add_parser("swu-network", help="Import the official SWU GTFS network ZIP")
    p_swu.add_argument("--data-dir", type=Path, default=Path("../data"))

    args = parser.parse_args(argv)

    if args.command == "swu-network":
        url = os.environ.get("SWU_GTFS_URL", "").strip() or SWU_GTFS_URL
        if not url.startswith("https://"):
            parser.error("Set SWU_GTFS_URL to the HTTPS download URL of the official SWU GTFS ZIP.")
        updated = write_swu_network(url, args.data_dir)
        print("[SWU GTFS] Network updated." if updated else "[SWU GTFS] Network unchanged.")
        return 0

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
        # Baustellen are a derived GeoJSON layer: never fail the harvest if upstream is down.
        try:
            total = asyncio.run(write_baustellen_geojson(args.data_dir))
        except Exception as exc:  # noqa: BLE001 - non-fatal by design
            print(f"[WARN] Baustellen feed failed (non-fatal): {exc}", file=sys.stderr)
        else:
            print(f"[ROADWORKS] baustellen={total} -> {args.data_dir / 'baustellen.geojson'}")
        # Fail only if EVERY single feed errored
        if all(v == "error" for v in bundle.feed_status.values()):
            print("[ERROR] All feeds failed during harvest.", file=sys.stderr)
            return 1
        return 0

    if args.command == "stats":
        summary = build_archive_summary(args.data_dir)
        print(json.dumps(summary["archiveStats"], indent=2))
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
