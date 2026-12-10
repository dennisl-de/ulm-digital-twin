# Ulm Digital Twin – Technischer Masterplan (Etappen 1–4)

> **Zielgruppe dieses Dokuments:** Leichtgewichtige Coding-Agenten (z. B. Flash/Haiku/Mini-Modelle/deepseek).
> **Arbeitsweise:** Arbeite **immer nur genau einen Task** ab. Lies vor jedem Task `AGENTS.md`, `docs/STATE.md` und die im Task genannten Dateien. Führe nach jedem Task die angegebenen Tests (`pytest` / `npm test` / `npm run build`) aus und aktualisiere `docs/STATE.md`.

---

## 0. Globale Architektur- & Qualitäts-Regeln (BINDEND)

1. **Ein Projekt, strikte Trennung der Last:**
   - Die Web-App (`web/`) bleibt unter einem Dach mit sauberer Navigation: **Start (`/` = 3D-Stadt + 2-Sekunden-Leiste)** und **Daten-Studio (`/zahlen` = „Ulm in Zahlen“, reine 2D-Charts)**.
   - `/zahlen` darf **keine** MapLibre-/Three.js-/WebGL-Imports enthalten. Die 3D-Karte darf beim Laden von `/zahlen` nicht initialisiert werden und umgekehrt.
2. **Performance & Mobile-First:**
   - Karten-Bounds strikt auf die Region Ulm/Neu-Ulm begrenzen: `[[9.80, 48.28], [10.18, 48.50]]` (`maxBounds`).
   - Autobahn-Webcams sind **Standbilder on-demand** (nur bei Klick auf Marker laden, niemals Live-Video-Streams oder Auto-Polling im Hintergrund).
   - Alle externen, langsamen oder XML-lastigen Feeds (Mobilithek, Events, MaStR, Fahrradzähler) werden im Python-Collector (`collector/`) vorverarbeitet und als kompaktes JSON/GeoJSON/Parquet in `data/` abgelegt – **nicht** live im Browser geparst.
3. **Zero-LLM & Rechtliche Guardrails:**
   - **Keine** LLM-API-Aufrufe zur Laufzeit oder im Collector. Alles wird deterministisch per Code gelöst.
   - **Event-Collector:** `robots.txt` respektieren, keine Captchas/Logins umgehen, **nur reine Fakten** extrahieren (`title`, `start_iso`, `end_iso`, `venue_id`, `venue_name`, `category`, `source_url`), keine Beschreibungstexte oder Fotos kopieren, keine personenbezogenen Daten (Zero-PII), immer `source_url` verlinken.
4. **Visueller Stil:**
   - Keine externen KI-Bilder (kein Nano Banana). Alle Karten-Icons als saubere, leichtgewichtige Inline-SVGs oder Canvas-Sprites per Code.
   - Lizenzhinweise für amtliche Geodaten (`© LGL-BW, dl-de/by-2-0`, `© Bayerische Vermessungsverwaltung, CC BY 4.0`, `© SWU, CC-0`) im Karten-Footer/Attribution-Control anzeigen.

---

## Etappe 1: Code-Hygiene, 2-Sekunden-Leiste, PWA & SWU 2027 (Priorität 1)

