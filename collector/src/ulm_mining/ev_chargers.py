"""Aggregate OCPI charge-point availability within the Ulm bounding box."""

from datetime import datetime
from pathlib import Path
from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field, NonNegativeFloat, NonNegativeInt

from ulm_mining.storage import BBOX, detail_client, in_bbox, write_snapshot

URL = "https://api.mobidata-bw.de/ocpdb/api/public/v1/locations"
MAX_PAGES = 50
MAX_LOCATIONS = 50_000


class Coordinates(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class Operator(BaseModel):
    name: str | None = None


class Connector(BaseModel):
    max_electric_power: NonNegativeFloat | None = None


class Evse(BaseModel):
    status: str | None = None
    connectors: list[Connector] = Field(default_factory=list)


class Location(BaseModel):
    id: str
    name: str | None = None
    operator: Operator | None = None
    address: str | None = None
    city: str | None = None
    coordinates: Coordinates
    last_updated: AwareDatetime | None = None
    evses: list[Evse] = Field(default_factory=list)


class LocationPage(BaseModel):
    items: list[Location]
    total_count: NonNegativeInt
    next_offset: NonNegativeInt | None = None


class ChargerLocation(BaseModel):
    id: str
    name: str | None = None
    operator: str | None = None
    address: str | None = None
    city: str | None = None
    lat: float
    lon: float
    lastUpdated: AwareDatetime | None = None
    availableCount: NonNegativeInt = 0
    occupiedCount: NonNegativeInt = 0
    outOfOrderCount: NonNegativeInt = 0
    unknownCount: NonNegativeInt = 0
    totalEvses: NonNegativeInt
    maxPowerKw: NonNegativeFloat | None = None


class ChargerSnapshot(BaseModel):
    updatedAt: AwareDatetime
    source: Literal["mobidata-bw-ocpdb"] = "mobidata-bw-ocpdb"
    totalLocations: NonNegativeInt
    totalEvses: NonNegativeInt
    availableEvses: NonNegativeInt
    occupiedEvses: NonNegativeInt
    locations: list[ChargerLocation]


def aggregate_locations(items: list[Location], now: datetime) -> ChargerSnapshot:
    locations: dict[str, ChargerLocation] = {}
    for location in items:
        lat, lon = location.coordinates.latitude, location.coordinates.longitude
        if not in_bbox(lat, lon):
            continue
        evses = location.evses
        available = sum(e.status == "AVAILABLE" for e in evses)
        occupied = sum(e.status in {"CHARGING", "OCCUPIED", "RESERVED"} for e in evses)
        broken = sum(e.status in {"OUTOFORDER", "INOPERATIVE"} for e in evses)
        powers = [
            p / 1000 if p > 1000 else p
            for e in evses
            for c in e.connectors
            if (p := c.max_electric_power) is not None
        ]
        locations[location.id] = ChargerLocation(
            id=location.id,
            name=location.name,
            operator=location.operator.name if location.operator else None,
            address=location.address,
            city=location.city,
            lat=lat,
            lon=lon,
            lastUpdated=location.last_updated,
            availableCount=available,
            occupiedCount=occupied,
            outOfOrderCount=broken,
            unknownCount=len(evses) - available - occupied - broken,
            totalEvses=len(evses),
            maxPowerKw=round(max(powers), 1) if powers else None,
        )
    rows = sorted(locations.values(), key=lambda row: row.id)
    return ChargerSnapshot(
        updatedAt=now,
        locations=rows,
        totalLocations=len(rows),
        totalEvses=sum(r.totalEvses for r in rows),
        availableEvses=sum(r.availableCount for r in rows),
        occupiedEvses=sum(r.occupiedCount for r in rows),
    )


async def write_ev_chargers(data_dir: Path, now: datetime) -> int:
    offset, locations = 0, []
    async with detail_client() as client:
        for _ in range(MAX_PAGES):
            response = await client.get(URL, params={**BBOX, "limit": 1000, "offset": offset})
            response.raise_for_status()
            page = LocationPage.model_validate_json(response.content)
            locations.extend(page.items)
            if len(locations) > MAX_LOCATIONS:
                raise ValueError(f"OCPDB response exceeded location cap ({MAX_LOCATIONS})")
            if page.next_offset is None:
                if offset + len(page.items) < page.total_count:
                    raise ValueError("OCPDB ended pagination before total_count")
                break
            if page.next_offset <= offset or not page.items:
                raise ValueError("OCPDB pagination did not advance")
            offset = page.next_offset
        else:
            raise ValueError(f"OCPDB pagination exceeded page cap ({MAX_PAGES})")
    snapshot = aggregate_locations(locations, now)
    payload = snapshot.model_dump(mode="json")
    # Omit per-location zero counters and null optional metadata; the web schema restores them.
    payload["locations"] = [
        row.model_dump(mode="json", exclude_none=True, exclude_defaults=True)
        for row in snapshot.locations
    ]
    write_snapshot(data_dir / "ev-chargers.json", payload)
    return snapshot.totalLocations
