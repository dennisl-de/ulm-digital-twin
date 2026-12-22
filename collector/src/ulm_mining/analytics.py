"""Precompute compact analytics.json from all UlmMining Parquet tables for /zahlen & KPIs."""

from __future__ import annotations

import json
import statistics
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from ulm_mining.storage import BERLIN, _iso, _read_all_parquet, safe_float, write_snapshot

MIN_FORECAST_DAYS = 14
WEEKDAY_LABELS = ("Mo", "Di", "Mi", "Do", "Fr", "Sa", "So")
MTSK_HOURLY_OFFSET: tuple[float, ...] = (
    0.024,
    0.024,
    0.024,
    0.024,
    0.028,
    0.044,
    0.064,
    0.068,
    0.052,
    0.036,
    0.030,
    0.024,
    0.017,
    0.021,
    0.025,
    0.016,
    0.019,
    0.012,
    0.006,
    0.003,
    0.000,
    0.002,
    0.008,
    0.016,
)
FUEL_KEYS = ("e10", "e5", "diesel")
FUEL_LABELS = {"e10": "E10", "e5": "Super E5", "diesel": "Diesel"}


def _bucket_mean(values: list[float], digits: int = 1) -> float | None:
    return round(statistics.fmean(values), digits) if values else None


def _build_fuel_advice(
    fuel_key: str,
    current_median: float | None,
    current_cheapest: float | None,
    by_hour: dict[int, list[float]],
    by_weekday_hour: dict[tuple[int, int], list[float]],
    local_now: datetime,
    collected_hours: int,
    collected_days: int,
) -> dict[str, Any] | None:
    if current_median is None:
        return None
    cur_h, cur_wd = local_now.hour, local_now.weekday()
    if collected_days >= 7 and collected_hours >= 18:
        model_mode = "ulm_weekly"
    elif collected_days >= 2 and collected_hours >= 12:
        model_mode = "ulm_hourly"
    else:
        model_mode = "mtsk_baseline"
    measured_means = {h: round(statistics.fmean(vals), 3) for h, vals in by_hour.items() if vals}
    anchor_base = (
        statistics.fmean(measured_means[h] - MTSK_HOURLY_OFFSET[h] for h in measured_means)
        if measured_means and model_mode != "mtsk_baseline"
        else current_median - MTSK_HOURLY_OFFSET[cur_h]
    )
    curve_24h: list[dict[str, Any]] = []
    for h in range(24):
        measured_wd = by_weekday_hour.get((cur_wd, h), [])
        measured_hr = by_hour.get(h, [])
        if model_mode == "ulm_weekly" and len(measured_wd) >= 2:
            price, is_measured = round(statistics.fmean(measured_wd), 3), True
        elif model_mode in ("ulm_weekly", "ulm_hourly") and measured_hr:
            price, is_measured = measured_means[h], True
        else:
            price = round(max(0.5, anchor_base + MTSK_HOURLY_OFFSET[h]), 3)
            is_measured = bool(measured_hr)
        curve_24h.append({"hour": h, "price": price, "isMeasured": is_measured})
    candidates = (
        [s for s in curve_24h if s["isMeasured"]] if model_mode != "mtsk_baseline" else curve_24h
    )
    best_slot = min(candidates, key=lambda s: s["price"])
    worst_slot = max(candidates, key=lambda s: s["price"])
    expected_best = float(best_slot["price"])
    savings_ct = max(0, round((current_median - expected_best) * 100))
    label = FUEL_LABELS[fuel_key]
    if savings_ct <= 1:
        action, headline = "now", f"Jetzt günstig tanken ({label} nahe Tagestief)"
    elif savings_ct <= 3:
        action = "soon"
        headline = f"Okay — gegen {best_slot['hour']:02d}:00 Uhr ca. {savings_ct} ct/L günstiger"
    else:
        action = "wait"
        headline = (
            f"Lieber warten — ab ~{best_slot['hour']:02d}:00 Uhr ca. {savings_ct} ct/L günstiger"
        )
    return {
        "action": action,
        "headline": headline,
        "bestHour": int(best_slot["hour"]),
        "worstHour": int(worst_slot["hour"]),
        "currentMedian": current_median,
        "currentCheapest": current_cheapest,
        "expectedBestPrice": expected_best,
        "potentialSavingsCt": savings_ct,
        "savingsPer50L": round(savings_ct * 0.50, 2),
        "modelMode": model_mode,
        "collectedHours": collected_hours,
        "collectedDays": collected_days,
        "curve24h": curve_24h,
    }