### Task 1.1 – Refactoring der Riesen-Komponenten (`TwinDashboard.tsx` & `TwinMap3D.tsx`)
- **Problem:** `web/src/components/TwinDashboard.tsx` (~92 KB) und `web/src/components/TwinMap3D.tsx` (~80 KB) sind zu groß für kleine Kontextfenster.
- **Aufgabe:**
  - Zerlege `TwinDashboard.tsx` funktionsgleich in modulare Unterkomponenten unter `web/src/components/dashboard/`:
    - `TopNavBar.tsx` (Wechsel zwischen `3D-Stadt` `/` und `Ulm in Zahlen` `/zahlen`)
    - `QuickDecisionBar.tsx` (Container für die 2-Sekunden-Leiste)
    - `AlertBanner.tsx` (Platzhalter für NINA/Großbaustellen)
    - `DetailDrawer.tsx` (ausklappbare Detail-Panels, `LensPanels.tsx`, `MapillaryViewer.tsx`)
  - Zerlege `TwinMap3D.tsx` in `web/src/components/map/`:
    - `map-config.ts` (Zentrum Ulm/Neu-Ulm `[9.991, 48.398]`, `maxBounds: [[9.80, 48.28], [10.18, 48.50]]`, Zoom-Limits `minZoom: 11`, `maxZoom: 18.5`)
    - `map-layers.ts` (Layer-Definitionen für Gebäude, Straßen, Baustellen, Sensoren)
    - `map-icons.ts` (programmatisch generierte SVG-Data-URLs/Sprites für Parkhaus, SWU, Baustelle, P+R, Webcam, Warnung, Solar)
    - `TwinMap3D.tsx` (nur noch schlanke Orchestrierung < 300 Zeilen)
- **Verifikation:** `cd web && npm run build && npm test` (keine Regressionen).

### Task 1.2 – Kompakte „2-Sekunden-Entscheidung“-Leiste über der 3D-Karte
- **Dateien:** `web/src/components/dashboard/QuickDecisionBar.tsx`, `web/src/lib/analytics/stress-index.ts`, `web/src/lib/types.ts`
- **Aufgabe:**
  - Baue eine kompakte, halbtransparente Overlay-Leiste (Mobile: oben/unten angedockt, max. 25 % Viewport-Höhe; Desktop: schwebende Karte oben links), die sofort ohne Klick zeigt:
    1. **Gesamt-Stress-Index** der Doppelstadt (Ampelfarbe + Zahl 0–100 + 1-Wort-Status).
    2. **1 konkrete Empfehlung** aus `stress-index.ts`: Vergleicht freie Ulmer Parkhäuser, P+R-Plätze und SWU-Anbindung (z. B. *„Empfehlung: P+R Kuhberg + Linie 2 (alle 10 Min.) – Innenstadt-Parkhäuser 88 % voll“*).
    3. **Top-3 akute Störungen** (sortiert nach Schweregrad: NINA-Warnung > Großbaustelle/Sperrung > Großevent).
  - Ergänze Unit-Tests in `web/src/lib/analytics/stress-index.test.ts` für die Empfehlungslogik.
- **Verifikation:** `cd web && npm test`.

### Task 1.3 – PWA-Setup (iPhone & Android Startbildschirm)
- **Dateien:** `web/src/app/manifest.ts`, `web/src/app/layout.tsx`, `web/public/icons/`
- **Aufgabe:**
  - Erstelle `web/src/app/manifest.ts` (Next.js Metadata Route) mit `name: "Ulm & Neu-Ulm Digital Twin"`, `short_name: "Ulm Twin"`, `display: "standalone"`, `background_color: "#0b1120"`, `theme_color: "#0b1120"`.
  - Generiere per kleinem Node-Skript oder SVG→PNG saubere App-Icons (`192x192`, `512x512`, `apple-touch-icon.png` 180x180) mit minimalistischem Münster-/Donau-Symbol.
  - Ergänze in `web/src/app/layout.tsx` die Apple-Meta-Tags (`appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Ulm Twin" }`).
- **Verifikation:** `cd web && npm run build` und prüfen, ob `/manifest.webmanifest` sauber generiert wird.

