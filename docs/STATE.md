# State — Ulm & Neu-Ulm Digital Twin

- **Tier:** Tier 2 (Solo-Production, `active/ulm-digital-twin`)
- **Current Milestone:** M2 Complete (Tasks 001–004 live on `https://ulm-digital-twin.vercel.app`)
- **Last Updated:** 2026-12-11

## Completed
- **Map dashboard:** Start with the map, a direct City-Pulse button and compact topic controls. Focus modes isolate map layers. Select pins or open a details drawer to browse locations, reports and events. Event markers require verified venue coordinates.
- **Open Data Feeds v2:** Added five regional JSON detail snapshots, with validation in the collector and web app, and branch-first loading for Vercel Preview. The live harvest found three HND gauges, 609 OCPDB locations (413 EVSEs reported available), and 47 GBFS stations from conficars, swu2go and Flinkster. The city RSS supplied 40 event facts.
- **Cycle counts:** The public bike-only graph for Kasernstraße (Neu-Ulm scope 32743) supplied the last seven daily readings. The Lupferbrücke legacy endpoint returned neither an ID nor a token, so Ulm is marked unavailable.
- **2027 Roadmap / Task 1.5:** Cache and validate NINA warnings for Ulm and Neu-Ulm, surface them in the quick decision bar, and allow dismissing the official banner per session.
- **2027 Roadmap / Task 1.4:** Add the SWU 2027 GTFS importer, P+R catalog and Berlin-time fare badge. The official SWU ZIP and stop IDs are verified. The published feed currently ends in 2026. P+R parking coordinates and capacities are pending.
- **2027 Roadmap / Task 1.3:** Add a standalone web app manifest, Android icons and iOS home screen metadata.
- **2027 Roadmap / Task 1.2:** Show the city stress score, a parking or SWU recommendation, and up to three urgent disruptions above the 3D map. P+R, NINA and event coverage depends on the available sources.
- **2027 Roadmap / Task 1.1:** Split the dashboard and 3D map into focused components and hooks, added regional map bounds, and linked the existing archive view at `/zahlen`.
- **Stage 3 / Task 010 (Tasks 3.1 & 3.2 Aerial):** Added 20-cm DOP20 aerial WMS overlays for Bayern (`by_dop20c`) and BW (`IMAGES_DOP_20_RGB`) in `Luftbild` mode, plus MapLibre v5-native official `basemap.de 3D` LoD2 buildings (`lod2_4326_null.json`, BKG dl-de/by-2-0) via lazy-loaded `@deck.gl/maplibre` (`MapLibreOverlay` + `Tile3DLayer`, `interleaved: true`, `pickable: false`) above zoom 15 with automatic OSM 3D fallback. Verified live in Chromium (smooth drag/zoom/3D↔2D/Luftbild, zero WebGL/JS errors, pitched roofs & Ulmer Münster spires rendered).
- **M1 / v1:** `collector/` (*UlmMining* Zstd Parquet + 15-min GitHub Actions cron) + `web/` (MapLibre GL 3D Twin, 4 lenses, SWU Bus Delay Radar, 13 Ulm live + 5 Neu-Ulm parking facilities).
- **M2 / Task 001 (Animated A→B Street Routing):** `/api/route` via HeiGIT OpenRouteService (`api.heigit.org/openrouteservice`, `ORS_API_KEY`) with OSRM zero-key fallback, `DestinationPicker` (free Nominatim search, map click, Start↔Ziel swap, presets), Auto/Rad/Fuß + optional `via Parkhaus`, and fast **750 ms** ease-out animated glow-line draw on the 3D map.
- **M2 / Task 002 (Ulm & Region Baustellen):** Streaming BEMaS DATEX II XML parser in `collector/src/ulm_mining/roadworks.py` generating compact `data/baustellen.geojson` (~22 KB, 26 active Ulm/region roadworks: 9 Vollsperrungen + 17 Einschränkungen), WebGL polylines + clickable inspector + live route-intersection warning (`findRoadworksNearRoute`).
- **M2 / Task 003 (3D Terrain & Satellit 3D):** Free AWS Terrarium 3D elevation (`raster-dem`), 3-mode basemap switcher (`Dark 3D` | `Daylight` | `Satellit 3D` via Esri World Imagery + translucent 3D buildings), and collapsible `Layer` drawer on the map.
- **M2 / Task 004 (Mapillary Street View):** Free Mapillary coverage vector tiles (`mly1_public`), `/api/mapillary/nearest` nearest-image lookup, lazy-loaded `MapillaryViewer` (`mapillary-js` via `next/dynamic`), and live 60fps directional camera cone synced on `TwinMap3D`.
- **M2 / Polish (GoatCounter Analytics & Mobile 3D-First UX):** Lightweight cookieless GoatCounter integration (`NEXT_PUBLIC_GOATCOUNTER_CODE`), mobile starts directly on the 3D map with a compact bottom Live-Data Teaser Dock and animated slide-up Bottom-Sheet cockpit.

## Next
- **2027 Roadmap / Stage 2:** Provider access, missing measurements and outstanding live checks for regional feeds are tracked in the roadmap.
- Set `NEXT_PUBLIC_GOATCOUNTER_CODE` in Vercel after creating the free GoatCounter site.
- Monitor 15-min GitHub Actions `UlmMining` Parquet growth & optional custom domain / BayernInfo Neu-Ulm roadworks URL (`MOBILITHEK_BAUSTELLEN_URL`).
