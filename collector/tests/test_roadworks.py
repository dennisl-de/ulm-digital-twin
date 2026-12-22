"""Unit tests for the BEMaS DATEX II roadworks parser and GeoJSON writer."""

from __future__ import annotations

import asyncio
import json
from datetime import UTC, datetime
from pathlib import Path

from ulm_mining.roadworks import (
    RoadworkRecord,
    build_baustellen_geojson,
    parse_roadworks_stream,
    write_baustellen_geojson,
)


def _situation(
    *,
    situation_id: str = "66771226",
    record_id: str = "66771226-66771228",
    lat: float = 48.40,
    lon: float = 9.99,
    road_number: str = "B10",
    road_name: str = "B10/K9915 Ulm UNI-Nordtangente",
    roadworks_name: str = "Bauphase",
    roadworks_type: str = "Brückenneubau",
    start: str = "2025-11-28T00:00:00.000+01:00",
    end: str = "2029-12-31T23:59:00.000+01:00",
    capacity: str | None = "0.0",
    lane: str | None = "allLanesCompleteCarriageway",
    pos_list: str | None = "48.400000 9.990000 48.410000 10.010000",
) -> str:
    capacity_xml = (
        f"<capacityRemaining>{capacity}</capacityRemaining>" if capacity is not None else ""
    )
    lane_xml = (
        "<impactExtension><impactExtended><laneRestriction>"
        f"<lane>{lane}</lane>"
        "</laneRestriction></impactExtended></impactExtension>"
        if lane is not None
        else ""
    )
    line_xml = (
        "<linearExtension><linearExtended><gmlLineString>"
        f"<posList>{pos_list}</posList>"
        "</gmlLineString></linearExtended></linearExtension>"
        if pos_list is not None
        else ""
    )
    return f"""
    <situation id="{situation_id}">
      <situationRecord id="{record_id}">
        <validity>
          <validityTimeSpecification>
            <overallStartTime>{start}</overallStartTime>
            <overallEndTime>{end}</overallEndTime>
          </validityTimeSpecification>
        </validity>
        <impact>
          {capacity_xml}
          {lane_xml}
        </impact>
        <generalPublicComment>
          <comment><values><value lang="DE">{roadworks_name}</value></values></comment>
          <commentExtension><commentExtended>
            <commentType2>roadworksName</commentType2>
          </commentExtended></commentExtension>
        </generalPublicComment>
        <generalPublicComment>
          <comment><values><value lang="DE">{roadworks_type}</value></values></comment>
          <commentExtension><commentExtended>
            <commentType2>roadworksType</commentType2>
          </commentExtended></commentExtension>
        </generalPublicComment>
        <groupOfLocations xsi:type="Linear">
          <locationForDisplay>
            <latitude>{lat}</latitude>
            <longitude>{lon}</longitude>
          </locationForDisplay>
          <linearWithinLinearElement>
            <linearElement>
              <roadName><values><value lang="de">{road_name}</value></values></roadName>
              <roadNumber>{road_number}</roadNumber>
            </linearElement>
          </linearWithinLinearElement>
          {line_xml}
        </groupOfLocations>
      </situationRecord>
    </situation>
    """


def _document(*situations: str) -> bytes:
    body = "".join(situations)
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<d2LogicalModel xmlns="http://datex2.eu/schema/2/2_0" '
        'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
        f"<payloadPublication>{body}</payloadPublication>"
        "</d2LogicalModel>"
    ).encode()


def test_parses_fields_and_swaps_coordinates() -> None:
    records = parse_roadworks_stream([_document(_situation())])

    assert len(records) == 1
    record = records[0]
    assert record.id == "66771226"
    assert record.source == "mobidata-bw-bemas"
    assert record.city == "ulm"
    assert record.road_number == "B10"
    assert record.road_name == "B10/K9915 Ulm UNI-Nordtangente"
    assert record.roadworks_name == "Bauphase"
    assert record.roadworks_type == "Brückenneubau"
    assert record.start_time == "2025-11-28T00:00:00.000+01:00"
    assert record.end_time == "2029-12-31T23:59:00.000+01:00"
    assert record.latitude == 48.40
    assert record.longitude == 9.99
    # DATEX posList is "lat lon"; GeoJSON must be [lon, lat].
    assert record.line_coords == [[9.99, 48.40], [10.01, 48.41]]

    feature = record.to_feature()
    assert feature["geometry"]["type"] == "LineString"
    assert feature["geometry"]["coordinates"][0] == [9.99, 48.40]
    assert feature["properties"]["road"] == "B10"
    assert feature["properties"]["title"] == "B10/K9915 Ulm UNI-Nordtangente"
    assert feature["properties"]["description"] == "Brückenneubau · Bauphase"


