"""Async Open-Data fetchers for Ulm & Neu-Ulm (100% free, zero API keys)."""

from __future__ import annotations

import asyncio
import logging
from datetime import UTC, datetime, timedelta
from statistics import mean
from typing import Any, Literal

import httpx

from ulm_mining.models import (
    EnvironmentRecord,
    HarvestBundle,
    ParkingRecord,
    TransitHubRecord,
)

logger = logging.getLogger(__name__)
USER_AGENT = "ulm-digital-twin-collector/0.1 (public open-data archive)"
FETCH_ERRORS = (httpx.HTTPError, ValueError, KeyError, TypeError)

SWU_HUBS: list[tuple[int, str, str, Literal["ulm", "neu-ulm"]]] = [
    (1008, "HBF", "Hauptbahnhof", "ulm"),
    (1350, "EHI", "Ehinger Tor", "ulm"),
    (1002, "RATH", "Rathaus Ulm", "ulm"),
    (1010, "THEA", "Theater", "ulm"),
    (1050, "WBPL", "Willy-Brandt-Platz", "ulm"),
    (1240, "UNIS", "Universität Süd", "ulm"),
    (1700, "ZUP", "Neu-Ulm ZUP", "neu-ulm"),
    (1708, "PETR", "Petrusplatz (NU)", "neu-ulm"),
    (1743, "HONU", "Hochschule Neu-Ulm", "neu-ulm"),
]


def _classify_parking(
    vacant: int, total: int
) -> Literal["open", "low", "critical", "full_or_closed"]:
    if total <= 0 or vacant <= 0:
        return "full_or_closed"
    ratio = vacant / total
    if vacant <= 15 or ratio < 0.08:
        return "critical"
    if ratio < 0.25:
        return "low"
    return "open"


def _parse_utc(raw: str | None, fallback: datetime) -> datetime:
    if not raw:
        return fallback
    text = raw.strip()
    try:
        if len(text) == 19 and text[10] == " ":
            return datetime.strptime(text, "%Y-%m-%d %H:%M:%S").replace(tzinfo=UTC)
        return datetime.fromisoformat(text).astimezone(UTC)
    except ValueError:
        return fallback


async def _fetch_parking(
    client: httpx.AsyncClient, snapshot_ts: datetime
) -> tuple[list[ParkingRecord], Literal["ok", "degraded", "error"]]:
    records: list[ParkingRecord] = []
    ok_sources = 0

    # 1. parken-in-ulm.de (11 inner-city Ulm garages)
    try:
        res = await client.post(
            "https://parken-in-ulm.de/get_parking_data",
            json={},
            timeout=10.0,
        )
        res.raise_for_status()
        facilities = res.json().get("result", {}).get("facilities", [])
        for raw in facilities:
            total = max(0, int(raw.get("total_parking_spaces", 0)))
            if total <= 0:
                continue
            vacant = max(0, min(total, int(raw.get("vacant_parking_spaces", 0))))
            occ_pct = round(((total - vacant) / total) * 100)
            upd = _parse_utc(raw.get("last_update"), snapshot_ts)
            age_min = max(0, round((snapshot_ts - upd).total_seconds() / 60))
            records.append(
                ParkingRecord(
                    snapshot_ts_utc=snapshot_ts,
                    garage_id=f"ulm-{raw['id']}",
                    name=str(raw["name"]).strip(),
                    source="parken-in-ulm",
                    vacant=vacant,
                    total=total,
                    occupancy_pct=occ_pct,
                    status=_classify_parking(vacant, total),
                    age_minutes=age_min,
                    is_stale=age_min > 20,
                )
            )
        if facilities:
            ok_sources += 1
    except FETCH_ERRORS as exc:
        logger.warning("parken-in-ulm fetch failed: %s", exc)

    # 2. MobiData BW ParkAPI v3 (Uni Helmholtzstraße & B10 Lehr)
    try:
        res = await client.get(
            "https://api.mobidata-bw.de/park-api/api/public/v3/parking-sites",
            params={"lat": 48.3984, "lon": 9.9916, "radius": 6500, "limit": 80},
            timeout=10.0,
        )
        res.raise_for_status()
        added = 0
        for item in res.json().get("items", []):
            if not item.get("has_realtime_data") or item.get("purpose") != "CAR":
                continue
            total = item.get("capacity")
            free = item.get("realtime_free_capacity")
            if not isinstance(total, int) or total <= 0 or not isinstance(free, int):
                continue
            vacant = max(0, min(total, free))
            occ_pct = round(((total - vacant) / total) * 100)
            upd = _parse_utc(item.get("realtime_data_updated_at"), snapshot_ts)
            age_min = max(0, round((snapshot_ts - upd).total_seconds() / 60))
            records.append(
                ParkingRecord(
                    snapshot_ts_utc=snapshot_ts,
                    garage_id=f"mbw-{item['id']}",
                    name=str(item["name"]).strip(),
                    source="mobidata-bw",
                    vacant=vacant,
                    total=total,
                    occupancy_pct=occ_pct,
                    status=_classify_parking(vacant, total),
                    age_minutes=age_min,
                    is_stale=age_min > 20,
                )
            )
            added += 1
        if added > 0:
            ok_sources += 1
    except FETCH_ERRORS as exc:
        logger.warning("mobidata-bw fetch failed: %s", exc)

    status: Literal["ok", "degraded", "error"] = (
        "ok" if ok_sources == 2 else "degraded" if ok_sources == 1 else "error"
    )
    return records, status


