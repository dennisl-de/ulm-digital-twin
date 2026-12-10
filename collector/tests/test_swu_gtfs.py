from io import BytesIO
from zipfile import ZipFile

import pytest

from ulm_mining.swu_gtfs import parse_network


def gtfs(**tables: str) -> bytes:
    buffer = BytesIO()
    with ZipFile(buffer, "w") as archive:
        for name, csv in tables.items():
            archive.writestr(f"{name}.txt", csv)
    return buffer.getvalue()


def test_imports_only_listed_routes_with_service_in_2027():
    contents = gtfs(
        calendar=(
            "service_id,start_date,end_date,friday\n"
            "old,20260101,20261231,1\n2027,20270101,20271231,1\n"
        ),
        calendar_dates="service_id,date,exception_type\nnight,20270102,1\n",
        trips="route_id,service_id\nold,old\nnight,night\nactive,2027\nother,2027\n",
        routes="route_id,route_short_name\nactive,2\nold,3\nnight,N9\nother,999\n",
    )
    assert parse_network(contents) == {"validThrough": "2027-12-31", "lines": ["2", "N9"]}


def test_rejects_an_archive_without_published_2027_service():
    contents = gtfs(
        calendar_dates="service_id,date,exception_type\nold,20261231,1\n",
        trips="route_id,service_id\ntram,old\n",
        routes="route_id,route_short_name\ntram,2\n",
    )
    with pytest.raises(ValueError, match="planned SWU routes"):
        parse_network(contents)


def test_excludes_removed_service_dates():
    contents = gtfs(
        calendar="service_id,start_date,end_date,saturday\na,20270102,20270109,1\n",
        calendar_dates="service_id,date,exception_type\na,20270109,2\n",
        trips="route_id,service_id\ntram,a\n",
        routes="route_id,route_short_name\ntram,2\n",
    )
    assert parse_network(contents) == {"validThrough": "2027-01-02", "lines": ["2"]}
