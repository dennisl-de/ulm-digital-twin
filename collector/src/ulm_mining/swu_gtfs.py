"""Export the published 2027 SWU route inventory from an official GTFS ZIP."""

from __future__ import annotations

import csv
import json
from collections.abc import Iterator
from datetime import date, datetime, timedelta
from io import BytesIO, TextIOWrapper
from pathlib import Path
from zipfile import ZipFile

import httpx
from pydantic import BaseModel

SWU_GTFS_URL = "https://gtfs.swu.de/daten/SWU.zip"
NETWORK_START = date(2027, 1, 1)
MAX_ZIP_BYTES = 32 * 1024 * 1024
WEEKDAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")


class CalendarRow(BaseModel):
    service_id: str
    start_date: date
    end_date: date


class ExceptionRow(BaseModel):
    service_id: str
    date: date
    exception_type: int


class RouteRow(BaseModel):
    route_id: str
    route_short_name: str


class TripRow(BaseModel):
    route_id: str
    service_id: str


def _rows(archive: ZipFile, name: str) -> Iterator[dict[str, str]]:
    if name not in archive.namelist():
        return
    with archive.open(name) as raw, TextIOWrapper(raw, encoding="utf-8-sig", newline="") as text:
        yield from csv.DictReader(text)


def _gtfs_date(value: str) -> date:
    return datetime.strptime(value, "%Y%m%d").date()


def parse_network(contents: bytes) -> dict:
    """Select routes with planned service in the 2027 network period."""
    with ZipFile(BytesIO(contents)) as archive:
        if sum(item.file_size for item in archive.infolist()) > 128 * 1024 * 1024:
            raise ValueError("GTFS archive exceeds the uncompressed size limit")

        exceptions: dict[str, dict[date, int]] = {}
        for row in _rows(archive, "calendar_dates.txt"):
            record = ExceptionRow.model_validate({**row, "date": _gtfs_date(row["date"])})
            exceptions.setdefault(record.service_id, {})[record.date] = record.exception_type

        service_dates = {
            service: max(day for day, kind in days.items() if kind == 1 and day >= NETWORK_START)
            for service, days in exceptions.items()
            if any(kind == 1 and day >= NETWORK_START for day, kind in days.items())
        }
        for row in _rows(archive, "calendar.txt"):
            record = CalendarRow.model_validate({
                **row,
                "start_date": _gtfs_date(row["start_date"]),
                "end_date": _gtfs_date(row["end_date"]),
            })
            weekdays = {index for index, key in enumerate(WEEKDAYS) if row.get(key) == "1"}
            if not weekdays:
                continue
            day = record.end_date
            start = max(record.start_date, NETWORK_START)
            day_exceptions = exceptions.get(record.service_id, {})
            while day >= start:
                if day.weekday() in weekdays and day_exceptions.get(day) != 2:
                    service_dates[record.service_id] = max(
                        day, service_dates.get(record.service_id, day)
                    )
                    break
                day -= timedelta(days=1)

        route_end_dates: dict[str, date] = {}
        for row in _rows(archive, "trips.txt"):
            trip = TripRow.model_validate(row)
            end = service_dates.get(trip.service_id)
            if end:
                route_end_dates[trip.route_id] = max(end, route_end_dates.get(trip.route_id, end))

        wanted = [str(line) for line in range(1, 19)] + [f"N{line}" for line in range(1, 10)]
        line_end_dates: dict[str, date] = {}
        for row in _rows(archive, "routes.txt"):
            route = RouteRow.model_validate(row)
            name = route.route_short_name.strip().upper()
            end = route_end_dates.get(route.route_id)
            if name in wanted and end:
                line_end_dates[name] = max(end, line_end_dates.get(name, end))

    routes = [name for name in wanted if name in line_end_dates]
    if not routes:
        raise ValueError("GTFS does not contain any planned SWU routes for 2027")
    return {"validThrough": max(line_end_dates.values()).isoformat(), "lines": routes}


def write_swu_network(url: str, data_dir: Path) -> bool:
    output = data_dir / "swu_2027.json"
    previous = output.read_text(encoding="utf-8") if output.is_file() else None
    with httpx.stream("GET", url, timeout=15, follow_redirects=True) as response:
        response.raise_for_status()
        contents = bytearray()
        for chunk in response.iter_bytes():
            contents.extend(chunk)
            if len(contents) > MAX_ZIP_BYTES:
                raise ValueError("GTFS download exceeds the size limit")

    network = json.dumps(parse_network(bytes(contents)), ensure_ascii=False, indent=2) + "\n"
    if previous == network:
        return False

    data_dir.mkdir(parents=True, exist_ok=True)
    temporary = output.with_suffix(".tmp")
    temporary.write_text(network, encoding="utf-8")
    temporary.replace(output)
    return True
