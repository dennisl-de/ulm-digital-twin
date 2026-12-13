# State — Ulm & Neu-Ulm Live Data Hub (v2.1)

- **Tier:** Tier 2 (Solo-Production, `active/ulm-digital-twin`)
- **Current Milestone:** v2.1 Models, Full Routes, Weather App, Traffic & Ulm Bikes (Branch `feat/v2-1-models-routes-weather-bikes`, awaiting Preview approval)
- **Last Updated:** 2026-12-13

## Completed
- **v2.1 Upgrade (`feat/v2-1-models-routes-weather-bikes`):**
  - **Private Data Moat:** Removed public `Parquet-Archiv` tab and raw `.parquet` / GitHub download links from `/zahlen` and `InfoModal` while adding an interactive `Tank-Timing` advisor tab.
  - **Full Vehicle Line + Stop Ticks:** Added `/api/live/trip?tripId=...` (Transitous full itinerary, precision-7 polyline + all stops) drawing the complete line from origin to final destination with colored perpendicular stop ticks and a scrollable stop timeline inside `EntityKpiCard`.
  - **2D Top-Down & 3D GPU Vehicle Models + Modern Icon Overhaul:** Zoom-adaptive vehicles (sleek arrows far out → bespoke 2× retina top-down SWU Elektrobus, Tram, ICE, RE, FlixBus models zoomed in ≥ 13.6) plus zero-dependency GPU-extruded 3D moving vehicles in 3D mode (`fill-extrusion`), modern P-capsule parking pills, custom badges for every layer, and SVG `BrandEmblem` icons (Tesla, Shell, EnBW, SWU, IONITY, Aral, JET, ALDI, Lidl, EWE Go).
  - **Exclusive Focus + Explore-All Mode & Instant City-Pulse:** Top bar switches cleanly between focused single topics (`ÖPNV`, `Stau`, `Parken`, `Tanken`, `Laden`, `Rad`, `Wetter`, `Wasser`, `Luft`, `Flug`, `Baustellen`, `IoT`) with smart camera framing + auto-clear stale popups, or `Alle` (explore everything around you). City-Pulse prefetches silently for 0-ms open with a hero **Stadt-Stress-Score (0–100)** ring and 4 large-icon KPI tiles (ÖPNV, Parken, Stau, Wetter).
  - **Fixed Rain Radar + 12h Weather App + Live Traffic + Ulm Bike Counter:** Fixed RainViewer tile cap (`maxzoom: 7`) with multi-frame radar playback + Bright Sky 12h hourly forecast dock; added live urban `Stau` street corridors from real-time bus delays & closures; cracked live Ulm `Blautal Lupferbrücke` bike counter via MobiData BW Eco-Counter v2 alongside Neu-Ulm `Kasernstraße` + live `swu2go` e-fleet with battery % & range.
- **v2.0 Live on `main` (`9fa4919`):** Clean-slate 2D-first 60-FPS live hub, split lazy APIs, `/zahlen` analytics, and 30-min Collector v2.

## Next
- User review of Vercel Preview URL on PR (`feat/v2-1-models-routes-weather-bikes` → `main`) and explicit merge approval.
- Add optional free API keys later in GitHub Actions Secrets + Vercel Env Vars:
  - `TANKERKOENIG_API_KEY` (live fuel prices + hourly Tank-Timing curve)
  - `DB_CLIENT_ID` & `DB_API_KEY` (official DB Timetables Ulm Hbf & Neu-Ulm archiving)
  - `MOBILITHEK_API_KEY` / `MOBILITHEK_BAUSTELLEN_URL` (BayernInfo Neu-Ulm roadworks)
