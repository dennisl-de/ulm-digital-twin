import httpx
import pyarrow.parquet as pq
import pytest

from ulm_mining.autobahn import collect_autobahn, parse_autobahn


def element(identifier, lat="48.40", lon="10.02", **fields):
    return {"identifier": identifier, "coordinate": {"lat": lat, "long": lon}, **fields}


def test_only_regional_coordinates_and_https_webcams():
    data = {"webcam": [
        element("valid", imageurl="https://verkehr.autobahn.de/example.jpg"),
        element("far", lat="48.56", imageurl="https://verkehr.autobahn.de/example.jpg"),
        element("unsafe", imageurl="http://verkehr.autobahn.de/example.jpg"),
        element("blocked", isBlocked="true", imageurl="https://verkehr.autobahn.de/example.jpg"),
        element("absent", lat=None),
    ]}
    assert [row["id"] for row in parse_autobahn(data, "A7", "webcam")] == ["A7-webcam-valid"]


def test_partial_feed_writes_snapshot_and_deduplicates_same_hour(tmp_path):
    import asyncio
    import json
    from datetime import UTC, datetime

    def serve(request):
        if request.url.path.endswith("/warning"):
            return httpx.Response(200, json={"warning": [element("warning")]})
        return httpx.Response(503)

    async def harvest():
        async with httpx.AsyncClient(transport=httpx.MockTransport(serve)) as client:
            fixed = datetime(2026, 12, 10, 8, tzinfo=UTC)
            assert await collect_autobahn(client, tmp_path, fixed)
            assert await collect_autobahn(client, tmp_path, fixed)

    asyncio.run(harvest())
    snapshot = json.loads((tmp_path / "autobahn.json").read_text())
    assert snapshot["successfulFeeds"] == 2
    table = pq.read_table(tmp_path / "2026-12" / "autobahn.parquet")
    assert table.num_rows == 2


def test_invalid_payload_cannot_be_treated_as_an_empty_feed():
    with pytest.raises((ValueError, KeyError)):
        parse_autobahn({"unrelated": []}, "A7", "warning")
