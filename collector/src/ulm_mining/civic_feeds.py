"""Zero-key live civic & IoT feeds (BfS ODL gamma, Energy-Charts, OpenSenseMap, Datenhub KLUGA)."""

from __future__ import annotations

import asyncio
import statistics
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
import pyarrow as pa
from pydantic import BaseModel, Field

from ulm_mining.storage import USER_AGENT, _append_dedup_parquet, _iso, safe_float, write_snapshot

BFS_ODL_URL = (
    "https://www.imis.bfs.de/ogc/opendata/ows?service=WFS&version=1.1.0&request=GetFeature"
    "&typeName=opendata:odlinfo_odl_1h_latest&outputFormat=application/json"
    "&CQL_FILTER=BBOX(geom,48.2,9.7,48.6,10.3)"
)
ENERGY_PRICE_URL = "https://api.energy-charts.info/price?bzn=DE-LU"
ENERGY_POWER_URL = "https://api.energy-charts.info/public_power?country=de"
OPENSENSEMAP_URL = "https://api.opensensemap.org/boxes?bbox=9.88,48.33,10.10,48.46&format=json"
CKAN_SEARCH = "https://datenhub.ulm.de/ckan/api/3/action/datastore_search"
DATENHUB_RESOURCES = {
    "kluga_temp": ("ee9ccb51-ca2f-4c89-a15b-9874fd94f00d", "timestamp desc"),
    "kluga_weather": ("ddf91cec-e88e-4e7d-899d-c5f987076f25", "_id desc"),
    "kluga_ice": ("d4bd89cb-b94b-41ad-9c2d-8418724c3340", "timestamp desc"),
    "lorapark_co2": ("6e0b5e84-6e94-4128-a846-74a9925352d2", "_id desc"),
}
CIVIC_SCHEMA = pa.schema(
    [
        ("snapshot_ts_utc", pa.timestamp("us", tz="UTC")),
        ("odl_mean_usv_h", pa.float32()),
        ("odl_max_usv_h", pa.float32()),
        ("odl_station_count", pa.int16()),
        ("spot_price_eur_mwh", pa.float32()),
        ("renewable_share_pct", pa.float32()),
        ("solar_gw", pa.float32()),
        ("wind_gw", pa.float32()),
        ("opensensemap_count", pa.int16()),
        ("kluga_temp_c", pa.float32()),
        ("kluga_solar_wm2", pa.float32()),
        ("lorapark_co2_ppm", pa.int32()),
    ]
)


class RadiationStation(BaseModel):
    id: str
    name: str
    lat: float
    lon: float
    value_usv_h: float
    timestamp: str | None = None


class EnergySnapshot(BaseModel):
    spot_price_eur_mwh: float | None = None
    spot_price_ct_kwh: float | None = None
    renewable_share_pct: float | None = None
    solar_gw: float | None = None
    wind_gw: float | None = None
    load_gw: float | None = None
    price_series_24h: list[dict[str, Any]] = Field(default_factory=list)


class SenseBoxNode(BaseModel):
    id: str
    name: str
    lat: float
    lon: float
    temp_c: float | None = None
    humidity_pct: float | None = None
    pm25: float | None = None
    pm10: float | None = None
    updated_at: str | None = None


class IotReading(BaseModel):
    id: str
    label: str
    category: str
    lat: float
    lon: float
    value: float | None = None
    unit: str
    secondary: str | None = None
    timestamp: str | None = None


class CivicSensorsSnapshot(BaseModel):
    updated_at_iso: str
    radiation: list[RadiationStation] = Field(default_factory=list)
    energy: EnergySnapshot = Field(default_factory=EnergySnapshot)
    sense_boxes: list[SenseBoxNode] = Field(default_factory=list)
    iot_nodes: list[IotReading] = Field(default_factory=list)


def parse_bfs_odl(payload: dict[str, Any]) -> list[RadiationStation]:
    stations: list[RadiationStation] = []
    for feat in payload.get("features") or []:
        if not isinstance(feat, dict):
            continue
        coords = (feat.get("geometry") or {}).get("coordinates") or []
        props = feat.get("properties") or {}
        val = safe_float(props.get("value"))
        if not isinstance(coords, list) or len(coords) < 2 or val is None or val <= 0 or val > 10:
            continue
        lon, lat = safe_float(coords[0]), safe_float(coords[1])
        if lat is None or lon is None:
            continue
        name = str(props.get("name") or props.get("id") or "ODL-Sonde")
        stations.append(
            RadiationStation(
                id=str(props.get("id") or name),
                name=name,
                lat=round(lat, 5),
                lon=round(lon, 5),
                value_usv_h=round(val, 4),
                timestamp=props.get("end_measure") or props.get("start_measure"),
            )
        )
    stations.sort(key=lambda s: s.name)
    return stations


