# Task 010 — Stage 3.1 (basemap.de 3D LoD2) & Stage 3.2 (DOP20 BW + Bayern Aerial)

## Scope (Strict)
Implement **only** Task 3.1 (`basemap.de 3D` LoD2 buildings with OSM 3D fallback) and the **Aerial-Mode** part of Task 3.2 (20-cm DOP20 BW + Bayern WMS layers).
- **DO NOT** implement MaStR solar roofs (`solar.py`, `solar_roofs.geojson`, or solar UI layers) — explicitly excluded by user.
- **DO NOT** touch `collector/`, `/zahlen`, or unrelated components.

## Files to Edit / Create
1. `web/src/components/map/map-config.ts`
2. `web/src/components/map/lod2-buildings.ts` (new)
3. `web/src/components/map/use-lod2-buildings.ts` (new)
4. `web/src/components/map/map-layers.ts`
5. `web/src/components/map/TwinMap3D.tsx`
6. `web/src/components/dashboard/TopNavBar.tsx`
7. `web/src/components/map/map-layers.test.ts` (new)

## Exact Technical Specification

### 1. `web/src/components/map/map-config.ts`
Add and export these verified official constants:
- `BASEMAP_DE_3D_SCRIPT_URL = 'https://sgx.geodatenzentrum.de/gdz_basemapde_3d_gebaeude/Maplibre3DTiles.js'`
- `BASEMAP_DE_LOD2_URL = 'https://sgx.geodatenzentrum.de/gdz_basemapde_3d_gebaeude/lod2_3857_null.json'`
- `LOD2_LAYER_ID = 'basemap-de-lod2-buildings'`
- `LOD2_MIN_ZOOM = 15.0`
- `LOD2_COLORS: Record<MapTheme, { wall: string; roof: string; bridge: string }>`:
  - `daylight`: `{ wall: '#e6e0d4', roof: '#b85a47', bridge: '#64748b' }`
  - `satellite`: `{ wall: '#e8e2d8', roof: '#a85542', bridge: '#64748b' }`
  - `dark`: `{ wall: '#334866', roof: '#7c4a47', bridge: '#475569' }`
- `DOP20_BW_WMS_TILES = 'https://owsproxy.lgl-bw.de/owsproxy/ows/WMS_LGL-BW_ATKIS_DOP_20_C?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=IMAGES_DOP_20_RGB&STYLES=&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=TRUE'`
- `DOP20_BY_WMS_TILES = 'https://geoservices.bayern.de/od/wms/dop/v1/dop20?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=by_dop20c&STYLES=&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=TRUE'`
- `DOP20_MIN_ZOOM = 12`
- `DOP20_MAX_ZOOM = 19`
- In `MAP_CAMERA.attributionControl`, add `customAttribution`:
  `['© SWU, CC-0', '3D-Gebäude © GeoBasis-DE / BKG (basemap.de 3D), dl-de/by-2-0']`

### 2. `web/src/components/map/lod2-buildings.ts` (new)
- Define TypeScript interface for `Mapbox3DTilesLayer` constructor on `window.Mapbox3DTiles`:
  ```ts
  interface Mapbox3DTilesLayerParams {
    id: string;
    url: string;
    colorWall?: string;
    colorRoof?: string;
    colorBridge?: string;
  }
  ```
- Export pure function `resolveBuildingMode({ lod2Ready, is3D, zoom }: { lod2Ready: boolean; is3D: boolean; zoom: number }): 'lod2' | 'osm'`:
  - Returns `'lod2'` iff `lod2Ready && is3D && zoom >= LOD2_MIN_ZOOM`, otherwise `'osm'`.
- Export `loadMaplibre3DTilesScript(timeoutMs = 6000): Promise<boolean>`:
  - Safe if `typeof window === 'undefined'`.
  - If `window.Mapbox3DTiles?.Mapbox3DTilesLayer` already exists, resolves `true`.
  - Caches in-flight Promise so `<script>` is only injected once.
  - Injects `<script src={BASEMAP_DE_3D_SCRIPT_URL} async />` and resolves `true` on load, `false` on error or timeout (never throws).
- Export `probeLod2Endpoint(timeoutMs = 5000): Promise<boolean>`:
  - Cached session Promise using `fetch(BASEMAP_DE_LOD2_URL, { method: 'HEAD', signal: AbortSignal.timeout(timeoutMs) })`.
  - Resolves `true` if `res.ok`, otherwise `false` (never throws).
- Export `syncBuildingLayerVisibility(map: Map, opts: { lod2Ready: boolean; is3D: boolean; zoom: number }): 'lod2' | 'osm'`:
  - Calls `resolveBuildingMode(opts)`.
  - If `map.getLayer(LOD2_LAYER_ID)` exists, sets `'visibility'` to `mode === 'lod2' ? 'visible' : 'none'`.
  - Finds all layers in `map.getStyle()?.layers ?? []` where `layer.type === 'fill-extrusion'` and sets `'visibility'` to `mode === 'lod2' ? 'none' : 'visible'`.
  - Returns `mode`.