def test_bbox_filter_keeps_only_ulm_area() -> None:
    records = parse_roadworks_stream(
        [
            _document(
                _situation(situation_id="in-ulm", lat=48.40, lon=9.99),
                _situation(situation_id="in-neu-ulm", lat=48.39, lon=10.02),
                _situation(
                    situation_id="in-stuttgart",
                    lat=48.78,
                    lon=9.18,
                    pos_list="48.780000 9.180000 48.790000 9.190000",
                ),
                _situation(
                    situation_id="on-boundary",
                    lat=48.28,
                    lon=9.78,
                    pos_list="48.280000 9.780000 48.290000 9.800000",
                ),
            )
        ]
    )
    assert {record.id for record in records} == {"in-ulm", "in-neu-ulm", "on-boundary"}


def test_restriction_severity_and_point_fallback() -> None:
    record = parse_roadworks_stream(
        [
            _document(
                _situation(
                    capacity="1200.0",
                    lane="lane1",
                    pos_list=None,
                )
            )
        ]
    )[0]

    assert record.severity == "restriction"
    feature = record.to_feature()
    assert feature["geometry"] == {"type": "Point", "coordinates": [9.99, 48.4]}


def test_lane_closure_and_zero_capacity_are_closure() -> None:
    closure_by_lane_no_cap = parse_roadworks_stream(
        [_document(_situation(capacity=None, lane="allLanesCompleteCarriageway"))]
    )[0]
    closure_by_capacity = parse_roadworks_stream(
        [_document(_situation(capacity="0.0", lane=None))]
    )[0]
    open_carriageway_restriction = parse_roadworks_stream(
        [_document(_situation(capacity="1670.0", lane="allLanesCompleteCarriageway"))]
    )[0]
    restriction = parse_roadworks_stream([_document(_situation(capacity="1550.0", lane="lane2"))])[
        0
    ]

    assert closure_by_lane_no_cap.severity == "closure"
    assert closure_by_capacity.severity == "closure"
    assert open_carriageway_restriction.severity == "restriction"
    assert restriction.severity == "restriction"


def test_build_geojson_deduplicates_and_counts() -> None:
    record = RoadworkRecord(
        id="dup-1",
        severity="closure",
        latitude=48.4,
        longitude=9.99,
    )
    payload = build_baustellen_geojson(
        [record, record], generated_at=datetime(2026, 12, 7, 12, 0, tzinfo=UTC)
    )

    assert payload["type"] == "FeatureCollection"
    assert payload["generatedAtIso"] == "2026-12-07T12:00:00Z"
    assert payload["totalCount"] == 1
    assert len(payload["features"]) == 1


def test_write_baustellen_geojson_is_compact(tmp_path: Path) -> None:
    records = parse_roadworks_stream([_document(_situation())])
    total = asyncio.run(
        write_baustellen_geojson(
            tmp_path,
            records=records,
            now=datetime(2026, 12, 7, 12, 0, tzinfo=UTC),
        )
    )

    target = tmp_path / "baustellen.geojson"
    assert target.exists()
    assert total == 1
    payload = json.loads(target.read_text(encoding="utf-8"))
    assert payload["generatedAtIso"] == "2026-12-07T12:00:00Z"
    assert payload["totalCount"] == 1
    assert payload["features"][0]["properties"]["severity"] == "closure"
    assert target.stat().st_size < 60_000


def test_mobilithek_namespaces_and_regional_bbox():
    doc = b"""<d2LogicalModel xmlns="http://datex2.eu/schema/3/d2Payload"
                 xmlns:s="http://datex2.eu/schema/3/situation"
                 xmlns:l="http://datex2.eu/schema/3/locationReferencing">
      <s:situation id="by-b10"><s:situationRecord>
        <l:pointCoordinates><l:latitude>48.41</l:latitude><l:longitude>10.13</l:longitude></l:pointCoordinates>
        <l:roadNumber>B 10</l:roadNumber>
      </s:situationRecord></s:situation>
      <s:situation id="out"><s:situationRecord>
        <l:pointCoordinates><l:latitude>48.51</l:latitude><l:longitude>10.13</l:longitude></l:pointCoordinates>
      </s:situationRecord></s:situation>
    </d2LogicalModel>"""
    records = parse_roadworks_stream([doc], source="mobilithek")
    assert [record.id for record in records] == ["by-b10"]
    assert records[0].to_feature()["properties"]["isMajorBottleneck"] is True