def _build_fuel_analytics(
    data_dir: Path, fuel_rows: list[dict[str, Any]], local_now: datetime
) -> dict[str, Any]:
    fuel_snap: dict[str, Any] = {}
    fuel_json_path = data_dir / "fuel.json"
    if fuel_json_path.exists():
        try:
            loaded = json.loads(fuel_json_path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                fuel_snap = loaded
        except (OSError, ValueError):
            fuel_snap = {}
    by_ts: dict[str, dict[str, list[float]]] = defaultdict(lambda: {k: [] for k in FUEL_KEYS})
    by_hour: dict[str, dict[int, list[float]]] = {k: defaultdict(list) for k in FUEL_KEYS}
    by_wd: dict[str, dict[int, list[float]]] = {k: defaultdict(list) for k in FUEL_KEYS}
    by_wd_hr: dict[str, dict[tuple[int, int], list[float]]] = {
        k: defaultdict(list) for k in FUEL_KEYS
    }
    distinct_hours: set[int] = set()
    distinct_days: set[Any] = set()
    for r in fuel_rows:
        if not r["is_open"]:
            continue
        ts_local = r["snapshot_ts_utc"].astimezone(BERLIN)
        ts_iso = _iso(r["snapshot_ts_utc"])
        hr, wd = ts_local.hour, ts_local.weekday()
        distinct_hours.add(hr)
        distinct_days.add(ts_local.date())
        for fk in FUEL_KEYS:
            if (fval := safe_float(r.get(fk))) is not None:
                by_ts[ts_iso][fk].append(fval)
                by_hour[fk][hr].append(fval)
                by_wd[fk][wd].append(fval)
                by_wd_hr[fk][(wd, hr)].append(fval)
    fuel_series = [
        {
            "ts": ts,
            "e10": round(statistics.median(v["e10"]), 3) if v["e10"] else None,
            "e5": round(statistics.median(v["e5"]), 3) if v["e5"] else None,
            "diesel": round(statistics.median(v["diesel"]), 3) if v["diesel"] else None,
            "minE10": round(min(v["e10"]), 3) if v["e10"] else None,
            "minDiesel": round(min(v["diesel"]), 3) if v["diesel"] else None,
        }
        for ts, v in sorted(by_ts.items())[-168:]
    ]
    hourly_curve = [
        {
            "hour": h,
            "e10": _bucket_mean(by_hour["e10"][h], 3),
            "e5": _bucket_mean(by_hour["e5"][h], 3),
            "diesel": _bucket_mean(by_hour["diesel"][h], 3),
            "samples": max(
                len(by_hour["e10"][h]), len(by_hour["e5"][h]), len(by_hour["diesel"][h])
            ),
        }
        for h in range(24)
        if by_hour["e10"][h] or by_hour["diesel"][h] or by_hour["e5"][h]
    ]
    weekday_curve = [
        {
            "weekday": wd,
            "label": WEEKDAY_LABELS[wd],
            "e10": _bucket_mean(by_wd["e10"][wd], 3),
            "e5": _bucket_mean(by_wd["e5"][wd], 3),
            "diesel": _bucket_mean(by_wd["diesel"][wd], 3),
            "samples": max(len(by_wd["e10"][wd]), len(by_wd["e5"][wd]), len(by_wd["diesel"][wd])),
        }
        for wd in range(7)
        if by_wd["e10"][wd] or by_wd["e5"][wd] or by_wd["diesel"][wd]
    ]
    all_snap_stations = [s for s in (fuel_snap.get("stations") or []) if isinstance(s, dict)]
    open_snap_stations = [s for s in all_snap_stations if s.get("is_open")]
    snap_stations = open_snap_stations or all_snap_stations
    cheapest_open = [
        {
            "id": s.get("id", ""),
            "name": s.get("name", "Tankstelle"),
            "brand": s.get("brand") or s.get("name", "Freie"),
            "street": s.get("street", ""),
            "place": s.get("place", ""),
            "isOpen": bool(s.get("is_open")),
            "e10": s.get("e10"),
            "e5": s.get("e5"),
            "diesel": s.get("diesel"),
        }
        for s in sorted(
            snap_stations,
            key=lambda x: (x.get("e10") or 9.9, x.get("diesel") or 9.9, x.get("e5") or 9.9),
        )[:6]
    ]
    brand_acc: dict[str, dict[str, list[float]]] = defaultdict(lambda: {k: [] for k in FUEL_KEYS})
    for s in snap_stations:
        brand = (s.get("brand") or "").strip().upper() or "FREIE"
        for fk in FUEL_KEYS:
            if (fval := safe_float(s.get(fk))) is not None:
                brand_acc[brand][fk].append(fval)
    by_brand = sorted(
        [
            {
                "brand": b,
                "count": max(len(v["e10"]), len(v["diesel"]), len(v["e5"])),
                "avgE10": _bucket_mean(v["e10"], 3),
                "avgE5": _bucket_mean(v["e5"], 3),
                "avgDiesel": _bucket_mean(v["diesel"], 3),
            }
            for b, v in brand_acc.items()
            if v["e10"] or v["e5"] or v["diesel"]
        ],
        key=lambda x: (x["avgE10"] or 9.9, x["avgDiesel"] or 9.9, x["avgE5"] or 9.9),
    )[:10]
    latest_series = fuel_series[-1] if fuel_series else None
    live = fuel_snap.get("status") == "live"
    median_e10 = (
        fuel_snap.get("median_e10") if live else (latest_series["e10"] if latest_series else None)
    )
    median_e5 = (
        fuel_snap.get("median_e5") if live else (latest_series["e5"] if latest_series else None)
    )
    median_diesel = (
        fuel_snap.get("median_diesel")
        if live
        else (latest_series["diesel"] if latest_series else None)
    )
    cheapest_e10 = (
        fuel_snap.get("cheapest_e10")
        if live
        else (latest_series["minE10"] if latest_series else None)
    )
    cheapest_e5 = (
        fuel_snap.get("cheapest_e5")
        if live
        else (
            round(min(by_ts[latest_series["ts"]]["e5"]), 3)
            if latest_series and by_ts[latest_series["ts"]]["e5"]
            else None
        )
    )
    cheapest_diesel = (
        fuel_snap.get("cheapest_diesel")
        if live
        else (latest_series["minDiesel"] if latest_series else None)
    )
    raw_open_count = fuel_snap.get("open_count")
    open_count = (
        int(raw_open_count)
        if isinstance(raw_open_count, int) and not isinstance(raw_open_count, bool)
        else len(open_snap_stations)
    )
    latest_summary = (
        {
            "updatedAtIso": fuel_snap.get("updated_at_iso")
            or (latest_series["ts"] if latest_series else None),
            "stationCount": int(fuel_snap.get("station_count") or 0),
            "openCount": open_count,
            "medianE10": median_e10,
            "medianE5": median_e5,
            "medianDiesel": median_diesel,
            "cheapestE10": cheapest_e10,
            "cheapestE5": cheapest_e5,
            "cheapestDiesel": cheapest_diesel,
            "spreadE10Ct": fuel_snap.get("spread_e10_ct"),
            "spreadDieselCt": fuel_snap.get("spread_diesel_ct"),
        }
        if (median_e10 is not None or median_e5 is not None or median_diesel is not None)
        else None
    )
    medians = {"e10": median_e10, "e5": median_e5, "diesel": median_diesel}
    cheapest = {"e10": cheapest_e10, "e5": cheapest_e5, "diesel": cheapest_diesel}
    advice = {
        fk: _build_fuel_advice(
            fk,
            medians[fk],
            cheapest[fk],
            by_hour[fk],
            by_wd_hr[fk],
            local_now,
            len(distinct_hours),
            len(distinct_days),
        )
        for fk in FUEL_KEYS
    }
    return {
        "latest": latest_summary,
        "series": fuel_series,
        "hourlyCurve": hourly_curve,
        "weekdayCurve": weekday_curve,
        "cheapestOpen": cheapest_open,
        "byBrand": by_brand,
        "advice": advice,
    }


def build_analytics_payload(data_dir: Path, now: datetime | None = None) -> dict[str, Any]:
    """Aggregate Parquet history into compact time-series, trends, and honest forecasts."""
    ts_now = now or datetime.now(UTC)
    parking_rows = _read_all_parquet(data_dir, "parking.parquet")
    transit_rows = _read_all_parquet(data_dir, "transit.parquet")
    env_rows = _read_all_parquet(data_dir, "environment.parquet")
    civic_rows = _read_all_parquet(data_dir, "civic.parquet")
    fuel_rows = _read_all_parquet(data_dir, "fuel.parquet")
    rail_rows = _read_all_parquet(data_dir, "rail.parquet")
    roadworks_stats_rows = _read_all_parquet(data_dir, "roadworks_stats.parquet")
    parquet_files: list[dict[str, Any]] = []
    total_bytes = 0
    for fp in sorted(data_dir.glob("????-??/*.parquet")):
        sz = fp.stat().st_size
        total_bytes += sz
        parquet_files.append({"path": fp.relative_to(data_dir).as_posix(), "bytes": sz})
    by_garage: dict[str, list[dict[str, Any]]] = defaultdict(list)
    parking_timeline_acc: dict[str, dict[str, int]] = defaultdict(lambda: {"vacant": 0, "total": 0})
    for row in parking_rows:
        by_garage[row["garage_id"]].append(row)
        ts_iso = _iso(row["snapshot_ts_utc"])
        parking_timeline_acc[ts_iso]["vacant"] += int(row["vacant"] or 0)
        parking_timeline_acc[ts_iso]["total"] += int(row["total"] or 0)
    local_now = ts_now.astimezone(BERLIN)
    next_hour = (local_now.hour + 1) % 24
    next_weekday = local_now.weekday() if local_now.hour < 23 else (local_now.weekday() + 1) % 7
    garages_out: dict[str, Any] = {}
    for gid, rows in by_garage.items():
        rows.sort(key=lambda r: r["snapshot_ts_utc"])
        distinct_days = {r["snapshot_ts_utc"].astimezone(BERLIN).date() for r in rows}
        sparkline = [int(r["occupancy_pct"]) for r in rows[-24:] if r["occupancy_pct"] is not None]
        delta_per_hour: int | None = None
        if len(rows) >= 2:
            latest = rows[-1]
            for prev in reversed(rows[:-1]):
                dt_h = (
                    latest["snapshot_ts_utc"] - prev["snapshot_ts_utc"]
                ).total_seconds() / 3600.0
                if 0.2 <= dt_h <= 3.5:
                    delta_per_hour = round((latest["vacant"] - prev["vacant"]) / dt_h)
                    break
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
                "waterTempC": round(float(r["water_temp_c"]), 1)
                if r["water_temp_c"] is not None
                else None,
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
    fuel_analytics = _build_fuel_analytics(data_dir, fuel_rows, local_now)
    rail_series = [
        {
            "ts": _iso(r["snapshot_ts_utc"]),
            "station": r["station_name"],
            "punctualPct": r["punctual_pct"],
            "avgDelayMin": round(float(r["avg_delay_min"]), 1)
            if r["avg_delay_min"] is not None
            else None,
            "cancelled": r["cancelled_count"],
        }
        for r in sorted(rail_rows, key=lambda x: x["snapshot_ts_utc"])[-96:]
    ]
    all_ts = sorted(
        {r["snapshot_ts_utc"] for r in env_rows}
        | {r["snapshot_ts_utc"] for r in parking_rows}
        | {r["snapshot_ts_utc"] for r in transit_rows}
        | {r["snapshot_ts_utc"] for r in civic_rows}
        | {r["snapshot_ts_utc"] for r in fuel_rows}
        | {r["snapshot_ts_utc"] for r in rail_rows}
    )
    row_counts = {
        "parking": len(parking_rows),
        "transit": len(transit_rows),
        "environment": len(env_rows),
        "civic": len(civic_rows),
        "fuel": len(fuel_rows),
        "rail": len(rail_rows),
    }
    if roadworks_stats_rows:
        row_counts["roadworksStats"] = len(roadworks_stats_rows)
    return {
        "generatedAtIso": _iso(ts_now),
        "archive": {
            "totalSnapshots": len(all_ts),
            "totalParquetBytes": total_bytes,
            "firstSnapshotIso": _iso(all_ts[0]) if all_ts else None,
            "lastSnapshotIso": _iso(all_ts[-1]) if all_ts else None,
            "rowCounts": row_counts,
            "files": parquet_files,
        },
        "parking": {"garages": garages_out, "series": parking_series},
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
        "environment": {"series": env_series},
        "fuel": fuel_analytics,
        "rail": {"series": rail_series},
    }


def write_analytics_json(data_dir: Path, now: datetime | None = None) -> int:
    payload = build_analytics_payload(data_dir, now)
    write_snapshot(data_dir / "analytics.json", payload)
    return int(payload["archive"]["totalSnapshots"])