### Task 1.4 – SWU „Neu.Ulm.Netz 2027“ + P+R + Ticketfreie Samstage
- **Dateien:** `web/src/lib/feeds/swu.ts`, `web/src/lib/data/ulm-catalog.ts`, `collector/src/ulm_mining/fetchers.py`
- **Aufgabe:**
  - Integriere den GTFS-Feed (`gtfs.swu.de` / `api.swu.de/mobility/`, Lizenz CC-0) für das neue Netz ab `2027-01-01` (Linien 1–18, Nachtbusse N1–N9 inkl. Neu-Ulm).
  - Hinterlege in `web/src/lib/data/ulm-catalog.ts` die festen kostenlosen P+R-Hubs mit Koordinaten, Kapazität (statisch, **keine** erfundenen Live-Prozente!) und zugeordneter SWU-Haltestelle:
    - `P+R Science Park II` (Linie 2)
    - `P+R Kuhberg Schulzentrum` (Linie 2)
    - `P+R Donauhalle / Stockmahd` (Linie 1)
  - Implementiere einen kleinen Helper `isFreeSaturday2027(date: Date): boolean` für alle 9 Samstage im Januar & Februar 2027 (02.01., 09.01., 16.01., 23.01., 30.01., 06.02., 13.02., 20.02., 27.02.2027) → zeigt ein kleines Badge *„Heute kostenlos Bus & Bahn fahren (Waben 10/20)“* in der Empfehlung.
- **Verifikation:** Unit-Test für `isFreeSaturday2027` und P+R-Empfehlung.

### Task 1.5 – NINA / MoWaS Katastrophen- & Gefahrenwarnungen
- **Dateien:** `web/src/lib/feeds/nina.ts` (neu), `web/src/app/api/twin/route.ts`, `web/src/components/dashboard/AlertBanner.tsx`
- **Aufgabe:**
  - Frage die offizielle NINA-API (`https://warnung.bund.de/api31/dashboard/{ars}.json`) mit Caching (Revalidate 120s) für beide Kreise ab:
    - Stadtkreis Ulm: `084210000000`
    - Landkreis Neu-Ulm: `097750000000`
  - Normalisiere aktive Warnungen in ein schlankes Interface `NinaAlert { id, severity, headline, area, sentAt, sourceUrl }`.
  - Zeige bei mindestens einer aktiven Warnung ein auffälliges rotes/oranges Banner ganz oben über der Karte (`AlertBanner.tsx`), wegklickbar pro Session.
- **Verifikation:** Unit-Test mit Mock-JSON für leere und aktive NINA-Antworten.

---

## Etappe 2: Zweilandstadt-Daten im Python-Collector (`collector/`)

> **Prinzip:** Alle neuen Quellen werden in `collector/src/ulm_mining/` angebunden, per `.github/workflows/harvest.yml` regelmäßig eingesammelt, als aktuelle JSON/GeoJSON-Snapshots für die Karte gespeichert **und** als historische Zeitreihen in `data/YYYY-MM/*.parquet` für Etappe 4 mitgeschrieben.

### Task 2.1 – Bayern-Baustellen & Staus (Mobilithek VIZ-BY / ArbIS) + Großbaustellen-Highlight
- **Dateien:** `collector/src/ulm_mining/roadworks.py`, `collector/tests/test_roadworks.py`, `web/src/lib/feeds/roadworks.ts`
- **Aufgabe:**
  - Erweitere `roadworks.py` um einen Parser für bayerische Baustellen-/Verkehrsmeldungen (Mobilithek DATEX II XML / VIZ-BY, gefiltert auf Bounding-Box Ulm/Neu-Ulm `9.80–10.18, 48.28–48.50`). API-Key/Subscription-URL über `.env` (`MOBILITHEK_API_KEY`, Fallback sauber ohne Crash, falls Key noch fehlt).
  - Füge ein Flag `isMajorBottleneck: boolean` hinzu für definierte Schlüsselstellen (z. B. *Gänstorbrücke*, *Wallstraßenbrücke*, *Kienlesbergstraße*, *B10*, *B28*, *Adenauerbrücke*), damit diese im Großbaustellen-Alarm ganz oben stehen.
  - Schreibe zusammengeführte BW+BY-Baustellen nach `data/baustellen.geojson` und tägliche Zählwerte nach `data/YYYY-MM/roadworks_stats.parquet`.
- **Verifikation:** `cd collector && uv run pytest tests/test_roadworks.py`.

