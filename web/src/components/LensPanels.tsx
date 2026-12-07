'use client';

import type { MapTheme, TwinSnapshot } from '@/lib/types';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Database,
  Droplets,
  ExternalLink,
  Eye,
  Info,
  Snowflake,
  Thermometer,
  Users,
  Waves,
  Wind,
  XCircle,
} from 'lucide-react';

function cardCls(dark: boolean): string {
  return dark
    ? 'rounded-2xl border border-slate-800 bg-slate-900/90 p-4 text-slate-100'
    : 'rounded-2xl border border-slate-200/90 bg-white p-4 text-slate-900 shadow-xs';
}

/* ========================= LENS 2: DONAU & HOCHWASSER ========================= */

export function WaterLensPanel({
  snapshot,
  theme,
  onFlyTo,
}: {
  snapshot: TwinSnapshot;
  theme: MapTheme;
  onFlyTo: (lat: number, lon: number, zoom?: number) => void;
}) {
  const dark = theme !== 'daylight';
  const maxClass = snapshot.floodGauges.reduce((m, g) => Math.max(m, g.lhpClass), 0);

  return (
    <div className="space-y-3.5 pb-4">
      <section
        className={`rounded-2xl border p-4 ${
          maxClass === 0
            ? dark
              ? 'border-cyan-500/30 bg-cyan-950/40 text-cyan-100'
              : 'border-cyan-200 bg-cyan-50/70 text-cyan-950'
            : maxClass <= 2
              ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
              : 'border-rose-500/60 bg-rose-500/20 text-rose-100'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase opacity-80">
            <Waves className="h-4 w-4" />
            Hochwasserlage Donau &amp; Iller
          </span>
          <span className="rounded-full bg-black/20 px-2.5 py-0.5 font-mono text-xs font-bold">
            Stufe {maxClass} / 4
          </span>
        </div>
        <h2 className="mt-1.5 text-sm font-bold">
          {maxClass === 0
            ? 'Kein Hochwasser — alle 4 Regionalpegel im Normalbereich'
            : `Achtung: Meldestufe ${maxClass} an mindestens einem Regionalpegel`}
        </h2>
        <p className="mt-1 text-xs opacity-80">
          Offizielle Live-Daten des Länderübergreifenden Hochwasserportals (Bayern &amp; BW) +
          Ulmer LoRaWAN-Sensorik am Donauradweg / an der Blau.
        </p>
      </section>

      {/* Datenhub Ulm Local Hydro IoT */}
      <section className={cardCls(dark)}>
        <h3 className="text-xs font-bold tracking-wider text-slate-400 uppercase">
          Ulmer LoRaWAN-Gewässersensorik (CC-0)
        </h3>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onFlyTo(48.3965, 9.9912, 16)}
            className={`rounded-xl border p-3 text-left transition ${
              dark
                ? 'border-slate-800 bg-slate-800/70 hover:border-cyan-500/50'
                : 'border-slate-100 bg-slate-50 hover:border-teal-300'
            }`}
          >
            <p className="text-[10px] font-semibold text-slate-400 uppercase">
              Ultraschall-Abstand
            </p>
            <p className="mt-1 font-mono text-xl font-bold">
              {snapshot.datenhub.floodUltrasonicMm !== null
                ? `${(snapshot.datenhub.floodUltrasonicMm / 1000).toFixed(2)} m`
                : '–'}
            </p>
            <p className="mt-0.5 text-[10px] text-slate-400">
              Sensor → Wasseroberfläche (Donauradweg/Blau)
            </p>
          </button>

          <button
            type="button"
            onClick={() => onFlyTo(48.3968, 9.9896, 16)}
            className={`rounded-xl border p-3 text-left transition ${
              dark
                ? 'border-slate-800 bg-slate-800/70 hover:border-cyan-500/50'
                : 'border-slate-100 bg-slate-50 hover:border-teal-300'
            }`}
          >
            <p className="text-[10px] font-semibold text-slate-400 uppercase">
              Wassertemperatur
            </p>
            <p className="mt-1 font-mono text-xl font-bold">
              {snapshot.datenhub.waterTempC !== null
                ? `${snapshot.datenhub.waterTempC.toFixed(1).replace('.', ',')} °C`
                : '–'}
            </p>
            <p className="mt-0.5 text-[10px] text-slate-400">
              Blau / Fischerviertel (Live-Sonde)
            </p>
          </button>
        </div>
      </section>

      {/* Official LHP Flood Gauges */}
      <section className={cardCls(dark)}>
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold tracking-wider text-slate-400 uppercase">
            Amtliche Hochwasser-Pegel (LHP)
          </h3>
          <span className="font-mono text-[11px] text-slate-400">
            {snapshot.floodGauges.length} Stationen
          </span>
        </div>

        <div className="mt-3 space-y-2">
          {snapshot.floodGauges.map((g) => (
            <div
              key={g.id}
              onClick={() => onFlyTo(g.lat, g.lon, 14.5)}
              className={`cursor-pointer rounded-xl border p-3 transition ${
                dark
                  ? 'border-slate-800 bg-slate-800/60 hover:border-cyan-500/50'
                  : 'border-slate-100 bg-slate-50/80 hover:border-teal-300'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <Droplets className="h-3.5 w-3.5 text-cyan-400" />
                    <span className="text-xs font-bold">
                      {g.name} ({g.water})
                    </span>
                    <span className="rounded bg-slate-700/40 px-1.5 py-0.2 font-mono text-[10px] text-slate-300">
                      {g.stateId}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {g.stateClassName} · Stand {g.timestamp}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                    g.lhpClass === 0
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : g.lhpClass <= 2
                        ? 'bg-amber-500/20 text-amber-400'
                        : 'bg-rose-500/25 text-rose-300'
                  }`}
                >
                  MS {g.lhpClass}
                </span>
              </div>
              {g.stationLink && (
                <a
                  href={g.stationLink}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-400 hover:underline"
                >
                  Amtliche Pegelkurve (HND / HVZ)
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ========================= LENS 3: KLIMA, GLATTEIS & LUFT ========================= */

export function ClimateLensPanel({
  snapshot,
  theme,
  onFlyTo,
}: {
  snapshot: TwinSnapshot;
  theme: MapTheme;
  onFlyTo: (lat: number, lon: number, zoom?: number) => void;
}) {
  const dark = theme !== 'daylight';
  const iceTemp = snapshot.datenhub.roadSurfaceTempC;
  const iceRisk = iceTemp !== null && iceTemp <= 0.5;

  return (
    <div className="space-y-3.5 pb-4">
      {/* Road Ice Alert Card (Datenhub Ulm Glatteis-Sensor!) */}
      <section
        className={`rounded-2xl border p-4 ${
          iceRisk
            ? dark
              ? 'border-sky-400/50 bg-sky-950/50 text-sky-100'
              : 'border-sky-300 bg-sky-50 text-sky-950'
            : cardCls(dark)
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase opacity-80">
            <Snowflake className="h-4 w-4 text-sky-400" />
            Ulmer Fahrbahn-Glatteis-Sensor
          </span>
          {iceRisk && (
            <span className="rounded-full bg-sky-500 px-2 py-0.5 text-[10px] font-bold text-slate-950">
              GLÄTTE-RISIKO
            </span>
          )}
        </div>
        <div className="mt-2 flex items-baseline gap-3">
          <span className="font-mono text-2xl font-bold">
            {iceTemp !== null ? `${iceTemp.toFixed(1).replace('.', ',')} °C` : '–'}
          </span>
          <span className="text-xs opacity-75">
            Fahrbahnoberfläche
            {snapshot.datenhub.roadAirTempC !== null
              ? ` · Luft ${snapshot.datenhub.roadAirTempC.toFixed(1).replace('.', ',')} °C`
              : ''}
          </span>
        </div>
        <p className="mt-1 text-[11px] opacity-70">
          Quelle: Datenhub Ulm LoRaWAN ({snapshot.datenhub.roadIceSensorId ?? 'Sensor Ulm'})
        </p>
      </section>

      {/* DWD + Weinhof + Paxcounter */}
      <section className={cardCls(dark)}>
        <h3 className="text-xs font-bold tracking-wider text-slate-400 uppercase">
          Wetter &amp; Innenstadt-Mikroklima
        </h3>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <div
            className={`rounded-xl border p-3 ${
              dark ? 'border-slate-800 bg-slate-800/60' : 'border-slate-100 bg-slate-50'
            }`}
          >
            <p className="flex items-center gap-1 text-[10px] font-semibold text-slate-400 uppercase">
              <Thermometer className="h-3 w-3" /> DWD Ulm-Mähringen
            </p>
            <p className="mt-1 font-mono text-lg font-bold">
              {snapshot.weather
                ? `${snapshot.weather.temperatureC.toFixed(1).replace('.', ',')} °C`
                : '–'}
            </p>
            <p className="text-[11px] text-slate-400">
              {snapshot.weather?.conditionLabelDe ?? 'Offline'}
            </p>
          </div>

          <div
            className={`rounded-xl border p-3 ${
              dark ? 'border-slate-800 bg-slate-800/60' : 'border-slate-100 bg-slate-50'
            }`}
          >
            <p className="flex items-center gap-1 text-[10px] font-semibold text-slate-400 uppercase">
              <Eye className="h-3 w-3" /> Sicht &amp; Wind
            </p>
            <p className="mt-1 font-mono text-lg font-bold">
              {snapshot.weather?.visibilityM !== null && snapshot.weather
                ? snapshot.weather.visibilityM >= 1000
                  ? `${(snapshot.weather.visibilityM / 1000).toFixed(1)} km`
                  : `${snapshot.weather.visibilityM} m`
                : '–'}
            </p>
            <p className="flex items-center gap-1 text-[11px] text-slate-400">
              <Wind className="h-3 w-3" />
              {snapshot.weather ? `${Math.round(snapshot.weather.windSpeedKmh)} km/h` : '–'}
            </p>
          </div>

          <div
            className={`rounded-xl border p-3 ${
              dark ? 'border-slate-800 bg-slate-800/60' : 'border-slate-100 bg-slate-50'
            }`}
          >
            <p className="text-[10px] font-semibold text-slate-400 uppercase">
              Station Weinhof
            </p>
            <p className="mt-1 font-mono text-lg font-bold">
              {snapshot.datenhub.weinhofTempC !== null
                ? `${snapshot.datenhub.weinhofTempC.toFixed(1).replace('.', ',')} °C`
                : '–'}
            </p>
            <p className="text-[11px] text-slate-400">
              Regen {snapshot.datenhub.weinhofDayRainMm ?? 0} mm · Solar{' '}
              {snapshot.datenhub.weinhofSolarW ?? 0} W/m²
            </p>
          </div>

          <button
            type="button"
            onClick={() => onFlyTo(48.3971, 9.9912, 16.2)}
            className={`rounded-xl border p-3 text-left transition ${
              dark
                ? 'border-slate-800 bg-slate-800/60 hover:border-cyan-500/50'
                : 'border-slate-100 bg-slate-50 hover:border-teal-300'
            }`}
          >
            <p className="flex items-center gap-1 text-[10px] font-semibold text-slate-400 uppercase">
              <Users className="h-3 w-3" /> Weinhof Frequenz
            </p>
            <p className="mt-1 font-mono text-lg font-bold">
              {snapshot.datenhub.weinhofPaxWifi ?? '–'}
            </p>
            <p className="text-[11px] text-slate-400">WiFi-Paxcounter (CC-0)</p>
          </button>
        </div>
      </section>

      {/* Air Quality & Sensor.Community */}
      <section className={cardCls(dark)}>
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold tracking-wider text-slate-400 uppercase">
            Luftqualität &amp; Feinstaub (Ulm + Neu-Ulm)
          </h3>
          <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 font-mono text-xs font-bold text-cyan-400">
            AQI {snapshot.airQuality.aqiEu ?? '–'} · {snapshot.airQuality.aqiLabelDe}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-4 gap-1.5 text-center font-mono">
          {[
            { label: 'PM2.5', val: snapshot.airQuality.pm25City, unit: 'µg' },
            { label: 'PM10', val: snapshot.airQuality.pm10City, unit: 'µg' },
            { label: 'NO₂', val: snapshot.airQuality.no2City, unit: 'µg' },
            { label: 'O₃', val: snapshot.airQuality.ozoneCity, unit: 'µg' },
          ].map((m) => (
            <div
              key={m.label}
              className={`rounded-xl border py-2 ${
                dark ? 'border-slate-800 bg-slate-800/60' : 'border-slate-100 bg-slate-50'
              }`}
            >
              <p className="text-[10px] text-slate-400">{m.label}</p>
              <p className="mt-0.5 text-sm font-bold">{m.val ?? '–'}</p>
            </div>
          ))}
        </div>

        <p className="mt-3 text-xs text-slate-400">
          <strong>{snapshot.airQuality.sensors.length} aktive Bürgersensoren</strong>{' '}
          (Sensor.Community): Ø PM2.5{' '}
          <span className="font-mono font-semibold text-cyan-400">
            {snapshot.airQuality.pm25SensorMean ?? '–'} µg/m³
          </span>{' '}
          · Ø PM10{' '}
          <span className="font-mono font-semibold text-cyan-400">
            {snapshot.airQuality.pm10SensorMean ?? '–'} µg/m³
          </span>
          . Klicke auf einen Knoten in der 3D-Karte für Einzelwerte.
        </p>
      </section>
    </div>
  );
}

/* ========================= LENS 4: ULMMINING (KRIESEL ARCHIV) ========================= */

export function MiningLensPanel({
  snapshot,
  theme,
}: {
  snapshot: TwinSnapshot;
  theme: MapTheme;
}) {
  const dark = theme !== 'daylight';
  const archive = snapshot.archive;

  return (
    <div className="space-y-3.5 pb-4">
      {/* UlmMining Header KPI */}
      <section
        className={`rounded-2xl border p-4 ${
          dark
            ? 'border-cyan-500/35 bg-gradient-to-br from-slate-900 via-slate-900 to-cyan-950/40 text-slate-100'
            : 'border-teal-200 bg-teal-50/60 text-slate-900'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-cyan-400 uppercase">
            <Activity className="h-4 w-4" />
            UlmMining · Open-Data-Zeitreihenarchiv
          </span>
          <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-400">
            Zstd Parquet · 0 €
          </span>
        </div>

        {archive ? (
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div
              className={`rounded-xl border p-2.5 ${
                dark ? 'border-slate-800 bg-slate-950/60' : 'border-white bg-white/90'
              }`}
            >
              <p className="text-[10px] text-slate-400 uppercase">Snapshots</p>
              <p className="mt-0.5 font-mono text-lg font-bold">
                {archive.archiveStats.totalSnapshots}
              </p>
            </div>
            <div
              className={`rounded-xl border p-2.5 ${
                dark ? 'border-slate-800 bg-slate-950/60' : 'border-white bg-white/90'
              }`}
            >
              <p className="text-[10px] text-slate-400 uppercase">Messzeilen</p>
              <p className="mt-0.5 font-mono text-lg font-bold">
                {archive.archiveStats.parkingRows +
                  archive.archiveStats.transitRows +
                  archive.archiveStats.environmentRows}
              </p>
            </div>
            <div
              className={`rounded-xl border p-2.5 ${
                dark ? 'border-slate-800 bg-slate-950/60' : 'border-white bg-white/90'
              }`}
            >
              <p className="text-[10px] text-slate-400 uppercase">Archivgröße</p>
              <p className="mt-0.5 font-mono text-lg font-bold">
                {(archive.archiveStats.totalParquetBytes / 1024).toFixed(1)} KB
              </p>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-xs text-slate-400">
            Noch kein lokales Archiv gefunden — starte{' '}
            <code>uv run ulm-mining harvest</code> oder aktiviere den GitHub-Actions-Cron.
          </p>
        )}
      </section>

      {/* SWU-Mining: Ulm vs Neu-Ulm & Bus-Stau-Leaderboard */}
      {archive && (
        <section className={cardCls(dark)}>
          <h3 className="text-xs font-bold tracking-wider text-slate-400 uppercase">
            SWU-Mining: Ulm vs. Neu-Ulm (Archiv-Schnitt)
          </h3>

          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <div
              className={`rounded-xl border p-3 ${
                dark ? 'border-slate-800 bg-slate-800/60' : 'border-slate-100 bg-slate-50'
              }`}
            >
              <p className="text-[10px] font-bold text-slate-400 uppercase">Ulm (6 Knoten)</p>
              <p className="mt-1 font-mono text-lg font-bold">
                {archive.swuMining.ulm.avgPunctualPct ?? '–'} % pünktl.
              </p>
              <p className="font-mono text-[11px] text-slate-400">
                Ø +{archive.swuMining.ulm.avgDelaySec ?? 0} s · Bus +
                {archive.swuMining.ulm.busAvgDelaySec ?? 0} s
              </p>
            </div>

            <div
              className={`rounded-xl border p-3 ${
                dark ? 'border-indigo-500/30 bg-indigo-950/30' : 'border-indigo-100 bg-indigo-50/50'
              }`}
            >
              <p className="text-[10px] font-bold text-indigo-400 uppercase">
                Neu-Ulm (3 Knoten)
              </p>
              <p className="mt-1 font-mono text-lg font-bold">
                {archive.swuMining.neuUlm.avgPunctualPct ?? '–'} % pünktl.
              </p>
              <p className="font-mono text-[11px] text-slate-400">
                Ø +{archive.swuMining.neuUlm.avgDelaySec ?? 0} s · Bus +
                {archive.swuMining.neuUlm.busAvgDelaySec ?? 0} s
              </p>
            </div>
          </div>

          <div className="mt-3 space-y-1.5">
            <p className="text-[10px] font-semibold text-slate-400 uppercase">
              Knoten-Ranking nach Verzögerung (Bus-Stau-Proxy)
            </p>
            {archive.swuMining.hubs.slice(0, 6).map((h) => (
              <div
                key={h.stopCode}
                className="flex items-center justify-between text-xs"
              >
                <span className="truncate">
                  <span className="font-mono text-[11px] font-bold text-cyan-400">
                    {h.stopCode}
                  </span>{' '}
                  {h.stopName}
                </span>
                <span className="shrink-0 font-mono text-[11px]">
                  Ø <strong>+{h.avgDelaySec} s</strong>
                  {h.busAvgDelaySec !== null ? ` (Bus +${h.busAvgDelaySec} s)` : ''}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Open Data Divide Civic-Tech Statement */}
      <section
        className={`rounded-2xl border p-4 ${
          dark
            ? 'border-indigo-500/35 bg-indigo-950/30 text-indigo-100'
            : 'border-indigo-200 bg-indigo-50/70 text-indigo-950'
        }`}
      >
        <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase opacity-80">
          <AlertTriangle className="h-3.5 w-3.5" />
          Open-Data-Transparenz: Was offen ist — und was fehlt
        </p>
        <ul className="mt-2 space-y-1.5 text-xs leading-relaxed opacity-90">
          <li>
            <strong>Stark:</strong> Stadt Ulm (`parken-in-ulm.de` + `datenhub.ulm.de` CC-0) und
            SWU Ulm/Neu-Ulm (350 Haltestellen, 15s-Echtzeit).
          </li>
          <li>
            <strong>Lücke Neu-Ulm:</strong> Keine offene Parkhaus-Belegungs-API (Glacis,
            Petrusplatz, Brückenhaus werden ehrlich ohne Fake-Zahlen geführt).
          </li>
          <li>
            <strong>Lücke Sensorik:</strong> SWU-Fahrzeug-GPS steht auf{' '}
            <code>IsActive: false</code>; Lupferbrücke-Radzähler meldet seit 11.11.{' '}
            <code>HTTP 409</code>.
          </li>
        </ul>
      </section>

      {/* Full Live Feed Health Table */}
      <section className={cardCls(dark)}>
        <div className="flex items-center gap-1.5">
          <Database className="h-3.5 w-3.5 text-slate-400" />
          <h3 className="text-xs font-bold tracking-wider text-slate-400 uppercase">
            Alle {snapshot.feeds.length} Open-Data-Quellen &amp; Lizenzen
          </h3>
        </div>
        <div className="mt-2.5 divide-y divide-slate-800/40">
          {snapshot.feeds.map((feed) => (
            <div key={feed.id} className="flex items-start justify-between gap-2 py-2 text-xs">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  {feed.status === 'live' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  ) : feed.status === 'static' ? (
                    <Info className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                  ) : feed.status === 'degraded' ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                  )}
                  <span className="truncate font-semibold">{feed.label}</span>
                </div>
                <p className="mt-0.5 pl-5 text-[11px] text-slate-400">
                  {feed.note} · {feed.license}
                </p>
              </div>
              <span className="shrink-0 font-mono text-[11px] text-slate-400">
                {feed.status === 'static' ? 'statisch' : `${feed.latencyMs} ms`}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
