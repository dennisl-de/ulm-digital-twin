"""Public Eco-Counter daily cycling totals for Ulm & Neu-Ulm."""

from __future__ import annotations

import asyncio
import json
import re
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Literal

import httpx
from pydantic import AwareDatetime, BaseModel, Field, NonNegativeInt

from ulm_mining.storage import BERLIN, detail_client, safe_float, write_snapshot

ULM_ID = "100057246"
NEU_SITE_ID = 300071164  # Kasernstraße, published Neu-Ulm Eco-Counter site.
NEU_SOURCE = "https://stadt-neu-ulm.eco-counter.com/"
NEU_PARAMS = {"siteId": NEU_SITE_ID, "granularity": "P1D", "flowmode": 2}
MOBIDATA_URL = "https://mobidata-bw.de/daten/eco-counter/v2/fahrradzaehler_tageswerten.json"
FLIGHT = re.compile(r"self\.__next_f\.push\((\[1,.*?\])\)</script>", re.DOTALL)


class DayCount(BaseModel):
    date: date
    count: NonNegativeInt


class BikeCounter(BaseModel):
    id: str
    name: str
    city: Literal["ulm", "neu-ulm"]
    lat: float | None = Field(default=None, ge=-90, le=90)
    lon: float | None = Field(default=None, ge=-180, le=180)
    status: Literal["ok", "unavailable"] = "unavailable"
    todayCount: NonNegativeInt | None = None
    yesterdayCount: NonNegativeInt | None = None
    last7Days: list[DayCount] = Field(default_factory=list)
    sourceUrl: str
    note: str | None = None


class BikeSnapshot(BaseModel):
    updatedAt: AwareDatetime
    counters: list[BikeCounter]


class SiteLocation(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class PublicSite(BaseModel):
    id: int
    location: SiteLocation


class TrafficCount(BaseModel):
    counts: NonNegativeInt | None


class TrafficDay(BaseModel):
    timestamp: AwareDatetime
    traffic: TrafficCount


class GraphSeries(BaseModel):
    data: list[TrafficDay]


class PublicGraph(BaseModel):
    granularity: Literal["P1D"]
    travelMode: Literal["bike"]
    tenant: Literal["stadt-neu-ulm"]
    site: PublicSite
    graphData: list[GraphSeries] = Field(min_length=1, max_length=1)


def parse_neu_graph(html: str) -> PublicGraph:
    for match in FLIGHT.finditer(html):
        try:
            payload = json.loads(match[1])
        except json.JSONDecodeError:
            continue
        if not isinstance(payload, list) or len(payload) < 2 or not isinstance(payload[1], str):
            continue
        for line in payload[1].splitlines():
            if '"graphData":' not in line or '"travelMode":"bike"' not in line:
                continue
            try:
                row = json.loads(line.split(":", 1)[1])
            except (IndexError, json.JSONDecodeError):
                continue
            if isinstance(row, list) and len(row) == 4 and isinstance(row[3], dict):
                props = row[3]
                if (
                    props.get("granularity") == "P1D"
                    and props.get("travelMode") == "bike"
                    and props.get("tenant") == "stadt-neu-ulm"
                ):
                    graph = PublicGraph.model_validate(props)
                    if graph.site.id == NEU_SITE_ID:
                        return graph
    raise ValueError("No bike-only daily graph for the Kasernstraße site")


def with_day_counts(counter: BikeCounter, readings: list[DayCount], today: date) -> BikeCounter:
    by_day = {row.date: row.count for row in readings}
    yesterday = today - timedelta(days=1)
    history = [
        DayCount(date=d, count=by_day[d])
        for d in sorted(by_day)
        if today - timedelta(days=7) <= d <= yesterday
    ]
    today_count = by_day.get(today)
    if today_count is None and not history:
        return counter
    return BikeCounter.model_validate(
        {
            **counter.model_dump(),
            "status": "ok",
            "todayCount": today_count,
            "yesterdayCount": by_day.get(yesterday),
            "last7Days": history,
            "note": "Für heute liegt noch kein Tageswert vor." if today_count is None else None,
        }
    )


def parse_mobidata_ulm_counter(payload: object, today: date) -> BikeCounter:
    counter = BikeCounter(
        id=ULM_ID,
        name="Blautal Lupferbrücke",
        city="ulm",
        lat=48.4008931,
        lon=9.9576309,
        sourceUrl="https://mobidata-bw.de/dataset/eco-counter-fahrradzahler",
        note="MobiData BW Eco-Counter liefert derzeit keine Tageswerte.",
    )
    if not isinstance(payload, list):
        return counter
    site = next(
        (
            item
            for item in payload
            if isinstance(item, dict)
            and (
                str(item.get("counter_site_id", "")) == ULM_ID
                or item.get("domain_name") == "Stadt Ulm"
            )
        ),
        None,
    )
    if not site:
        return counter
    lat, lon = safe_float(site.get("latitude")), safe_float(site.get("longitude"))
    if lat is not None and -90.0 <= lat <= 90.0:
        counter.lat = lat
    if lon is not None and -180.0 <= lon <= 180.0:
        counter.lon = lon
    readings: list[DayCount] = []
    for ch in site.get("channels") or []:
        if not isinstance(ch, dict) or ch.get("direction") != "ALL":
            continue
        raw_ts, raw_cnt = ch.get("iso_timestamp"), ch.get("counts")
        if (
            not isinstance(raw_ts, str)
            or not isinstance(raw_cnt, int)
            or isinstance(raw_cnt, bool)
            or raw_cnt < 0
        ):
            continue
        try:
            day = datetime.fromisoformat(raw_ts).date()
        except ValueError:
            continue
        readings.append(DayCount(date=day, count=raw_cnt))
    return with_day_counts(counter, readings, today)


async def load_ulm(client: httpx.AsyncClient, today: date) -> BikeCounter:
    try:
        response = await client.get(MOBIDATA_URL, timeout=15.0)
        response.raise_for_status()
        return parse_mobidata_ulm_counter(response.json(), today)
    except (httpx.HTTPError, ValueError):
        return parse_mobidata_ulm_counter([], today)


async def load_neu_ulm(client: httpx.AsyncClient, today: date) -> BikeCounter:
    counter = BikeCounter(
        id="32743",
        name="Kasernstraße",
        city="neu-ulm",
        sourceUrl=NEU_SOURCE,
        lat=48.3958885,
        lon=10.0033459,
        note="Die öffentliche Tagesreihe der Kasernstraße ist nicht verfügbar.",
    )
    try:
        response = await client.get(NEU_SOURCE, params=NEU_PARAMS)
        response.raise_for_status()
        graph = parse_neu_graph(response.text)
        counter.lat, counter.lon = graph.site.location.lat, graph.site.location.lon
        return with_day_counts(
            counter,
            [
                DayCount(date=row.timestamp.astimezone(BERLIN).date(), count=row.traffic.counts)
                for row in graph.graphData[0].data
                if row.traffic.counts is not None
            ],
            today,
        )
    except (httpx.HTTPError, ValueError):
        return counter


async def write_bike_counters(data_dir: Path, now: datetime) -> int:
    today = now.astimezone(BERLIN).date()
    async with detail_client() as client:
        counters = await asyncio.gather(load_ulm(client, today), load_neu_ulm(client, today))
    snapshot = BikeSnapshot(updatedAt=now, counters=list(counters))
    write_snapshot(data_dir / "bike-counters.json", snapshot.model_dump(mode="json"))
    return sum(row.status == "ok" for row in counters)