### Task 2.2 – Autobahn-API (A7 & A8) + On-Demand-Webcams
- **Dateien:** `collector/src/ulm_mining/autobahn.py` (neu), `web/src/components/map/WebcamPopup.tsx` (neu)
- **Aufgabe:**
  - Frage die kostenlose, key-freie Autobahn-API ab:
    - `https://verkehr.autobahn.de/o/autobahn/A7/services/roadworks` & `/warning` & `/webcam`
    - `https://verkehr.autobahn.de/o/autobahn/A8/services/roadworks` & `/warning` & `/webcam`
  - Filtere streng auf Umkreis Ulm/Elchingen/Seligweiler (`lat 48.25–48.55, lon 9.75–10.25`).
  - Speichere Ergebnis als `data/autobahn.json`.
  - **Frontend (`WebcamPopup.tsx`):** Zeige Webcam-Marker auf der Karte. Das Standbild (`imageurl`) wird **erst gerendert, wenn der Nutzer den Marker anklickt** (`loading="lazy"`), inkl. kleinem „Aktualisieren“-Button.
- **Verifikation:** `pytest` für Koordinaten-Filter; im Browser prüfen, dass beim Initial-Load 0 Webcam-Bilder im Network-Tab geladen werden.

### Task 2.3 – E-Ladesäulen, Sharing (MobiData BW) & Fluss-Pegel (HND Bayern + HVZ BW)
- **Dateien:** `collector/src/ulm_mining/fetchers.py`, `collector/src/ulm_mining/storage.py`
- **Aufgabe:**
  - **MobiData BW:** Ergänze Abruf für E-Ladesäulen (mit Belegungsstatus) sowie GBFS-Feeds (Carsharing/Bikesharing) im Raum Ulm/Neu-Ulm → `data/mobility_hubs.geojson`.
  - **Flüsse prüfen & ergänzen:** Prüfe, welche Pegel bereits in `environment.parquet` landen. Stelle sicher, dass folgende 3 Pegel inkl. Wasserstand (cm), Abfluss (m³/s), Trend und (sofern verfügbar) Wassertemperatur erfasst werden:
    - Donau / Neu-Ulm (HND Bayern)
    - Iller / Wiblingen (HND Bayern)
    - Blau / Ulm (HVZ BW)
- **Verifikation:** `cd collector && uv run pytest`.

### Task 2.4 – Fahrradzähler (Ulm & Neu-Ulm) & Stadtklima
- **Dateien:** `collector/src/ulm_mining/bikes_climate.py` (neu), `collector/src/ulm_mining/cli.py`
- **Aufgabe:**
  - **Fahrradzähler:** Binde die offenen Zähldaten für Ulm (Datenhub Ulm / Lupferbrücke) und Neu-Ulm (neue öffentliche Zählstellen seit Okt. 2026) an. Normalisiere auf `{ station_id, city: "ulm" | "neu-ulm", timestamp, count_hour, count_day, lat, lon }`.
  - **Stadtklima:** Binde Sensor.Community (Umkreis Ulm/Neu-Ulm, Temperatur & PM10/PM2.5) sowie Ulmer Luftdaten (Eselsberg) an.
  - Schreibe Zeitreihen nach `data/YYYY-MM/bikes.parquet` und `data/YYYY-MM/climate.parquet` sowie aktuellen Snapshot nach `data/bikes_climate_latest.json`.
- **Verifikation:** `pytest` mit Beispiel-Payloads.

