"""Streaming DATEX II parser for BEMaS/Mobilithek roadworks around Ulm & Neu-Ulm."""

from __future__ import annotations

import asyncio
import logging
import os
import re
from collections.abc import Iterable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Literal
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

import httpx
from pydantic import BaseModel, Field

from ulm_mining.storage import (
    USER_AGENT,
    _iso,
    reject_unsafe_xml,
    write_roadwork_stats,
    write_snapshot,
)

logger = logging.getLogger(__name__)
DATEX_NS = "http://datex2.eu/schema/2/2_0"
BEMAS_ROADWORKS_URL = (
    "https://api.mobidata-bw.de/datasets/traffic/roadworks/roadworks_svzbw.datex2.xml"
)
MOBILITHEK_ENV_VAR = "MOBILITHEK_BAUSTELLEN_URL"
DEFAULT_SOURCE = "mobidata-bw-bemas"
MAX_ROADWORKS_BYTES = 50_000_000
BBOX_LAT_MIN, BBOX_LAT_MAX = 48.28, 48.52
BBOX_LON_MIN, BBOX_LON_MAX = 9.78, 10.22
ALL_LANES_CLOSED = "allLanesCompleteCarriageway"
MAJOR_RE = re.compile(
    r"gänstorbrücke|gaenstorbruecke|wallstraßenbrücke|wallstrassenbruecke|"
    r"kienlesbergstra(?:ße|sse)|adenauerbr(?:ü|ue)cke|\bb\s*(?:10|28)\b"
)
City = Literal["ulm", "neu-ulm", "alb-donau"]
Severity = Literal["closure", "restriction"]


class RoadworkRecord(BaseModel):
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
    line_coords: list[list[float]] = Field(default_factory=list)

    @property
    def is_major_bottleneck(self) -> bool:
        label = " ".join(
            v for v in (self.road_number, self.road_name, self.roadworks_name) if v
        ).casefold()
        return bool(MAJOR_RE.search(label))

    def to_feature(self) -> dict[str, Any]:
        title = (
            self.road_name or self.roadworks_name or f"Baustelle {self.road_number or ''}".strip()
        )
        parts = [p for p in (self.roadworks_type, self.roadworks_name) if p and p != title]
        props: dict[str, Any] = {
            "id": self.id,
            "source": self.source,
            "city": self.city,
            "road": self.road_number or "Straße",
            "roadName": self.road_name,
            "title": title,
            "description": " · ".join(parts) if parts else None,
            "severity": self.severity,
            "isMajorBottleneck": self.is_major_bottleneck,
            "startDate": self.start_time,
            "endDate": self.end_time,
            "lat": _coord(self.latitude),
            "lon": _coord(self.longitude),
        }
        geometry: dict[str, Any] = (
            {"type": "LineString", "coordinates": self.line_coords}
            if len(self.line_coords) >= 2
            else {"type": "Point", "coordinates": [_coord(self.longitude), _coord(self.latitude)]}
        )
        return {
            "type": "Feature",
            "id": self.id,
            "geometry": geometry,
            "properties": {k: v for k, v in props.items() if v is not None},
        }


class _ChunkReader:
    """File-like adapter so iterparse can consume a bytes iterable."""

    def __init__(self, chunks: Iterable[bytes]) -> None:
        self._chunks = iter((bytes(chunks),) if isinstance(chunks, (bytes, bytearray)) else chunks)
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


def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _q(ns: str, local: str) -> str:
    return f"{{{ns}}}{local}" if ns else local


def _descendant_text(elem: ET.Element, ns: str, path: str) -> str | None:
    node = elem.find(".//" + "/".join(_q(ns, step) for step in path.split("/")))
    if node is None:
        node = elem.find(".//" + "/".join(f"{{*}}{step}" for step in path.split("/")))
    return node.text.strip() or None if node is not None and node.text else None


def _floating(value: str | None) -> float | None:
    try:
        return float(value) if value else None
    except ValueError:
        return None


def _coord(value: float) -> float:
    return round(value, 6)


def _in_bbox(lat: float, lon: float) -> bool:
    return BBOX_LAT_MIN <= lat <= BBOX_LAT_MAX and BBOX_LON_MIN <= lon <= BBOX_LON_MAX


