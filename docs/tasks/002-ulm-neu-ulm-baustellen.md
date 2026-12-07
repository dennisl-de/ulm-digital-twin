# Task 002: Ulm & Neu-Ulm Baustellen (Roadworks & Closures Layer)

> **Recommended Smart-Delegation Tier:** Tier 2 (`opencode run --model opencode-go/deepseek-v4.1-flash`) + Architect review.

## Goal
Surface live urban & regional roadworks/closures across Ulm & Neu-Ulm on the 3D map and warn when active Baustellen lie near a user's A→B route — at 0 €/month without downloading 21 MB XML files per browser request.

## Scope (Do)
- Extend `collector/` (*UlmMining*) to fetch **MobiData BW BEMaS Roadworks** (`https://api.mobidata-bw.de/datasets/traffic/roadworks/roadworks_svzbw.datex2.xml`, 0 €, no key) during the 15-min GitHub Actions harvest:
  - Stream/parse DATEX II XML efficiently (`xml.etree.ElementTree.iterparse`), filter strictly to the Ulm / Neu-Ulm / Alb-Donau bounding box (`48.28..48.52, 9.78..10.22`), deduplicate, and write a compact `data/baustellen.geojson` (< 60 KB) containing `{ id, source, city, road, title, description, severity, startDate, endDate, geometry }`.
  - Optionally merge **Mobilithek / BayernInfo ArbIS** (Neu-Ulm / Bayern) if `MOBILITHEK_BAUSTELLEN_URL` env var is configured, plus Autobahn A7/A8 roadworks already fetched.
- Add `web/src/lib/feeds/roadworks.ts` to read `data/baustellen.geojson` (remote `ULMMINING_DATA_BASE_URL` or local `../data/baustellen.geojson`) with Zod validation.
- Display Baustellen as clean toggleable markers/lines on `TwinMap3D.tsx` (with click inspector showing road, timeframe, closure type, and source) + filterable list in the Mobility lens.
- Add pure helper `findRoadworksNearRoute(routeCoords, roadworks, maxMeters=150)` with unit tests so A→B routing warns about Baustellen along the chosen street!

## Out of Scope (Do NOT Touch)
- Do NOT download the 21 MB BEMaS XML inside Next.js runtime API routes (must be pre-filtered by `collector/` into `data/baustellen.geojson`).
- Do NOT scrape non-open websites without permission.

## Target Files & Interfaces
- Create: `collector/src/ulm_mining/roadworks.py` + `collector/tests/test_roadworks.py`
- Edit: `collector/src/ulm_mining/cli.py`, `collector/src/ulm_mining/storage.py`
- Create: `web/src/lib/feeds/roadworks.ts` + `web/src/lib/routing/roadworks-intersect.test.ts`
- Edit: `web/src/lib/twin-service.ts`, `web/src/components/TwinMap3D.tsx`, `web/src/components/TwinDashboard.tsx`

## Acceptance Criteria
- [ ] `collector` parses BEMaS XML into a valid, compact `data/baustellen.geojson` (< 100 KB) containing real Ulm-area Baustellen.
- [ ] `web/` loads `baustellen.geojson` in < 50 ms without hitting the 21 MB upstream XML.
- [ ] Baustellen appear cleanly on the 3D map with timeframe/road details and are flagged when near an active A→B route.
- [ ] Both `uv run pytest` + `uv run ruff check .` and `npm run check` pass.

## Verification Commands
- Collector: `cd collector; uv run ruff check .; uv run pytest; uv run ulm-mining harvest --data-dir ../data`
- Web: `cd web; npm run check`

## Stop & Ask Triggers
Stop immediately and ask if:
- BEMaS XML schema namespaces vary across situations and yield 0 Ulm items (inspect real XML sample first).
- Bayern/Neu-Ulm Mobilithek feed requires auth headers beyond a simple URL/token.