### Task 2.5 – Deterministischer Event-Collector (Zero-LLM, Rechts-Guardrails)
- **Dateien:** `collector/src/ulm_mining/events.py` (neu), `collector/tests/test_events.py` (neu)
- **Aufgabe:**
  - Baue einen rein regelbasierten Python-Parser (`httpx` + `beautifulsoup4` / `json-ld` / `icalendar`) für maximal 5 feste Quellen:
    1. ratiopharm arena
    2. CCU / Messe Ulm
    3. Münsterplatz / Stadt Ulm Kalender
    4. Glacis-Galerie (Aktionen/Events)
  - **Harte Guardrails im Code:**
    - Prüfe `urllib.robotparser` vor jedem Request.
    - Striktes Output-Schema (Pydantic/Dataclass): `EventFact(id, title, start_iso, end_iso, venue_id, venue_name, city, expected_impact: "low"|"medium"|"high", source_url)`. **Keine** `description`-, `image`- oder `author`-Felder erlaubt!
    - Feste Textbaustein-Funktion für die UI (ohne KI): z. B. `f"Heute {time} · {venue_name} · Erhöhtes Verkehrsaufkommen erwartet"`.
  - Speichere nach `data/events.json` und archiviere Event-Tage in `data/YYYY-MM/events.parquet` (für den Event-Effekt in Etappe 4).
  - Rechne aktive/bevorstehende `high`-Events (2 Std. vor Start bis 1 Std. nach Ende) in `stress-index.ts` ein.
- **Verifikation:** `pytest tests/test_events.py` (inkl. Test, dass keine PII/Description-Felder im JSON landen).

---

## Etappe 3: 3D-Upgrade, LoD2-Gebäude, Luftbilder & Star-Wahrzeichen

### Task 3.1 – Amtliche LoD2-Gebäude (BW & BY) über `basemap.de 3D`
- **Dateien:** `web/src/components/map/map-layers.ts`, `web/src/components/map/TwinMap3D.tsx`
- **Aufgabe:**
  - Integriere den offenen 3D-Gebäudedienst `basemap.de 3D` (enthält die amtlichen LoD2-Modelle von BW und Bayern mit echten Dachformen) als 3D-Layer auf der bestehenden MapLibre-Instanz.
  - Setze einen sauberen Fallback auf bestehende OSM-3D-Extrusionen, falls der Beta-Endpoint kurzzeitig nicht erreichbar ist.
  - Konfiguriere farbliche Trennung von Wandflächen (helles Warmgrau/Sand) und Dachflächen (gedecktes Ziegelrot/Schiefer) für einen modernen Architektur-Look.
- **Verifikation:** Visueller Check in Ulm (Innenstadt/Fischerviertel) und Neu-Ulm (Glacis/Innenstadt); FPS-Check auf Mobile-Emulation (> 30 FPS).

### Task 3.2 – Scharfe 20-cm-Luftbilder (DOP20 BW + Bayern) & MaStR-Solaranlagen
- **Dateien:** `web/src/components/map/map-layers.ts`, `collector/src/ulm_mining/solar.py` (neu)
- **Aufgabe:**
  - **Aerial-Mode:** Binde die kostenlosen WMS/WMTS-Kacheln für DOP20 von **LGL Baden-Württemberg** und **LDBV Bayern** als umschaltbare Boden-Layer ein (saubere Attribution im Footer).
  - **Solaranlagen:** Lade einmalig/monatlich die gemeldeten Dach-PV-Anlagen für die Postleitzahlen von Ulm (`89073`–`89081`) und Neu-Ulm (`89231`–`89233`) aus dem Marktstammdatenregister (MaStR) als kompaktes GeoJSON (`data/solar_roofs.geojson`) und zeige sie als umschaltbaren Layer (glänzende blaue Marker/Flächen) im 3D-Modus an.
- **Verifikation:** Luftbild-Toggle funktioniert nahtlos über die Donau hinweg; Solar-Layer bremst Karte nicht aus.

