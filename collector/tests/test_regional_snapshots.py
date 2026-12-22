import asyncio
import json
from datetime import UTC, date, datetime

import httpx

from ulm_mining.bike_counters import NEU_SITE_ID, load_neu_ulm, load_ulm
from ulm_mining.ev_chargers import Location, aggregate_locations
from ulm_mining.events import parse_city_events
from ulm_mining.gauges_hnd import parse_gauges
from ulm_mining.sharing import parse_sharing

NOW = datetime(2026, 12, 11, 10, tzinfo=UTC)


def test_hnd_exact_names_and_table_columns():
    html = """<table>
    <tr><td><a href="/pegel/neu-ulm-q-456/abfluss">Neu-Ulm Q</a></td><td>Donau</td>
      <td>11.12. 11:00</td><td>---</td><td>+0</td><td>333</td></tr>
    <tr><td><a href="/pegel/neu-ulm-123">Neu-Ulm</a></td><td>Donau</td>
      <td>11.12.&nbsp;&nbsp;11:00</td><td>227</td><td>+21</td><td>227,5</td></tr>
    <tr><td><a href="/pegel/wiblingen-789">Wiblingen</a></td><td>Iller</td>
      <td>11.12. 11:00</td><td>---</td><td>+1</td><td>---</td></tr></table>"""
    neu, wiblingen = parse_gauges(html)
    assert (neu.name, neu.id, neu.waterLevelCm, neu.dischargeM3s) == ("Neu-Ulm", "123", 227, 227.5)
    assert neu.measuredAtText == "11.12. 11:00"
    assert wiblingen.waterLevelCm is None
    assert wiblingen.dischargeM3s is None


def test_chargers_aggregate_status_and_power_inside_bbox():
    inside = Location.model_validate(
        {
            "id": "inside",
            "coordinates": {"latitude": 48.33, "longitude": 10.1},
            "evses": [
                {"status": "AVAILABLE", "connectors": [{"max_electric_power": 11000}]},
                {"status": "CHARGING", "connectors": [{"max_electric_power": 22550}]},
                {"status": "RESERVED"},
                {"status": "INOPERATIVE"},
                {"status": "STATIC"},
            ],
        }
    )
    outside = Location.model_validate(
        {
            "id": "outside",
            "coordinates": {"latitude": 48.32999, "longitude": 10.1},
        }
    )
    summary = aggregate_locations([inside, outside], NOW)
    assert summary.totalLocations == 1
    assert (summary.availableEvses, summary.occupiedEvses, summary.totalEvses) == (1, 2, 5)
    site = summary.locations[0]
    assert (site.outOfOrderCount, site.unknownCount, site.maxPowerKw) == (1, 1, 22.6)


def test_sharing_does_not_double_count_docked_vehicles():
    system = {"id": "cars", "name": {"translation": [{"language": "de", "value": "Cars"}]}}
    point = {"lat": 48.4, "lon": 10, "system": system}
    station = {
        "id": "station",
        **point,
        "name": {"translation": []},
        "isRenting": True,
        "numVehiclesAvailable": 1,
        "numDocksAvailable": None,
    }
    car = {"id": "car", **point, "station": {"id": "station"}, "vehicleType": {"formFactor": "CAR"}}
    payload = {
        "data": {
            "stations": [station],
            "vehicles": [
                car,
                {**car, "id": "free", "station": None},
                {**car, "id": "outside", "lat": 49, "station": None},
            ],
        }
    }
    result = parse_sharing(payload, NOW)
    assert result.status == "ok"
    assert result.freeFloatingCount == 1
    assert result.totalAvailableVehicles == 2
    assert result.providers[0].vehicleType == "car"
    empty = parse_sharing({"data": {"stations": [], "vehicles": []}}, NOW)
    assert (empty.status, empty.providers, empty.stations) == ("empty", [], [])


def test_city_rss_projects_facts_and_ignores_contacts_and_old_events():
    base = "https://veranstaltungen.ulm.de/leoonline/portals/ulm/veranstaltungen/id"
    payload = f"""  <?xml version="1.0"?><rss><channel>
      <item><title>Winter & Markt</title><link>{base}/1/</link>
        <description><termin><jahr>2026</jahr><monat>12</monat><tag>12</tag>
        <uhrzeit>17:30</uhrzeit></termin><staette><bezeichnung>Münsterplatz</bezeichnung>
        </staette><kontakt>Privatname und kontakt@example.org</kontakt></description>
      </item>
      <item><title>Anmeldung privat@example.org</title><link>{base}/2/</link></item>
      <item><title>Gespräch mit Erika Musterfrau</title><link>{base}/3/</link></item>
      <item><title>Alt</title><link>{base}/4/</link><description>
        <termin><jahr>2026</jahr><monat>12</monat><tag>10</tag></termin></description></item>
      </channel></rss>"""
    (event,) = parse_city_events(payload, NOW)
    assert event.isMajorTrafficEvent
    assert (
        event.trafficHint == "Erhöhtes Verkehrs- und Parkaufkommen rund um Münsterplatz erwartet."
    )
    assert event.startDate is not None
    assert event.startDate.isoformat() == "2026-12-12T17:30:00+01:00"
    assert event.id == parse_city_events(payload, NOW)[0].id
    assert set(event.model_dump()) == {
        "id",
        "title",
        "venue",
        "startDate",
        "sourceUrl",
        "isMajorTrafficEvent",
        "trafficHint",
    }
    assert "example.org" not in event.model_dump_json()


def test_both_ulm_and_neu_ulm_bike_counters_parse():
    def serve(request: httpx.Request) -> httpx.Response:
        if request.url.host == "mobidata-bw.de":
            return httpx.Response(
                200,
                json=[
                    {
                        "domain_name": "Stadt Ulm",
                        "counter_site": "Blautal Lupferbrücke",
                        "counter_site_id": 100057246,
                        "latitude": 48.40089,
                        "longitude": 9.95763,
                        "channels": [
                            {
                                "iso_timestamp": "2026-12-09T00:00:00+01:00",
                                "direction": "ALL",
                                "counts": 512,
                            },
                            {
                                "iso_timestamp": "2026-12-10T00:00:00+01:00",
                                "direction": "ALL",
                                "counts": 640,
                            },
                        ],
                    }
                ],
            )
        assert request.url.params["flowmode"] == "2"
        graph = {
            "site": {"id": NEU_SITE_ID, "location": {"lat": 48.39, "lon": 10}},
            "tenant": "stadt-neu-ulm",
            "granularity": "P1D",
            "travelMode": "bike",
            "graphData": [
                {
                    "data": [
                        {"timestamp": "2026-12-10T00:00:00+01:00", "traffic": {"counts": 326}},
                        {"timestamp": "2026-12-09T00:00:00+01:00", "traffic": {"counts": 0}},
                    ]
                }
            ],
        }
        flight = "59:" + json.dumps(["$", "graph", None, graph], separators=(",", ":"))
        return httpx.Response(
            200, text=f"<script>self.__next_f.push({json.dumps([1, flight])})</script>"
        )

    async def harvest():
        async with httpx.AsyncClient(transport=httpx.MockTransport(serve)) as client:
            return await load_ulm(client, date(2026, 12, 11)), await load_neu_ulm(
                client, date(2026, 12, 11)
            )

    ulm, neu = asyncio.run(harvest())
    assert (ulm.status, ulm.yesterdayCount) == ("ok", 640)
    assert [row.count for row in ulm.last7Days] == [512, 640]
    assert (neu.status, neu.todayCount, neu.yesterdayCount) == ("ok", None, 326)
    assert [row.count for row in neu.last7Days] == [0, 326]
