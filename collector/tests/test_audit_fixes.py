"""Targeted regression tests for the Iteration 1 Senior Arch Critic audit fixes."""

from __future__ import annotations

import asyncio
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Self
from unittest.mock import patch

import httpx
import pyarrow.parquet as pq
import pytest

from ulm_mining import cli, ev_chargers, rail
from ulm_mining.analytics import build_analytics_payload
from ulm_mining.bike_counters import parse_neu_graph
from ulm_mining.fetchers import _parse_utc
from ulm_mining.fuel import FUEL_SCHEMA, write_fuel_snapshot
from ulm_mining.gauges_hnd import parse_gauges
from ulm_mining.roadworks import _download_roadworks, parse_roadworks_stream
from ulm_mining.storage import (
    PARKING_SCHEMA,
    _append_dedup_parquet,
    archive_rows,
    parse_safe_xml,
    reject_unsafe_xml,
    safe_float,
    write_snapshot,
)


def test_cli_write_detail_snapshots_accepts_int_from_roadworks(tmp_path: Path) -> None:
    now = datetime(2026, 12, 22, 9, 0, tzinfo=UTC)

    async def fake_roadworks(data_dir: Path, *, now: datetime | None = None) -> int:
        assert data_dir == tmp_path
        assert now is not None
        return 7

    async def fake_count(data_dir: Path, ts: datetime) -> int:
        return 1

    with (
        patch.object(cli, "write_baustellen_geojson", side_effect=fake_roadworks),
        patch.object(cli, "write_gauges_hnd", side_effect=fake_count),
        patch.object(cli, "write_ev_chargers", side_effect=fake_count),
        patch.object(cli, "write_sharing", side_effect=fake_count),
        patch.object(cli, "write_city_events", side_effect=fake_count),
        patch.object(cli, "write_bike_counters", side_effect=fake_count),
        patch.object(cli, "write_civic_sensors", side_effect=fake_count),
        patch.object(cli, "write_fuel_snapshot", side_effect=fake_count),
        patch.object(cli, "write_rail_snapshot", side_effect=fake_count),
    ):
        results = asyncio.run(cli._write_detail_snapshots(tmp_path, now))

    assert results == [True] * 9


