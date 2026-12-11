"""Shared boundary settings for the regional detail snapshots."""

import httpx

BBOX = {"lat_min": 48.33, "lat_max": 48.46, "lon_min": 9.88, "lon_max": 10.10}


def in_bbox(lat: float, lon: float) -> bool:
    return BBOX["lat_min"] <= lat <= BBOX["lat_max"] and BBOX["lon_min"] <= lon <= BBOX["lon_max"]


def detail_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(
        timeout=15,
        headers={"User-Agent": "UlmMining/2.0 (+https://github.com/dennisl-de/ulm-digital-twin)"},
    )
