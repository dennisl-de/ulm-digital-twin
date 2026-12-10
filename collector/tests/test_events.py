import asyncio
import json

import httpx

from ulm_mining.events import VENUES, _load_venue, parse_events


def make_page(**fields):
    value = {"@type": "SportsEvent", "name": "Basketball Heimspiel",
             "location": {"name": "ratiopharm arena"},
             "startDate": "2027-01-02T18:00:00", "endDate": "2027-01-02T20:00:00",
             "description": "Never archive this text", "image": "https://example.test/a.jpg",
             "author": {"name": "Person"}, "organizer": {"email": "private@example.test"},
             "url": "/veranstaltungen/spiel?tracking=private@example.test", **fields}
    return f'<script type="application/ld+json">{json.dumps(value)}</script>'


def test_only_event_facts_and_clean_source_url_remain():
    result = parse_events(make_page(), VENUES[0])[0].model_dump(mode="json")
    assert set(result) == {"id", "title", "start_iso", "end_iso", "venue_id",
                           "venue_name", "city", "expected_impact", "source_url"}
    assert result["start_iso"] == "2027-01-02T18:00:00+01:00"
    assert result["source_url"].endswith("/veranstaltungen/spiel")
    assert "private" not in repr(result)


def test_skips_contact_details_cancelled_events_and_other_venues():
    for page in (
        make_page(name="Buchung erreichbar@beispiel.de"),
        make_page(eventStatus="https://schema.org/EventCancelled"),
        make_page(location={"name": "Privatwohnung"}),
    ):
        assert parse_events(page, VENUES[0]) == []


def test_disallowed_event_page_is_never_requested():
    requested = []

    def serve(request):
        requested.append(request.url.path)
        return httpx.Response(200, text="User-agent: *\nDisallow: /veranstaltungen/")

    async def fetch():
        async with httpx.AsyncClient(transport=httpx.MockTransport(serve)) as client:
            return await _load_venue(client, VENUES[0])

    assert asyncio.run(fetch()) is None
    assert requested == ["/robots.txt"]
