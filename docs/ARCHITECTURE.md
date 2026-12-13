# Architecture — Ulm & Neu-Ulm Live Data Hub (v2)

Two-layer 0 €/month architecture uniting **continuous open-data archiving (*UlmMining*)** with a **zero-bloat 2D-first 60-FPS live web engine** and an **interactive `/zahlen` analytics workspace**.

```
[ Official & Open Data Feeds (0 €/month) ]
   ├── api.transitous.org (DELFI/MobiData BW)  (Live Trams, Buses, RE/RB, ICE polylines + RT delays)
   ├── api.swu.de (CC-0)                       (350 stops Ulm & Neu-Ulm live departures + fallback)
   ├── DB API Marketplace (Free Key, optional) (Ulm Hbf & Neu-Ulm official rail boards + delays)
   ├── parken-in-ulm.de + MobiData BW          (13 live Ulm garages + 5 Neu-Ulm static catalog)
   ├── Tankerkönig (CC BY 4.0 Free Key, opt.)  (Live E5/E10/Diesel fuel prices Ulm & Neu-Ulm)
   ├── MobiData BW OCPDB + GBFS                (609 EV chargers + swu2go/Flinkster/conficars)
   ├── LHP + HND Bayern + Datenhub Ulm         (Donau/Iller/Blau gauges, water temp, ultrasonic)
   ├── Bright Sky (DWD) + RainViewer + Open-Meteo (Weather, live DWD radar tiles, AQI, UV)
   ├── Sensor.Community + OpenSenseMap + BfS ODL  (PM2.5/PM10 air sensors + 12 gamma probes)
   ├── Energy-Charts (Fraunhofer ISE)          (Live DE-LU spot electricity price + renewables %)
   ├── datenhub.ulm.de (KLUGA & LoRaPark)      (Glatteis, Weinhof weather, Paxcounter, CO2, temp)
   ├── adsb.lol                                (Live aircraft & Christoph 22 rescue helicopter)
   └── BEMaS + Mobilithek + Autobahn + NINA    (Roadworks Ulm/Neu-Ulm, A7/A8, BBK alerts)
                     │
       ┌─────────────┴─────────────┐
       ▼                           ▼
[ Layer 1: collector/ ]     [ Layer 2: web/ ]
  Python 3.12 (uv)            Next.js App Router + MapLibre GL 2D
  GitHub Actions (30 min)     Split Lazy APIs:
  Pydantic v2 validation        /api/live/vehicles  (20s cache)
  Zstd Parquet + analytics      /api/live/pulse     (45s cache)
                                /api/live/layer/[id](45-120s cache)
                                /api/analytics      (reads data/analytics.json)
       │                           │
       ▼                           ▼
[ data/ (Git Public Repo) ] [ Vercel Free Tier (0 €) ]
  YYYY-MM/*.parquet           /        -> 2D 60-FPS Live Map + KPI Cards
  analytics.json (< 80 KB)    /zahlen  -> Interactive Time-Series Dashboard
  civic-sensors.json, fuel.json, rail.json, latest-summary.json
```

## 1. Layer 1 — `collector/` (UlmMining v2)
- **Tooling:** Python 3.12+, `uv`, `httpx`, `pydantic>=2`, `pyarrow`, `pytest`, `ruff`.
- **Idempotent Monthly Zstd Parquet (`data/YYYY-MM/*.parquet`):**
  - Core tables: `parking.parquet`, `transit.parquet`, `environment.parquet`, `river_gauges.parquet`, `autobahn.parquet`, `climate.parquet`, `roadworks_stats.parquet`.
  - v2 tables: `fuel.parquet` (Tankerkönig prices), `rail.parquet` (DB Ulm Hbf / Neu-Ulm departures & delays), `civic.parquet` (Energy-Charts spot price/renewables, BfS ODL radiation, KLUGA/LoRaPark IoT).
- **Precomputed Web Analytics (`data/analytics.json`):** Compact JSON (< 80 KB) generated from Parquet on each harvest with garage 24h/7d curves, 60-min live trend (`deltaPerHour`), automatic weekday×hour parking forecasts (unlocked automatically once ≥ 14 days of history exist), SWU punctuality Ulm vs. Neu-Ulm, fuel price-by-hour curve, and environment/energy timelines.

## 2. Layer 2 — `web/` (Zero-Bloat 2D-First Live Map + `/zahlen`)
- **Zero Heavy 3D Deps:** Only `maplibre-gl`, `lucide-react`, `zod`, `next`, `react`. Starts in crisp 2D (`pitch: 0`), with native zero-dependency 2D↔3D building extrusion & BW/BY DOP20 aerial toggles.
- **60-FPS Vehicle Motion Engine (`src/lib/transit/interpolate.ts` + `MapStage.tsx`):** Pure polyline-distance interpolation advancing every live tram, bus, regional train, and ICE smoothly at 60 FPS on a native WebGL GeoJSON layer.
- **Lazy Layer Loading:** Only `ÖPNV` (live moving vehicles) loads on startup; all other 9 layers (`Parken`, `Tanken`, `Laden`, `Wasser`, `Luft & Strahlung`, `Regenradar`, `Luftraum`, `Baustellen`, `IoT`) fetch on demand only when toggled ON.
- **KPI-First UI:** Zero text walls. Radial SVG gauges, tabular numbers, sparklines, and status dots deliver 3-second clarity; all feed health, licenses, and data-gap transparency live behind a compact `(i)` modal.
