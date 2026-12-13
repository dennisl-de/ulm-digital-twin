# State — Ulm & Neu-Ulm Live Data Hub (v2)

- **Tier:** Tier 2 (Solo-Production, `active/ulm-digital-twin`)
- **Current Milestone:** v2 Clean-Slate 2D-First Live Engine (Branch `feat/v2-live-2d-engine`, awaiting Preview approval)
- **Last Updated:** 2026-12-13

## Completed
- **v2 2D-First Rewrite (`feat/v2-live-2d-engine`):**
  - Dropped heavy `@deck.gl/*`, `@loaders.gl/*`, `mapillary-js`, 3D DEM terrain, and A→B routing; cut `web/src/` by ~59 % (13,131 → ~5,370 LOC) and statically prerendered `/` with instant 2D MapLibre startup (`pitch: 0`), while keeping zero-dependency native 2D↔3D building extrusion + BW/BY DOP20 aerial toggles.
  - **60-FPS Live Transit Engine:** Added `api.transitous.org` (DELFI / MobiData BW GTFS + GTFS-RT, 0 €, zero key) with precision-5 polyline decoding and pure O(N) vehicle interpolation (`src/lib/transit/interpolate.ts`) rendering live SWU trams, buses, RE/RB, ICE/IC, and FlixBus moving smoothly on real routes with real-time delay correction and corridor highlight on click.
  - **Split Lazy Layer APIs:** Replaced monolithic `/api/twin` with `/api/live/vehicles`, `/api/live/pulse`, `/api/live/layer/[id]` (10 on-demand layers: ÖPNV, Parken, Tanken, Laden, Wasser, Luft & BfS ODL Strahlung, RainViewer Regenradar, adsb.lol Luftraum + Christoph 22, Baustellen & NINA, Datenhub IoT & Energy-Charts), and `/api/analytics`.
  - **Zero-Text KPI-First UI:** Instant 3-second visual City-Pulse grid, SVG DonutGauge + Sparkline + hourly trend Entity KPI cards (with automatic 14-day weekday×hour parking forecast gate), subtle geolocation prompt + 1-tap recenter, and hidden-until-clicked `(i)` source/transparency modal.
  - **Interactive `/zahlen` Dashboard:** Custom hover SVG time-series charts, 24h/7d/All range switcher, per-garage matrix, Ulm vs. Neu-Ulm SWU punctuality comparison, climate/energy stats, and direct Parquet downloads.
  - **Collector v2 (`UlmMining`):** Added `civic_feeds.py` (BfS ODL gamma, Energy-Charts electricity price/renewables, OpenSenseMap, Datenhub KLUGA/LoRaPark → `civic.parquet`), `fuel.py` (Tankerkönig → `fuel.parquet`), `rail.py` (DB Timetables → `rail.parquet`), and `analytics.py` (`data/analytics.json`), with 30-min GitHub Actions harvest cadence.
- **Verified:** `collector` (32/32 `pytest`, `ruff` clean), `web` (`tsc --noEmit`, 11/11 `vitest`, `next build` clean), and live Chromium browser QA on `/` and `/zahlen` (zero JS/WebGL errors).

## Next
- User review of Vercel Preview URL on PR (`feat/v2-live-2d-engine` → `main`) and explicit merge approval.
- Add optional free API keys in GitHub Actions Secrets + Vercel Env Vars:
  - `TANKERKOENIG_API_KEY` (live fuel prices + historical price curve)
  - `DB_CLIENT_ID` & `DB_API_KEY` (official DB Timetables Ulm Hbf & Neu-Ulm archiving)
  - `MOBILITHEK_API_KEY` / `MOBILITHEK_BAUSTELLEN_URL` (BayernInfo Neu-Ulm roadworks)
