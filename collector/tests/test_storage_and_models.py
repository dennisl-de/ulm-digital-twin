"""Unit tests for UlmMining models, Zstd Parquet idempotency, and SWU-Mining aggregation."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

import pyarrow.parquet as pq

from ulm_mining.analytics import build_analytics_payload
from ulm_mining.models import (
    EnvironmentRecord,
    HarvestBundle,
    ParkingRecord,
    TransitHubRecord,
)
from ulm_mining.storage import write_harvest_bundle


def _sample_bundle(ts: datetime, vacant_rathaus: int = 350, nu_delay: int = 12) -> HarvestBundle:
    return HarvestBundle(
        snapshot_ts_utc=ts,
        parking=[
            ParkingRecord(
                snapshot_ts_utc=ts,
                garage_id="ulm-1",
                name="Am Rathaus",
                source="parken-in-ulm",
                vacant=vacant_rathaus,
                total=558,
                occupancy_pct=round(((558 - vacant_rathaus) / 558) * 100),
                status="open" if vacant_rathaus > 140 else "low",
                age_minutes=1,
                is_stale=False,
            ),
            ParkingRecord(
                snapshot_ts_utc=ts,
                garage_id="mbw-472",
                name="Parkhaus Helmholtzstraße",
                source="mobidata-bw",
                vacant=280,
                total=540,
                occupancy_pct=48,
                status="open",
                age_minutes=3,
                is_stale=False,
            ),
        ],
        transit=[
            TransitHubRecord(
                snapshot_ts_utc=ts,
                stop_number=1008,
                stop_code="HBF",
                stop_name="Hauptbahnhof",
                city="ulm",
                total_departures=10,
                tram_count=4,
                bus_count=6,
                avg_delay_sec=45,
                bus_avg_delay_sec=62,
                max_delay_sec=150,
                punctual_pct=80,
                delayed_over_2m=1,
            ),
            TransitHubRecord(
                snapshot_ts_utc=ts,
                stop_number=1700,
                stop_code="ZUP",
                stop_name="Neu-Ulm ZUP",
                city="neu-ulm",
                total_departures=8,
                tram_count=0,
                bus_count=8,
                avg_delay_sec=nu_delay,
                bus_avg_delay_sec=nu_delay,
                max_delay_sec=40,
                punctual_pct=100,
                delayed_over_2m=0,
            ),
        ],
        environment=EnvironmentRecord(
            snapshot_ts_utc=ts,
            temp_c=-2.4,
            condition="fog",
            precipitation_mm=0.0,
            wind_kmh=5.2,
            visibility_m=420,
            road_surface_temp_c=-2.9,
            weinhof_temp_c=-2.1,
            water_temp_c=3.0,
            flood_ultrasonic_mm=2771,
            lhp_neu_ulm_class=0,
            lhp_wiblingen_class=0,
            lhp_max_class=0,
            aqi_eu=47,
            pm25_mean=14.2,
            pm10_mean=33.1,
            sensor_community_count=13,
            weinhof_pax_wifi=18,
            a7_a8_roadworks=10,
            a7_a8_warnings=1,
        ),
        feed_status={"parking": "ok", "transit": "ok", "weather": "ok"},
    )


def test_write_harvest_is_idempotent_and_zstd_compressed(tmp_path: Path) -> None:
    ts1 = datetime(2026, 12, 7, 9, 0, tzinfo=UTC)
    ts2 = datetime(2026, 12, 7, 9, 15, tzinfo=UTC)

    # Writing ts1 twice must deduplicate cleanly
    write_harvest_bundle(_sample_bundle(ts1, vacant_rathaus=350), tmp_path)
    write_harvest_bundle(_sample_bundle(ts1, vacant_rathaus=340), tmp_path)
    counts = write_harvest_bundle(_sample_bundle(ts2, vacant_rathaus=300, nu_delay=24), tmp_path)

    month_dir = tmp_path / "2026-12"
    parking_tbl = pq.read_table(month_dir / "parking.parquet")
    transit_tbl = pq.read_table(month_dir / "transit.parquet")
    env_tbl = pq.read_table(month_dir / "environment.parquet")

    assert parking_tbl.num_rows == 4  # 2 timestamps * 2 garages (deduped!)
    assert transit_tbl.num_rows == 4  # 2 timestamps * 2 hubs
    assert env_tbl.num_rows == 2
    assert counts == {"parkingRows": 2, "transitRows": 2, "environmentRows": 1}

    for name in ("parking.parquet", "transit.parquet", "environment.parquet"):
        meta = pq.ParquetFile(month_dir / name).metadata
        assert meta.row_group(0).column(0).compression == "ZSTD"

    assert not (tmp_path / "latest-summary.json").exists()
    archive = build_analytics_payload(tmp_path, ts2)["archive"]
    assert archive["totalSnapshots"] == 2
    assert archive["rowCounts"]["parking"] == 4
    assert archive["rowCounts"]["transit"] == 4
    assert archive["rowCounts"]["environment"] == 2
    assert archive["totalParquetBytes"] > 0


def test_partial_outage_bundle_writes_without_crashing(tmp_path: Path) -> None:
    ts = datetime(2026, 12, 7, 9, 30, tzinfo=UTC)
    bundle = HarvestBundle(
        snapshot_ts_utc=ts,
        parking=[],
        transit=[],
        environment=EnvironmentRecord(snapshot_ts_utc=ts),
        feed_status={"parking": "error", "transit": "error", "weather": "error"},
    )
    counts = write_harvest_bundle(bundle, tmp_path)
    assert counts == {"parkingRows": 0, "transitRows": 0, "environmentRows": 1}
    assert not (tmp_path / "latest-summary.json").exists()
    assert pq.read_table(tmp_path / "2026-12" / "environment.parquet").num_rows == 1
    assert not (tmp_path / "2026-12" / "parking.parquet").exists()
    assert not (tmp_path / "2026-12" / "transit.parquet").exists()
    archive = build_analytics_payload(tmp_path, ts)["archive"]
    assert archive["totalSnapshots"] == 1
    assert archive["rowCounts"]["parking"] == 0
