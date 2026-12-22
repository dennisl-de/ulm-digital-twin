"""Async Open-Data fetchers for Ulm & Neu-Ulm (100% free, zero API keys)."""

from __future__ import annotations

import asyncio
import logging
from datetime import UTC, datetime, timedelta
from statistics import mean
from typing import Any, Literal

import httpx

from ulm_mining.models import EnvironmentRecord, HarvestBundle, ParkingRecord, TransitHubRecord
from ulm_mining.storage import BERLIN, USER_AGENT, safe_float

logger = logging.getLogger(__name__)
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
Status = Literal["ok", "degraded", "error"]


async def _get_json(client: httpx.AsyncClient, url: str, **kwargs: Any) -> Any:
    res = await client.get(url, **kwargs)
    res.raise_for_status()
    return res.json()


def _classify_parking(
    vacant: int, total: int
) -> Literal["open", "low", "critical", "full_or_closed"]:
    if total <= 0 or vacant <= 0:
        return "full_or_closed"
    ratio = vacant / total
    if vacant <= 15 or ratio < 0.08:
        return "critical"
    return "low" if ratio < 0.25 else "open"


def _parse_utc(raw: str | None, fallback: datetime) -> datetime:
    text = (raw or "").strip()
    try:
        if len(text) == 19 and text[10] == " ":
            return (
                datetime.strptime(text, "%Y-%m-%d %H:%M:%S").replace(tzinfo=BERLIN).astimezone(UTC)
            )
        if not text:
            return fallback
        parsed = datetime.fromisoformat(text)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=BERLIN)
        return parsed.astimezone(UTC)
    except ValueError:
        return fallback


def _parking_record(
    ts: datetime,
    garage_id: str,
    name: str,
    source: str,
    total: int,
    vacant: int,
    updated: str | None,
) -> ParkingRecord:
    upd = _parse_utc(updated, ts)
    age_min = max(0, round((ts - upd).total_seconds() / 60))
    return ParkingRecord(
        snapshot_ts_utc=ts,
        garage_id=garage_id,
        name=name,
        source=source,
        vacant=vacant,
        total=total,
        occupancy_pct=round(((total - vacant) / total) * 100),
        status=_classify_parking(vacant, total),
        age_minutes=age_min,
        is_stale=age_min > 20,
    )


async def _fetch_parking(
    client: httpx.AsyncClient, snapshot_ts: datetime
) -> tuple[list[ParkingRecord], Status]:
    records: list[ParkingRecord] = []
    ok_sources = 0
    try:
        res = await client.post("https://parken-in-ulm.de/get_parking_data", json={}, timeout=10.0)
        res.raise_for_status()
        payload = res.json()
        facilities = (
            (payload.get("result") or {}).get("facilities", []) if isinstance(payload, dict) else []
        )
        for raw in facilities:
            if not isinstance(raw, dict):
                continue
            total = max(0, int(raw.get("total_parking_spaces", 0)))
            if total <= 0:
                continue
            vacant = max(0, min(total, int(raw.get("vacant_parking_spaces", 0))))
            records.append(
                _parking_record(
                    snapshot_ts,
                    f"ulm-{raw['id']}",
                    str(raw["name"]).strip(),
                    "parken-in-ulm",
                    total,
                    vacant,
                    raw.get("last_update"),
                )
            )
        if facilities:
            ok_sources += 1
    except FETCH_ERRORS as exc:
        logger.warning("parken-in-ulm fetch failed: %s", type(exc).__name__)
    try:
        data = await _get_json(
            client,
            "https://api.mobidata-bw.de/park-api/api/public/v3/parking-sites",
            params={"lat": 48.3984, "lon": 9.9916, "radius": 6500, "limit": 80},
            timeout=10.0,
        )
        added = 0
        for item in data.get("items", []) if isinstance(data, dict) else []:
            if not isinstance(item, dict):
                continue
            total, free = item.get("capacity"), item.get("realtime_free_capacity")
            if (
                not item.get("has_realtime_data")
                or item.get("purpose") != "CAR"
                or not isinstance(total, int)
                or isinstance(total, bool)
                or total <= 0
                or not isinstance(free, int)
                or isinstance(free, bool)
            ):
                continue
            records.append(
                _parking_record(
                    snapshot_ts,
                    f"mbw-{item['id']}",
                    str(item["name"]).strip(),
                    "mobidata-bw",
                    total,
                    max(0, min(total, free)),
                    item.get("realtime_data_updated_at"),
                )
            )
            added += 1
        if added > 0:
            ok_sources += 1
    except FETCH_ERRORS as exc:
        logger.warning("mobidata-bw fetch failed: %s", type(exc).__name__)
    return records, "ok" if ok_sources == 2 else "degraded" if ok_sources == 1 else "error"


