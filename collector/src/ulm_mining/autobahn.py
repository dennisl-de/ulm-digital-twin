"""Regional A7/A8 incidents and public webcam metadata."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

import httpx
import pyarrow as pa
from pydantic import BaseModel, FiniteFloat, TypeAdapter, ValidationError

from ulm_mining.stage2_storage import SAMPLE, archive_rows, write_snapshot

logger = logging.getLogger(__name__)
BASE = "https://verkehr.autobahn.de/o/autobahn"
Road = Literal["A7", "A8"]
Service = Literal["roadworks", "warning", "webcam"]


class Coordinates(BaseModel):
    lat: FiniteFloat
    long: FiniteFloat


class AutobahnItem(BaseModel):
    identifier: str
    coordinate: Coordinates
    title: str = ""
    subtitle: str = ""
    imageurl: str | None = None
    isBlocked: str | bool | None = None


def parse_autobahn(payload: object, road: Road, service: Service) -> list[dict]:
    envelope = TypeAdapter(dict[str, object]).validate_python(payload)
    items = TypeAdapter(list[object]).validate_python(envelope[service])
    result = []
    for raw in items:
        try:
            item = AutobahnItem.model_validate(raw)
        except ValidationError:
            continue
        lat, lon = item.coordinate.lat, item.coordinate.long
        if not (48.25 <= lat <= 48.55 and 9.75 <= lon <= 10.25):
            continue
        kind = "roadwork" if service == "roadworks" else service
        record = {"id": f"{road}-{kind}-{item.identifier}", "road": road, "kind": kind,
                  "title": item.title.strip() or road, "subtitle": item.subtitle.strip(),
                  "lat": lat, "lon": lon}
        if kind == "webcam":
            image = urlsplit(item.imageurl or "")
            if image.scheme != "https" or not image.hostname or image.username or image.password:
                continue
            if item.isBlocked is True or str(item.isBlocked).lower() == "true":
                continue
            record["imageUrl"] = item.imageurl
        result.append(record)
    return result


AUTOBAHN_SCHEMA = pa.schema([SAMPLE, ("id", pa.string()), ("road", pa.string()),
    ("kind", pa.string()), ("title", pa.string()), ("lat", pa.float64()), ("lon", pa.float64())])


async def collect_autobahn(client: httpx.AsyncClient, data_dir: Path, now: datetime) -> bool:
    async def load(road: Road, service: Service) -> list[dict] | None:
        try:
            response = await client.get(f"{BASE}/{road}/services/{service}", timeout=8)
            response.raise_for_status()
            return parse_autobahn(response.json(), road, service)
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            logger.warning("Autobahn %s/%s unavailable: %s", road, service, type(exc).__name__)
            return None

    parts = await asyncio.gather(*(load(road, service) for road in ("A7", "A8")
                                   for service in ("roadworks", "warning", "webcam")))
    if all(part is None for part in parts):
        return False

    items = list({item["id"]: item for part in parts if part is not None for item in part}.values())
    archive_rows(data_dir, "autobahn", now,
                 [dict(item, snapshot_ts_utc=now) for item in items if item["kind"] != "webcam"],
                 AUTOBAHN_SCHEMA, ("snapshot_ts_utc", "id"))
    write_snapshot(data_dir / "autobahn.json", {"generatedAtIso": now.isoformat(),
                   "successfulFeeds": sum(part is not None for part in parts), "items": items})
    return True
