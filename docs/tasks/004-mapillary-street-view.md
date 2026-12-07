# Task 004: Free Street-Level Imagery via Mapillary

> **Recommended Smart-Delegation Tier:** Tier 2 (`opencode run --model opencode-go/deepseek-v4.1-flash`) after Dennis adds a free `NEXT_PUBLIC_MAPILLARY_TOKEN` in `.env.local` / Vercel.

## Goal
Integrate legal, 100 % free street-level photo inspection ("Street View") across Ulm & Neu-Ulm using Mapillary coverage tiles and `mapillary-js`, synchronized with a camera direction cone on the 3D map.

## Scope (Do)
- Add `NEXT_PUBLIC_MAPILLARY_TOKEN=` to `.env.example` (if unset, show a clean disabled tooltip explaining how to enable with a free Mapillary Developer token — zero crashes without token!).
- Add a toggleable **Street View (Mapillary)** coverage vector-tile overlay (`https://tiles.mapillary.com/maps/vtp/mly1_public/2/{z}/{x}/{y}?access_token=...`) highlighting Ulm & Neu-Ulm streets with available photos in glowing teal/emerald lines.
- Clicking any covered street queries the nearest Mapillary image ID and opens a sleek dockable **`MapillaryViewer.tsx`** panel (`mapillary-js`, dynamically imported client-side so initial bundle size stays small!) synced with a live directional camera marker on `TwinMap3D.tsx`.

## Out of Scope (Do NOT Touch)
- Do NOT use Google Street View paid APIs or scrape Google imagery.
- Do NOT load `mapillary-js` eagerly on initial page load (must use dynamic `import()` only when Street View is opened).

## Target Files & Interfaces
- Edit: `web/package.json` (add `mapillary-js`), `.env.example`
- Create: `web/src/components/MapillaryViewer.tsx`
- Edit: `web/src/components/TwinMap3D.tsx`, `web/src/components/TwinDashboard.tsx`

## Acceptance Criteria
- [ ] When `NEXT_PUBLIC_MAPILLARY_TOKEN` is missing, app builds and runs cleanly with graceful UI hint.
- [ ] When token is configured, toggling Street View renders Mapillary coverage lines in Ulm & Neu-Ulm and clicking opens an interactive street-level photo synced with a heading cone on the 3D map.
- [ ] `mapillary-js` is code-split (lazy loaded) so initial bundle size barely changes.
- [ ] `npm run check` passes cleanly.

## Verification Commands
- Fast loop: `cd web; npm run typecheck`
- Final check: `cd web; npm run check`

## Stop & Ask Triggers
Stop immediately and ask if:
- `mapillary-js` CSS/WebGL initialization conflicts with Next.js 15 SSR (ensure `'use client'` + `next/dynamic({ ssr: false })`).
