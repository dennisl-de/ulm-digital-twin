"""Streaming DATEX II parser for BEMaS roadworks (MobiData BW) around Ulm & Neu-Ulm.

The upstream BEMaS export is ~21 MB of DATEX II XML, so it must never be shipped to the
browser. This module streams the payload with :func:`xml.etree.ElementTree.iterparse`,
keeps only situations inside the Ulm / Neu-Ulm / Alb-Donau bounding box, and writes a
compact ``data/baustellen.geojson`` FeatureCollection (0 EUR, no API key).
"""

from __future__ import annotations

import asyncio
import logging
import os
import re
from collections.abc import Iterable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Literal
from xml.etree import ElementTree as ET

import httpx
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

DATEX_NS = "http://datex2.eu/schema/2/2_0"
BEMAS_ROADWORKS_URL = (
    "https://api.mobidata-bw.de/datasets/traffic/roadworks/roadworks_svzbw.datex2.xml"
)
MOBILITHEK_ENV_VAR = "MOBILITHEK_BAUSTELLEN_URL"
DEFAULT_SOURCE = "mobidata-bw-bemas"
ROADWORKS_USER_AGENT = "ulm-digital-twin-collector/0.1 (public open-data archive)"

# Ulm / Neu-Ulm / Alb-Donau bounding box.
BBOX_LAT_MIN = 48.28
BBOX_LAT_MAX = 48.52
BBOX_LON_MIN = 9.78
BBOX_LON_MAX = 10.22

ALL_LANES_CLOSED = "allLanesCompleteCarriageway"
City = Literal["ulm", "neu-ulm", "alb-donau"]
Severity = Literal["closure", "restriction"]


class RoadworkRecord(BaseModel):
    """One deduplicated roadwork situation inside the regional bounding box."""

    id: str
    source: str = DEFAULT_SOURCE
    city: City | None = None
    road_number: str | None = None
    road_name: str | None = None
    roadworks_name: str | None = None
    roadworks_type: str | None = None
    start_time: str | None = None
    end_time: str | None = None
    severity: Severity
    latitude: float
    longitude: float
    # GeoJSON order: [lon, lat] pairs taken from gmlLineString/posList.
    line_coords: list[list[float]] = Field(default_factory=list)

    @property
    def is_major_bottleneck(self) -> bool:
        label = " ".join(
            value for value in (self.road_number, self.road_name, self.roadworks_name) if value
        ).casefold()
        return bool(re.search(
            r"gänstorbrücke|gaenstorbruecke|wallstraßenbrücke|wallstrassenbruecke|"
            r"kienlesbergstra(?:ße|sse)|adenauerbr(?:ü|ue)cke|\bb\s*(?:10|28)\b", label
        ))

    def to_feature(self) -> dict[str, Any]:
        """Convert to a GeoJSON Feature with the compact property names the web app reads."""
        title = (
            self.road_name
            or self.roadworks_name
            or f"Baustelle {self.road_number or ''}".strip()
        )
        desc_parts = [
            part
            for part in (self.roadworks_type, self.roadworks_name)
            if part and part != title
        ]
        description = " · ".join(desc_parts) if desc_parts else None
        properties: dict[str, Any] = {
            "id": self.id,
            "source": self.source,
            "city": self.city,
            "road": self.road_number or "Straße",
            "roadName": self.road_name,
            "title": title,
            "description": description,
            "severity": self.severity,
            "isMajorBottleneck": self.is_major_bottleneck,
            "startDate": self.start_time,
            "endDate": self.end_time,
            "lat": _coord(self.latitude),
            "lon": _coord(self.longitude),
        }
        if len(self.line_coords) >= 2:
            geometry: dict[str, Any] = {
                "type": "LineString",
                "coordinates": self.line_coords,
            }
        else:
            geometry = {
                "type": "Point",
                "coordinates": [_coord(self.longitude), _coord(self.latitude)],
            }
        return {
            "type": "Feature",
            "id": self.id,
            "geometry": geometry,
            "properties": {k: v for k, v in properties.items() if v is not None},
        }