### Task 3.3 – 5 bis 6 detaillierte „Star-Wahrzeichen“ + leichte Park-Bäume
- **Dateien:** `web/src/components/map/landmarks.ts` (neu), `web/public/models/` (`.glb` Dateien, jeweils < 1.5 MB, Draco-komprimiert)
- **Aufgabe:**
  - Integriere einen leichtgewichtigen Three.js-Custom-Layer in MapLibre für exakt 5–6 frei lizenzierte/optimierte Low-Poly-Wahrzeichen an exakten GPS-Koordinaten (und blende an diesen Footprints den generischen LoD2-Klotz aus):
    1. Ulmer Münster
    2. Stadthaus Ulm
    3. Metzgerturm
    4. ratiopharm arena (Neu-Ulm)
    5. Herdbrücke / Donau-Übergang (optional: Wasserturm Neu-Ulm)
  - Ergänze per `InstancedMesh` (ein einziger Draw-Call!) eine kleine, fest definierte Menge vereinfachter Bäume ausschließlich für **Friedrichsau, Glacis-Park und Donauufer** (max. 400–600 Instanzen).
- **Verifikation:** Gesamtes 3D-Model-Budget < 6 MB; flüssiges Schwenken auf Smartphone.

---

## Etappe 4: Daten-Geschichten-Dashboard (`/zahlen` – „Ulm in Zahlen“)

> **Technik-Vorgabe:** Reine 2D-Visualisierung (z. B. `recharts` oder `echarts-for-react` – leichtgewichtig, scharf, SVG/Canvas-Exportfähig). **Keine** 3D-Engine, **kein** Video-Editor.

### Task 4.1 – Daten-Aggregation für das Dashboard (Collector → kompakte JSONs)
- **Dateien:** `collector/src/ulm_mining/analytics_export.py` (neu), `.github/workflows/harvest.yml`
- **Aufgabe:**
  - Erzeuge am Ende jedes Collector-Laufs aus den `data/YYYY-MM/*.parquet`-Dateien voraggregierte, winzige JSON-Dateien unter `data/stories/` (damit der Browser niemals rohe Parquet-Dateien laden muss):
    - `pulse.json` (Stündliche Parkhaus-Auslastung, Stress-Index, Wochentags-Durchschnitte)
    - `duel.json` (Ulm vs. Neu-Ulm: Fahrradzähler nach Wetter, Baustellen-Anzahl, Stau-Minuten)
    - `swu2027.json` (Pünktlichkeit pro Linie, Verspätungs-Top-5, Vergleich normale Samstage vs. 9 kostenlose Samstage)
    - `events_impact.json` (Stress- & Parkhaus-Kurven an Event-/Sperrungs-Tagen vs. Normaltag)
    - `climate_river.json` (Temperatur Innenstadt vs. Umland, Donau-/Iller-Pegel vs. Niederschlag, Feinstaub-Verlauf)
- **Verifikation:** `pytest` prüft gültiges JSON-Schema und Dateigröße (< 150 KB pro JSON).

### Task 4.2 – Seite `/zahlen`: Layout, Hell/Dunkel-Schalter & Präsentations-Modus
- **Dateien:** `web/src/app/zahlen/page.tsx` (neu), `web/src/components/stories/StoryShell.tsx` (neu)
- **Aufgabe:**
  - Baue die eigenständige Route `/zahlen` (komplett entkoppelt von `TwinMap3D.tsx`).
  - Integriere oben rechts drei saubere Bedienelemente:
    1. **Theme-Toggle (Hell / Dunkel):** Umschalten zwischen modernem dunklen Studio-Look (Social Media/Video) und hellem Präsentations-Look (Vorträge).
    2. **Präsentations-Modus (`Fullscreen / Clean Mode`):** Blendet Navigation, Seitenleisten und Footer mit einem Klick aus (Escape-Taste stellt alles wieder her) – perfekt für saubere Bildschirmaufnahmen.
    3. **Zeitraum-Steuerung:** Vergleichs-Buttons (*Heute vs. typischer Wochentag*, *Letzte 7 Tage*, *30 Tage*, *Vorher vs. Nachher*).
- **Verifikation:** Bundle-Check (`npm run build`), dass `/zahlen` keine MapLibre/Three.js-Chunks lädt.

