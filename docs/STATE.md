# State — Ulm & Neu-Ulm Live Data Hub (v2.3)

- **Tier:** Tier 2 (Public Solo-Production, `dennisl-de/ulm-digital-twin`)
- **Current Milestone:** v2.3 UI/UX, Transit Stops, Stadtpuls & Zero-Slop Hardening (`refactor/delusional-10x`, awaiting Preview approval)
- **Last Updated:** 2026-12-22

## Completed
- **v2.3 Overhaul (`refactor/delusional-10x`):**
  - **Dead Code & Storage Consolidation:** Deleted `stage2_storage.py`, `regional_snapshot.py`, `data/latest-summary.json`, unused `build_archive_summary()`, `SAMPLE`, and legacy bike-counter schemas; merged storage helpers into `collector/src/ulm_mining/storage.py`. (`collector/src`: 3,638 → 3,486 formatted LOC; `web/src`: 6,456 → 6,293 LOC after adding full Zod boundary schemas, abort/TTL resilience, dynamic sprites, multi-departure stops, and gap-broken charts.)
  - **Bus Stops, SWU Liveries & Cartography:** Added client-derived ambient bus/tram stops with `isHub` sizing, `text-variable-anchor` collision handling, German basemap localization (`Danube` → `Donau`), dynamic tinted `model:<mode>:<hex>` SWU vehicle roof stripes, selection halos, route-under-stop Z-order, `setAmbientStopExclusion` deduplication during trip view, and a 5-departure `Haltestelle` card.
  - **Stadtpuls, TopBar & `/zahlen`:** Redesigned `Stadtpuls` (briefing↔tile parity, `40/38/10/12 = 100` exact rounded driver sum, `0/12` empty bar, error/retry UI, `/zahlen` link). Slimmed desktop TopBar to 6 primary + `Mehr` popover (`Escape`/ARIA) with 40–44 px mobile targets & scroll-aware fade. Synced Dark Mode across `/` and `/zahlen` (`hydrated` gate removes double style reload), isolated `maplibre-gl.css` out of `/zahlen`, fixed `nowHour` ring, added time-scaled gap-broken `LineChart` & honest cent-diff fuel brand bars.
  - **Zero-Slop Security & Reliability:** Collector P0 `roadworks_writer` fix, atomic Parquet/JSON writes (`allow_nan=False`), XML `DOCTYPE`/`ENTITY` + byte-cap guards, `https://`-only Mobilithek `x-api-key`, `safe_float`, `Europe/Berlin` timestamps (`collector/` & `web/`), Zod 4 boundaries, `shouldCache` negative-cache prevention, `Content-Security-Policy`, `AbortController`/90 s TTL refresh, StrictMode `userMarkerRef` cleanup, FIFO sprite cap, per-source `setData` diffing, and rAF-throttled `mousemove`.
  - **Verification & Critic Sign-Off:** `collector/`: `ruff format --check` 20/20, `ruff check` clean, **39/39 pytest** (**Arch Critic: 9.0/10 PASS**). `web/`: `tsc --noEmit`, **20/20 Vitest**, Next.js 16.5.3 build, **0 `npm audit` vulns** (**Arch Critic: 8.9/10 PASS**; **UI/UX Director: 9.0/10 PASS**; live Chrome DevTools MCP verified HTTP 200 across all 10 layers, `/api/live/trip`, `/api/live/pulse`, zero CSP errors).
- **Previously Merged (v2.2, PR #14):** Live Tankerkönig tracking + Tank-Timing forecast, fixed 11 Ulm garage GPS coords, 0 `npm audit` vulns, public `README.md`, and security audit.

## Next
- Review Vercel Preview URL on PR (`refactor/delusional-10x` → `main`) and explicitly approve merge.
- Optional P1/P2 follow-ups: soften EV cluster density in `Alle` mode, add day ticks on `/zahlen` parking chart, bump dynamic sprite cap / split `MapStage.tsx`, stream-cap `events.py`/`rail.py` XML reads.
