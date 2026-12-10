"""Archive explicit measurements from the regional LHP station publication."""

from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Literal

import httpx
import pyarrow as pa
from pydantic import BaseModel, FiniteFloat, TypeAdapter, ValidationError

from ulm_mining.stage2_storage import SAMPLE, archive_rows, write_snapshot

LHP_URL = "https://api.hochwasserzentralen.de/public/v1/data/stations"


class StationProperties(BaseModel):
    name: str
    water: str
    # Unit-bearing fields only. An alert class is not a level measurement.
    waterLevelCm: FiniteFloat | None = None
    dischargeM3s: FiniteFloat | None = None
    waterTemperatureC: FiniteFloat | None = None
    trend: Literal["rising", "steady", "falling", "steigend", "gleichbleibend", "fallend"] | None = None
    lhpClass: int | None = None
    timestamp: str | None = None


SCHEMA = pa.schema([SAMPLE, ("id", pa.string()), ("name", pa.string()), ("water", pa.string()),
    ("waterLevelCm", pa.float64()), ("dischargeM3s", pa.float64()),
    ("waterTemperatureC", pa.float64()), ("trend", pa.string()), ("lhpClass", pa.int16()),
    ("timestamp", pa.string())])


def parse_gauges(payload: dict) -> list[dict]:
    features = TypeAdapter(list[dict]).validate_python(payload["features"])
    result = {}
    for feature in features:
        try:
            props = StationProperties.model_validate(feature.get("properties"))
        except ValidationError:
            continue
        name, water = props.name.casefold(), props.water.casefold()
        if ("neu-ulm" in name or "neu ulm" in name) and water == "donau":
            code = "neu-ulm-donau"
        elif "wiblingen" in name and water == "iller":
            code = "wiblingen-iller"
        elif "ulm" in name and water == "blau":
            code = "ulm-blau"
        else:
            continue
        result[code] = {"id": code, **props.model_dump()}
    return list(result.values())


async def collect_rivers(client: httpx.AsyncClient, data_dir: Path, now: datetime) -> bool:
    response = await client.get(LHP_URL, headers={"Accept": "*/*"}, timeout=10)
    response.raise_for_status()
    gauges = parse_gauges(response.json())
    archive_rows(data_dir, "river_gauges", now, [dict(row, snapshot_ts_utc=now) for row in gauges],
                 SCHEMA, ("snapshot_ts_utc", "id"))
    write_snapshot(data_dir / "river_gauges.json", {"generatedAtIso": now.isoformat(), "gauges": gauges})
    return True
