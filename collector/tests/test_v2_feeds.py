"""Unit tests for v2 collector feeds (civic_feeds, fuel, rail, analytics)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from pathlib import Path

from ulm_mining.analytics import build_analytics_payload
from ulm_mining.civic_feeds import (
    parse_bfs_odl,
    parse_datenhub_iot,
    parse_energy_charts,
    parse_opensensemap,
)
from ulm_mining.fuel import parse_tankerkoenig_response
from ulm_mining.rail import parse_db_station_xml
from ulm_mining.storage import PARKING_SCHEMA, _append_dedup_parquet


def test_parse_bfs_odl_filters_and_sorts() -> None:
    payload = {
        "features": [
            {
                "geometry": {"coordinates": [9.94, 48.47]},
                "properties": {
                    "id": "1",
                    "name": "Dornstadt",
                    "value": 0.136,
                    "end_measure": "2026-12-13T12:00:00Z",
                },
            },
            {
                "geometry": {"coordinates": [9.73, 48.27]},
                "properties": {"id": "2", "name": "Invalid", "value": -1.0},
            },
        ]
    }
    stations = parse_bfs_odl(payload)
    assert len(stations) == 1
    assert stations[0].name == "Dornstadt"
    assert stations[0].value_usv_h == 0.136


def test_parse_energy_charts() -> None:
    price = {"unix_seconds": [1765620000, 1765623600], "price": [120.5, 145.0]}
    power = {
        "production_types": [
            {"name": "Solar", "data": [2500.0, 3400.0]},
            {"name": "Wind onshore", "data": [30000.0, 33600.0]},
            {"name": "Wind offshore", "data": [4000.0, 4800.0]},
            {"name": "Renewable share of load", "data": [75.0, 81.2]},
        ]
    }
    snap = parse_energy_charts(price, power)
    assert snap.spot_price_eur_mwh == 145.0
    assert snap.spot_price_ct_kwh == 14.5
    assert snap.renewable_share_pct == 81.2
    assert snap.solar_gw == 3.4
    assert snap.wind_gw == 38.4


def test_parse_opensensemap_and_datenhub_iot() -> None:
    boxes = parse_opensensemap(
        [
            {
                "_id": "b1",
                "name": "UniUlm_BotGa",
                "currentLocation": {"coordinates": [9.96, 48.42]},
                "sensors": [
                    {
                        "title": "Temperatur",
                        "lastMeasurement": {"value": "4.2", "createdAt": "2026-12-13T12:00:00Z"},
                    },
                    {"title": "PM2.5", "lastMeasurement": {"value": "11.4"}},
                ],
            }
        ]
    )
    assert len(boxes) == 1
    assert boxes[0].temp_c == 4.2
    assert boxes[0].pm25 == 11.4

    iot = parse_datenhub_iot(
        {
            "kluga_temp": {
                "id": "parkbank-01",
                "temperature": 4.0,
                "humidity": 83,
                "timestamp": "2026-12-13T13:12:55",
            },
            "lorapark_co2": {"co2_ppm": 409, "timestamp": "2026-12-13T13:00:00"},
        }
    )
    assert len(iot) == 2
    assert any(n.id == "lorapark-co2" and n.value == 409 for n in iot)


def test_parse_tankerkoenig_response() -> None:
    now = datetime(2026, 12, 13, 13, 0, tzinfo=UTC)
    snap = parse_tankerkoenig_response(
        {
            "ok": True,
            "stations": [
                {
                    "id": "st-1",
                    "name": "JET Ulm",
                    "brand": "JET",
                    "street": "Blaubeurer Str.",
                    "houseNumber": "10",
                    "place": "Ulm",
                    "lat": 48.399,
                    "lng": 9.972,
                    "isOpen": True,
                    "e5": 1.749,
                    "e10": 1.689,
                    "diesel": 1.629,
                },
                {
                    "id": "st-2",
                    "name": "Aral Neu-Ulm",
                    "brand": "ARAL",
                    "street": "Augsburger Str.",
                    "houseNumber": "5",
                    "place": "Neu-Ulm",
                    "lat": 48.393,
                    "lng": 10.005,
                    "isOpen": True,
                    "e5": 1.789,
                    "e10": 1.729,
                    "diesel": 1.669,
                },
            ],
        },
        now,
    )
    assert snap.status == "live"
    assert snap.cheapest_e10 == 1.689
    assert snap.median_diesel == 1.649
    assert len(snap.stations) == 2


def test_parse_db_station_xml_with_delay_and_cancellation() -> None:
    plan_xml = """
    <timetable station="Ulm Hbf">
      <s id="t1"><tl c="ICE" n="596"/><dp pt="2612131400" pp="1" ppth="Stuttgart Hbf|Mannheim Hbf"/></s>
      <s id="t2"><tl c="RE" n="5"/><dp pt="2612131410" pp="4" ppth="Friedrichshafen Stadt"/></s>
    </timetable>
    """
    chg_xml = """
    <timetable station="Ulm Hbf">
      <s id="t1"><dp ct="2612131407" cp="2"/></s>
      <s id="t2"><dp cs="c"/></s>
    </timetable>
    """
    deps = parse_db_station_xml("8000170", "Ulm Hbf", plan_xml, chg_xml)
    assert len(deps) == 2
    ice = next(d for d in deps if d.id == "t1")
    re5 = next(d for d in deps if d.id == "t2")
    assert ice.delay_min == 7
    assert ice.platform == "2"
    assert not ice.cancelled
    assert re5.cancelled


def test_build_analytics_computes_delta_and_gates_forecast(tmp_path: Path) -> None:
    base = datetime(2026, 12, 13, 10, 0, tzinfo=UTC)
    rows = [
        {
            "snapshot_ts_utc": base,
            "garage_id": "am-bahnhof",
            "name": "Am Bahnhof",
            "source": "parken-in-ulm",
            "vacant": 200,
            "total": 500,
            "occupancy_pct": 60,
            "status": "open",
            "age_minutes": 1,
            "is_stale": False,
        },
        {
            "snapshot_ts_utc": base + timedelta(hours=1),
            "garage_id": "am-bahnhof",
            "name": "Am Bahnhof",
            "source": "parken-in-ulm",
            "vacant": 170,
            "total": 500,
            "occupancy_pct": 66,
            "status": "open",
            "age_minutes": 1,
            "is_stale": False,
        },
    ]
    _append_dedup_parquet(
        tmp_path / "2026-12" / "parking.parquet",
        rows,
        PARKING_SCHEMA,
        ("snapshot_ts_utc", "garage_id"),
    )
    analytics = build_analytics_payload(tmp_path, base + timedelta(hours=1))
    garage = analytics["parking"]["garages"]["am-bahnhof"]
    assert garage["deltaVacantPerHour"] == -30
    assert garage["forecastNextHourPct"] is None  # Only 1 day collected (<14)
    assert garage["daysCollected"] == 1
    assert garage["sparklinePct"] == [60, 66]


def test_fuel_timing_forecast_switches_from_baseline_to_measured_ulm(tmp_path: Path) -> None:
    from ulm_mining.fuel import FUEL_SCHEMA

    # 1. With 1 snapshot at 07:00 Berlin (morning peak), uses MTS-K baseline transparently
    morning = datetime(2026, 12, 13, 6, 0, tzinfo=UTC)  # 07:00 CET
    rows_day1 = [
        {
            "snapshot_ts_utc": morning,
            "station_id": "hem-1",
            "name": "HEM Ulm",
            "brand": "HEM",
            "place": "Ulm",
            "is_open": True,
            "e5": 1.849,
            "e10": 1.789,
            "diesel": 1.999,
        }
    ]
    _append_dedup_parquet(
        tmp_path / "2026-12" / "fuel.parquet",
        rows_day1,
        FUEL_SCHEMA,
        ("snapshot_ts_utc", "station_id"),
    )
    a1 = build_analytics_payload(tmp_path, morning)
    adv1 = a1["fuel"]["advice"]["e10"]
    assert adv1 is not None
    assert adv1["modelMode"] == "mtsk_baseline"
    assert adv1["action"] == "wait"
    assert adv1["bestHour"] == 20
    assert adv1["potentialSavingsCt"] >= 5
    assert len(adv1["curve24h"]) == 24

    # 2. Once >= 2 days & >= 12 distinct hours exist, switches automatically to measured ulm_hourly
    measured_rows = []
    for day_offset in (0, 1):
        for hr in range(6, 22):
            ts = datetime(2026, 12, 14 + day_offset, hr - 1, 0, tzinfo=UTC)
            # Cheapest at 19:00 CET (1.709), priciest at 07:00 CET (1.809)
            price = 1.709 if hr == 19 else 1.809 if hr == 7 else 1.759
            measured_rows.append(
                {
                    "snapshot_ts_utc": ts,
                    "station_id": "hem-1",
                    "name": "HEM Ulm",
                    "brand": "HEM",
                    "place": "Ulm",
                    "is_open": True,
                    "e5": round(price + 0.06, 3),
                    "e10": price,
                    "diesel": round(price + 0.20, 3),
                }
            )
    _append_dedup_parquet(
        tmp_path / "2026-12" / "fuel.parquet",
        measured_rows,
        FUEL_SCHEMA,
        ("snapshot_ts_utc", "station_id"),
    )
    now_check = datetime(2026, 12, 15, 6, 0, tzinfo=UTC)
    a2 = build_analytics_payload(tmp_path, now_check)
    adv2 = a2["fuel"]["advice"]["e10"]
    assert adv2["modelMode"] == "ulm_hourly"
    assert adv2["bestHour"] == 19
    assert adv2["expectedBestPrice"] == 1.709
    assert adv2["collectedDays"] >= 2
