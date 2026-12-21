# State — Ulm & Neu-Ulm Live Data Hub (v2.2)

- **Tier:** Tier 2 (Public Solo-Production, `dennisl-de/ulm-digital-twin`)
- **Current Milestone:** v2.2 Visual Polish, Performance, Security Hardening & Live Fuel Forecast (Branch `feat/v2-2-polish-perf-fuel-forecast`, awaiting Preview approval)
- **Last Updated:** 2026-12-21

## Completed
- **v2.2 Upgrade (`feat/v2-2-polish-perf-fuel-forecast`):**
  - **Live Fuel Tracking + Tank-Timing Forecast:** Configured `TANKERKOENIG_API_KEY` in GitHub Actions Secrets; harvested 29 live Ulm & Neu-Ulm stations into `data/fuel.json` + `data/2026-12/fuel.parquet`; built deterministic Tank-Timing engine in `collector/src/ulm_mining/analytics.py` (E10/E5/Diesel advice, 24h curve, savings per 50 L, cheapest open stations, brand averages; transparent MTS-K baseline auto-upgrading to measured Ulm hourly/weekly model); added interactive E10/E5/Diesel switcher + color-coded price pills (`1,76⁹`) on `/` and full Tank-Timing studio on `/zahlen`.
  - **Map Visual & Bug Fixes:** Fixed all 11 Ulm parking garage GPS coordinates from `parken-in-ulm.de` (eliminating stacked badges); replaced fixed parking capsule with dynamic 2x Retina auto-sized parking & fuel pills (`map-sprites.ts`); added real German fuel brand emblems (`HEM`, `RAN`, `Esso`, `AVIA`, `bft`, `OMV`, etc.) and fixed wrong EV bolt icon on fuel cards; bound Tailwind v4 `dark:` to `.dark-surface` + styled dark map attribution; fixed `/zahlen` full-width SVG chart aspect ratio and German number formatting.
  - **Performance & Dead Code Pruning:** Cut ~2,000+ lines across `collector/` and `web/` by deleting unused Stage-2 duplicate modules (`autobahn.py`, `mobility_hubs.py`, `river_gauges.py`, `bikes_climate.py`, `swu_gtfs.py`, `regional.py`), `web/data/regional/`, `probe-live.mjs`, `kilo.json`, and streamlining `MapStage.tsx`, `map-sprites.ts`, `environment.ts`, `mobility.ts`, and `EntityKpiCard.tsx`. Fixed MapStage listener leak on Dark/3D toggle, duplicate 2D+3D vehicles in 3D mode, and switched vehicle animation to a visibility-aware adaptive RAF loop.
  - **Public-Repo Security Audit & Hardening:** Verified zero leaked keys/PII in code & full git history; upgraded `next` (16.5.3), `zod` (4.6.7), `vitest` (5.1.2) to 0 `npm audit` vulnerabilities; added HTTP security headers & `outputFileTracingIncludes` in `web/next.config.ts`; bounded `withServerCache` (max 256 entries) + strict `/api/live/trip` regex; removed `innerHTML`; redacted Tankerkönig URL keys in `fuel.py`; hardened `.gitignore` & `harvest.yml`; updated public `README.md`.

## Next
- User review of Vercel Preview URL on PR (`feat/v2-2-polish-perf-fuel-forecast` → `main`) and explicit merge approval.
- Optional: add `TANKERKOENIG_API_KEY` in Vercel Project Environment Variables for 90-second live fuel updates (30-min harvested prices from GitHub Actions work automatically without it).
- Optional: enable Dependabot security updates in GitHub repo settings.
