"""Strict Pydantic v2 data models for the UlmMining archive."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class ParkingRecord(BaseModel):
    snapshot_ts_utc: datetime
    garage_id: str
    name: str
    source: Literal["parken-in-ulm", "mobidata-bw"]
    vacant: int = Field(ge=0)
    total: int = Field(gt=0)
    occupancy_pct: int = Field(ge=0, le=100)
    status: Literal["open", "low", "critical", "full_or_closed"]
    age_minutes: int = Field(ge=0)
    is_stale: bool


class TransitHubRecord(BaseModel):
    snapshot_ts_utc: datetime
    stop_number: int
    stop_code: str
    stop_name: str
    city: Literal["ulm", "neu-ulm"]
    total_departures: int = Field(ge=0)
    tram_count: int = Field(ge=0)
    bus_count: int = Field(ge=0)
    avg_delay_sec: int = Field(ge=0)
    bus_avg_delay_sec: int | None = Field(default=None, ge=0)
    max_delay_sec: int = Field(ge=0)
    punctual_pct: int = Field(ge=0, le=100)
    delayed_over_2m: int = Field(ge=0)


class EnvironmentRecord(BaseModel):
    snapshot_ts_utc: datetime
    temp_c: float | None = None
    condition: str | None = None
    precipitation_mm: float | None = None
    wind_kmh: float | None = None
    visibility_m: int | None = None
    road_surface_temp_c: float | None = None
    weinhof_temp_c: float | None = None
    water_temp_c: float | None = None
    flood_ultrasonic_mm: int | None = None
    lhp_neu_ulm_class: int | None = None
    lhp_wiblingen_class: int | None = None
    lhp_max_class: int | None = None
    aqi_eu: int | None = None
    pm25_mean: float | None = None
    pm10_mean: float | None = None
    sensor_community_count: int = 0
    weinhof_pax_wifi: int | None = None
    a7_a8_roadworks: int = 0
    a7_a8_warnings: int = 0


class HarvestBundle(BaseModel):
    snapshot_ts_utc: datetime
    parking: list[ParkingRecord] = Field(default_factory=list)
    transit: list[TransitHubRecord] = Field(default_factory=list)
    environment: EnvironmentRecord
    feed_status: dict[str, Literal["ok", "degraded", "error"]] = Field(default_factory=dict)
