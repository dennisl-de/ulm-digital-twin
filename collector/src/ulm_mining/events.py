"""Extract event facts from approved venue pages with public JSON-LD."""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os
import re
import xml.etree.ElementTree as ET
from collections.abc import Iterator
from datetime import date, datetime, time, timedelta
from html.parser import HTMLParser
from pathlib import Path
from typing import Literal
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser
from zoneinfo import ZoneInfo

import httpx
import pyarrow as pa
from pydantic import AwareDatetime, BaseModel, ValidationError, model_validator

from ulm_mining.regional_snapshot import detail_client
from ulm_mining.stage2_storage import archive_rows, write_snapshot

logger = logging.getLogger(__name__)
USER_AGENT = "UlmDigitalTwin"
BERLIN = ZoneInfo("Europe/Berlin")
CONTACT = re.compile(r"[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+\d|\(0\d|\b0\d)[\d ()/.-]{7,}", re.IGNORECASE)


class Venue(BaseModel):
    venue_id: str
    venue_name: str
    city: Literal["ulm", "neu-ulm"]
    expected_impact: Literal["low", "medium", "high"]
    url: str


VENUES = (
    Venue(venue_id="arena", venue_name="ratiopharm arena", city="neu-ulm",
          expected_impact="high", url="https://www.ratiopharmarena.de/veranstaltungen/"),
    Venue(venue_id="messe", venue_name="Messe Ulm / CCU", city="ulm",
          expected_impact="high", url="https://www.ulm-messe.de/veranstaltungen/"),
    Venue(venue_id="muensterplatz", venue_name="Münsterplatz", city="ulm",
          expected_impact="medium", url="https://www.ulm.de/veranstaltungen"),
    Venue(venue_id="glacis", venue_name="Glacis-Galerie", city="neu-ulm",
          expected_impact="low", url="https://www.glacis-galerie.de/events/"),
)


class EventFact(BaseModel):
    id: str
    title: str
    start_iso: AwareDatetime
    end_iso: AwareDatetime | None
    venue_id: str
    venue_name: str
    city: Literal["ulm", "neu-ulm"]
    expected_impact: Literal["low", "medium", "high"]
    source_url: str

    @model_validator(mode="after")
    def check_end(self) -> EventFact:
        if self.end_iso is not None and self.end_iso < self.start_iso:
            raise ValueError("Event ends before it starts")
        return self


class JsonLdParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.documents: list[str] = []
        self._script: list[str] | None = None

    def handle_starttag(self, tag, attrs) -> None:
        if tag == "script" and dict(attrs).get("type") == "application/ld+json":
            self._script = []

    def handle_data(self, data: str) -> None:
        if self._script is not None:
            self._script.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "script" and self._script is not None:
            self.documents.append("".join(self._script))
            self._script = None


def _events(value: object) -> Iterator[dict]:
    if isinstance(value, list):
        for item in value:
            yield from _events(item)
    elif isinstance(value, dict):
        kind = value.get("@type", [])
        kind = kind if isinstance(kind, list) else [kind]
        if any(isinstance(item, str) and item.rsplit("/", 1)[-1].endswith("Event") for item in kind):
            yield value
        for key in ("@graph", "itemListElement", "item"):
            if key in value:
                yield from _events(value[key])


def _timestamp(value: object) -> datetime | None:
    if not isinstance(value, str) or "T" not in value:
        return None  # Date-only events have no verified travel-impact window.
    parsed = datetime.fromisoformat(value)
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=BERLIN)


