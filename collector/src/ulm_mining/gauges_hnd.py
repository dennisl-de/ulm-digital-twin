"""HND gauge readings from the official station table."""

import re
from datetime import datetime
from html.parser import HTMLParser
from pathlib import Path
from typing import Literal
from urllib.parse import urljoin, urlsplit

from pydantic import AwareDatetime, BaseModel

from ulm_mining.regional_snapshot import detail_client
from ulm_mining.stage2_storage import write_snapshot

URL = "https://www.hnd.bayern.de/pegel/tabellen"
STATIONS = {"Neu-Ulm": "Donau", "Wiblingen": "Iller", "Ulm": "Blau"}


class Gauge(BaseModel):
    id: str
    name: str
    water: str
    measuredAtText: str
    waterLevelCm: int | None
    dischargeM3s: float | None
    stationUrl: str


class GaugeSnapshot(BaseModel):
    updatedAt: AwareDatetime
    source: Literal["hnd-bayern"] = "hnd-bayern"
    gauges: list[Gauge]


class GaugeTable(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.gauges: list[Gauge] = []
        self.cells: list[str] | None = None
        self.cell: list[str] | None = None
        self.href = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "tr":
            self.cells, self.cell, self.href = [], None, ""
        elif tag == "td" and self.cells is not None:
            self.cell = []
        elif tag == "a" and self.cells == [] and self.cell is not None:
            self.href = dict(attrs).get("href") or ""

    def handle_data(self, data: str) -> None:
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "td" and self.cells is not None and self.cell is not None:
            self.cells.append(" ".join("".join(self.cell).split()))
            self.cell = None
        elif tag == "tr" and self.cells is not None:
            cells, self.cells = self.cells, None
            if len(cells) < 6 or STATIONS.get(cells[0]) != cells[1]:
                return
            url = urlsplit(urljoin(URL, self.href))
            station = re.search(r"-(\d+)(?:/|$)", url.path)
            if not station or url.scheme != "https" or url.netloc != "www.hnd.bayern.de":
                return
            level = cells[3].replace(" ", "").replace(".", "")
            discharge = cells[5].replace(" ", "")
            if "," in discharge:
                discharge = discharge.replace(".", "").replace(",", ".")
            self.gauges.append(Gauge(
                id=station[1], name=cells[0], water=cells[1], measuredAtText=cells[2],
                waterLevelCm=int(level) if level not in {"", "---"} else None,
                dischargeM3s=float(discharge) if discharge not in {"", "---"} else None,
                stationUrl=url.geturl(),
            ))


def parse_gauges(html: str) -> list[Gauge]:
    parser = GaugeTable()
    parser.feed(html)
    parser.close()
    if not parser.gauges:
        raise ValueError("No matching stations in HND gauge table")
    return parser.gauges


async def write_gauges_hnd(data_dir: Path, now: datetime) -> int:
    async with detail_client() as client:
        response = await client.get(URL)
        response.raise_for_status()
    snapshot = GaugeSnapshot(updatedAt=now, gauges=parse_gauges(response.text))
    write_snapshot(data_dir / "gauges-hnd.json", snapshot.model_dump(mode="json"))
    return len(snapshot.gauges)