### Task 4.3 – Alle 5 interaktiven Story-Module + 2D-Zeitreise + Bild-Export
- **Dateien:** `web/src/components/stories/` (`PulseStory.tsx`, `DuelStory.tsx`, `Swu2027Story.tsx`, `EventImpactStory.tsx`, `ClimateRiverStory.tsx`, `TimeScrubber.tsx`, `ExportPngButton.tsx`)
- **Aufgabe:**
  - Implementiere alle 5 Themen als eigenständige, große Story-Karten mit:
    - 1 großen „Aha-Kennzahl“ oben (z. B. *„+42 % mehr Radler in Ulm als in Neu-Ulm bei Regen“*).
    - 1 gestochen scharfem, responsivem 2D-Diagramm.
    - **`TimeScrubber.tsx`:** Ein geschmeidiger 2D-Zeitleisten-Schieber mit Play/Pause-Button (z. B. 00:00 → 23:00 Uhr), der die Diagramm-Werte flüssig animiert (reines React-State + 2D-Chart-Update, extrem leichtgewichtig).
    - **`ExportPngButton.tsx`:** Lädt die einzelne Story-Karte sauber als hochauflösendes PNG herunter (inkl. kleinem Wasserzeichen *„Ulm & Neu-Ulm Digital Twin“*).
- **Verifikation:** Alle 5 Story-Karten rendern auch bei noch wenigen historischen Daten sauber (mit freundlichem Hinweis *„Sammelt Daten seit …“*, kein Crash bei leeren Arrays).

---

## 5. Kurz-Checkliste für deinen Agenten-Workflow
- [ ] Pro Prompt immer nur **genau 1 Task** (z. B. *„Führe Task 1.1 aus `docs/ROADMAP_2027_MASTERPLAN.md` aus“*).
- [ ] Nach jedem Task: Tests grün + `git commit` + `docs/STATE.md` kurz updaten.
- [ ] Wenn ein API-Key fehlt (z. B. Mobilithek), erst mit Mock-Daten + Unit-Test fertigbauen, dann Key in `.env` / GitHub Secrets eintragen. Sag Dennis dann aber ehrlich und genau was fehlt und was man noch machen muss dass Datenquelle X richtig angebunden ist.

## 6. Offene Punkte und Prüfergebnisse

- **1.4 · SWU-Quelldaten:** PR #5 ist in `main`. Das geprüfte SWU-ZIP endet
  am 31.12.2026. Die drei Haltestellen-IDs sind bekannt, die Parkplatzkoordinaten
  und Stellplatzzahlen fehlen.
