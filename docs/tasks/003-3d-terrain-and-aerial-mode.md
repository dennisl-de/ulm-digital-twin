# Task 003: 3D Terrain Elevation, Aerial Satellite Mode & Clean Layer Drawer

> **Recommended Smart-Delegation Tier:** Tier 2 (`opencode run --model opencode-go/deepseek-v4.1-flash`) or Tier 3 (`flash` subagent).

## Goal
Upgrade the 3D MapLibre stage to a 0-€ "Google Earth"-class experience for Ulm & Neu-Ulm by adding real 3D elevation terrain (Eselsberg, Kuhberg, Donautal), a 3rd Aerial/Satellite basemap mode, and a sleek collapsible layer drawer to keep the map uncluttered as more open-data layers are added.

## Scope (Do)
- Add 3D Terrain elevation via free **AWS Terrarium DEM tiles** (`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`, encoding `terrarium`, `exaggeration: 1.35`, 0 €, zero API key) toggled cleanly with the `3D` button.
- Upgrade the theme toggle from 2 modes (`Dark 3D` / `Daylight`) to 3 modes: **`Dark 3D`** | **`Daylight`** | **`Satellit 3D`** (seamless high-res Esri World Imagery raster tiles + translucent 3D building outlines + clean Esri/OSM attribution).
- Add a clean floating **Layer Drawer** button on the map (`Layer`) allowing independent toggles for: `Parkhäuser`, `Baustellen`, `Autobahn A7/A8`, `Hochwasser-Pegel`, `Feinstaub & Glatteis`, `Live-Flugzeuge`, `3D-Gebäude & Terrain`.
- Keep the default map view clean and scannable (only key active lens layers enabled by default).

## Out of Scope (Do NOT Touch)
- Do not switch away from MapLibre GL JS (no CesiumJS, no paid Google 3D Tiles).
- Do not modify `collector/` or API routes.

## Target Files & Interfaces
- Edit: `web/src/lib/types.ts` (`MapTheme = 'dark' | 'daylight' | 'satellite'`)
- Edit: `web/src/components/TwinMap3D.tsx`, `web/src/components/TwinDashboard.tsx`

## Acceptance Criteria
- [ ] Switching between `Dark 3D`, `Daylight`, and `Satellit 3D` is smooth, keeps all active markers & route overlays intact, and preserves 60 FPS feel.
- [ ] Eselsberg / Michelsberg / Kuhberg show visible 3D terrain relief when `3D` is active.
- [ ] Layer drawer toggles every open-data layer cleanly on desktop and mobile (`360–430px`).
- [ ] `npm run check` passes with zero TypeScript or build errors.

## Verification Commands
- Fast loop: `cd web; npm run typecheck`
- Final check: `cd web; npm run check`

## Stop & Ask Triggers
Stop immediately and ask if:
- `map.setTerrain(...)` conflicts with vector `fill-extrusion` rendering on specific MapLibre versions (verify graceful fallback).