- Export `createLod2Layer(theme: MapTheme)` which instantiates `new window.Mapbox3DTiles.Mapbox3DTilesLayer({ id: LOD2_LAYER_ID, url: BASEMAP_DE_LOD2_URL, colorWall, colorRoof, colorBridge })` using `LOD2_COLORS[theme]` (or returns `null` if unavailable).

### 3. `web/src/components/map/use-lod2-buildings.ts` (new)
- React hook `useLod2Buildings({ mapRef, styleLoaded, is3D, theme })`:
  - When `styleLoaded` is true and `mapRef.current` exists:
    - Runs async check `const [endpointOk, scriptOk] = await Promise.all([probeLod2Endpoint(), loadMaplibre3DTilesScript()]);`
    - If cancelled or `!endpointOk || !scriptOk`: ensures OSM buildings remain visible (`syncBuildingLayerVisibility(map, { lod2Ready: false, is3D, zoom: map.getZoom() })`) and exits cleanly.
    - Otherwise, if `!map.getLayer(LOD2_LAYER_ID)`, creates layer via `createLod2Layer(theme)` and calls `map.addLayer(layer as unknown as CustomLayerInterface, beforeId)` where `beforeId = map.getLayer('baustellen-line-glow') ? 'baustellen-line-glow' : undefined`.
    - Calls `syncBuildingLayerVisibility(map, { lod2Ready: true, is3D, zoom: map.getZoom() })`.
    - Registers `zoom` listener on `map` that calls `syncBuildingLayerVisibility(map, { lod2Ready: true, is3D: is3DRef.current, zoom: map.getZoom() })`.
    - Cleanup removes `zoom` listener (and safely removes `LOD2_LAYER_ID` if still present on style change/unmount, inside `try { ... } catch {}`).
  - Also has a small `useEffect` on `[is3D, styleLoaded]` so toggling 3D/2D immediately updates visibility.

### 4. `web/src/components/map/map-layers.ts`
- In `createSatellite3DStyle(base)`:
  - Keep `'esri-imagery'` raster source as base overview/fallback (`maxzoom: 18`).
  - Add `'dop20-bayern'` raster source:
    - `type: 'raster'`, `tiles: [DOP20_BY_WMS_TILES]`, `tileSize: 256`, `minzoom: DOP20_MIN_ZOOM`, `maxzoom: DOP20_MAX_ZOOM`, `attribution: '© Bayerische Vermessungsverwaltung, CC BY 4.0'`
  - Add `'dop20-bw'` raster source:
    - `type: 'raster'`, `tiles: [DOP20_BW_WMS_TILES]`, `tileSize: 256`, `minzoom: DOP20_MIN_ZOOM`, `maxzoom: DOP20_MAX_ZOOM`, `attribution: '© LGL-BW, dl-de/by-2-0'`
  - Right after `'esri-world-imagery'`, push `'dop20-bayern-imagery'` (`source: 'dop20-bayern'`, `minzoom: DOP20_MIN_ZOOM`, `paint: { 'raster-opacity': 1 }`) and `'dop20-bw-imagery'` (`source: 'dop20-bw'`, `minzoom: DOP20_MIN_ZOOM`, `paint: { 'raster-opacity': 1 }`).
  - Also in the `!insertedSatellite` fallback branch, unshift all three in order so `esri-world-imagery` is bottom, `dop20-bayern-imagery` middle, `dop20-bw-imagery` top.

### 5. `web/src/components/map/TwinMap3D.tsx`
- Wire `useLod2Buildings({ mapRef, styleLoaded, is3D, theme })` right alongside `useMapTerrain`.

### 6. `web/src/components/dashboard/TopNavBar.tsx`
- Update `themeLabels.satellite` from `'Satellit'` to `'Luftbild'`.

### 7. `web/src/components/map/map-layers.test.ts` (new)
- Add Vitest unit tests covering:
  - `buildStyleForTheme(mockBase, 'satellite')` contains `esri-imagery`, `dop20-bayern`, `dop20-bw` sources & layers in order, with official BW/BY attributions and `TRANSPARENT=TRUE`.
  - `buildStyleForTheme(mockBase, 'daylight')` and `'dark'` do NOT include DOP20 sources/layers.
  - `resolveBuildingMode` returns `'lod2'` only when `lod2Ready && is3D && zoom >= 15`, and `'osm'` fallback in all other cases.

## Verification Command (MUST PASS)
```bash
cd web && npm run check
```
(`tsc --noEmit && vitest run && next build`)