def parse_events(html: str, venue: Venue) -> list[EventFact]:
    parser = JsonLdParser()
    parser.feed(html)
    result = {}
    for document in parser.documents:
        try:
            rows = json.loads(document)
        except ValueError:
            continue
        for item in _events(rows):
            title = item.get("name")
            if not isinstance(title, str) or not title.strip() or CONTACT.search(title):
                continue
            status = str(item.get("eventStatus", "")).rsplit("/", 1)[-1]
            if status in {"EventCancelled", "EventPostponed", "EventMovedOnline"}:
                continue
            location = item.get("location")
            if not isinstance(location, dict) or not isinstance(location.get("name"), str):
                continue
            known_names = {
                "arena": ("ratiopharm arena",),
                "messe": ("messe ulm", "ulm-messe", "congress centrum ulm", "ccu"),
                "muensterplatz": ("münsterplatz", "muensterplatz"),
                "glacis": ("glacis-galerie", "glacis galerie"),
            }
            if not any(name in location["name"].casefold() for name in known_names[venue.venue_id]):
                continue
            try:
                start, end = _timestamp(item.get("startDate")), _timestamp(item.get("endDate"))
                if start is None:
                    continue
                link = item.get("url")
                source = urlsplit(urljoin(venue.url, link)) if isinstance(link, str) else None
                if (source is None or source.scheme != "https"
                        or source.netloc != urlsplit(venue.url).netloc):
                    source = urlsplit(venue.url)
                source_url = source._replace(query="", fragment="").geturl()
                title = " ".join(title.split())[:180]
                key = f"{venue.venue_id}:{title}:{start.astimezone(BERLIN).isoformat()}"
                event = EventFact(id=hashlib.sha256(key.encode()).hexdigest()[:20], title=title,
                                  start_iso=start, end_iso=end, source_url=source_url,
                                  **venue.model_dump(exclude={"url"}))
                result[event.id] = event
            except (ValueError, ValidationError):
                continue
    return list(result.values())


async def _load_venue(client: httpx.AsyncClient, venue: Venue) -> list[EventFact] | None:
    target = urlsplit(venue.url)
    if target.scheme != "https" or not target.netloc or target.username or target.password:
        return None
    try:
        # The robots file itself is the prerequisite to requesting the event page.
        robot = await client.get(urljoin(venue.url, "/robots.txt"), timeout=8, follow_redirects=False)
        if robot.status_code != 404:
            robot.raise_for_status()
        robots = RobotFileParser()
        robots.parse(robot.text.splitlines() if robot.status_code == 200 else [])
        if not robots.can_fetch(USER_AGENT, venue.url):
            logger.warning("Events %s disallowed by robots.txt", venue.venue_id)
            return None
        delay = robots.crawl_delay(USER_AGENT)
        if delay:
            if delay > 15:
                return None
            await asyncio.sleep(delay)
        page = await client.get(venue.url, headers={"User-Agent": USER_AGENT},
                                timeout=10, follow_redirects=False)
        page.raise_for_status()
        if "text/html" not in page.headers.get("content-type", ""):
            return None
        return parse_events(page.text, venue)
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("Events %s unavailable: %s", venue.venue_id, type(exc).__name__)
        return None


SCHEMA = pa.schema([("event_date", pa.date32()), ("id", pa.string()), ("title", pa.string()),
    ("start_iso", pa.timestamp("us", tz="UTC")), ("end_iso", pa.timestamp("us", tz="UTC")),
    ("venue_id", pa.string()), ("venue_name", pa.string()), ("city", pa.string()),
    ("expected_impact", pa.string()), ("source_url", pa.string())])


async def collect_events(client: httpx.AsyncClient, data_dir: Path, now: datetime) -> bool:
    venues = [venue.model_copy(update={"url": os.getenv(f"EVENT_{venue.venue_id.upper()}_URL")
                                                        or venue.url}) for venue in VENUES]
    parts = await asyncio.gather(*(_load_venue(client, venue) for venue in venues))
    events = sorted((row for part in parts if part for row in part), key=lambda row: row.start_iso)
    if all(part is None for part in parts):
        return False

    current = [event for event in events
               if (event.end_iso or event.start_iso) >= now - timedelta(hours=1)
               and event.start_iso <= now + timedelta(days=30)]
    for period in {event.start_iso.astimezone(BERLIN).strftime("%Y-%m") for event in current}:
        rows = [dict(event.model_dump(), event_date=event.start_iso.astimezone(BERLIN).date())
                for event in current if event.start_iso.astimezone(BERLIN).strftime("%Y-%m") == period]
        archive_rows(data_dir, "events", datetime.strptime(period, "%Y-%m"), rows,
                     SCHEMA, ("event_date", "id"))
    write_snapshot(data_dir / "venue-events.json", {"generatedAtIso": now.isoformat(),
                   "events": [event.model_dump(mode="json") for event in current],
                   "sources": {venue.venue_id: part is not None
                               for venue, part in zip(venues, parts, strict=True)}})
    return True