- **Etappe 2 · Archiv und Vorschau:** Der ursprüngliche Livecheck lief separat
  in GitHub Actions. Die Vorschau enthält jetzt einen echten Start-Snapshot
  vom 10.12.2026 um 20:07 UTC mit Autobahnmeldungen, Baustellen, Pegelmeldungen
  und Klima-Messreihen. Auf der Karte führt „Regionaldaten“ direkt zur
  Quellenübersicht. Neuere Collector-Daten haben Vorrang. Verkehrs- und
  Messwert-Snapshots werden nach drei Stunden nicht mehr als aktuell gelesen.
  [Erfassung des Vorschau-Snapshots](https://github.com/dennisl-de/ulm-digital-twin/actions/runs/48636155776)

### Etappe 2 – Umsetzung und Quellencheck

| Task | Umgesetzt und geprüft | Offen |
| --- | --- | --- |
| 2.1 | DATEX II, regionale Filterung, Hervorhebung wichtiger Engstellen, BW/BY-GeoJSON und tägliche Parquet-Werte. Live 27 BW-Baustellen. | Für VIZ-BY/ArbIS fehlt die freigegebene Abo-URL. Die echte BY-Lieferung einschließlich Authentifizierung und Schema ist daher ungeprüft. |
| 2.2 | Alle sechs Autobahn-Endpunkte antworteten. Der Livecheck lieferte sechs regionale Meldungen. Chromium mit kontrollierter Webcam bestätigte null Bildabrufe beim Start, einen beim Öffnen und einen beim manuellen Aktualisieren. | Der Live-Feed meldete keine Webcam im Umkreis. Ein echtes Standbild konnte deshalb noch nicht geprüft werden. |
| 2.3 | GBFS-Stationen und Ladepunkte können validiert und angezeigt werden. LHP lieferte Neu-Ulm/Donau und Wiblingen/Iller als Warnpegel. | Der Livecheck lieferte keine Sharing-Daten. Für Ladepunkte fehlt ein bestätigter Belegungsfeed. LHP lieferte keine physikalischen Messwerte, und Ulm/Blau fehlte in diesem Feed. Amtliche Messwert-Endpunkte für Pegelstand, Abfluss, Trend und Temperatur sind noch zu verifizieren. |
| 2.4 | Sensor.Community lieferte live 13 Klima-Messreihen. Fahrrad- und Klima-Connectoren, Snapshot und Archiv sind vorbereitet. | Lupferbrücke lieferte keine verwendbaren Zählwerte. Für Neu-Ulm und Eselsberg fehlen bestätigte Endpunkte mit Datenformat. |
| 2.5 | JSON-LD-Sammler mit robots.txt-Prüfung, gezieltem Datenschema und möglichem Event-Einfluss auf den Stressindex. Glacis-Galerie war erreichbar und lieferte keine verwertbaren Eventeinträge. | Für Arena, Messe/CCU und den Ulmer Kalender lieferten die geprüften Adressen keinen nutzbaren Abruf. Öffentliche Listing-URLs, strukturierte Fakten und Nutzungsbedingungen sind noch zu bestätigen. |

[Live-Quellencheck in GitHub Actions](https://github.com/dennisl-de/ulm-digital-twin/actions/runs/48601764026)

### Stage 2 collector configuration

- `MOBILITHEK_BAUSTELLEN_URL` supplies the licensed HTTPS DATEX II subscription;
  `MOBILITHEK_API_KEY` is optional and passed as `x-api-key` on this request only.
- `MOBIDATA_CHARGING_URL` expects an approved provider export `{items: [{id, name,
  lat, lon, status}]}`. Status values are `available`, `occupied`,
  `out_of_service` or `unknown`.
- `BIKE_ULM_URL` and `BIKE_NEU_ULM_URL` can supply arrays or `{records: [...]}`
  with `station_id`, timezone-aware `timestamp`, `lat`, `lon` and one or both
  of `count_hour`, `count_day`. Coordinates and intervals must come from the provider.
- `CLIMATE_ESELSBERG_URL` uses the same envelope with `station_id`, `timestamp`,
  `lat`, `lon` and explicit `temperature_c`, `pm25` or `pm10` measurements.
- `EVENT_ARENA_URL`, `EVENT_MESSE_URL`, `EVENT_MUENSTERPLATZ_URL` and
  `EVENT_GLACIS_URL` override public official JSON-LD listing URLs. A source
  with a redirect, unavailable robots policy, unverified venue or date-only
  entry is not used for a travel-impact alert.


## 7. Diskussionspunkte nach Abschluss der Roadmap

- **Mein Standort auf der Karte.** Auf Mobilgeräten eine gut sichtbare Aktion
  „Mein Standort anzeigen“ anbieten. Beim Antippen fragt der Browser mit
  seinem nativen Dialog nach der Standortfreigabe. Bei Zustimmung einen
  Positionsmarker mit Genauigkeitskreis zeigen. Bei Ablehnung bleiben Karte,
  Suche und manuelle Auswahl nutzbar. Es gibt bereits eine GPS-Abfrage für
  den Routenstart. Zu klären bleibt, ob die Kartenansicht einmal zentriert oder
  optional der Position folgt. Die Position auf dem Gerät belassen, solange
  keine ausdrücklich gewählte Funktion eine Übermittlung benötigt.
