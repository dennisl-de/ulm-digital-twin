"""Precompute compact analytics.json (<80 KB) from all UlmMining Parquet tables for /zahlen & KPIs."""

from __future__ import annotations

import json
import statistics
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from ulm_mining.storage import _iso, _read_all_parquet

BERLIN = ZoneInfo("Europe/Berlin")
MIN_FORECAST_DAYS = 14


def _bucket_mean(values: list[float], digits: int = 1) -> float | None:
    if not values:
        return None
    return round(statistics.fmean(values), digits)


def build_analytics_payload(data_dir: Path, now: datetime | None = None) -> dict[str, Any]:
    """Aggregate Parquet history into compact time-series, trends, and honest forecasts."""
    ts_now = now or datetime.now(UTC)
    parking_rows = _read_all_parquet(data_dir, "parking.parquet")
    transit_rows = _read_all_parquet(data_dir, "transit.parquet")
    env_rows = _read_all_parquet(data_dir, "environment.parquet")
    civic_rows = _read_all_parquet(data_dir, "civic.parquet")
    fuel_rows = _read_all_parquet(data_dir, "fuel.parquet")
    rail_rows = _read_all_parquet(data_dir, "rail.parquet")

    parquet_files: list[dict[str, Any]] = []
    total_bytes = 0
    for fp in sorted(data_dir.glob("????-??/*.parquet")):
        sz = fp.stat().st_size
        total_bytes += sz
        parquet_files.append({"path": fp.relative_to(data_dir).as_posix(), "bytes": sz})

    # 1. Per-garage analytics: recent sparkline, honest 60m trend, and weekday*hour forecast
    by_garage: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in parking_rows:
        by_garage[row["garage_id"]].append(row)

    garages_out: dict[str, Any] = {}
    parking_timeline_acc: dict[str, dict[str, int]] = defaultdict(lambda: {"vacant": 0, "total": 0})

    for row in parking_rows:
        ts_iso = _iso(row["snapshot_ts_utc"])
        parking_timeline_acc[ts_iso]["vacant"] += int(row["vacant"] or 0)
        parking_timeline_acc[ts_iso]["total"] += int(row["total"] or 0)

    local_now = ts_now.astimezone(BERLIN)
    next_hour = (local_now.hour + 1) % 24
    next_weekday = local_now.weekday() if local_now.hour < 23 else (local_now.weekday() + 1) % 7

    for gid, rows in by_garage.items():
        rows.sort(key=lambda r: r["snapshot_ts_utc"])
        distinct_days = {r["snapshot_ts_utc"].astimezone(BERLIN).date() for r in rows}
        recent = rows[-24:]
        sparkline = [int(r["occupancy_pct"]) for r in recent if r["occupancy_pct"] is not None]

        # Honest short-term velocity (spaces/hour) from latest pair <= 3h apart
        delta_per_hour: int | None = None
        if len(rows) >= 2:
            latest = rows[-1]
            for prev in reversed(rows[:-1]):
                dt_h = (latest["snapshot_ts_utc"] - prev["snapshot_ts_utc"]).total_seconds() / 3600.0
                if 0.2 <= dt_h <= 3.5:
                    delta_per_hour = round((latest["vacant"] - prev["vacant"]) / dt_h)
                    break

        # Weekday x hour forecast activates automatically once >= 14 days are recorded
        forecast_pct: int | None = None
        if len(distinct_days) >= MIN_FORECAST_DAYS:
            slot_vals = [
                float(r["occupancy_pct"])
                for r in rows
                if r["occupancy_pct"] is not None
                and r["snapshot_ts_utc"].astimezone(BERLIN).weekday() == next_weekday
                and r["snapshot_ts_utc"].astimezone(BERLIN).hour == next_hour
            ]
            if slot_vals:
                forecast_pct = round(statistics.fmean(slot_vals))

        latest_row = rows[-1]
        garages_out[gid] = {
            "id": gid,
            "name": latest_row["name"],
            "latestVacant": int(latest_row["vacant"]),
            "total": int(latest_row["total"]),
            "latestOccupancyPct": int(latest_row["occupancy_pct"]),
            "deltaVacantPerHour": delta_per_hour,
            "forecastNextHourPct": forecast_pct,
            "daysCollected": len(distinct_days),
            "forecastMinDays": MIN_FORECAST_DAYS,
            "sparklinePct": sparkline,
        }

    parking_series = [
        {
            "ts": ts,
            "vacant": agg["vacant"],
            "total": agg["total"],
            "occupancyPct": round(100 * (agg["total"] - agg["vacant"]) / agg["total"])
            if agg["total"] > 0
            else 0,
        }
        for ts, agg in sorted(parking_timeline_acc.items())[-168:]
    ]

    # 2. Transit punctuality timeline + Ulm vs Neu-Ulm split + hubs
    transit_ts_acc: dict[str, dict[str, list[float]]] = defaultdict(
        lambda: {"punctual": [], "delay": [], "bus_delay": []}
    )
    city_acc: dict[str, dict[str, list[float]]] = {
        "ulm": {"punctual": [], "delay": []},
        "neu-ulm": {"punctual": [], "delay": []},
    }
    hub_acc: dict[str, dict[str, Any]] = {}

    for r in transit_rows:
        if not r["total_departures"]:
            continue
        ts_iso = _iso(r["snapshot_ts_utc"])
        transit_ts_acc[ts_iso]["punctual"].append(float(r["punctual_pct"]))
        transit_ts_acc[ts_iso]["delay"].append(float(r["avg_delay_sec"]))
        if r["bus_avg_delay_sec"] is not None:
            transit_ts_acc[ts_iso]["bus_delay"].append(float(r["bus_avg_delay_sec"]))
        city = r["city"]
        if city in city_acc:
            city_acc[city]["punctual"].append(float(r["punctual_pct"]))
            city_acc[city]["delay"].append(float(r["avg_delay_sec"]))
        code = r["stop_code"]
        entry = hub_acc.setdefault(
            code,
            {
                "stopCode": code,
                "stopName": r["stop_name"],
                "city": city,
                "samples": 0,
                "punctual": [],
                "delay": [],
                "maxDelaySec": 0,
            },
        )
        entry["samples"] += 1
        entry["punctual"].append(float(r["punctual_pct"]))
        entry["delay"].append(float(r["avg_delay_sec"]))
        entry["maxDelaySec"] = max(entry["maxDelaySec"], int(r["max_delay_sec"] or 0))

    transit_series = [
        {
            "ts": ts,
            "punctualPct": _bucket_mean(v["punctual"], 1),
            "avgDelaySec": _bucket_mean(v["delay"], 0),
            "busDelaySec": _bucket_mean(v["bus_delay"], 0),
        }
        for ts, v in sorted(transit_ts_acc.items())[-168:]
    ]
    hubs_ranking = sorted(
        [
            {
                "stopCode": h["stopCode"],
                "stopName": h["stopName"],
                "city": h["city"],
                "samples": h["samples"],
                "avgPunctualPct": _bucket_mean(h["punctual"], 1),
                "avgDelaySec": _bucket_mean(h["delay"], 0),
                "maxDelaySec": h["maxDelaySec"],
            }
            for h in hub_acc.values()
        ],
        key=lambda x: -(x["avgDelaySec"] or 0),
    )

    # 3. Environment & Civic energy/radiation timeline
    civic_by_ts = {_iso(r["snapshot_ts_utc"]): r for r in civic_rows}
    env_series = []
    for r in sorted(env_rows, key=lambda x: x["snapshot_ts_utc"])[-168:]:
        ts_iso = _iso(r["snapshot_ts_utc"])
        civ = civic_by_ts.get(ts_iso) or {}
        env_series.append(
            {
                "ts": ts_iso,
                "tempC": round(float(r["temp_c"]), 1) if r["temp_c"] is not None else None,
                "pm25": round(float(r["pm25_mean"]), 1) if r["pm25_mean"] is not None else None,
                "aqiEu": r["aqi_eu"],
                "paxWifi": r["weinhof_pax_wifi"],
                "waterTempC": round(float(r["water_temp_c"]), 1) if r["water_temp_c"] is not None else None,
                "spotPriceEurMwh": round(float(civ["spot_price_eur_mwh"]), 1)
                if civ.get("spot_price_eur_mwh") is not None
                else None,
                "renewablePct": round(float(civ["renewable_share_pct"]), 1)
                if civ.get("renewable_share_pct") is not None
                else None,
                "odlMeanUsv": round(float(civ["odl_mean_usv_h"]), 3)
                if civ.get("odl_mean_usv_h") is not None
                else None,
            }
        )

    # 4. Fuel price timeline & hour-of-day curve
    fuel_by_ts: dict[str, dict[str, list[float]]] = defaultdict(lambda: {"e10": [], "diesel": []})
    fuel_by_hour: dict[int, dict[str, list[float]]] = defaultdict(lambda: {"e10": [], "diesel": []})
    for r in fuel_rows:
        if not r["is_open"]:
            continue
        ts_iso = _iso(r["snapshot_ts_utc"])
        hr = r["snapshot_ts_utc"].astimezone(BERLIN).hour
        if r["e10"] is not None:
            fuel_by_ts[ts_iso]["e10"].append(float(r["e10"]))
            fuel_by_hour[hr]["e10"].append(float(r["e10"]))
        if r["diesel"] is not None:
            fuel_by_ts[ts_iso]["diesel"].append(float(r["diesel"]))
            fuel_by_hour[hr]["diesel"].append(float(r["diesel"]))

    fuel_series = [
        {
            "ts": ts,
            "e10": round(statistics.median(v["e10"]), 3) if v["e10"] else None,
            "diesel": round(statistics.median(v["diesel"]), 3) if v["diesel"] else None,
        }
        for ts, v in sorted(fuel_by_ts.items())[-168:]
    ]
    fuel_hourly = [
        {
            "hour": h,
            "e10": round(statistics.fmean(fuel_by_hour[h]["e10"]), 3) if fuel_by_hour[h]["e10"] else None,
            "diesel": round(statistics.fmean(fuel_by_hour[h]["diesel"]), 3)
            if fuel_by_hour[h]["diesel"]
            else None,
        }
        for h in range(24)
        if fuel_by_hour[h]["e10"] or fuel_by_hour[h]["diesel"]
    ]

    # 5. Rail summary
    rail_series = [
        {
            "ts": _iso(r["snapshot_ts_utc"]),
            "station": r["station_name"],
            "punctualPct": r["punctual_pct"],
            "avgDelayMin": round(float(r["avg_delay_min"]), 1) if r["avg_delay_min"] is not None else None,
            "cancelled": r["cancelled_count"],
        }
        for r in sorted(rail_rows, key=lambda x: x["snapshot_ts_utc"])[-96:]
    ]

    all_ts = sorted({r["snapshot_ts_utc"] for r in env_rows} | {r["snapshot_ts_utc"] for r in parking_rows})
    return {
        "generatedAtIso": _iso(ts_now),
        "archive": {
            "totalSnapshots": len(all_ts),
            "totalParquetBytes": total_bytes,
            "firstSnapshotIso": _iso(all_ts[0]) if all_ts else None,
            "lastSnapshotIso": _iso(all_ts[-1]) if all_ts else None,
            "rowCounts": {
                "parking": len(parking_rows),
                "transit": len(transit_rows),
                "environment": len(env_rows),
                "civic": len(civic_rows),
                "fuel": len(fuel_rows),
                "rail": len(rail_rows),
            },
            "files": parquet_files,
        },
        "parking": {
            "garages": garages_out,
            "series": parking_series,
        },
        "transit": {
            "ulm": {
                "avgPunctualPct": _bucket_mean(city_acc["ulm"]["punctual"], 1),
                "avgDelaySec": _bucket_mean(city_acc["ulm"]["delay"], 0),
            },
            "neuUlm": {
                "avgPunctualPct": _bucket_mean(city_acc["neu-ulm"]["punctual"], 1),
                "avgDelaySec": _bucket_mean(city_acc["neu-ulm"]["delay"], 0),
            },
            "hubs": hubs_ranking,
            "series": transit_series,
        },
        "environment": {
            "series": env_series,
        },
        "fuel": {
            "series": fuel_series,
            "hourlyCurve": fuel_hourly,
        },
        "rail": {
            "series": rail_series,
        },
    }


def write_analytics_json(data_dir: Path, now: datetime | None = None) -> int:
    payload = build_analytics_payload(data_dir, now)
    out = data_dir / "analytics.json"
    out.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return int(payload["archive"]["totalSnapshots"])
