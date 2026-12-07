# State — Ulm & Neu-Ulm Digital Twin

- **Tier:** Tier 2 (Solo-Production, `active/ulm-digital-twin`)
- **Current Milestone:** M1 Shipped & Cleaned (v1 ready to push) → M2 Planned (v2 Roadmap in `docs/tasks/001–004`)
- **Last Updated:** 2026-12-07

## Completed (M1 / v1)
- `collector/` (*UlmMining*): Python 3.12 (`uv`), Pydantic v2, idempotent Zstd Parquet archive + `data/latest-summary.json`, `.github/workflows/harvest.yml` (15-min cron, 0 €).
- `web/` (*Ulm & Neu-Ulm 3D Twin*): Next.js App Router + MapLibre GL 3D buildings, Dark Ops 3D ↔ Daylight switch, 4 lenses, Start→Ziel + GPS + Nominatim + SWU Bus Delay Radar.
- v1 map clutter cleanup applied (removed SWU map boxes, default Münsterplatz pin & 550m circle; Neu-Ulm markers labeled `Parkhaus`).

## Queued Tasks for M2 (Ready for Smart-Delegation in Fresh Chat)
1. `docs/tasks/001-animated-road-routing.md` — Real A→B street routing (OpenRouteService / OSRM) + 750 ms animated glow line.
2. `docs/tasks/002-ulm-neu-ulm-baustellen.md` — BEMaS BW (Ulm) + Mobilithek/BayernInfo (Neu-Ulm) pre-filtered Baustellen layer + route warning.
3. `docs/tasks/003-3d-terrain-and-aerial-mode.md` — Free AWS Terrarium 3D elevation + Satellit 3D mode + collapsible Layer Drawer.
4. `docs/tasks/004-mapillary-street-view.md` — Free Mapillary street-level photo viewer synced with 3D map camera cone.