def parse_energy_charts(
    price_payload: dict[str, Any] | None, power_payload: dict[str, Any] | None
) -> EnergySnapshot:
    snap = EnergySnapshot()
    if price_payload:
        valid = [
            (int(t), pf)
            for t, p in zip(
                price_payload.get("unix_seconds") or [],
                price_payload.get("price") or [],
                strict=False,
            )
            if isinstance(t, (int, float))
            and not isinstance(t, bool)
            and (pf := safe_float(p)) is not None
        ]
        if valid:
            now_ts = int(datetime.now(UTC).timestamp())
            past_or_now = [pt for pt in valid if pt[0] <= now_ts + 900]
            current = past_or_now[-1] if past_or_now else valid[-1]
            snap.spot_price_eur_mwh = round(current[1], 2)
            snap.spot_price_ct_kwh = round(current[1] / 10.0, 2)
            step = max(1, len(valid) // 24)
            snap.price_series_24h = [
                {"ts": _iso(datetime.fromtimestamp(t, tz=UTC)), "eurMwh": round(p, 2)}
                for t, p in valid[::step][-24:]
            ]
    if power_payload:
        types = {
            str(item.get("name") or ""): item.get("data") or []
            for item in (power_payload.get("production_types") or [])
            if isinstance(item, dict)
        }

        def latest_vals(key: str) -> list[float]:
            return [pf for v in (types.get(key) or []) if (pf := safe_float(v)) is not None]

        def latest_gw(key: str) -> float | None:
            vals = latest_vals(key)
            return round(vals[-1] / 1000.0, 2) if vals else None

        def latest_pct(key: str) -> float | None:
            vals = latest_vals(key)
            return round(vals[-1], 1) if vals else None

        snap.renewable_share_pct = latest_pct("Renewable share of load")
        snap.solar_gw = latest_gw("Solar")
        onshore, offshore = latest_gw("Wind onshore"), latest_gw("Wind offshore")
        if onshore is not None or offshore is not None:
            snap.wind_gw = round((onshore or 0.0) + (offshore or 0.0), 2)
        snap.load_gw = latest_gw("Load")
    return snap


def parse_opensensemap(payload: Any) -> list[SenseBoxNode]:
    if not isinstance(payload, list):
        return []
    nodes: list[SenseBoxNode] = []
    for box in payload:
        if not isinstance(box, dict):
            continue
        loc = (box.get("currentLocation") or {}).get("coordinates") or []
        if not isinstance(loc, list) or len(loc) < 2:
            continue
        lon, lat = safe_float(loc[0]), safe_float(loc[1])
        if lat is None or lon is None:
            continue
        temp_c = humidity = pm25 = pm10 = None
        updated_at: str | None = None
        for sensor in box.get("sensors") or []:
            if not isinstance(sensor, dict):
                continue
            meas = sensor.get("lastMeasurement") or {}
            if not isinstance(meas, dict):
                continue
            val = safe_float(meas.get("value"))
            if val is None:
                continue
            title = str(sensor.get("title") or "").lower()
            ts = meas.get("createdAt")
            if ts and (updated_at is None or str(ts) > updated_at):
                updated_at = str(ts)
            if "temp" in title and -35 <= val <= 55:
                temp_c = round(val, 1)
            elif ("feuchte" in title or "humid" in title) and 0 <= val <= 100:
                humidity = round(val, 1)
            elif "pm2.5" in title or "pm25" in title:
                pm25 = round(val, 1)
            elif "pm10" in title:
                pm10 = round(val, 1)
        if any(v is not None for v in (temp_c, humidity, pm25, pm10)):
            nodes.append(
                SenseBoxNode(
                    id=str(box.get("_id") or box.get("name")),
                    name=str(box.get("name") or "SenseBox"),
                    lat=round(lat, 5),
                    lon=round(lon, 5),
                    temp_c=temp_c,
                    humidity_pct=humidity,
                    pm25=pm25,
                    pm10=pm10,
                    updated_at=updated_at,
                )
            )
    return nodes


def parse_datenhub_iot(records_by_key: dict[str, dict[str, Any] | None]) -> list[IotReading]:
    nodes: list[IotReading] = []
    if temp_rec := records_by_key.get("kluga_temp"):
        temp, hum = safe_float(temp_rec.get("temperature")), safe_float(temp_rec.get("humidity"))
        if temp is not None:
            nodes.append(
                IotReading(
                    id="kluga-parkbank",
                    label=f"KLUGA {temp_rec.get('id', 'Stadtsensor')}",
                    category="climate",
                    lat=48.3986,
                    lon=9.9912,
                    value=round(temp, 1),
                    unit="°C",
                    secondary=f"{round(hum)}% rF" if hum is not None else None,
                    timestamp=str(temp_rec.get("timestamp") or ""),
                )
            )
    if wx_rec := records_by_key.get("kluga_weather"):
        solar, hum = (
            safe_float(wx_rec.get("solarradiation")),
            safe_float(wx_rec.get("outsidehumidity")),
        )
        if solar is not None:
            nodes.append(
                IotReading(
                    id="kluga-weather",
                    label="KLUGA Wetterstation",
                    category="climate",
                    lat=48.4018,
                    lon=9.9845,
                    value=round(solar, 0),
                    unit="W/m²",
                    secondary=f"{round(hum)}% rF" if hum is not None else None,
                    timestamp=str(wx_rec.get("date") or ""),
                )
            )
    if ice_rec := records_by_key.get("kluga_ice"):
        road_t = next(
            (
                val
                for key in ("surface_temperature.value", "head_temperature.value", "temperature")
                if (val := safe_float(ice_rec.get(key))) is not None
            ),
            None,
        )
        nodes.append(
            IotReading(
                id="kluga-glatteis",
                label="Glatteis-Sensor Ulm",
                category="road",
                lat=48.4085,
                lon=9.9792,
                value=round(road_t, 1) if road_t is not None else None,
                unit="°C",
                secondary="Fahrbahn-Status",
                timestamp=str(ice_rec.get("timestamp") or ""),
            )
        )
    if co2_rec := records_by_key.get("lorapark_co2"):
        ppm = safe_float(co2_rec.get("co2_ppm"))
        if ppm is not None and 250 <= ppm <= 5000:
            nodes.append(
                IotReading(
                    id="lorapark-co2",
                    label="LoRaPark Weinhof CO₂",
                    category="air",
                    lat=48.3973,
                    lon=9.9903,
                    value=round(ppm),
                    unit="ppm",
                    secondary="Showroom Weinhof 7",
                    timestamp=str(co2_rec.get("timestamp") or ""),
                )
            )
    return nodes


async def fetch_civic_sensors(now: datetime | None = None) -> CivicSensorsSnapshot:
    ts = now or datetime.now(UTC)

    async def get_json(client: httpx.AsyncClient, url: str) -> Any:
        try:
            res = await client.get(url, timeout=10.0)
            res.raise_for_status()
            return res.json()
        except Exception:  # noqa: BLE001 - each feed degrades independently
            return None

    async with httpx.AsyncClient(
        headers={"User-Agent": USER_AGENT}, follow_redirects=True
    ) as client:
        odl_raw, price_raw, power_raw, osm_raw, *ckan_raw = await asyncio.gather(
            get_json(client, BFS_ODL_URL),
            get_json(client, ENERGY_PRICE_URL),
            get_json(client, ENERGY_POWER_URL),
            get_json(client, OPENSENSEMAP_URL),
            *[
                get_json(client, f"{CKAN_SEARCH}?resource_id={rid}&limit=1&sort={sort}")
                for rid, sort in DATENHUB_RESOURCES.values()
            ],
        )
    ckan_latest: dict[str, dict[str, Any] | None] = {}
    for key, raw in zip(DATENHUB_RESOURCES.keys(), ckan_raw, strict=False):
        recs = (
            ((raw or {}).get("result") or {}).get("records") or [] if isinstance(raw, dict) else []
        )
        ckan_latest[key] = recs[0] if recs and isinstance(recs[0], dict) else None
    return CivicSensorsSnapshot(
        updated_at_iso=_iso(ts),
        radiation=parse_bfs_odl(odl_raw) if isinstance(odl_raw, dict) else [],
        energy=parse_energy_charts(
            price_raw if isinstance(price_raw, dict) else None,
            power_raw if isinstance(power_raw, dict) else None,
        ),
        sense_boxes=parse_opensensemap(osm_raw),
        iot_nodes=parse_datenhub_iot(ckan_latest),
    )


async def write_civic_sensors(data_dir: Path, now: datetime) -> int:
    snap = await fetch_civic_sensors(now)
    data_dir.mkdir(parents=True, exist_ok=True)
    write_snapshot(data_dir / "civic-sensors.json", snap.model_dump(mode="json"))
    month_dir = data_dir / now.astimezone(UTC).strftime("%Y-%m")
    odl_vals = [s.value_usv_h for s in snap.radiation]
    kluga_temp = next((n.value for n in snap.iot_nodes if n.id == "kluga-parkbank"), None)
    kluga_solar = next((n.value for n in snap.iot_nodes if n.id == "kluga-weather"), None)
    co2_ppm = next(
        (int(n.value) for n in snap.iot_nodes if n.id == "lorapark-co2" and n.value is not None),
        None,
    )
    row = {
        "snapshot_ts_utc": now.astimezone(UTC).replace(second=0, microsecond=0),
        "odl_mean_usv_h": round(statistics.fmean(odl_vals), 4) if odl_vals else None,
        "odl_max_usv_h": max(odl_vals) if odl_vals else None,
        "odl_station_count": len(odl_vals),
        "spot_price_eur_mwh": snap.energy.spot_price_eur_mwh,
        "renewable_share_pct": snap.energy.renewable_share_pct,
        "solar_gw": snap.energy.solar_gw,
        "wind_gw": snap.energy.wind_gw,
        "opensensemap_count": len(snap.sense_boxes),
        "kluga_temp_c": kluga_temp,
        "kluga_solar_wm2": kluga_solar,
        "lorapark_co2_ppm": co2_ppm,
    }
    _append_dedup_parquet(month_dir / "civic.parquet", [row], CIVIC_SCHEMA, ("snapshot_ts_utc",))
    return len(snap.radiation) + len(snap.sense_boxes) + len(snap.iot_nodes)
