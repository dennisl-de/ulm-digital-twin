"""Deutsche Bahn Timetables API (Free Plan) collector for Ulm Hbf & Neu-Ulm."""

from __future__ import annotations

import asyncio
import json
import os
import xml.etree.ElementTree as ET
from datetime import UTC, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
import pyarrow as pa
from pydantic import BaseModel, Field

from ulm_mining.storage import _append_dedup_parquet, _iso

BERLIN = ZoneInfo("Europe/Berlin")
DB_BASE = "https://apis.deutschebahn.com/db-api-marketplace/apis/timetables/v1"
STATIONS = (
    ("8000170", "Ulm Hbf"),
    ("8004365", "Neu-Ulm"),
)

RAIL_SCHEMA = pa.schema(
    [
        ("snapshot_ts_utc", pa.timestamp("us", tz="UTC")),
        ("eva", pa.string()),
        ("station_name", pa.string()),
        ("total_trains", pa.int16()),
        ("avg_delay_min", pa.float32()),
        ("max_delay_min", pa.int16()),
        ("cancelled_count", pa.int16()),
        ("punctual_pct", pa.int16()),
    ]
)


class RailDeparture(BaseModel):
    id: str
    station_eva: str
    station_name: str
    train_name: str
    category: str
    destination: str
    platform: str
    planned_iso: str
    actual_iso: str
    delay_min: int
    cancelled: bool = False


class RailSnapshot(BaseModel):
    updated_at_iso: str
    status: str  # "live" | "key_required" | "error"
    punctual_pct: int | None = None
    avg_delay_min: float | None = None
    cancelled_count: int = 0
    departures: list[RailDeparture] = Field(default_factory=list)


def _parse_db_time(raw: str | None) -> datetime | None:
    if not raw or len(raw) != 10 or not raw.isdigit():
        return None
    try:
        local = datetime.strptime(raw, "%y%m%d%H%M").replace(tzinfo=BERLIN)
        return local.astimezone(UTC)
    except ValueError:
        return None


def parse_db_station_xml(
    eva: str,
    station_name: str,
    plan_xml: str,
    changes_xml: str | None,
) -> list[RailDeparture]:
    changes_by_id: dict[str, ET.Element] = {}
    if changes_xml:
        try:
            root_c = ET.fromstring(changes_xml)
            for stop in root_c.findall("s"):
                sid = stop.attrib.get("id")
                if sid:
                    changes_by_id[sid] = stop
        except ET.ParseError:
            pass

    departures: list[RailDeparture] = []
    try:
        root_p = ET.fromstring(plan_xml)
    except ET.ParseError:
        return departures

    for stop in root_p.findall("s"):
        sid = stop.attrib.get("id") or ""
        tl = stop.find("tl")
        dp = stop.find("dp")
        if tl is None or dp is None:
            continue
        planned_dt = _parse_db_time(dp.attrib.get("pt"))
        if planned_dt is None:
            continue

        cat = tl.attrib.get("c") or "Zug"
        num = dp.attrib.get("l") or tl.attrib.get("n") or ""
        train_name = f"{cat} {num}".strip()
        path_raw = dp.attrib.get("ppth") or ""
        destination = path_raw.split("|")[-1] if path_raw else "Unbekannt"
        platform = dp.attrib.get("pp") or "–"

        actual_dt = planned_dt
        cancelled = False
        chg = changes_by_id.get(sid)
        if chg is not None:
            cdp = chg.find("dp")
            if cdp is not None:
                ct = _parse_db_time(cdp.attrib.get("ct"))
                if ct is not None:
                    actual_dt = ct
                if cdp.attrib.get("cp"):
                    platform = cdp.attrib["cp"]
                if cdp.attrib.get("cs") == "c":
                    cancelled = True

        delay_min = max(0, round((actual_dt - planned_dt).total_seconds() / 60))
        departures.append(
            RailDeparture(
                id=sid,
                station_eva=eva,
                station_name=station_name,
                train_name=train_name,
                category=cat,
                destination=destination,
                platform=platform,
                planned_iso=_iso(planned_dt),
                actual_iso=_iso(actual_dt),
                delay_min=delay_min,
                cancelled=cancelled,
            )
        )
    departures.sort(key=lambda d: d.actual_iso)
    return departures