def test_fuel_redacts_api_key_and_preserves_existing_snapshot(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    now = datetime(2026, 12, 22, 9, 0, tzinfo=UTC)
    fuel_path = tmp_path / "fuel.json"
    sentinel = json.dumps({"status": "live", "station_count": 3, "open_count": 2})
    fuel_path.write_text(sentinel, encoding="utf-8")

    monkeypatch.delenv("TANKERKOENIG_API_KEY", raising=False)
    assert asyncio.run(write_fuel_snapshot(tmp_path, now)) == 0
    assert fuel_path.read_text(encoding="utf-8") == sentinel

    secret = "SUPER_SECRET_TK_KEY_999"
    monkeypatch.setenv("TANKERKOENIG_API_KEY", secret)

    class FailingClient:
        def __init__(self, **kwargs: object) -> None:
            pass

        async def __aenter__(self) -> Self:
            return self

        async def __aexit__(self, *args: object) -> None:
            return None

        async def get(self, url: str, params: dict[str, object]) -> httpx.Response:
            raise httpx.ConnectError(f"failed fetching {url}?apikey={params['apikey']}")

    with (
        patch("ulm_mining.fuel.httpx.AsyncClient", FailingClient),
        pytest.raises(RuntimeError) as exc_info,
    ):
        asyncio.run(write_fuel_snapshot(tmp_path, now))

    assert secret not in str(exc_info.value)
    assert "ConnectError" in str(exc_info.value)


def test_write_snapshot_atomic_and_rejects_nan(tmp_path: Path) -> None:
    target = tmp_path / "snap.json"
    write_snapshot(target, {"ok": True, "value": 1.25})
    assert json.loads(target.read_text(encoding="utf-8")) == {"ok": True, "value": 1.25}
    assert [p.name for p in tmp_path.iterdir()] == ["snap.json"]

    with pytest.raises(ValueError):
        write_snapshot(target, {"bad": float("nan")})
    with pytest.raises(ValueError):
        write_snapshot(target, {"bad": float("inf")})
    # Original valid snapshot remains untouched after rejected write
    assert json.loads(target.read_text(encoding="utf-8")) == {"ok": True, "value": 1.25}
    assert [p.name for p in tmp_path.iterdir()] == ["snap.json"]


def test_append_dedup_parquet_is_atomic_and_archive_rows_uses_utc(tmp_path: Path) -> None:
    # 2027-01-01 00:30+02:00 is 2026-12-31 22:30 UTC -> must archive under 2026-12
    from datetime import timedelta, timezone

    ts_plus2 = datetime(2027, 1, 1, 0, 30, tzinfo=timezone(timedelta(hours=2)))
    row = {
        "snapshot_ts_utc": ts_plus2.astimezone(UTC),
        "garage_id": "g1",
        "name": "Test",
        "source": "parken-in-ulm",
        "vacant": 10,
        "total": 20,
        "occupancy_pct": 50,
        "status": "open",
        "age_minutes": 1,
        "is_stale": False,
    }
    archive_rows(
        tmp_path, "parking", ts_plus2, [row], PARKING_SCHEMA, ("snapshot_ts_utc", "garage_id")
    )
    month_dir = tmp_path / "2026-12"
    assert [p.name for p in month_dir.iterdir()] == ["parking.parquet"]
    assert pq.read_table(month_dir / "parking.parquet").num_rows == 1


def test_fetchers_parse_utc_treats_naive_german_time_as_berlin() -> None:
    fallback = datetime(2026, 1, 1, 0, 0, tzinfo=UTC)
    # Winter (CET, UTC+1)
    assert _parse_utc("2026-01-15 12:00:00", fallback) == datetime(2026, 1, 15, 11, 0, tzinfo=UTC)
    # Summer (CEST, UTC+2)
    assert _parse_utc("2026-07-15 12:00:00", fallback) == datetime(2026, 7, 15, 10, 0, tzinfo=UTC)
    # Explicit offset preserved
    assert _parse_utc("2026-07-15T12:00:00+00:00", fallback) == datetime(
        2026, 7, 15, 12, 0, tzinfo=UTC
    )


def test_safe_float_rejects_bool_nan_and_inf() -> None:
    assert safe_float(True) is None
    assert safe_float(False) is None
    assert safe_float(float("nan")) is None
    assert safe_float(float("inf")) is None
    assert safe_float(float("-inf")) is None
    assert safe_float("1.5") == 1.5
    assert safe_float("invalid") is None


@pytest.mark.parametrize(
    "payload",
    [
        "<!DOCTYPE foo><root/>",
        "<!DOCTYPE><root/>",
        '<?xml version="1.0"?><!doctype root><root/>',
        '<?xml version="1.0"?><!ENTITY xxe "boom"><root/>',
        b"\xff\xfe" + '<!ENTITY xxe "boom"><root/>'.encode("utf-16-le"),
    ],
)
def test_reject_unsafe_xml_blocks_doctype_and_entity(payload: bytes | str) -> None:
    with pytest.raises(ValueError):
        reject_unsafe_xml(payload)
    with pytest.raises(ValueError):
        parse_safe_xml(payload)


def test_parse_safe_xml_enforces_size_limit_and_stream_catches_split_doctype() -> None:
    with pytest.raises(ValueError):
        parse_safe_xml("<root>" + ("a" * 100) + "</root>", max_bytes=50)

    split_chunks = [b'<?xml version="1.0"?><!DOC', b"TYPE foo><d2LogicalModel/>"]
    with pytest.raises(ValueError):
        parse_roadworks_stream(split_chunks)


def test_mobilithek_rejects_non_https_url() -> None:
    with pytest.raises(ValueError, match="https"):
        _download_roadworks("http://example.com/roadworks.xml", source="mobilithek")


def test_analytics_preserves_zero_open_count_and_e5_only_rows(tmp_path: Path) -> None:
    now = datetime(2026, 12, 22, 2, 0, tzinfo=UTC)
    fuel_snap = {
        "updated_at_iso": "2026-12-22T02:00:00Z",
        "status": "live",
        "station_count": 1,
        "open_count": 0,
        "median_e5": 1.809,
        "cheapest_e5": 1.809,
        "stations": [
            {
                "id": "st-closed",
                "name": "Night Closed",
                "brand": "TEST",
                "is_open": False,
                "e5": 1.809,
                "e10": None,
                "diesel": None,
            }
        ],
    }
    write_snapshot(tmp_path / "fuel.json", fuel_snap)
    _append_dedup_parquet(
        tmp_path / "2026-12" / "fuel.parquet",
        [
            {
                "snapshot_ts_utc": now,
                "station_id": "st-e5",
                "name": "E5 Only",
                "brand": "TEST",
                "place": "Ulm",
                "is_open": True,
                "e5": 1.799,
                "e10": None,
                "diesel": None,
            }
        ],
        FUEL_SCHEMA,
        ("snapshot_ts_utc", "station_id"),
    )
    payload = build_analytics_payload(tmp_path, now)
    assert payload["fuel"]["latest"]["openCount"] == 0
    assert payload["fuel"]["latest"]["medianE5"] == 1.809
    assert payload["fuel"]["byBrand"][0]["avgE5"] == 1.809
    assert payload["fuel"]["weekdayCurve"][0]["samples"] == 1
    assert payload["archive"]["totalSnapshots"] == 1


def test_gauges_hnd_handles_malformed_cells_without_crashing() -> None:
    html = """<table>
      <tr><td><a href="/pegel/neu-ulm-123">Neu-Ulm</a></td><td>Donau</td>
        <td>22.12. 10:00</td><td>k.A.</td><td>+0</td><td>-</td></tr>
      <tr><td><a href="/pegel/ulm-456">Ulm</a></td><td>Blau</td>
        <td>22.12. 10:00</td><td>n/a</td><td>+0</td><td>err</td></tr>
    </table>"""
    neu, ulm = parse_gauges(html)
    assert (neu.waterLevelCm, neu.dischargeM3s) == (None, None)
    assert (ulm.waterLevelCm, ulm.dischargeM3s) == (None, None)


def test_rail_preserves_existing_snapshot_when_keys_unset_and_propagates_cancel(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    now = datetime(2026, 12, 22, 9, 0, tzinfo=UTC)
    rail_path = tmp_path / "rail.json"
    sentinel = json.dumps({"status": "live", "departures": []})
    rail_path.write_text(sentinel, encoding="utf-8")

    monkeypatch.delenv("DB_CLIENT_ID", raising=False)
    monkeypatch.delenv("DB_API_KEY", raising=False)
    assert asyncio.run(rail.write_rail_snapshot(tmp_path, now)) == 0
    assert rail_path.read_text(encoding="utf-8") == sentinel

    monkeypatch.setenv("DB_CLIENT_ID", "id")
    monkeypatch.setenv("DB_API_KEY", "key")

    async def fake_gather(*coros: object, return_exceptions: bool = False) -> list[object]:
        for c in coros:
            if asyncio.iscoroutine(c):
                c.close()
        return [asyncio.CancelledError(), []]

    with (
        patch("ulm_mining.rail.asyncio.gather", side_effect=fake_gather),
        pytest.raises(asyncio.CancelledError),
    ):
        asyncio.run(rail.write_rail_snapshot(tmp_path, now))


def test_bike_counters_ignores_malformed_next_flight_chunks() -> None:
    html = (
        "<script>self.__next_f.push([1, broken])</script>"
        "<script>self.__next_f.push([1])</script>"
        "<script>self.__next_f.push([1, 123])</script>"
    )
    with pytest.raises(ValueError, match="Kasernstraße"):
        parse_neu_graph(html)


def test_ev_chargers_enforces_page_cap(tmp_path: Path) -> None:
    now = datetime(2026, 12, 22, 9, 0, tzinfo=UTC)

    def serve(request: httpx.Request) -> httpx.Response:
        offset = int(request.url.params["offset"])
        return httpx.Response(
            200,
            json={
                "items": [
                    {
                        "id": f"loc-{offset}",
                        "coordinates": {"latitude": 48.40, "longitude": 9.99},
                        "evses": [],
                    }
                ],
                "total_count": 99999,
                "next_offset": offset + 1,
            },
        )

    client = httpx.AsyncClient(transport=httpx.MockTransport(serve))
    with (
        patch.object(ev_chargers, "MAX_PAGES", 3),
        patch.object(ev_chargers, "detail_client", return_value=client),
        pytest.raises(ValueError, match="page cap"),
    ):
        asyncio.run(ev_chargers.write_ev_chargers(tmp_path, now))
