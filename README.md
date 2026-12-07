# Ulm & Neu-Ulm Digital Twin (*UlmMining* + 3D Open-Data Platform)

Öffentlicher, dauerhaft kostenloser (**0 €/Monat**, null API-Keys) Open-Data Digital Twin und Langzeit-Datensammler für die Doppelstadt **Ulm & Neu-Ulm**.

## Zwei Schichten
1. **`collector/` (*UlmMining*):** Python-3.12-Harvester (`uv`, Pydantic v2, PyArrow Zstd Parquet). Läuft alle 15 Min per GitHub Actions (kostenlos im öffentlichen Repo), archiviert Live-Feeds stark komprimiert unter `data/YYYY-MM/*.parquet` und erzeugt `data/latest-summary.json`.
2. **`web/` (*Donau-Zwilling 3D*):** Next.js-App mit **MapLibre GL 3D-Gebäuden** (OpenFreeMap), **Dark Ops 3D ↔ Daylight Civic** Theme-Switch, 1-Klick-Kamera-Anflügen, Start→Ziel-Entscheidungshilfe und 4 Bereichen:
   - **Mobilität:** 13 Live-Parkhäuser Ulm + 5 Neu-Ulm-Stammdaten, 9 SWU-Knoten Ulm/Neu-Ulm + SWU-Bus-Stau-Radar, A7/A8-Baustellen & Warnungen.
   - **Donau & Hochwasser:** 4 offizielle LHP-Pegel (Neu-Ulm/Donau, Wiblingen/Iller, Unterkirchberg, Blaubeuren), Ulmer Ultraschall-Hochwassersensor (Donauradweg/Blau) & Wassertemperatur.
   - **Klima & Luft:** DWD Ulm-Mähringen, Ulmer Glatteis-Sensoren (Fahrbahntemperatur), Wetterstation Weinhof, Sensor.Community Feinstaub (PM2.5/PM10) + Open-Meteo AQI, Weinhof-Besucherstrom, optionaler Live-Flugzeug-Toggle (`adsb.lol`).
   - **UlmMining (Archiv):** Live-Auswertung der gesammelten Parquet-Zeitreihen (u. a. SWU-Pünktlichkeit Ulm vs. Neu-Ulm).

## Schnellstart

### 1. Collector (*UlmMining*)
```powershell
cd collector
uv sync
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
Öffne `http://localhost:3000`.

### 3. Automatische 15-Minuten-Sammlung auf GitHub aktivieren (0 €)
1. Neues **öffentliches** GitHub-Repo erstellen (Public Repos haben unbegrenzte GitHub-Actions-Minuten).
2. Dieses Repo pushen — der Workflow [.github/workflows/harvest.yml](.github/workflows/harvest.yml) startet automatisch alle 15 Min (und jederzeit manuell per *Run workflow*).
3. Bei Vercel-Deployment `Root Directory = web` setzen und optional `ULMMINING_DATA_BASE_URL=https://raw.githubusercontent.com/<dein-user>/<dein-repo>/main/data` hinterlegen.

## Datenquellen & Lizenzen
- **Parken in Ulm:** `parken-in-ulm.de` (`dl-de/by-2-0`) · **MobiData BW:** ParkAPI v3
- **SWU Ulm/Neu-Ulm:** `api.swu.de` (`CC-0`)
- **Datenhub Ulm:** `datenhub.ulm.de` (`CC-0` / `other-at`)
- **Hochwasser:** Länderübergreifendes Hochwasserportal (`api.hochwasserzentralen.de`, CC)
- **Wetter & Luft:** DWD via Bright Sky, Open-Meteo, Sensor.Community (ODbL)
- **Autobahn A7/A8:** Autobahn GmbH (`verkehr.autobahn.de`, Open Data Bund)
- **Karten & 3D-Gebäude:** © OpenStreetMap contributors · OpenFreeMap