async def _fetch_single_hub(
    client: httpx.AsyncClient,
    snapshot_ts: datetime,
    stop_number: int,
    stop_code: str,
    stop_name: str,
    city: Literal["ulm", "neu-ulm"],
) -> TransitHubRecord:
    data = await _get_json(
        client,
        "https://api.swu.de/mobility/v1/stop/passage/Departures",
        params={"StopNumber": stop_number, "Limit": 10},
        timeout=8.0,
    )
    deps: list[dict[str, Any]] = (
        (data.get("StopPassage") or {}).get("DepartureData", []) if isinstance(data, dict) else []
    )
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
    tram = bus = punctual = delayed_2m = 0
    for d in deps:
        pos_delay = max(0, int(d.get("DepartureDeviation", 0) or 0))
        all_delays.append(pos_delay)
        punctual += pos_delay <= 60
        delayed_2m += pos_delay > 120
        if d.get("VehicleCategory") == 1:
            tram += 1
        else:
            bus += 1
            bus_delays.append(pos_delay)
    return TransitHubRecord(
        snapshot_ts_utc=snapshot_ts,
        stop_number=stop_number,
        stop_code=stop_code,
        stop_name=stop_name,
        city=city,
        total_departures=len(deps),
        tram_count=tram,
        bus_count=bus,
        avg_delay_sec=round(mean(all_delays)),
        bus_avg_delay_sec=round(mean(bus_delays)) if bus_delays else None,
        max_delay_sec=max(all_delays),
        punctual_pct=round((punctual / len(deps)) * 100),
        delayed_over_2m=delayed_2m,
    )


async def _fetch_transit(
    client: httpx.AsyncClient, snapshot_ts: datetime
) -> tuple[list[TransitHubRecord], Status]:
    results = await asyncio.gather(
        *[
            _fetch_single_hub(client, snapshot_ts, num, code, name, city)
            for num, code, name, city in SWU_HUBS
        ],
        return_exceptions=True,
    )
    for r in results:
        if isinstance(r, BaseException) and not isinstance(r, Exception):
            raise r
    records = [r for r in results if isinstance(r, TransitHubRecord)]
    if len(records) == len(SWU_HUBS):
        return records, "ok"
    return (records, "degraded") if records else ([], "error")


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
            url, params={"limit": 50, "where": f"timestamp>'{since}'"}, timeout=9.0
        )
        if not res.is_success:
            return None
        payload = res.json()
        recs = payload.get("records", []) if isinstance(payload, dict) else []
        valid_recs = [r for r in recs if isinstance(r, dict)]
        return max(valid_recs, key=lambda r: str(r.get("timestamp", ""))) if valid_recs else None
    except FETCH_ERRORS as exc:
        logger.warning("datenhub %s fetch failed: %s", dataset, type(exc).__name__)
        return None