async def write_rail_snapshot(data_dir: Path, now: datetime) -> int:
    client_id = os.environ.get("DB_CLIENT_ID", "").strip()
    api_key = os.environ.get("DB_API_KEY", "").strip()
    data_dir.mkdir(parents=True, exist_ok=True)
    out = data_dir / "rail.json"

    if not client_id or not api_key:
        stub = RailSnapshot(updated_at_iso=_iso(now), status="key_required")
        out.write_text(json.dumps(stub.model_dump(mode="json"), ensure_ascii=False, indent=2), encoding="utf-8")
        return 0

    local_now = now.astimezone(BERLIN)
    date_part = local_now.strftime("%y%m%d")
    hour_part = local_now.strftime("%H")
    headers = {
        "DB-Client-Id": client_id,
        "DB-Api-Key": api_key,
        "Accept": "application/xml",
    }

    async def _fetch_station(client: httpx.AsyncClient, eva: str, name: str) -> list[RailDeparture]:
        p_res, c_res = await asyncio.gather(
            client.get(f"{DB_BASE}/plan/{eva}/{date_part}/{hour_part}"),
            client.get(f"{DB_BASE}/fchg/{eva}"),
        )
        p_res.raise_for_status()
        c_text = c_res.text if c_res.status_code == 200 else None
        return parse_db_station_xml(eva, name, p_res.text, c_text)

    async with httpx.AsyncClient(headers=headers, timeout=12.0) as client:
        results = await asyncio.gather(
            *[_fetch_station(client, eva, name) for eva, name in STATIONS],
            return_exceptions=True,
        )

    all_deps: list[RailDeparture] = []
    rows = []
    ts = now.astimezone(UTC).replace(second=0, microsecond=0)
    for (eva, name), res in zip(STATIONS, results, strict=False):
        if isinstance(res, BaseException):
            continue
        all_deps.extend(res)
        if res:
            delays = [d.delay_min for d in res if not d.cancelled]
            cancelled = sum(1 for d in res if d.cancelled)
            punctual = sum(1 for d in res if not d.cancelled and d.delay_min < 6)
            rows.append(
                {
                    "snapshot_ts_utc": ts,
                    "eva": eva,
                    "station_name": name,
                    "total_trains": len(res),
                    "avg_delay_min": round(sum(delays) / len(delays), 2) if delays else 0.0,
                    "max_delay_min": max(delays) if delays else 0,
                    "cancelled_count": cancelled,
                    "punctual_pct": round(100 * punctual / len(res)),
                }
            )

    active = [d for d in all_deps if not d.cancelled]
    punctual_total = sum(1 for d in all_deps if not d.cancelled and d.delay_min < 6)
    snap = RailSnapshot(
        updated_at_iso=_iso(now),
        status="live" if all_deps else "error",
        punctual_pct=round(100 * punctual_total / len(all_deps)) if all_deps else None,
        avg_delay_min=round(sum(d.delay_min for d in active) / len(active), 1) if active else None,
        cancelled_count=sum(1 for d in all_deps if d.cancelled),
        departures=all_deps[:60],
    )
    out.write_text(json.dumps(snap.model_dump(mode="json"), ensure_ascii=False, indent=2), encoding="utf-8")

    if rows:
        month_dir = data_dir / ts.strftime("%Y-%m")
        _append_dedup_parquet(month_dir / "rail.parquet", rows, RAIL_SCHEMA, ("snapshot_ts_utc", "eva"))
    return len(all_deps)
