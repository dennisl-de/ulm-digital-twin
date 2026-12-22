"""City calendar RSS harvester for Ulm & Neu-Ulm (zero PII, zero descriptions)."""

from __future__ import annotations

import hashlib
import re
import xml.etree.ElementTree as ET
from datetime import date, datetime, time
from pathlib import Path

from pydantic import AwareDatetime, BaseModel

from ulm_mining.storage import (
    BERLIN,
    detail_client,
    parse_safe_xml,
    reject_unsafe_xml,
    write_snapshot,
)

MAX_EVENTS_BYTES = 5_000_000
CONTACT = re.compile(
    r"[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+\d|\(0\d|\b0\d)[\d ()/.-]{7,}", re.IGNORECASE
)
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
    r"(?:[A-ZÄÖÜ][a-zäöüß-]+\s+){1,2}[A-ZÄÖÜ][a-zäöüß-]+\b|\b(?:Herr|Frau|Dr\.|Prof\.)\s+[A-ZÄÖÜ]"
)
PERSON_NAME = re.compile(r"(?:[A-ZÄÖÜ][a-zäöüß-]{1,}(?:[ -][A-ZÄÖÜ][a-zäöüß-]{1,}){1,2})")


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
    raw_len = len(xml.encode("utf-8"))
    if raw_len > MAX_EVENTS_BYTES:
        raise ValueError(f"Events RSS exceeds limit ({raw_len} > {MAX_EVENTS_BYTES} bytes)")
    reject_unsafe_xml(xml)
    root = parse_safe_xml(
        BARE_AMPERSAND.sub("&amp;", xml.lstrip("\ufeff \t\r\n")), max_bytes=MAX_EVENTS_BYTES
    )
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
        if (
            CONTACT.search(public_fields)
            or PERSON_ATTRIBUTION.search(public_fields)
            or (
                PERSON_NAME.fullmatch(organizer)
                and organizer.casefold() in public_fields.casefold()
            )
        ):
            continue
        major = MAJOR_VENUES.search(public_fields)
        for appointment in item.findall("description/termin") or [ET.Element("termin")]:
            start = _event_start(appointment)
            if (isinstance(start, datetime) and start < now) or (
                type(start) is date and start < local_today
            ):
                continue
            event_id = hashlib.sha256(f"{title}\n{start}\n{link}".encode()).hexdigest()[:20]
            hint_location = venue or (major[0] if major else "")
            events[event_id] = CityEvent(
                id=event_id,
                title=title,
                startDate=start,
                venue=venue,
                sourceUrl=link,
                isMajorTrafficEvent=major is not None,
                trafficHint=f"Erhöhtes Verkehrs- und Parkaufkommen rund um {hint_location} erwartet."
                if major
                else None,
            )
    return sorted(
        events.values(),
        key=lambda ev: (
            not ev.isMajorTrafficEvent,
            ev.startDate is None,
            ev.startDate.isoformat() if ev.startDate else "",
            ev.id,
        ),
    )[:40]


async def write_city_events(data_dir: Path, now: datetime) -> int:
    async with detail_client() as client:
        response = await client.get(RSS_URL)
        response.raise_for_status()
    if len(response.content) > MAX_EVENTS_BYTES:
        raise ValueError(f"Events RSS exceeds limit ({len(response.content)} bytes)")
    snapshot = EventSnapshot(updatedAt=now, events=parse_city_events(response.text, now))
    write_snapshot(data_dir / "events.json", snapshot.model_dump(mode="json"))
    return len(snapshot.events)
