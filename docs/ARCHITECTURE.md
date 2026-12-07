# Architecture — Ulm & Neu-Ulm Digital Twin

Two-layer 0 €/month architecture separating **long-term open-data archiving (*UlmMining*)** from the **interactive 3D web stage (*Donau-Zwilling*)**.

```
[ Municipal & Federal Open Data APIs (0 €, no API keys) ]
   ├── parken-in-ulm.de + MobiData BW   (13 live garages + 5 Neu-Ulm static catalog)
   ├── api.swu.de (CC-0)                (350 stops Ulm & Neu-Ulm, 15s departures + delays)
   ├── hochwasserzentralen.de (LHP)     (4 regional flood gauges: Donau/Iller/Weihung/Ach)
   ├── datenhub.ulm.de (CC-0 / AT)      (LoRaPark flood ultrasonic, water temp, road ice, Weinhof weather, pax)
   ├── Bright Sky / DWD + Open-Meteo    (Ulm-Mähringen synop weather + European AQI)
   ├── Sensor.Community                 (13+ citizen PM2.5/PM10 air sensors Ulm/Neu-Ulm)
   └── verkehr.autobahn.de              (A7 & A8 roadworks & traffic warnings around Ulm)
                     │
       ┌─────────────┴─────────────┐
       ▼                           ▼
[ Layer 1: collector/ ]     [ Layer 2: web/ ]
  Python 3.12 (uv)            Next.js App Router + MapLibre GL 3D
  GitHub Actions (15 min)     Server-cached API (/api/twin, /api/swu/nearest, /api/geocode)
  Pydantic v2 validation      Reads data/latest-summary.json (+ optional Parquet)
       │                           │
       ▼                           ▼
[ data/ (Git Public Repo) ] [ Vercel Free Tier (0 €) ]
  YYYY-MM/parking.parquet     3 Lenses + UlmMining Archive Tab
  YYYY-MM/transit.parquet     Dark Ops 3D <-> Daylight Civic
  YYYY-MM/environment.parquet Start -> Ziel + SWU Bus Delay Radar
  latest-summary.json
```

## 1. Layer 1 — `collector/` (UlmMining)
- **Language / Tooling:** Python 3.12+, `uv`, `httpx`, `pydantic>=2`, `pyarrow`, `pytest`, `ruff`.
- **Idempotent Partitioned Storage (`data/YYYY-MM/*.parquet`):**
  - `parking.parquet`: `(snapshot_ts_utc, garage_id, name, source, vacant, total, occupancy_pct, status, age_minutes, is_stale)`
  - `transit.parquet`: `(snapshot_ts_utc, stop_number, stop_code, stop_name, city, total_departures, tram_count, bus_count, avg_delay_sec, bus_avg_delay_sec, max_delay_sec, punctual_pct, delayed_over_2m)`
  - `environment.parquet`: `(snapshot_ts_utc, temp_c, condition, precipitation_mm, wind_kmh, visibility_m, road_surface_temp_c, water_temp_c, flood_ultrasonic_mm, lhp_neu_ulm_class, lhp_wiblingen_class, aqi_eu, pm25_mean, pm10_mean, sensor_community_count, weinhof_pax_wifi, a7_a8_roadworks, a7_a8_warnings)`
- **Compression:** Zstd Parquet (~3–5 MB/month total across all 3 tables).
- **Web Bridge (`data/latest-summary.json`):** Compact JSON (< 60 KB) regenerated after each harvest containing archive stats (total snapshots, date span, total Parquet KB), 48h rolling trend points, and **SWU-Mining** punctuality rankings by hub & city (Ulm vs. Neu-Ulm).

## 2. Layer 2 — `web/` (3D MapLibre Twin)
- **Map Engine:** MapLibre GL JS + OpenFreeMap `liberty` style (native `building-3d` `fill-extrusion` layer, 0 €, zero API key, 60 FPS on mobile).
- **Theme Modes:** `Dark Ops 3D` (high-contrast night palette for spatial showcase) and `Daylight Civic` (clean daytime readability).
- **Lenses:**
  1. `Mobilität`: 3D occupancy columns for Ulm garages + static Neu-Ulm references, 9 SWU hubs + Start→Ziel compare, **SWU Bus Delay Radar** (legal traffic proxy), A7/A8 roadworks & warnings.
  2. `Donau & Hochwasser`: 4 LHP official gauges (`Neu-Ulm/Donau`, `Wiblingen/Iller`, `Unterkirchberg/Weihung`, `Blaubeuren/Ach`), Ulmer Donauradweg/Blau ultrasonic sensor, Blau water temp.
  3. `Klima & Luft`: DWD Ulm-Mähringen, Ulmer road-ice sensors (`glatteis`), Weinhof weather station, 13+ Sensor.Community PM2.5/PM10 nodes + Open-Meteo AQI, Weinhof Paxcounter, optional live aircraft toggle (`adsb.lol`).
  4. `UlmMining`: Reads `data/latest-summary.json` to showcase accumulated snapshots, SWU punctuality comparison (Ulm vs. Neu-Ulm), storage compression metrics, and direct Parquet download links.
