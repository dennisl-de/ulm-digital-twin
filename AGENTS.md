# AGENTS.md — Ulm & Neu-Ulm Digital Twin

> Entry point for coding agents. Keep this file under 80 lines.

## 1. Startup Protocol (Low-Token)
1. Read `docs/STATE.md` for current milestone and active task.
2. Read the assigned task brief in `docs/tasks/` or `docs/ROADMAP_2027_MASTERPLAN.md`.
3. Only read `docs/ARCHITECTURE.md` or `docs/DECISIONS.md` if touching schema, architecture, or recorded constraints.
4. Never re-plan from scratch or refactor outside scope. If blocked or ambiguous, **stop and ask**.

## 2. Project Summary
- **What:** Open-Data Digital Twin & long-term data archive (*UlmMining*) for Ulm & Neu-Ulm — 100 % free public data, 0 €/month hosting.
- **Stack:**
  - `collector/`: Python 3.12+ (`uv`), Pydantic v2, PyArrow/Parquet (Zstd), `pytest`, `ruff`, GitHub Actions Cron
  - `web/`: Next.js App Router, TypeScript (`strict: true`), Tailwind CSS, Zod, MapLibre GL JS (3D buildings), Vitest, Vercel
- **UI Language:** German UI copy / English code & docs.

## 3. Commands (Windows-Safe)
- Collector tests: `cd collector; uv run pytest`
- Collector lint: `cd collector; uv run ruff check .`
- Collector live harvest: `cd collector; uv run ulm-mining harvest --data-dir ../data`
- Web dev server: `cd web; npm run dev`
- Web full check: `cd web; npm run check` (`tsc --noEmit && vitest run && next build`)
- Web live feed probe: `cd web; npm run probe`

## 4. Hard Invariants (Never Break)
1. **Strictly 0 €/month:** Zero paid APIs, zero Google 3D Tiles, zero secrets in git.
2. **Validate every external payload** at the boundary (Pydantic v2 in `collector/`, Zod in `web/`).
3. **Never fabricate missing city data:** Neu-Ulm has no live parking API — display static capacity transparently and exclude from live occupancy math.
4. **Keep business logic & analytics pure and unit-tested** (`collector/src/ulm_mining/`, `web/src/lib/`).
5. **Respect municipal APIs:** Server-side caching in `web/` (≥ 45 s) and polite timeouts/headers in `collector/`.
6. **Legal & civic-tech integrity:** Only official/open-licensed sources (no WhatsApp/Telegram scraping, no speed-trap feeds, no external Google Fonts).

## 5. Git, Preview & Deployment Workflow (Mandatory)
1. **Never commit or push directly to `main`.** Always create/use a dedicated feature branch (e.g., `feat/task-1-1-refactor`).
2. Implement **only** the single requested task, run all relevant verification commands from Section 3, and update `docs/STATE.md`.
3. Only after all checks pass: commit cleanly, push the feature branch, and open/prepare a **Pull Request into `main`** so Vercel automatically builds a Preview URL.
4. **Stop and wait for explicit user approval** ("ok", "passt", "merge") before anything touches `main`.
5. After explicit user approval, merge the PR into `main` (or instruct the user to tap Merge if remote permissions block merging) so Vercel triggers the Production deployment automatically.

## 6. Doc Map
- `docs/STATE.md` — Rolling current status (≤ 50 lines)
- `docs/ROADMAP_2027_MASTERPLAN.md` — Active multi-stage implementation roadmap
- `docs/ARCHITECTURE.md` — System map, Parquet schemas, lens boundaries
- `docs/DECISIONS.md` — Confirmed technical ADRs
- `docs/tasks/` — Atomic task briefs (`done/` for completed)
