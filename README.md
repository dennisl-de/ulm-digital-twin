# Ulm & Neu-Ulm Live Data Hub (*UlmMining* + Interaktive Echtzeit-Karte)

**Live:** [ulm-digital-twin.vercel.app](https://ulm-digital-twin.vercel.app) · **Kosten:** 0 €/Monat · **100 % Open Data**

Öffentliche Echtzeit-Karte und automatisiertes Langzeit-Datenarchiv für die Doppelstadt **Ulm & Neu-Ulm** — von Live-Bussen, Trams & Zügen über Parkhäuser, Spritpreise mit **Tank-Timing-Vorhersage**, E-Ladesäulen und Donau-Pegel bis hin zu Regenradar, Luftqualität, Gamma-Strahlung und kommunalen IoT-Sensoren.

---

## Features

### 1. Interaktive Live-Karte (`/`)
- **ÖPNV & Bahn in Echtzeit (60 FPS):** Animierte SWU-Straßenbahnen, Busse, Regional- & Fernzüge entlang echter Strecken-Polylinien inkl. kompletter Linienroute + Haltestellen-Timeline bei Klick (Transitous / DELFI / MobiData BW + SWU-API).
- **Parkhäuser Ulm & Neu-Ulm:** Alle 13 Live-Parkhäuser in Ulm an verifizierten Einfahrts-Koordinaten mit dynamischen Retina-Belegungspillen + 5 Neu-Ulm-Parkhäuser transparent als statischer Kapazitätskatalog (da Neu-Ulm keine offene Belegungs-API bereitstellt).
- **Tanken & Preis-Kompass:** Live-Preise für **E10, Super E5 und Diesel** aller Tankstellen im 8-km-Umkreis um Ulm & Neu-Ulm (Tankerkönig / MTS-K) mit farbcodierten Preis-Pillen (günstigste Stationen grün hervorgehoben), authentischer Marken-Erkennung und direkter **Tank-Empfehlung**.
- **Stau-Radar & Baustellen:** Rechtlich sauberes innerstädtisches Bus-Stauradar, BEMaS-Baustellen, Autobahn A7/A8-Warnungen sowie amtliche BBK-NINA-Meldungen.
- **Umwelt, Wetter & IoT:** Live-Regenradar (RainViewer) + 12h-DWD-Prognose (Bright Sky), Donau-/Iller-/Blau-Pegel & Wassertemperatur, Sensor.Community-Feinstaub, BfS-ODL-Gamma-Sonden, Energy-Charts Börsenstrom/Ökostrom, Radzähler (Ulm & Neu-Ulm), swu2go E-Sharing, Luftraum (`adsb.lol`) und Datenhub-Ulm-Sensoren.
- **2D-First mit optionalem 3D & Luftbild:** Blitzschneller 2D-Start (`OpenFreeMap`), umschaltbar auf native MapLibre-3D-Gebäude/Fahrzeuge, BW/BY DOP20-Luftbilder und Dark Mode.

### 2. Daten-Studio & Tank-Vorhersage (`/zahlen`)
- **Tank-Timing & Vorhersage:** Vergleicht aktuelle Ulmer/Neu-Ulmer Live-Preise gegen das 24-Stunden-Preisprofil, berechnet die beste Uhrzeit und das Sparpotenzial pro 50-L-Tankfüllung, listet die aktuell günstigsten offenen Stationen und vergleicht Tankstellen-Marken. *(Nutzt in der Anlaufphase transparent den MTS-K-Tagesverlauf als Richtwert und schaltet automatisch ab ≥ 2 Tagen / 12 Stunden auf echte Ulmer Messwerte und ab ≥ 7 Tagen auf das Wochentag×Stunde-Modell um.)*
- **Langzeit-Analytics:** Interaktive Zeitreihen für Parkhaus-Auslastung (inkl. Trend & 14-Tage-Prognose), SWU-Pünktlichkeit (Ulm vs. Neu-Ulm), Temperatur, Feinstaub und Strompreis.

---

## Architektur (2 Schichten, 0 €/Monat)

```text
collector/ (Python 3.12 · uv · Pydantic v2 · PyArrow Zstd Parquet)
  └─ GitHub Actions Cron (alle 30 Min) -> data/YYYY-MM/*.parquet + kompakte JSONs (data/analytics.json < 60 KB)

web/ (Next.js 16 App Router · TypeScript strict · Tailwind v4 · MapLibre GL JS · Zod · Vitest)
  └─ Vercel Free Tier -> Lazy Split-APIs (/api/live/vehicles, /api/live/pulse, /api/live/layer/[id], /api/live/trip)
```

---

## Lokal starten

### Collector (`collector/`)
```bash
cd collector
uv sync
uv run ruff check .
uv run pytest
uv run ulm-mining harvest --data-dir ../data
```

### Web-App (`web/`)
```bash
cd web
npm ci
npm run check   # tsc --noEmit && vitest run && next build
npm run dev
```
Öffne `http://localhost:3000` (Karte) bzw. `http://localhost:3000/zahlen` (Analytics & Tank-Timing).

### Optionale Umgebungsvariablen (siehe `.env.example`)
Keine Secrets im Git-Repository! Alle Schlüssel sind optional und kostenfrei:
- `TANKERKOENIG_API_KEY` — kostenloser [Tankerkönig CC BY 4.0 Key](https://creativecommons.tankerkoenig.de/) für Live-Spritpreise & Tank-Vorhersage (als GitHub Actions Secret aktiv; optional auch in Vercel Env Vars für 90-s-Live-Updates).
- `DB_CLIENT_ID` / `DB_API_KEY` — optional für DB Timetables (Ulm Hbf & Neu-Ulm).
- `MOBILITHEK_BAUSTELLEN_URL` / `MOBILITHEK_API_KEY` — optional für BayernInfo DATEX-II Baustellen.
- `NEXT_PUBLIC_GOATCOUNTER_CODE` — optional für cookiefreie Web-Analytics (GoatCounter, 0 €).

---

## Sicherheit & Datenschutz
- **Keine Nutzerkonten, keine Cookies, keine PII:** Die App speichert keinerlei personenbezogene Daten; GPS-Standort bleibt rein lokal im Browser.
- **Gehärtete Web-Konfiguration:** Strikte HTTP-Security-Header (`HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`), Zod-Validierung an allen API-Grenzen, begrenzter Server-Cache gegen Memory-DoS und bereinigte Fehlerbehandlung ohne URL-Key-Leaks.
- **Secrets-Schutz:** GitHub Secret Scanning & Push Protection aktiv; `.env*` vollständig per `.gitignore` ausgeschlossen.

---

## Datenquellen & Lizenzen (0 €)
- **ÖPNV & Bahn:** [Transitous](https://transitous.org/) (DELFI / MobiData BW, CC BY-SA 4.0) · [SWU](https://api.swu.de/) (`CC-0`)
- **Parken, E-Laden, Rad & Baustellen:** `parken-in-ulm.de` · [MobiData BW](https://mobidata-bw.de/) (`dl-de/by-2-0`, ParkAPI v3, OCPDB, GBFS, Eco-Counter, BEMaS)
- **Spritpreise:** [Tankerkönig / MTS-K](https://creativecommons.tankerkoenig.de/) (`CC BY 4.0`)
- **Hochwasser & IoT:** Länderübergreifendes Hochwasserportal (`LHP`), HND Bayern, [Datenhub Ulm](https://datenhub.ulm.de/) (`CC-0`)
- **Wetter, Luft, Strahlung & Energie:** DWD via [Bright Sky](https://brightsky.dev/) (`CC BY 4.0`), [RainViewer](https://www.rainviewer.com/), [Open-Meteo](https://open-meteo.com/), [Sensor.Community](https://sensor.community/) (`ODbL 1.0`), OpenSenseMap, BfS ODL (`dl-de/by-2-0`), Fraunhofer ISE [Energy-Charts](https://energy-charts.info/) (`CC BY 4.0`)
- **Autobahn, Warnungen & Luftraum:** Autobahn GmbH (`verkehr.autobahn.de`), BBK NINA (`warnung.bund.de`), `adsb.lol` (`ODbL`)
- **Karten & Luftbilder:** © OpenStreetMap-Mitwirkende · [OpenFreeMap](https://openfreemap.org/) · DOP20 © LGL-BW (`dl-de/by-2-0`) & Bayerische Vermessungsverwaltung (`CC BY 4.0`)
