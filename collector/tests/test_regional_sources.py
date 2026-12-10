from ulm_mining.bikes_climate import parse_sensor_community
from ulm_mining.mobility_hubs import parse_discovery, parse_stations
from ulm_mining.river_gauges import parse_gauges


def test_gbfs_discovery_and_unknown_station_availability():
    assert parse_discovery({"data": {"de": {"feeds": [
        {"name": "station_information", "url": "https://example.test/locations"},
        {"name": "station_status", "url": "http://example.test/status"},
    ]}}}) == {"station_information": "https://example.test/locations"}
    info = {"data": {"stations": [{"station_id": "site", "name": "Ort",
                                    "lat": 48.39, "lon": 10.02}]}}
    result = parse_stations(info, {"data": {"stations": []}}, "SWU")
    assert result[0]["available"] is None


def test_pegel_measurements_remain_unknown_when_only_alert_class_is_published():
    rows = parse_gauges({"features": [{"properties": {"name": "Neu-Ulm", "water": "Donau",
                               "lhpClass": 0, "dischargeM3s": 57.4}},
                                    {"properties": {"name": "Donauwörth", "water": "Donau"}}]})
    assert rows[0]["id"] == "neu-ulm-donau"
    assert rows[0]["waterLevelCm"] is None
    assert rows[0]["dischargeM3s"] == 57.4
    assert len(rows) == 1


def test_sensor_community_uses_native_values_and_region():
    sample = {"sensor": {"id": 14}, "location": {"latitude": "48.39", "longitude": "9.99"},
              "timestamp": "2026-12-10 10:00:00",
              "sensordatavalues": [{"value_type": "P1", "value": "23.5"},
                                   {"value_type": "P2", "value": "12.0"}]}
    results = parse_sensor_community([sample, {**sample, "location": {
        "latitude": 51.0, "longitude": 10.0,
    }}])
    assert len(results) == 1
    assert results[0].pm10 == 23.5
    assert results[0].pm25 == 12
    assert results[0].temperature_c is None