async def _fetch_environment(
    client: httpx.AsyncClient, snapshot_ts: datetime
) -> tuple[EnvironmentRecord, dict[str, Status]]:
    env = EnvironmentRecord(snapshot_ts_utc=snapshot_ts)
    statuses: dict[str, Status] = {}

    async def load_weather() -> None:
        try:
            data = await _get_json(
                client,
                "https://api.brightsky.dev/current_weather",
                params={"lat": 48.3984, "lon": 9.9916},
                timeout=8.0,
            )
            w = data.get("weather", {}) if isinstance(data, dict) else {}
            temp = safe_float(w.get("temperature")) if isinstance(w, dict) else None
            if temp is not None:
                env.temp_c = round(temp, 1)
                env.condition = str(w.get("condition") or "dry")
                precip = safe_float(w.get("precipitation_60"))
                if precip is None:
                    precip = safe_float(w.get("precipitation_10"))
                env.precipitation_mm = round(precip or 0.0, 1)
                wind = safe_float(w.get("wind_speed_10"))
                if wind is None:
                    wind = safe_float(w.get("wind_speed_30"))
                env.wind_kmh = round(wind or 0.0, 1)
                vis = safe_float(w.get("visibility"))
                if vis is not None:
                    env.visibility_m = int(vis)
                statuses["weather"] = "ok"
                return
        except FETCH_ERRORS as exc:
            logger.warning("brightsky weather fetch failed: %s", type(exc).__name__)
        statuses["weather"] = "error"

    async def load_lhp() -> None:
        try:
            data = await _get_json(
                client,
                "https://api.hochwasserzentralen.de/public/v1/data/stations",
                headers={"Accept": "*/*"},
                timeout=10.0,
            )
            if not isinstance(data, dict):
                statuses["lhp_flood"] = "error"
                return
            classes: list[int] = []
            for f in data.get("features") or []:
                if not isinstance(f, dict):
                    continue
                coords = (f.get("geometry") or {}).get("coordinates")
                if not isinstance(coords, list) or len(coords) < 2:
                    continue
                lon, lat = safe_float(coords[0]), safe_float(coords[1])
                if (
                    lat is None
                    or lon is None
                    or not (48.28 <= lat <= 48.50 and 9.75 <= lon <= 10.22)
                ):
                    continue
                props = f.get("properties") or {}
                if not isinstance(props, dict):
                    continue
                cls = props.get("lhpClass")
                if isinstance(cls, int) and not isinstance(cls, bool):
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
            logger.warning("LHP flood API fetch failed: %s", type(exc).__name__)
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
        checks = [
            (flood, "distance", "flood_ultrasonic_mm", int),
            (water, "externalTemperature", "water_temp_c", lambda v: round(v, 1)),
            (ice, "surface_temperature", "road_surface_temp_c", lambda v: round(v, 1)),
            (weinhof, "temperature", "weinhof_temp_c", lambda v: round(v, 1)),
            (pax, "wifi", "weinhof_pax_wifi", int),
        ]
        for rec, key, attr, conv in checks:
            val = safe_float(rec.get(key)) if isinstance(rec, dict) else None
            if val is not None:
                setattr(env, attr, conv(val))
                hits += 1
        statuses["datenhub_ulm"] = "ok" if hits >= 3 else "degraded" if hits >= 1 else "error"

    async def load_air_quality() -> None:
        ok_parts = 0
        try:
            data = await _get_json(
                client,
                "https://air-quality-api.open-meteo.com/v1/air-quality",
                params={
                    "latitude": 48.3984,
                    "longitude": 9.9916,
                    "current": "european_aqi,pm10,pm2_5",
                    "timezone": "Europe/Berlin",
                },
                timeout=8.0,
            )
            cur = data.get("current", {}) if isinstance(data, dict) else {}
            aqi = safe_float(cur.get("european_aqi")) if isinstance(cur, dict) else None
            if aqi is not None:
                env.aqi_eu = round(aqi)
                ok_parts += 1
        except FETCH_ERRORS as exc:
            logger.warning("open-meteo AQI fetch failed: %s", type(exc).__name__)
        try:
            data = await _get_json(
                client,
                "https://data.sensor.community/airrohr/v1/filter/area=48.398,9.995,8",
                timeout=12.0,
            )
            if not isinstance(data, list):
                raise TypeError("Unexpected sensor.community payload")
            pm25_vals: list[float] = []
            pm10_vals: list[float] = []
            sensor_ids: set[int] = set()
            for row in data:
                if not isinstance(row, dict):
                    continue
                sid = (row.get("sensor") or {}).get("id")
                if isinstance(sid, int) and not isinstance(sid, bool):
                    sensor_ids.add(sid)
                for val in row.get("sensordatavalues") or []:
                    if not isinstance(val, dict):
                        continue
                    vtype = val.get("value_type")
                    num = safe_float(val.get("value"))
                    if num is not None and 0 <= num <= 500:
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
            logger.warning("sensor.community fetch failed: %s", type(exc).__name__)
        statuses["air_quality"] = (
            "ok" if ok_parts == 2 else "degraded" if ok_parts == 1 else "error"
        )

    async def load_autobahn() -> None:
        rw_count = warn_count = ok_roads = 0

        def in_region(items: Any) -> int:
            if not isinstance(items, list):
                return 0
            count = 0
            for it in items:
                if not isinstance(it, dict):
                    continue
                coord = it.get("coordinate")
                if not isinstance(coord, dict):
                    continue
                lat, lon = safe_float(coord.get("lat")), safe_float(coord.get("long"))
                if lat is None or lon is None:
                    continue
                count += 48.20 <= lat <= 48.60 and 9.60 <= lon <= 10.35
            return count

        for road in ("A8", "A7"):
            try:
                rw_data, w_data = await asyncio.gather(
                    _get_json(
                        client,
                        f"https://verkehr.autobahn.de/o/autobahn/{road}/services/roadworks",
                        timeout=8.0,
                    ),
                    _get_json(
                        client,
                        f"https://verkehr.autobahn.de/o/autobahn/{road}/services/warning",
                        timeout=8.0,
                    ),
                )
                if isinstance(rw_data, dict):
                    rw_count += in_region(rw_data.get("roadworks", []))
                if isinstance(w_data, dict):
                    warn_count += in_region(w_data.get("warning", []))
                if isinstance(rw_data, dict) or isinstance(w_data, dict):
                    ok_roads += 1
            except FETCH_ERRORS as exc:
                logger.warning("autobahn %s fetch failed: %s", road, type(exc).__name__)
        env.a7_a8_roadworks = rw_count
        env.a7_a8_warnings = warn_count
        statuses["autobahn"] = "ok" if ok_roads == 2 else "degraded" if ok_roads == 1 else "error"

    await asyncio.gather(
        load_weather(), load_lhp(), load_datenhub(), load_air_quality(), load_autobahn()
    )
    return env, statuses


async def harvest_live_bundle(now: datetime | None = None) -> HarvestBundle:
    """Fetch all verified Ulm & Neu-Ulm feeds in parallel with graceful partial degradation."""
    snapshot_ts = (now or datetime.now(UTC)).astimezone(UTC).replace(second=0, microsecond=0)
    async with httpx.AsyncClient(
        headers={"User-Agent": USER_AGENT, "Accept": "application/json"}, follow_redirects=True
    ) as client:
        (parking, p_status), (transit, t_status), (env, env_statuses) = await asyncio.gather(
            _fetch_parking(client, snapshot_ts),
            _fetch_transit(client, snapshot_ts),
            _fetch_environment(client, snapshot_ts),
        )
    return HarvestBundle(
        snapshot_ts_utc=snapshot_ts,
        parking=parking,
        transit=transit,
        environment=env,
        feed_status={"parking": p_status, "transit": t_status, **env_statuses},
    )