class _ChunkReader:
    """Minimal file-like adapter so ``iterparse`` can consume a bytes iterable."""

    def __init__(self, chunks: Iterable[bytes]) -> None:
        if isinstance(chunks, (bytes, bytearray)):
            chunks = (bytes(chunks),)
        self._chunks = iter(chunks)
        self._buffer = bytearray()

    def read(self, size: int = -1) -> bytes:
        if size is None or size < 0:
            self._buffer.extend(b"".join(self._chunks))
            data = bytes(self._buffer)
            self._buffer.clear()
            return data
        while len(self._buffer) < size:
            try:
                self._buffer.extend(next(self._chunks))
            except StopIteration:
                break
        data = bytes(self._buffer[:size])
        del self._buffer[:size]
        return data


def _namespace(tag: str) -> str:
    return tag[1:].split("}", 1)[0] if tag.startswith("{") else ""


def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _q(ns: str, local: str) -> str:
    return f"{{{ns}}}{local}" if ns else local


def _text(elem: ET.Element, tag: str) -> str | None:
    node = elem.find(tag)
    if node is None or node.text is None:
        return None
    value = node.text.strip()
    return value or None


def _descendant_text(elem: ET.Element, ns: str, path: str) -> str | None:
    node = elem.find(".//" + "/".join(_q(ns, step) for step in path.split("/")))
    if node is None:
        node = elem.find(".//" + "/".join(f"{{*}}{step}" for step in path.split("/")))
    return node.text.strip() or None if node is not None and node.text else None


def _floating(value: str | None) -> float | None:
    if not value:
        return None
    try:
        return float(value)
    except ValueError:
        return None


def _coord(value: float) -> float:
    return round(value, 6)


def _in_bbox(lat: float, lon: float) -> bool:
    return BBOX_LAT_MIN <= lat <= BBOX_LAT_MAX and BBOX_LON_MIN <= lon <= BBOX_LON_MAX


def _parse_pos_list(raw: str | None) -> list[list[float]]:
    """Parse a GML ``posList`` ("lat lon lat lon ...") into GeoJSON [lon, lat] pairs."""
    if not raw:
        return []
    tokens = raw.split()
    coords: list[list[float]] = []
    for index in range(0, len(tokens) - 1, 2):
        try:
            lat = float(tokens[index])
            lon = float(tokens[index + 1])
        except ValueError:
            continue
        if -90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0:
            coords.append([_coord(lon), _coord(lat)])
    return coords


def _display_point(record: ET.Element, ns: str) -> tuple[float, float] | None:
    for container in ("locationForDisplay", "pointCoordinates"):
        lat = _descendant_text(record, ns, f"{container}/latitude")
        lon = _descendant_text(record, ns, f"{container}/longitude")
        lat_f, lon_f = _floating(lat), _floating(lon)
        if lat_f is not None and lon_f is not None:
            return lat_f, lon_f
    return None


def _line_coords(record: ET.Element) -> list[list[float]]:
    candidates = [
        _parse_pos_list(node.text)
        for node in record.findall(".//{*}gmlLineString/{*}posList")
    ]
    if not candidates:
        candidates = [
            _parse_pos_list(node.text)
            for node in record.findall(".//{*}posList")
        ]
    usable = [coords for coords in candidates if len(coords) >= 2]
    return max(usable, key=len) if usable else []


def _comments(record: ET.Element) -> dict[str, str]:
    comments: dict[str, str] = {}
    for block in record.findall(".//{*}generalPublicComment"):
        text_node = block.find(".//{*}value")
        kind_node = block.find(".//{*}commentType2")
        if kind_node is None:
            kind_node = block.find(".//{*}commentType")
        if text_node is None or text_node.text is None or kind_node is None:
            continue
        kind = kind_node.text.strip() if kind_node.text else ""
        text = text_node.text.strip()
        if kind and text and kind not in comments:
            comments[kind] = text
    return comments


