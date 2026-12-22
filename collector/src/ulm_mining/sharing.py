"""Station and free-floating availability from the MobiData BW GBFS index."""

from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field, NonNegativeInt

from ulm_mining.storage import BBOX, detail_client, in_bbox, write_snapshot

URL = "https://api.mobidata-bw.de/sharing/graphql"
BOX = (
    f"minimumLatitude:{BBOX['lat_min']},maximumLatitude:{BBOX['lat_max']},"
    f"minimumLongitude:{BBOX['lon_min']},maximumLongitude:{BBOX['lon_max']}"
)
QUERY = f"""{{
  stations({BOX}) {{
    id lat lon name {{ translation {{ language value }} }} isRenting
    numVehiclesAvailable numDocksAvailable system {{ id name {{ translation {{ language value }} }} }}
    vehicleTypesAvailable {{ count vehicleType {{ formFactor }} }}
    vehicleTypesCapacity {{ vehicleTypes {{ formFactor }} }}
  }}
  vehicles({BOX},includeReserved:false,includeDisabled:false) {{
    id lat lon station {{ id }} vehicleType {{ formFactor }}
    system {{ id name {{ translation {{ language value }} }} }}
  }}
}}"""
type VehicleType = Literal["car", "bike", "scooter", "cargo_bike"]
TYPES: dict[str, VehicleType] = {
    "CAR": "car",
    "BICYCLE": "bike",
    "CARGO_BICYCLE": "cargo_bike",
    "SCOOTER_STANDING": "scooter",
    "SCOOTER_SEATED": "scooter",
}


class Identity(BaseModel):
    id: str


class Translation(BaseModel):
    language: str
    value: str


class Translated(BaseModel):
    translation: list[Translation]

    def label(self, fallback: str) -> str:
        labels = {row.language: row.value for row in self.translation if row.value.strip()}
        return labels.get("de") or next(iter(labels.values()), fallback)


class System(Identity):
    name: Translated | None


class Factor(BaseModel):
    formFactor: str


class Availability(BaseModel):
    count: NonNegativeInt
    vehicleType: Factor


class Capacity(BaseModel):
    vehicleTypes: list[Factor]


class Point(Identity):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    system: System


class Station(Point):
    name: Translated
    isRenting: bool | None
    numVehiclesAvailable: NonNegativeInt | None
    numDocksAvailable: NonNegativeInt | None
    vehicleTypesAvailable: list[Availability] | None = None
    vehicleTypesCapacity: list[Capacity] | None = None


class Vehicle(Point):
    station: Identity | None
    vehicleType: Factor


class SharingData(BaseModel):
    stations: list[Station]
    vehicles: list[Vehicle]


class GraphResponse(BaseModel):
    data: SharingData
    errors: list[dict[str, object]] = Field(default_factory=list)


class Provider(BaseModel):
    name: str
    systemId: str
    vehicleType: VehicleType


class SharingStation(Identity):
    name: str
    provider: str
    vehicleType: VehicleType
    lat: float
    lon: float
    vehiclesAvailable: NonNegativeInt | None
    docksAvailable: NonNegativeInt | None


class SharingSnapshot(BaseModel):
    updatedAt: AwareDatetime
    source: Literal["mobidata-bw-sharing"] = "mobidata-bw-sharing"
    status: Literal["ok", "empty"]
    providers: list[Provider]
    stations: list[SharingStation]
    freeFloatingCount: NonNegativeInt
    totalAvailableVehicles: NonNegativeInt


def parse_sharing(payload: object, now: datetime) -> SharingSnapshot:
    response = GraphResponse.model_validate(payload)
    if response.errors:
        raise ValueError("MobiData BW returned GraphQL errors")
    providers: dict[tuple[str, VehicleType], Provider] = {}
    system_types: dict[str, set[VehicleType]] = defaultdict(set)
    free: set[str] = set()
    stations: list[SharingStation] = []

    def provider(system: System, kind: VehicleType) -> Provider:
        name = system.name.label(system.id) if system.name else system.id
        return providers.setdefault(
            (system.id, kind), Provider(name=name, systemId=system.id, vehicleType=kind)
        )

    for vehicle in response.data.vehicles:
        kind = TYPES.get(vehicle.vehicleType.formFactor)
        if kind is None or not in_bbox(vehicle.lat, vehicle.lon):
            continue
        system_types[vehicle.system.id].add(kind)
        if vehicle.station is None:
            provider(vehicle.system, kind)
            free.add(vehicle.id)
    for station in response.data.stations:
        if not in_bbox(station.lat, station.lon):
            continue
        counts: dict[VehicleType, int] = defaultdict(int)
        for row in station.vehicleTypesAvailable or []:
            if (kind := TYPES.get(row.vehicleType.formFactor)) is not None:
                counts[kind] += row.count
        kinds = set(counts)
        for capacity in station.vehicleTypesCapacity or []:
            kinds.update(
                TYPES[f.formFactor] for f in capacity.vehicleTypes if f.formFactor in TYPES
            )
        if not kinds and len(system_types[station.system.id]) == 1:
            kinds.update(system_types[station.system.id])
        for kind in sorted(kinds):
            available = counts.get(kind)
            if available is None and len(kinds) == 1:
                available = station.numVehiclesAvailable
            stations.append(
                SharingStation(
                    id=f"{station.id}:{kind}" if len(kinds) > 1 else station.id,
                    name=station.name.label(station.id),
                    provider=provider(station.system, kind).name,
                    vehicleType=kind,
                    lat=station.lat,
                    lon=station.lon,
                    vehiclesAvailable=0 if station.isRenting is False else available,
                    docksAvailable=station.numDocksAvailable if len(kinds) == 1 else None,
                )
            )
    return SharingSnapshot(
        updatedAt=now,
        status="ok" if stations or free else "empty",
        providers=sorted(providers.values(), key=lambda row: (row.systemId, row.vehicleType)),
        stations=sorted(stations, key=lambda row: row.id),
        freeFloatingCount=len(free),
        totalAvailableVehicles=len(free) + sum(row.vehiclesAvailable or 0 for row in stations),
    )


async def write_sharing(data_dir: Path, now: datetime) -> int:
    async with detail_client() as client:
        response = await client.post(URL, json={"query": QUERY})
        response.raise_for_status()
    snapshot = parse_sharing(response.json(), now)
    write_snapshot(data_dir / "sharing.json", snapshot.model_dump(mode="json"))
    return len(snapshot.stations) + snapshot.freeFloatingCount