RSS_URL = (
    "https://veranstaltungen.ulm.de/leoonline/portals/ulm/veranstaltungen/"
    "templates/rss_events.groovy?data_source=evt_rssfeed_ulm_events"
)
RSS_EVENT_URL = re.compile(
    r"https://veranstaltungen\.ulm\.de/leoonline/portals/ulm/veranstaltungen/id/\d+/"
)
BARE_AMPERSAND = re.compile(r"&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)")
MAJOR_VENUES = re.compile(
    r"ratiopharm arena|arena neu-ulm|\bccu\b|congress centrum|messe ulm|donauhalle|"
    r"münsterplatz|glacis-galerie|glacis|donaustadion|eissportanlage|wiley",
    re.IGNORECASE,
)
PERSON_ATTRIBUTION = re.compile(
    r"\b(?:mit|von|bei|leitung|referent(?:in)?|moderation|kontakt)\s*[:–-]?\s+"
    r"(?:[A-ZÄÖÜ][a-zäöüß-]+\s+){1,2}[A-ZÄÖÜ][a-zäöüß-]+\b"
    r"|\b(?:Herr|Frau|Dr\.|Prof\.)\s+[A-ZÄÖÜ]",
)

PERSON_NAME = re.compile(
    r"(?:[A-ZÄÖÜ][a-zäöüß-]{1,}(?:[ -][A-ZÄÖÜ][a-zäöüß-]{1,}){1,2})"
)


class CityEvent(BaseModel):
    id: str
    title: str
    startDate: AwareDatetime | date | None
    venue: str
    sourceUrl: str
    isMajorTrafficEvent: bool
    trafficHint: str | None


class EventSnapshot(BaseModel):
    updatedAt: AwareDatetime
    events: list[CityEvent]


def _event_start(appointment: ET.Element) -> datetime | date | None:
    try:
        day = date(
            int(appointment.findtext("jahr", "")),
            int(appointment.findtext("monat", "")),
            int(appointment.findtext("tag", "")),
        )
    except ValueError:
        return None
    clock = appointment.findtext("uhrzeit", "").strip()
    try:
        return datetime.combine(day, time.fromisoformat(clock), BERLIN) if clock else day
    except ValueError:
        return day


def parse_city_events(xml: str, now: datetime) -> list[CityEvent]:
    # The calendar emits literal ampersands in XML text such as category names.
    root = ET.fromstring(BARE_AMPERSAND.sub("&amp;", xml.lstrip("\ufeff \t\r\n")))
    channel = root.find("channel")
    if root.tag != "rss" or channel is None:
        raise ValueError("Expected an RSS channel")
    events: dict[str, CityEvent] = {}
    local_today = now.astimezone(BERLIN).date()
    for item in channel.findall("item"):
        link = item.findtext("link", "").strip()
        title = " ".join(item.findtext("title", "").split())
        venue = " ".join(item.findtext("description/staette/bezeichnung", "").split())
        if not RSS_EVENT_URL.fullmatch(link) or not title or len(title) > 180 or len(venue) > 100:
            continue
        organizer = " ".join(item.findtext("description/veranstalter/bezeichnung", "").split())
        public_fields = f"{title} {venue}"
        if (CONTACT.search(public_fields) or PERSON_ATTRIBUTION.search(public_fields)
                or PERSON_NAME.fullmatch(organizer) and organizer.casefold() in public_fields.casefold()):
            continue
        major = MAJOR_VENUES.search(f"{title} {venue}")
        for appointment in item.findall("description/termin") or [ET.Element("termin")]:
            start = _event_start(appointment)
            if (isinstance(start, datetime) and start < now
                    or type(start) is date and start < local_today):
                continue
            event_id = hashlib.sha256(f"{title}\n{start}\n{link}".encode()).hexdigest()[:20]
            hint_location = venue or (major[0] if major else "")
            events[event_id] = CityEvent(
                id=event_id, title=title, startDate=start, venue=venue, sourceUrl=link,
                isMajorTrafficEvent=major is not None,
                trafficHint=f"Erhöhtes Verkehrs- und Parkaufkommen rund um {hint_location} erwartet."
                if major else None,
            )
    return sorted(events.values(), key=lambda event: (
        not event.isMajorTrafficEvent, event.startDate is None,
        event.startDate.isoformat() if event.startDate else "", event.id,
    ))[:40]


async def write_city_events(data_dir: Path, now: datetime) -> int:
    async with detail_client() as client:
        response = await client.get(RSS_URL)
        response.raise_for_status()
    snapshot = EventSnapshot(updatedAt=now, events=parse_city_events(response.text, now))
    write_snapshot(data_dir / "events.json", snapshot.model_dump(mode="json"))
    return len(snapshot.events)