def _infer_city(*values: str | None) -> City | None:
    blob = " ".join(value for value in values if value).lower()
    if "neu-ulm" in blob or "neu ulm" in blob or "neuulm" in blob:
        return "neu-ulm"
    if "alb-donau" in blob:
        return "alb-donau"
    if "ulm" in blob:
        return "ulm"
    return None


def _severity(record: ET.Element, ns: str, comments: dict[str, str]) -> Severity:
    capacity = _floating(_descendant_text(record, ns, "capacityRemaining"))
    if capacity is not None and capacity <= 0:
        return "closure"

    # BEMaS encodes `laneRestriction/lane=allLanesCompleteCarriageway` even on open
    # roadworks (`capacityRemaining > 0`, `laneStatusCoded=2oo`), so only treat
    # lane-coding as a full closure when no open lane ('o'/'w'/'r') remains, or
    # when comments explicitly mention "Vollsperrung".
    lane_code = (_descendant_text(record, ns, "laneStatusCoded") or "").lower()
    if "x" in lane_code and not any(ch in lane_code for ch in ("o", "w", "r")):
        return "closure"

    comment_blob = " ".join(comments.values()).lower()
    if "vollsperr" in comment_blob:
        return "closure"

    lanes = {
        (node.text or "").strip()
        for node in record.findall(
            ".//" + _q(ns, "laneRestriction") + "/" + _q(ns, "lane")
        )
    }
    if ALL_LANES_CLOSED in lanes and capacity is None:
        return "closure"
    return "restriction"


def _parse_situation(
    situation: ET.Element, ns: str, source: str
) -> RoadworkRecord | None:
    records = situation.findall("{*}situationRecord")
    if not records:
        return None

    chosen: ET.Element | None = None
    point: tuple[float, float] | None = None
    line: list[list[float]] = []

    def inside(lat: float, lon: float) -> bool:
        if source == "mobilithek":
            return 48.28 <= lat <= 48.50 and 9.80 <= lon <= 10.18
        return _in_bbox(lat, lon)

    for record in records:
        candidate_line = _line_coords(record)
        candidate_point = _display_point(record, ns)
        if candidate_point is None:
            if not candidate_line:
                continue
            candidate_point = (candidate_line[0][1], candidate_line[0][0])
        if inside(*candidate_point) or any(inside(lat, lon) for lon, lat in candidate_line):
            if not inside(*candidate_point):
                lon, lat = next((lon, lat) for lon, lat in candidate_line if inside(lat, lon))
                candidate_point = lat, lon
            chosen, point, line = record, candidate_point, candidate_line
            break

    if chosen is None or point is None:
        return None

    comments = _comments(chosen)
    road_number = _descendant_text(chosen, ns, "linearElement/roadNumber") or (
        _descendant_text(chosen, ns, "roadInformation/roadNumber")
    )
    road_number = road_number or _descendant_text(chosen, ns, "roadNumber")
    road_name = _descendant_text(chosen, ns, "linearElement/roadName/values/value")
    road_name = road_name or _descendant_text(chosen, ns, "roadName/value")

    record_id = situation.get("id") or chosen.get("id")
    if not record_id:
        record_id = f"{source}-{road_number or 'road'}-{point[0]:.5f}-{point[1]:.5f}"

    return RoadworkRecord(
        id=record_id,
        source=source,
        city=_infer_city(road_name, comments.get("roadworksName")),
        road_number=road_number,
        road_name=road_name,
        roadworks_name=comments.get("roadworksName"),
        roadworks_type=comments.get("roadworksType"),
        start_time=_descendant_text(chosen, ns, "validity/validityTimeSpecification/overallStartTime"),
        end_time=_descendant_text(chosen, ns, "validity/validityTimeSpecification/overallEndTime"),
        severity=_severity(chosen, ns, comments),
        latitude=_coord(point[0]),
        longitude=_coord(point[1]),
        line_coords=line,
    )


