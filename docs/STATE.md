# State — Ulm & Neu-Ulm Digital Twin

- **Tier:** Tier 2 (Solo-Production, `active/ulm-digital-twin`)
- **Current Milestone:** M1 Complete — UlmMining Collector (Zstd Parquet + GitHub Actions) & 3D MapLibre Twin Web App
- **Last Updated:** 2026-12-07

## Completed
- Live open-data inventory across Ulm & Neu-Ulm verified (7 live green feed groups + transparent Neu-Ulm/sensor gap documentation).
- `collector/` (*UlmMining*): Python 3.12 (`uv`), Pydantic v2, idempotent Zstd monthly Parquet writer + `data/latest-summary.json`, `ruff` + `pytest` passing, live harvests verified.
- `.github/workflows/harvest.yml`: 15-min automated harvest cron ready for public GitHub repo (0 €/month).
- `web/` (*Donau-Zwilling 3D*): Next.js App Router + TypeScript strict + MapLibre GL 3D buildings (OpenFreeMap `liberty`), Dark Ops 3D ↔ Daylight Civic switch, 5 camera presets, Start→Ziel + GPS + Nominatim + SWU Bus Delay Radar, 4 lenses (`Mobilität`, `Donau`, `Klima`, `UlmMining`), optional live aircraft toggle (`adsb.lol`).
- Full verification passed (`uv run ruff check`, `uv run pytest`, `npm run check`, `npm run probe`, full-stack E2E).

## Next Up
1. Create a public GitHub repo & push `main` to activate the 15-min *UlmMining* GitHub Actions archive.
2. Deploy `web/` on Vercel Free Tier (`Root Directory = web`, set `ULMMINING_DATA_BASE_URL`).
3. Optional cleanup: delete `sandbox/ulm-pulse` once comfortable with `active/ulm-digital-twin`.