def _parse_pos_list(raw: str | None) -> list[list[float]]:
    if not raw:
        return []
    tokens = raw.split()
    coords: list[list[float]] = []
    for i in range(0, len(tokens) - 1, 2):
        try:
            lat, lon = float(tokens[i]), float(tokens[i + 1])
        except ValueError:
            continue
        if -90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0:
            coords.append([_coord(lon), _coord(lat)])
    return coords


def _display_point(record: ET.Element, ns: str) -> tuple[float, float] | None:
    for container in ("locationForDisplay", "pointCoordinates"):
        lat = _floating(_descendant_text(record, ns, f"{container}/latitude"))
        lon = _floating(_descendant_text(record, ns, f"{container}/longitude"))
        if lat is not None and lon is not None:
            return lat, lon
    return None


def _line_coords(record: ET.Element) -> list[list[float]]:
    nodes = record.findall(".//{*}gmlLineString/{*}posList") or record.findall(".//{*}posList")
    usable = [c for node in nodes if len(c := _parse_pos_list(node.text)) >= 2]
    return max(usable, key=len) if usable else []


def _comments(record: ET.Element) -> dict[str, str]:
    comments: dict[str, str] = {}
    for block in record.findall(".//{*}generalPublicComment"):
        kind_node = block.find(".//{*}commentType2")
        if kind_node is None:
            kind_node = block.find(".//{*}commentType")
        text_node = block.find(".//{*}value")
        if text_node is None or not text_node.text or kind_node is None or not kind_node.text:
            continue
        kind, text = kind_node.text.strip(), text_node.text.strip()
        if kind and text and kind not in comments:
            comments[kind] = text
    return comments


def _infer_city(*values: str | None) -> City | None:
    blob = " ".join(v for v in values if v).lower()
    if "neu-ulm" in blob or "neu ulm" in blob or "neuulm" in blob:
        return "neu-ulm"
    if "alb-donau" in blob:
        return "alb-donau"
    return "ulm" if "ulm" in blob else None


def _severity(record: ET.Element, ns: str, comments: dict[str, str]) -> Severity:
    capacity = _floating(_descendant_text(record, ns, "capacityRemaining"))
    if capacity is not None and capacity <= 0:
        return "closure"
    lane_code = (_descendant_text(record, ns, "laneStatusCoded") or "").lower()
    if "x" in lane_code and not any(ch in lane_code for ch in ("o", "w", "r")):
        return "closure"
    if "vollsperr" in " ".join(comments.values()).lower():
        return "closure"
    lane_nodes = record.findall(f".//{_q(ns, 'laneRestriction')}/{_q(ns, 'lane')}")
    if not lane_nodes:
        lane_nodes = record.findall(".//{*}laneRestriction/{*}lane")
    lanes = {(node.text or "").strip() for node in lane_nodes}
    return "closure" if ALL_LANES_CLOSED in lanes and capacity is None else "restriction"


def _parse_situation(situation: ET.Element, ns: str, source: str) -> RoadworkRecord | None:
    records = situation.findall("{*}situationRecord")
    if not records:
        return None

    def inside(lat: float, lon: float) -> bool:
        return (
            48.28 <= lat <= 48.50 and 9.80 <= lon <= 10.18
            if source == "mobilithek"
            else _in_bbox(lat, lon)
        )

    chosen: ET.Element | None = None
    point: tuple[float, float] | None = None
    line: list[list[float]] = []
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
    road_number = (
        _descendant_text(chosen, ns, "linearElement/roadNumber")
        or _descendant_text(chosen, ns, "roadInformation/roadNumber")
        or _descendant_text(chosen, ns, "roadNumber")
    )
    road_name = _descendant_text(
        chosen, ns, "linearElement/roadName/values/value"
    ) or _descendant_text(chosen, ns, "roadName/value")
    record_id = (
        situation.get("id")
        or chosen.get("id")
        or (f"{source}-{road_number or 'road'}-{point[0]:.5f}-{point[1]:.5f}")
    )
    return RoadworkRecord(
        id=record_id,
        source=source,
        city=_infer_city(road_name, comments.get("roadworksName")),
        road_number=road_number,
        road_name=road_name,
        roadworks_name=comments.get("roadworksName"),
        roadworks_type=comments.get("roadworksType"),
        start_time=_descendant_text(
            chosen, ns, "validity/validityTimeSpecification/overallStartTime"
        ),
        end_time=_descendant_text(chosen, ns, "validity/validityTimeSpecification/overallEndTime"),
        severity=_severity(chosen, ns, comments),
        latitude=_coord(point[0]),
        longitude=_coord(point[1]),
        line_coords=line,
    )


