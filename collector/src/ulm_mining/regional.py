"""Run independent regional feeds alongside the existing hourly harvest."""

import asyncio
import logging
from datetime import datetime
from pathlib import Path

import httpx

from ulm_mining.autobahn import collect_autobahn
from ulm_mining.bikes_climate import collect_bikes_climate
from ulm_mining.events import collect_events
from ulm_mining.mobility_hubs import collect_mobility
from ulm_mining.river_gauges import collect_rivers
from ulm_mining.roadworks import write_baustellen_geojson

logger = logging.getLogger(__name__)


async def harvest_region(data_dir: Path, now: datetime) -> dict[str, bool]:
    async with httpx.AsyncClient(headers={"User-Agent": "UlmDigitalTwin/1.0"},
                                 follow_redirects=False) as client:
        jobs = {
            "roadworks": write_baustellen_geojson(data_dir, now=now),
            "autobahn": collect_autobahn(client, data_dir, now),
            "mobility": collect_mobility(client, data_dir, now),
            "rivers": collect_rivers(client, data_dir, now),
            "bikes_climate": collect_bikes_climate(client, data_dir, now),
            "events": collect_events(client, data_dir, now),
        }
        results = await asyncio.gather(*jobs.values(), return_exceptions=True)

    status = {}
    for name, result in zip(jobs, results, strict=True):
        if isinstance(result, BaseException):
            logger.warning("Regional collector %s failed: %s", name, type(result).__name__)
            status[name] = False
        else:
            status[name] = result is not False
    return status