def parse_roadworks_stream(
    chunks: Iterable[bytes], *, source: str = DEFAULT_SOURCE
) -> list[RoadworkRecord]:
    """Stream DATEX II XML bytes and return deduplicated in-bbox roadwork records."""
    reader = _ChunkReader(chunks)
    context = ET.iterparse(reader, events=("start", "end"))
    try:
        _event, root = next(context)
    except StopIteration:
        return []

    ns = _namespace(root.tag)
    records: list[RoadworkRecord] = []
    seen: set[str] = set()
    for event, elem in context:
        if event == "end" and _local_name(elem.tag) == "situation":
            record = _parse_situation(elem, ns, source)
            if record is not None and record.id not in seen:
                seen.add(record.id)
                records.append(record)
            elem.clear()
    return records


def _download_roadworks(url: str, *, source: str) -> list[RoadworkRecord]:
    headers = {
        "User-Agent": ROADWORKS_USER_AGENT,
        "Accept": "application/xml, text/xml, */*",
    }
    with httpx.Client(
        headers=headers, follow_redirects=True, timeout=httpx.Timeout(90.0)
    ) as client, client.stream(
        "GET", url, headers={"x-api-key": key} if (
            source == "mobilithek" and (key := os.environ.get("MOBILITHEK_API_KEY"))
        ) else None, follow_redirects=source != "mobilithek"
    ) as response:
        response.raise_for_status()
        return parse_roadworks_stream(response.iter_bytes(), source=source)


async def fetch_roadworks(
    url: str = BEMAS_ROADWORKS_URL, *, source: str = DEFAULT_SOURCE
) -> list[RoadworkRecord]:
    """Fetch and stream-parse a DATEX II roadworks export off the event loop."""
    return await asyncio.to_thread(_download_roadworks, url, source=source)


async def fetch_mobilithek_roadworks(url: str | None = None) -> list[RoadworkRecord]:
    """Optionally parse a Mobilithek/BayernInfo DATEX II URL (non-fatal if unavailable)."""
    target = url or os.environ.get(MOBILITHEK_ENV_VAR, "").strip()
    if not target:
        return []
    try:
        return await fetch_roadworks(target, source="mobilithek")
    except (httpx.HTTPError, ET.ParseError, OSError) as exc:
        logger.warning("Mobilithek roadworks fetch failed: %s", type(exc).__name__)
        return []


def _dedupe(records: Iterable[RoadworkRecord]) -> list[RoadworkRecord]:
    unique: dict[str, RoadworkRecord] = {}
    for record in records:
        unique.setdefault(record.id, record)
    return [unique[key] for key in sorted(unique)]


def build_baustellen_geojson(
    records: Iterable[RoadworkRecord], generated_at: datetime | None = None
) -> dict[str, Any]:
    """Build the compact FeatureCollection payload consumed by the web app."""
    generated = (generated_at or datetime.now(UTC)).astimezone(UTC)
    features = [record.to_feature() for record in _dedupe(records)]
    return {
        "type": "FeatureCollection",
        "generatedAtIso": generated.isoformat().replace("+00:00", "Z"),
        "totalCount": len(features),
        "features": features,
    }


async def write_baustellen_geojson(
    data_dir: Path,
    *,
    records: Iterable[RoadworkRecord] | None = None,
    now: datetime | None = None,
) -> int:
    """Fetch (unless ``records`` is given), build and write ``baustellen.geojson``.

    Returns the number of features written so the CLI can report it.
    """
    if records is None:
        collected = await fetch_roadworks()
        collected.extend(await fetch_mobilithek_roadworks())
    else:
        collected = list(records)

    payload = build_baustellen_geojson(collected, generated_at=now)
    path = Path(data_dir) / "baustellen.geojson"
    path.parent.mkdir(parents=True, exist_ok=True)
    from ulm_mining.stage2_storage import write_roadwork_stats, write_snapshot

    write_roadwork_stats(path.parent, collected, now or datetime.now(UTC))
    write_snapshot(path, payload)
    return payload["totalCount"]
