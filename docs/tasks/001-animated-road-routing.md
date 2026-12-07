# Task 001: Real A→B Street Routing with Fast Animated Glow Line

> **Recommended Smart-Delegation Tier:** Tier 2 (`opencode run --model opencode-go/deepseek-v4.1-flash`) + Architect review.

## Goal
Replace the straight-line corridor with real road/bike/walk routing from any Start to any Destination in Ulm & Neu-Ulm, drawn with a crisp ~750 ms modern animated glow line in MapLibre GL JS.

## Scope (Do)
- Add `web/src/app/api/route/route.ts` (Zod-validated `fromLat, fromLon, toLat, toLon, profile=driving|cycling|walking`):
  - Primary provider: **OpenRouteService** (`ORS_API_KEY` env var — 2,000 free routes/day, Uni Heidelberg).
  - Fallback when `ORS_API_KEY` is unset (local dev): **OSRM public demo** (`router.project-osrm.org`, clearly labeled as dev fallback).
  - Returns normalized `{ distanceMeters, durationSeconds, geometry: GeoJSON LineString, provider }`.
- Allow selecting a **custom destination** (via existing `/api/geocode` search or map click) in addition to quick destination presets.
- Animate the route line cleanly in `TwinMap3D.tsx` using MapLibre `lineMetrics: true` + `line-gradient` + `requestAnimationFrame` (~700–850 ms ease-out draw from Start → End with subtle glow halo + pulsing tip). Never exceed 1 second draw time.
- Show real route KPIs (`km`, `Min`) for Auto / Rad / Fußweg in the sidebar & optional „über Top-Parkhaus“ waypoint toggle.
- Document `ORS_API_KEY=` in `.env.example`.

## Out of Scope (Do NOT Touch)
- Do not modify `collector/` or Parquet schemas.
- Do not add paid Google/Mapbox/TomTom routing APIs.

## Target Files & Interfaces
- Create: `web/src/app/api/route/route.ts`
- Create: `web/src/lib/routing/route-service.ts` + `web/src/lib/routing/route-service.test.ts`
- Edit: `web/src/components/TwinMap3D.tsx`, `web/src/components/TwinDashboard.tsx`, `.env.example`

## Acceptance Criteria
- [ ] Selecting Start + Destination renders the real street geometry (not a straight line) with a smooth ≤ 850 ms draw animation from Start to End.
- [ ] Switching profiles (`Auto`, `Rad`, `Zu Fuß`) updates distance, duration, and street geometry cleanly.
- [ ] Works out-of-the-box locally via OSRM fallback when `ORS_API_KEY` is empty, and uses OpenRouteService when `ORS_API_KEY` is set.
- [ ] Unit tests cover coordinate validation, response parsing, and fallback handling.

## Verification Commands
- Fast loop: `cd web; npm run typecheck; npx vitest run src/lib/routing/route-service.test.ts`
- Final check: `cd web; npm run check`

## Stop & Ask Triggers
Stop immediately and ask if:
- OpenRouteService rate limits or GeoJSON coordinate ordering (`[lon, lat]`) behave unexpectedly.
- Adding any new npm package is required (MapLibre native `line-gradient` needs zero extra dependencies).