async def _fetch_single_hub(
    client: httpx.AsyncClient,
    snapshot_ts: datetime,
    stop_number: int,
    stop_code: str,
    stop_name: str,
    city: Literal["ulm", "neu-ulm"],
) -> TransitHubRecord:
    res = await client.get(
        "https://api.swu.de/mobility/v1/stop/passage/Departures",
        params={"StopNumber": stop_number, "Limit": 10},
        timeout=8.0,
    )
    res.raise_for_status()
    deps: list[dict[str, Any]] = res.json().get("StopPassage", {}).get("DepartureData", [])

    if not deps:
        return TransitHubRecord(
            snapshot_ts_utc=snapshot_ts,
            stop_number=stop_number,
            stop_code=stop_code,
            stop_name=stop_name,
            city=city,
            total_departures=0,
            tram_count=0,
            bus_count=0,
            avg_delay_sec=0,
            bus_avg_delay_sec=None,
            max_delay_sec=0,
            punctual_pct=100,
            delayed_over_2m=0,
        )

    all_delays: list[int] = []
    bus_delays: list[int] = []
    tram_count = 0
    bus_count = 0
    punctual = 0
    delayed_2m = 0

    for d in deps:
        pos_delay = max(0, int(d.get("DepartureDeviation", 0) or 0))
        all_delays.append(pos_delay)
        if pos_delay <= 60:
            punctual += 1
        if pos_delay > 120:
            delayed_2m += 1
        if d.get("VehicleCategory") == 1:
            tram_count += 1
        else:
            bus_count += 1
            bus_delays.append(pos_delay)

    return TransitHubRecord(
        snapshot_ts_utc=snapshot_ts,
        stop_number=stop_number,
        stop_code=stop_code,
        stop_name=stop_name,
        city=city,
        total_departures=len(deps),
        tram_count=tram_count,
        bus_count=bus_count,
        avg_delay_sec=round(mean(all_delays)),
        bus_avg_delay_sec=round(mean(bus_delays)) if bus_delays else None,
        max_delay_sec=max(all_delays),
        punctual_pct=round((punctual / len(deps)) * 100),
        delayed_over_2m=delayed_2m,
    )


async def _fetch_transit(
    client: httpx.AsyncClient, snapshot_ts: datetime
) -> tuple[list[TransitHubRecord], Literal["ok", "degraded", "error"]]:
    results = await asyncio.gather(
        *[
            _fetch_single_hub(client, snapshot_ts, num, code, name, city)
            for num, code, name, city in SWU_HUBS
        ],
        return_exceptions=True,
    )
    records = [r for r in results if isinstance(r, TransitHubRecord)]
    if len(records) == len(SWU_HUBS):
        return records, "ok"
    if records:
        return records, "degraded"
    return [], "error"


async def _fetch_datenhub_latest(
    client: httpx.AsyncClient,
    dataset: str,
    resource: str,
    snapshot_ts: datetime,
    lookback_hours: int = 3,
) -> dict[str, Any] | None:
    since = (snapshot_ts - timedelta(hours=lookback_hours)).strftime("%Y-%m-%dT%H:%M:%SZ")
    url = f"https://datenhub.ulm.de/api/v1/datasets/{dataset}/resources/{resource}"
    try:
        res = await client.get(
            url,
            params={"limit": 50, "where": f"timestamp>'{since}'"},
            timeout=9.0,
        )
        if not res.is_success:
            return None
        recs = res.json().get("records", [])
        if not recs:
            return None
        return max(recs, key=lambda r: str(r.get("timestamp", "")))
    except FETCH_ERRORS as exc:
        logger.warning("datenhub %s fetch failed: %s", dataset, exc)
        return None