def _guarded_chunks(
    chunks: Iterable[bytes], max_bytes: int = MAX_ROADWORKS_BYTES
) -> Iterable[bytes]:
    source = (bytes(chunks),) if isinstance(chunks, (bytes, bytearray)) else chunks
    total, tail = 0, b""
    for raw in source:
        chunk = bytes(raw)
        total += len(chunk)
        if total > max_bytes:
            raise ValueError(f"Roadworks XML exceeds limit ({total} > {max_bytes} bytes)")
        window = tail + chunk
        reject_unsafe_xml(window)
        tail = window[-64:]
        yield chunk


def parse_roadworks_stream(
    chunks: Iterable[bytes], *, source: str = DEFAULT_SOURCE
) -> list[RoadworkRecord]:
    context = ET.iterparse(_ChunkReader(_guarded_chunks(chunks)), events=("start", "end"))
    try:
        _, root = next(context)
    except StopIteration:
        return []
    ns = root.tag[1:].split("}", 1)[0] if root.tag.startswith("{") else ""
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


def _validate_https_url(url: str) -> None:
    parsed = urlsplit(url)
    if parsed.scheme != "https" or not parsed.netloc:
        raise ValueError("Mobilithek URL must use https://")


def _download_roadworks(url: str, *, source: str) -> list[RoadworkRecord]:
    if source == "mobilithek":
        _validate_https_url(url)
    headers = {"User-Agent": USER_AGENT, "Accept": "application/xml, text/xml, */*"}
    api_key = os.environ.get("MOBILITHEK_API_KEY") if source == "mobilithek" else None
    allow_redirects = source != "mobilithek"
    with (
        httpx.Client(
            headers=headers, follow_redirects=allow_redirects, timeout=httpx.Timeout(90.0)
        ) as client,
        client.stream(
            "GET",
            url,
            headers={"x-api-key": api_key} if api_key else None,
            follow_redirects=allow_redirects,
        ) as response,
    ):
        response.raise_for_status()
        return parse_roadworks_stream(response.iter_bytes(), source=source)


async def fetch_roadworks(
    url: str = BEMAS_ROADWORKS_URL, *, source: str = DEFAULT_SOURCE
) -> list[RoadworkRecord]:
    return await asyncio.to_thread(_download_roadworks, url, source=source)


async def fetch_mobilithek_roadworks(url: str | None = None) -> list[RoadworkRecord]:
    target = url or os.environ.get(MOBILITHEK_ENV_VAR, "").strip()
    if not target:
        return []
    try:
        _validate_https_url(target)
        return await fetch_roadworks(target, source="mobilithek")
    except (httpx.HTTPError, ET.ParseError, OSError, ValueError) as exc:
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
    generated = (generated_at or datetime.now(UTC)).astimezone(UTC)
    features = [record.to_feature() for record in _dedupe(records)]
    return {
        "type": "FeatureCollection",
        "generatedAtIso": _iso(generated),
        "totalCount": len(features),
        "features": features,
    }


async def write_baustellen_geojson(
    data_dir: Path, *, records: Iterable[RoadworkRecord] | None = None, now: datetime | None = None
) -> int:
    if records is None:
        collected = await fetch_roadworks()
        collected.extend(await fetch_mobilithek_roadworks())
    else:
        collected = list(records)
    payload = build_baustellen_geojson(collected, generated_at=now)
    path = Path(data_dir) / "baustellen.geojson"
    path.parent.mkdir(parents=True, exist_ok=True)
    write_roadwork_stats(path.parent, collected, now or datetime.now(UTC))
    write_snapshot(path, payload)
    return payload["totalCount"]
