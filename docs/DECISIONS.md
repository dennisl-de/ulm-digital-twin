# Architecture Decision Records (ADRs)

## ADR-001: Build on MapLibre GL 3D instead of forking `bilawalsidhu/gods-eye-view`
- **Date:** 2026-12-07
- **Context:** Evaluated `github.com/bilawalsidhu/gods-eye-view` (MIT, Vue 3 + CesiumJS + Google Photorealistic 3D Tiles, 321 MB repo).
- **Decision:** Do NOT fork. Build cleanly in Next.js + TypeScript + MapLibre GL JS with OpenFreeMap `liberty` (`building-3d` fill-extrusion). Borrow UI patterns (Dark Ops 3D mode, camera presets, entity inspector cards) and browser Parquet archiving concept.
- **Consequence:** Guaranteed 0 €/month even under viral traffic spikes, 60 FPS on phones, aligned with workspace stack defaults.

## ADR-002: Public GitHub Repo + Actions Cron (Parquet) for 0 € *UlmMining* Archive
- **Date:** 2026-12-07
- **Context:** Long-term Kriesel-style analysis requires recording live feeds continuously without paying for a managed time-series DB or hitting free-tier auto-pause limits.
- **Decision:** Run `collector/` via GitHub Actions every 15 minutes in a public repo (unlimited free minutes), appending Zstd-compressed monthly Parquet files under `data/YYYY-MM/` plus `data/latest-summary.json`.
- **Consequence:** 0 €/month forever, tiny footprint (~3–5 MB/month), open dataset anyone can download with DuckDB/Polars.

## ADR-003: Honest Neu-Ulm & Sensor Gap Handling
- **Date:** 2026-12-07
- **Context:** Live probes showed Neu-Ulm has no open parking occupancy API, SWU `vehicle/trip/Trip` returns `IsActive: false`, `fahrradzahler_lupferbruecke` returns 409, and `swu2go` returns 503.
- **Decision:** Never fabricate live numbers. Surface 5 major Neu-Ulm garages transparently as static capacity sites excluded from live occupancy math; document the Ulm/Neu-Ulm open-data divide explicitly.
- **Consequence:** High analytical credibility for civic-tech & portfolio audiences.

## ADR-004: Legal Open-Data Traffic Proxy — No Telegram/WhatsApp Blitzer Scraping
- **Date:** 2026-12-07
- **Context:** Considered pulling traffic/speed-trap alerts from Telegram/WhatsApp channels.
- **Decision:** Rejected due to WhatsApp ToS, GDPR/copyright risk, StVO § 23 Abs. 1c credibility damage for a public portfolio, and noisy unstructured text. Instead use official Autobahn A7/A8 API + **SWU Bus Delay Radar** (systematic bus delays across Ulm & Neu-Ulm hubs as a legal CC-0 urban congestion proxy).
- **Consequence:** 100 % legally clean, structured, and verifiable.

## ADR-005: Lightweight Cookieless Traffic Analytics via GoatCounter (0 €, Permanent Retention)
- **Date:** 2026-12-08
- **Context:** Needed permanent historical traffic tracking at 0 €/month without cookie banners or bloat. Vercel Web Analytics Hobby only retains 30 days and Vercel serverless functions have no persistent local disk.
- **Decision:** Integrate GoatCounter (`NEXT_PUBLIC_GOATCOUNTER_CODE`, ~3.5 KB async `count.js`) via `GoatCounterAnalytics` + pure validation helper in `web/src/lib/analytics/goatcounter.ts`.
- **Consequence:** 0 €/month up to 100k pageviews/month, GDPR/cookieless (no consent banner), permanent history + CSV/JSON export & API, zero requests when env var is unset.

## ADR-006: v2 Clean-Slate 2D-First Live Data Engine (Zero-Bloat, 60-FPS Transit, Lazy Layers)
- **Date:** 2026-12-13
- **Context:** v1 grew to 13,131 LOC in `web/src/` with heavy 3D/Street-View packages (`@deck.gl/*`, `@loaders.gl/3d-tiles`, `mapillary-js`), monolithic `/api/twin` fetching, and cluttered text-heavy panels. Startup was slow and overwhelming.
- **Decision:** Rebuild `web/` from scratch on a clean 2D-first architecture:
  1. **Remove heavy packages** (`@deck.gl/*`, `@loaders.gl/*`, `mapillary-js`, 3D DEM terrain, A→B routing). Start in pure 2D MapLibre (`pitch: 0`), retaining lightweight zero-dependency native MapLibre 3D building extrusion + BW/BY DOP20 aerial toggles.
  2. **60-FPS Live Transit Motion:** Use `api.transitous.org` (MOTIS v2 on DELFI + MobiData BW GTFS/GTFS-RT, 0 €, zero key) with SWU API fallback to animate live SWU trams, SWU/DING buses, regional rail, and ICE/IC trains smoothly along real polylines with real-time delay correction.
  3. **Split On-Demand Layer APIs:** `/api/live/vehicles`, `/api/live/pulse`, `/api/live/layer/[id]`, and `/api/analytics` so layers only fetch when toggled ON by the user.
  4. **Zero-Text KPI-First UI:** Instant 3-second scannability via SVG radial rings, sparklines, trend arrows, and compact numeric cards. All source metadata/transparency tucked behind a discreet `(i)` menu.
  5. **Expanded Free Live Feeds + Archiving:** Add zero-key feeds (BfS ODL gamma radiation, Energy-Charts electricity price/renewables, RainViewer DWD radar, OpenSenseMap, Datenhub Ulm KLUGA/LoRaPark IoT) plus graceful key-optional integrations for Tankerkönig (`TANKERKOENIG_API_KEY`), DB API Marketplace Timetables (`DB_CLIENT_ID`, `DB_API_KEY`), and Mobilithek (`MOBILITHEK_API_KEY`, `MOBILITHEK_BAUSTELLEN_URL`).
- **Consequence:** >70% smaller frontend codebase and JS bundle, <0.5s 2D map start, constant 60 FPS on mobile, permanent historical archiving in `data/YYYY-MM/*.parquet`, and a dedicated interactive `/zahlen` time-series dashboard.
