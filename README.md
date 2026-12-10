# Ulm & Neu-Ulm Digital Twin (*UlmMining* + 3D Open-Data Platform)

Öffentlicher, dauerhaft kostenloser (**0 €/Monat**) Open-Data Digital Twin und Langzeit-Datensammler für die Doppelstadt **Ulm & Neu-Ulm**.

## Zwei Schichten
1. **`collector/` (*UlmMining*):** Python-3.12-Harvester (`uv`, Pydantic v2, PyArrow Zstd Parquet). Läuft alle 15 Min per GitHub Actions (kostenlos im öffentlichen Repo), archiviert Live-Feeds unter `data/YYYY-MM/*.parquet`, aktualisiert `data/latest-summary.json` und filtert den 21-MB-BEMaS-Baustellen-Feed (MobiData BW) per Streaming-Parser in kompaktes `data/baustellen.geojson` (~22 KB).
2. **`web/` (*Ulm & Neu-Ulm Twin 3D*):** Next.js-15-App mit **MapLibre GL 3D-Gebäuden**, **AWS Terrarium 3D-Gelände**, **Dark 3D | Daylight | Satellit 3D** (Esri World Imagery), collapsible **Layer-Drawer**, echtem **A→B Straßen-Routing** (HeiGIT OpenRouteService + OSRM-Fallback, ~750 ms Glow-Animation) und 4 Bereichen:
   - **Mobilität:** 13 Live-Parkhäuser Ulm + 5 Neu-Ulm-Stammdaten, freies Start↔Ziel-Routing (Auto/Rad/Fuß + optional *via Parkhaus*), **Baustellen-Layer & Routen-Warnung** (BEMaS BW + A7/A8), 9 SWU-Knoten Ulm/Neu-Ulm + SWU-Bus-Stau-Radar.
   - **Donau & Hochwasser:** 4 offizielle LHP-Pegel (Neu-Ulm/Donau, Wiblingen/Iller, Unterkirchberg, Blaubeuren), Ulmer Ultraschall-Hochwassersensor (Donauradweg/Blau) & Wassertemperatur.
   - **Klima & Luft:** DWD Ulm-Mähringen, Ulmer Glatteis-Sensoren (Fahrbahntemperatur), Wetterstation Weinhof, Sensor.Community Feinstaub (PM2.5/PM10) + Open-Meteo AQI, Weinhof-Besucherstrom, optionaler Live-Flugzeug-Layer (`adsb.lol`).
   - **UlmMining (Archiv):** Live-Auswertung der gesammelten Parquet-Zeitreihen (u. a. SWU-Pünktlichkeit Ulm vs. Neu-Ulm).

## Schnellstart

### 1. Collector (*UlmMining*)
```powershell
cd collector
uv sync
uv run ruff check .
uv run pytest
uv run ulm-mining harvest --data-dir ../data
```

### 2. Web-App (*3D Twin*)
```powershell
cd web
npm install
npm run check
npm run dev
```
Öffne `http://localhost:3000`. Optional in `web/.env.local` setzen (siehe `.env.example`):
- `ORS_API_KEY` — kostenloser HeiGIT OpenRouteService Key (2.000 Routen/Tag; ohne Key greift der OSRM-Fallback)
- `NEXT_PUBLIC_MAPILLARY_TOKEN` — kostenloses Mapillary Developer Client Token für Straßenansicht (Street View) + Coverage-Layer
- `ULMMINING_DATA_BASE_URL` — z. B. `https://raw.githubusercontent.com/dennisl-de/ulm-digital-twin/main/data` für Vercel-Deployments

### SWU-Netz 2027 und P+R

In `collector/` lädt `uv run ulm-mining swu-network --data-dir ../data` das
[offizielle SWU-GTFS-ZIP](https://gtfs.swu.de/daten/SWU.zip). `SWU_GTFS_URL`
überschreibt den Feed bei Bedarf. Der Import veröffentlicht erst Daten, wenn das ZIP
Fahrten ab 2027 enthält. Die Ausgabe `data/swu_2027.json` kann die Web-App lokal oder
aus `ULMMINING_DATA_BASE_URL` lesen.

Die SWU-Haltestellen für Science Park II (1249), Kuhberg Schulzentrum (1390)
und Donauhalle (1054) sind hinterlegt. Für bestätigte P+R-Anlagen nimmt die App
Kapazität, Parkplatzkoordinaten und Quellenlink über `SWU_PARK_AND_RIDE_2027_JSON`
entgegen (siehe `web/.env.example`). Eine abweichende Haltestellen-ID lässt sich
pro Anlage angeben.

## Datenquellen & Lizenzen (0 €)
- **Parken in Ulm:** `parken-in-ulm.de` (`dl-de/by-2-0`) · **MobiData BW:** ParkAPI v3 & BEMaS Baustellen (DATEX II)
- **SWU Ulm/Neu-Ulm:** `api.swu.de` (`CC-0`)
- **Datenhub Ulm:** `datenhub.ulm.de` (`CC-0` / `other-at`)
- **Hochwasser:** Länderübergreifendes Hochwasserportal (`api.hochwasserzentralen.de`, CC)
- **Wetter & Luft:** DWD via Bright Sky, Open-Meteo, Sensor.Community (ODbL)
- **Autobahn A7/A8:** Autobahn GmbH (`verkehr.autobahn.de`, Open Data Bund)
- **Routing:** HeiGIT OpenRouteService / OSRM · Geocoding via OSM Nominatim
- **3D-Karten, Luftbild & Gelände:** © OpenStreetMap · OpenFreeMap · Esri World Imagery · AWS Terrain Tiles