async def _fetch_environment(
    client: httpx.AsyncClient, snapshot_ts: datetime
) -> tuple[EnvironmentRecord, dict[str, Literal["ok", "degraded", "error"]]]:
    env = EnvironmentRecord(snapshot_ts_utc=snapshot_ts)
    statuses: dict[str, Literal["ok", "degraded", "error"]] = {}

    async def load_weather() -> None:
        try:
            res = await client.get(
                "https://api.brightsky.dev/current_weather",
                params={"lat": 48.3984, "lon": 9.9916},
                timeout=8.0,
            )
            res.raise_for_status()
            w = res.json().get("weather", {})
            if isinstance(w.get("temperature"), (int, float)):
                env.temp_c = round(float(w["temperature"]), 1)
                env.condition = str(w.get("condition") or "dry")
                precip = w.get("precipitation_60")
                if precip is None:
                    precip = w.get("precipitation_10") or 0
                env.precipitation_mm = round(float(precip), 1)
                wind = w.get("wind_speed_10")
                if wind is None:
                    wind = w.get("wind_speed_30") or 0
                env.wind_kmh = round(float(wind), 1)
                if isinstance(w.get("visibility"), (int, float)):
                    env.visibility_m = int(w["visibility"])
                statuses["weather"] = "ok"
                return
        except FETCH_ERRORS as exc:
            logger.warning("brightsky weather fetch failed: %s", exc)
        statuses["weather"] = "error"

    async def load_lhp() -> None:
        try:
            res = await client.get(
                "https://api.hochwasserzentralen.de/public/v1/data/stations",
                headers={"Accept": "*/*"},
                timeout=10.0,
            )
            res.raise_for_status()
            features = res.json().get("features", [])
            classes: list[int] = []
            for f in features:
                coords = (f.get("geometry") or {}).get("coordinates") or [0, 0]
                lon, lat = float(coords[0]), float(coords[1])
                if not (48.28 <= lat <= 48.50 and 9.75 <= lon <= 10.22):
                    continue
                props = f.get("properties") or {}
                cls = props.get("lhpClass")
                if isinstance(cls, int):
                    classes.append(cls)
                    name = str(props.get("name", "")).lower()
                    if "neu-ulm" in name:
                        env.lhp_neu_ulm_class = cls
                    elif "wiblingen" in name:
                        env.lhp_wiblingen_class = cls
            if classes:
                env.lhp_max_class = max(classes)
                statuses["lhp_flood"] = "ok"
                return
            statuses["lhp_flood"] = "degraded"
        except FETCH_ERRORS as exc:
            logger.warning("LHP flood API fetch failed: %s", exc)
            statuses["lhp_flood"] = "error"

    async def load_datenhub() -> None:
        flood, water, ice, weinhof, pax = await asyncio.gather(
            _fetch_datenhub_latest(
                client, "lorapark_hochwassersensor", "LoRaPark_Hochwassersensor", snapshot_ts
            ),
            _fetch_datenhub_latest(
                client, "lorapark_wassertemperatur", "LoRaPark_Wassertemperatur", snapshot_ts
            ),
            _fetch_datenhub_latest(client, "glatteis", "Glatteis", snapshot_ts),
            _fetch_datenhub_latest(
                client, "wetterstation-weinhof", "LoRaPark Wetterstation", snapshot_ts
            ),
            _fetch_datenhub_latest(
                client,
                "lorapark_besucherstrommessung",
                "LoRaPark_Besucherstrommessung",
                snapshot_ts,
            ),
        )
        hits = 0
        if flood and isinstance(flood.get("distance"), (int, float)):
            env.flood_ultrasonic_mm = int(flood["distance"])
            hits += 1
        if water and isinstance(water.get("externalTemperature"), (int, float)):
            env.water_temp_c = round(float(water["externalTemperature"]), 1)
            hits += 1
        if ice and isinstance(ice.get("surface_temperature"), (int, float)):
            env.road_surface_temp_c = round(float(ice["surface_temperature"]), 1)
            hits += 1
        if weinhof and isinstance(weinhof.get("temperature"), (int, float)):
            env.weinhof_temp_c = round(float(weinhof["temperature"]), 1)
            hits += 1
        if pax and isinstance(pax.get("wifi"), (int, float)):
            env.weinhof_pax_wifi = int(pax["wifi"])
            hits += 1
        statuses["datenhub_ulm"] = "ok" if hits >= 3 else "degraded" if hits >= 1 else "error"

    async def load_air_quality() -> None:
        ok_parts = 0
        try:
            res = await client.get(
                "https://air-quality-api.open-meteo.com/v1/air-quality",
                params={
                    "latitude": 48.3984,
                    "longitude": 9.9916,
                    "current": "european_aqi,pm10,pm2_5",
                    "timezone": "Europe/Berlin",
                },
                timeout=8.0,
            )
            res.raise_for_status()
            cur = res.json().get("current", {})
            if isinstance(cur.get("european_aqi"), (int, float)):
                env.aqi_eu = round(cur["european_aqi"])
                ok_parts += 1
        except FETCH_ERRORS as exc:
            logger.warning("open-meteo AQI fetch failed: %s", exc)

        try:
            res = await client.get(
                "https://data.sensor.community/airrohr/v1/filter/area=48.398,9.995,8",
                timeout=12.0,
            )
            res.raise_for_status()
            pm25_vals: list[float] = []
            pm10_vals: list[float] = []
            sensor_ids: set[int] = set()
            for row in res.json():
                sid = (row.get("sensor") or {}).get("id")
                if isinstance(sid, int):
                    sensor_ids.add(sid)
                for val in row.get("sensordatavalues") or []:
                    vtype = val.get("value_type")
                    try:
                        num = float(val.get("value"))
                    except (TypeError, ValueError):
                        continue
                    if 0 <= num <= 500:
                        if vtype == "P2":
                            pm25_vals.append(num)
                        elif vtype == "P1":
                            pm10_vals.append(num)
            env.sensor_community_count = len(sensor_ids)
            if pm25_vals:
                env.pm25_mean = round(mean(pm25_vals), 1)
            if pm10_vals:
                env.pm10_mean = round(mean(pm10_vals), 1)
            if sensor_ids:
                ok_parts += 1
        except FETCH_ERRORS as exc:
            logger.warning("sensor.community fetch failed: %s", exc)

        statuses["air_quality"] = (
            "ok" if ok_parts == 2 else "degraded" if ok_parts == 1 else "error"
        )

    async def load_autobahn() -> None:
        rw_count = 0
        warn_count = 0
        ok_roads = 0
        for road in ("A8", "A7"):
            try:
                rw_res, w_res = await asyncio.gather(
                    client.get(
                        f"https://verkehr.autobahn.de/o/autobahn/{road}/services/roadworks",
                        timeout=8.0,
                    ),
                    client.get(
                        f"https://verkehr.autobahn.de/o/autobahn/{road}/services/warning",
                        timeout=8.0,
                    ),
                )
                rw_res.raise_for_status()
                w_res.raise_for_status()

                def _in_region(items: list[dict[str, Any]]) -> int:
                    c = 0
                    for it in items:
                        coord = it.get("coordinate") or {}
                        try:
                            lat = float(coord.get("lat"))
                            lon = float(coord.get("long"))
                        except (TypeError, ValueError):
                            continue
                        if 48.20 <= lat <= 48.60 and 9.60 <= lon <= 10.35:
                            c += 1
                    return c

                rw_count += _in_region(rw_res.json().get("roadworks", []))
                warn_count += _in_region(w_res.json().get("warning", []))
                ok_roads += 1
            except FETCH_ERRORS as exc:
                logger.warning("autobahn %s fetch failed: %s", road, exc)
        env.a7_a8_roadworks = rw_count
        env.a7_a8_warnings = warn_count
        statuses["autobahn"] = (
            "ok" if ok_roads == 2 else "degraded" if ok_roads == 1 else "error"
        )

    await asyncio.gather(
        load_weather(),
        load_lhp(),
        load_datenhub(),
        load_air_quality(),
        load_autobahn(),
    )
    return env, statuses


async def harvest_live_bundle(now: datetime | None = None) -> HarvestBundle:
    """Fetch all verified Ulm & Neu-Ulm feeds in parallel with graceful partial degradation."""
    raw_now = (now or datetime.now(UTC)).astimezone(UTC)
    snapshot_ts = raw_now.replace(second=0, microsecond=0)

    async with httpx.AsyncClient(
        headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
        follow_redirects=True,
    ) as client:
        (parking, p_status), (transit, t_status), (env, env_statuses) = await asyncio.gather(
            _fetch_parking(client, snapshot_ts),
            _fetch_transit(client, snapshot_ts),
            _fetch_environment(client, snapshot_ts),
        )

    feed_status: dict[str, Literal["ok", "degraded", "error"]] = {
        "parking": p_status,
        "transit": t_status,
        **env_statuses,
    }
    return HarvestBundle(
        snapshot_ts_utc=snapshot_ts,
        parking=parking,
        transit=transit,
        environment=env,
        feed_status=feed_status,
    )
