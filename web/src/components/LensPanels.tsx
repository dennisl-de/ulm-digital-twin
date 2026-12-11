'use client';

import type { FloodGauge, MapTheme, TwinSnapshot } from '@/lib/types';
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
    ? 'rounded-2xl border border-slate-800 bg-slate-900/95 p-4 text-slate-100'
    : 'rounded-2xl border border-[#e5eaeb] bg-white p-4 text-[#142024] shadow-[0_2px_12px_rgba(15,23,42,0.04)]';
}

const readingNumber = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });

function gaugeValues(level: number | null | undefined, flow: number | null | undefined) {
  return [
    level == null ? null : `${readingNumber.format(level)} cm`,
    flow == null ? null : `${readingNumber.format(flow)} m³/s`,
  ].filter(Boolean).join(' · ');
}

/* ========================= LENS 2: DONAU & HOCHWASSER ========================= */

export function WaterLensPanel({
  snapshot,
  theme,
  onFlyTo,
  onInspectGauge,
  onInspectHnd,
}: {
  snapshot: TwinSnapshot;
  theme: MapTheme;
  onFlyTo: (lat: number, lon: number, zoom?: number) => void;
  onInspectGauge: (gauge: FloodGauge) => void;
  onInspectHnd: (id: string) => void;
}) {
  const dark = theme === 'dark';
  const hasWarnings = snapshot.floodGauges.length > 0;
  const maxClass = snapshot.floodGauges.reduce((m, g) => Math.max(m, g.lhpClass), 0);
  const hndOnly = snapshot.hndGauges?.filter((reading) => !snapshot.floodGauges.some(
    (gauge) => gauge.name.trim().toLowerCase() === reading.name.toLowerCase()
      && gauge.water.trim().toLowerCase() === reading.water.toLowerCase(),
  )) ?? [];

  return (
    <div className="space-y-3.5 pb-4">
      <section
        className={`rounded-2xl border p-4 ${
          !hasWarnings
            ? dark
              ? 'border-slate-700 bg-slate-900 text-slate-100'
              : 'border-slate-200 bg-white text-slate-900'
            : maxClass === 0
            ? dark
              ? 'border-teal-500/30 bg-teal-950/35 text-teal-100'
              : 'border-[#cde6e1] bg-[#ebf6f4] text-[#113d37]'
            : maxClass <= 2
              ? dark
                ? 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                : 'border-amber-200 bg-amber-50 text-amber-950'
              : dark
                ? 'border-rose-500/50 bg-rose-500/15 text-rose-100'
                : 'border-rose-200 bg-rose-50 text-rose-950'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold opacity-85">
            <Waves className="h-4 w-4 text-[#0f6258]" />
            Hochwasserlage Donau &amp; Iller
          </span>
          <span
            className={`rounded-lg px-2.5 py-0.5 text-xs font-bold tabular-nums ${
              dark ? 'bg-black/25' : 'bg-white/80 text-[#0f6258]'
            }`}
          >
            {hasWarnings ? `Stufe ${maxClass} / 4` : 'Keine Meldedaten'}
          </span>
        </div>
        <h2 className="mt-2 text-[15px] font-bold">
          {!hasWarnings
            ? 'Hochwasser-Meldestufen derzeit nicht verfügbar'
            : maxClass === 0
              ? 'Keine aktive Hochwasser-Meldestufe'
              : `Achtung: Meldestufe ${maxClass} an mindestens einem Regionalpegel`}
        </h2>
        <p className="mt-1 text-xs leading-relaxed opacity-80">
          Offizielle Live-Daten des Länderübergreifenden Hochwasserportals (Bayern &amp; BW) +
          Ulmer LoRaWAN-Sensorik am Donauradweg / an der Blau.
        </p>
      </section>

      {/* Datenhub Ulm Local Hydro IoT */}
      <section className={cardCls(dark)}>
        <h3 className="text-sm font-bold">Ulmer Gewässersensorik (LoRaWAN)</h3>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onFlyTo(48.3965, 9.9912, 16)}
            className={`rounded-xl border p-3 text-left transition ${
              dark
                ? 'border-slate-800 bg-slate-800/70 hover:border-teal-500/50'
                : 'border-[#edf1f2] bg-[#f8fafa] hover:border-[#b6dbd5] hover:bg-[#f2f8f7]'
            }`}
          >
            <p className="text-[11px] font-medium text-[#64737b]">
              Ultraschall-Abstand
            </p>
            <p className="mt-1 text-xl font-bold tabular-nums">
              {snapshot.datenhub.floodUltrasonicMm !== null
                ? `${(snapshot.datenhub.floodUltrasonicMm / 1000).toFixed(2).replace('.', ',')} m`
                : '–'}
            </p>
            <p className="mt-0.5 text-[11px] text-[#75848c]">
              Donauradweg / Blau
            </p>
          </button>

          <button
            type="button"
            onClick={() => onFlyTo(48.3968, 9.9896, 16)}
            className={`rounded-xl border p-3 text-left transition ${
              dark
                ? 'border-slate-800 bg-slate-800/70 hover:border-teal-500/50'
                : 'border-[#edf1f2] bg-[#f8fafa] hover:border-[#b6dbd5] hover:bg-[#f2f8f7]'
            }`}
          >
            <p className="text-[11px] font-medium text-[#64737b]">
              Wassertemperatur
            </p>
            <p className="mt-1 text-xl font-bold tabular-nums">
              {snapshot.datenhub.waterTempC !== null
                ? `${snapshot.datenhub.waterTempC.toFixed(1).replace('.', ',')} °C`
                : '–'}
            </p>
            <p className="mt-0.5 text-[11px] text-[#75848c]">
              Blau / Fischerviertel
            </p>
          </button>
        </div>
      </section>

      {/* Official LHP Flood Gauges */}
      <section className={cardCls(dark)}>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold">Amtliche Hochwasser-Pegel</h3>
          <span className="text-xs font-medium text-[#75848c] tabular-nums">
            {snapshot.floodGauges.length + hndOnly.length} Stationen
          </span>
        </div>

        <div className="mt-3 space-y-2">
          {snapshot.floodGauges.map((g) => (
            <div
              key={g.id}
              className={`rounded-xl border p-3 transition ${
                dark
                  ? 'border-slate-800 bg-slate-800/60 hover:border-teal-500/50'
                  : 'border-[#edf1f2] bg-[#f8fafa] hover:border-[#b6dbd5] hover:bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <Droplets className="h-3.5 w-3.5 text-[#0f6258]" />
                    <button type="button" className="text-left text-xs font-bold underline"
                      onClick={() => onInspectGauge(g)}>
                      {g.name} ({g.water})
                    </button>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        dark
                          ? 'bg-slate-700/60 text-slate-300'
                          : 'bg-[#e7ecee] text-[#4c5b63]'
                      }`}
                    >
                      {g.stateId}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#75848c]">
                    {g.stateClassName} · Stand {g.measuredAtText ?? g.timestamp}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                <span
                  className={`rounded-lg px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                    g.lhpClass === 0
                      ? dark
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-[#e5f6ed] text-[#146c43]'
                      : g.lhpClass <= 2
                        ? dark
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-[#fdedd5] text-[#9a5412]'
                        : dark
                          ? 'bg-rose-500/25 text-rose-300'
                          : 'bg-[#fee2e2] text-[#991b1b]'
                  }`}
                >
                  MS {g.lhpClass}
                </span>
                {gaugeValues(g.waterLevelCm, g.dischargeM3s) && (
                  <p className="mt-1 text-xs font-bold tabular-nums">
                    {gaugeValues(g.waterLevelCm, g.dischargeM3s)}
                  </p>
                )}
                </div>
              </div>
              {g.stationLink && (
                <a
                  href={g.stationLink}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className={`mt-2 inline-flex items-center gap-1 text-[11px] font-semibold hover:underline ${
                    dark ? 'text-teal-300' : 'text-[#0f6258]'
                  }`}
                >
                  Amtliche Pegelkurve (HND / HVZ)
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          ))}
          {hndOnly.map((reading) => (
            <div key={reading.id} className="rounded-xl border border-slate-400/30 p-3 text-xs">
              <div className="flex items-start justify-between gap-2 font-semibold">
                <button type="button" onClick={() => onInspectHnd(reading.id)}
                  className="text-left underline">{reading.name} ({reading.water})</button>
                <span className="tabular-nums">{gaugeValues(reading.waterLevelCm, reading.dischargeM3s)}</span>
              </div>
              <p className="mt-1 text-[11px] opacity-75">Stand {reading.measuredAtText} · HND Bayern</p>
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
  const dark = theme === 'dark';
  const iceTemp = snapshot.datenhub.roadSurfaceTempC;
  const iceRisk = iceTemp !== null && iceTemp <= 0.5;

  return (
    <div className="space-y-3.5 pb-4">
      <section className={cardCls(dark)}>
        <h3 className="text-sm font-bold">Fahrradzähler</h3>
        {!snapshot.bikeCounters?.length && <p className="mt-2 text-xs">Zählwerte derzeit nicht verfügbar.</p>}
        <ul className="mt-2 space-y-3">
          {snapshot.bikeCounters?.map((counter) => {
            const maximum = Math.max(1, ...counter.last7Days.map((reading) => reading.count));
            return (
              <li key={counter.id} className="rounded-xl border border-slate-400/30 p-3 text-xs">
                <a href={counter.sourceUrl} target="_blank" rel="noopener noreferrer"
                  className="font-bold underline">
                  {counter.city === 'ulm' ? 'Ulm' : 'Neu-Ulm'} · {counter.name}
                </a>
                {counter.status === 'ok' && (
                  <>
                    <p className="mt-1 tabular-nums">
                      Heute {counter.todayCount == null ? '–' : readingNumber.format(counter.todayCount)}
                      {' · '}Gestern {counter.yesterdayCount == null ? '–' : readingNumber.format(counter.yesterdayCount)}
                    </p>
                    {counter.last7Days.length > 0 && (
                      <div className="mt-2">
                        <p className="mb-1 opacity-75">Letzte 7 Tage · Fahrräder</p>
                        <ul className="flex h-9 items-end gap-1">
                          {counter.last7Days.map(({ date, count }) => (
                            <li key={date} title={`${date} · ${count} Fahrräder`}
                              aria-label={`${date} · ${count} Fahrräder`}
                              className="min-w-3 grow rounded-t bg-teal-600"
                              style={{ height: `${Math.max(3, count / maximum * 100)}%` }} />
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                )}
                {counter.note && <p className="mt-1 opacity-75">{counter.note}</p>}
              </li>
            );
          })}
        </ul>
      </section>

      {/* Road Ice Alert Card */}
      <section
        className={`rounded-2xl border p-4 ${
          iceRisk
            ? dark
              ? 'border-sky-400/50 bg-sky-950/50 text-sky-100'
              : 'border-sky-200 bg-sky-50 text-sky-950'
            : cardCls(dark)
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold">
            <Snowflake className="h-4 w-4 text-sky-600" />
            Ulmer Fahrbahn-Glatteis-Sensor
          </span>
          {iceRisk && (
            <span className="rounded-lg bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
              Glätte-Risiko
            </span>
          )}
        </div>
        <div className="mt-2 flex items-baseline gap-2.5 tabular-nums">
          <span className="text-2xl font-extrabold">
            {iceTemp !== null ? `${iceTemp.toFixed(1).replace('.', ',')} °C` : '–'}
          </span>
          <span className="text-xs text-[#64737b]">
            Fahrbahnoberfläche
            {snapshot.datenhub.roadAirTempC !== null
              ? ` · Luft ${snapshot.datenhub.roadAirTempC.toFixed(1).replace('.', ',')} °C`
              : ''}
          </span>
        </div>
        <p className="mt-1 text-[11px] text-[#75848c]">
          Quelle: Datenhub Ulm LoRaWAN ({snapshot.datenhub.roadIceSensorId ?? 'Sensor Ulm'})
        </p>
      </section>

      {/* DWD + Weinhof + Paxcounter */}
      <section className={cardCls(dark)}>
        <h3 className="text-sm font-bold">Wetter &amp; Innenstadt-Mikroklima</h3>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <div
            className={`rounded-xl border p-3 ${
              dark ? 'border-slate-800 bg-slate-800/60' : 'border-[#edf1f2] bg-[#f8fafa]'
            }`}
          >
            <p className="flex items-center gap-1 text-[11px] font-medium text-[#64737b]">
              <Thermometer className="h-3.5 w-3.5" /> DWD Ulm-Mähringen
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums">
              {snapshot.weather
                ? `${snapshot.weather.temperatureC.toFixed(1).replace('.', ',')} °C`
                : '–'}
            </p>
            <p className="text-[11px] text-[#75848c]">
              {snapshot.weather?.conditionLabelDe ?? 'Offline'}
            </p>
          </div>

          <div
            className={`rounded-xl border p-3 ${
              dark ? 'border-slate-800 bg-slate-800/60' : 'border-[#edf1f2] bg-[#f8fafa]'
            }`}
          >
            <p className="flex items-center gap-1 text-[11px] font-medium text-[#64737b]">
              <Eye className="h-3.5 w-3.5" /> Sicht &amp; Wind
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums">
              {snapshot.weather?.visibilityM !== null && snapshot.weather
                ? snapshot.weather.visibilityM >= 1000
                  ? `${(snapshot.weather.visibilityM / 1000).toFixed(1).replace('.', ',')} km`
                  : `${snapshot.weather.visibilityM} m`
                : '–'}
            </p>
            <p className="flex items-center gap-1 text-[11px] text-[#75848c]">
              <Wind className="h-3 w-3" />
              {snapshot.weather ? `${Math.round(snapshot.weather.windSpeedKmh)} km/h` : '–'}
            </p>
          </div>

          <div
            className={`rounded-xl border p-3 ${
              dark ? 'border-slate-800 bg-slate-800/60' : 'border-[#edf1f2] bg-[#f8fafa]'
            }`}
          >
            <p className="text-[11px] font-medium text-[#64737b]">
              Station Weinhof
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums">
              {snapshot.datenhub.weinhofTempC !== null
                ? `${snapshot.datenhub.weinhofTempC.toFixed(1).replace('.', ',')} °C`
                : '–'}
            </p>
            <p className="text-[11px] text-[#75848c]">
              Regen {snapshot.datenhub.weinhofDayRainMm ?? 0} mm · Solar{' '}
              {snapshot.datenhub.weinhofSolarW ?? 0} W/m²
            </p>
          </div>

          <button
            type="button"
            onClick={() => onFlyTo(48.3971, 9.9912, 16.2)}
            className={`rounded-xl border p-3 text-left transition ${
              dark
                ? 'border-slate-800 bg-slate-800/60 hover:border-teal-500/50'
                : 'border-[#edf1f2] bg-[#f8fafa] hover:border-[#b6dbd5] hover:bg-[#f2f8f7]'
            }`}
          >
            <p className="flex items-center gap-1 text-[11px] font-medium text-[#64737b]">
              <Users className="h-3.5 w-3.5" /> Weinhof Frequenz
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums">
              {snapshot.datenhub.weinhofPaxWifi ?? '–'}
            </p>
            <p className="text-[11px] text-[#75848c]">WiFi-Paxcounter (CC-0)</p>
          </button>
        </div>
      </section>

      {/* Air Quality & Sensor.Community */}
      <section className={cardCls(dark)}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Luftqualität &amp; Feinstaub</h3>
          <span
            className={`rounded-lg px-2 py-0.5 text-xs font-semibold tabular-nums ${
              dark
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-[#e5f6ed] text-[#146c43]'
            }`}
          >
            AQI {snapshot.airQuality.aqiEu ?? '–'} · {snapshot.airQuality.aqiLabelDe}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-4 gap-1.5 text-center tabular-nums">
          {[
            { label: 'PM2.5', val: snapshot.airQuality.pm25City },
            { label: 'PM10', val: snapshot.airQuality.pm10City },
            { label: 'NO₂', val: snapshot.airQuality.no2City },
            { label: 'O₃', val: snapshot.airQuality.ozoneCity },
          ].map((m) => (
            <div
              key={m.label}
              className={`rounded-xl border py-2 ${
                dark ? 'border-slate-800 bg-slate-800/60' : 'border-[#edf1f2] bg-[#f8fafa]'
              }`}
            >
              <p className="text-[10px] font-medium text-[#75848c]">{m.label}</p>
              <p className="mt-0.5 text-sm font-bold">{m.val ?? '–'}</p>
            </div>
          ))}
        </div>

        <p className="mt-3 text-xs leading-relaxed text-[#64737b]">
          <strong className={dark ? 'text-slate-200' : 'text-[#142024]'}>
            {snapshot.airQuality.sensors.length} aktive Bürgersensoren
          </strong>{' '}
          (Sensor.Community): Ø PM2.5{' '}
          <span className="font-semibold text-[#0f6258] tabular-nums">
            {snapshot.airQuality.pm25SensorMean ?? '–'} µg/m³
          </span>{' '}
          · Ø PM10{' '}
          <span className="font-semibold text-[#0f6258] tabular-nums">
            {snapshot.airQuality.pm10SensorMean ?? '–'} µg/m³
          </span>
          . Klicke auf einen Knoten in der Karte für Einzelwerte.
        </p>
      </section>
    </div>
  );
}

/* ========================= LENS 4: ULMMINING (ARCHIV) ========================= */

export function MiningLensPanel({
  snapshot,
  theme,
}: {
  snapshot: TwinSnapshot;
  theme: MapTheme;
}) {
  const dark = theme === 'dark';
  const archive = snapshot.archive;

  return (
    <div className="space-y-3.5 pb-4">
      {/* UlmMining Header KPI */}
      <section
        className={`rounded-2xl border p-4 ${
          dark
            ? 'border-teal-500/35 bg-teal-950/30 text-slate-100'
            : 'border-[#cde6e1] bg-[#ebf6f4] text-[#142024]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={`flex items-center gap-1.5 text-xs font-bold ${
              dark ? 'text-teal-300' : 'text-[#0f6258]'
            }`}
          >
            <Activity className="h-4 w-4" />
            UlmMining · Zeitreihenarchiv
          </span>
          <span
            className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
              dark
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-white/85 text-[#146c43]'
            }`}
          >
            Zstd Parquet · 0 €
          </span>
        </div>

        {archive ? (
          <div className="mt-3 grid grid-cols-3 gap-2 text-center tabular-nums">
            <div
              className={`rounded-xl border p-2.5 ${
                dark ? 'border-slate-800 bg-slate-950/60' : 'border-white bg-white'
              }`}
            >
              <p className="text-[11px] text-[#64737b]">Snapshots</p>
              <p className="mt-0.5 text-lg font-bold">
                {archive.archiveStats.totalSnapshots}
              </p>
            </div>
            <div
              className={`rounded-xl border p-2.5 ${
                dark ? 'border-slate-800 bg-slate-950/60' : 'border-white bg-white'
              }`}
            >
              <p className="text-[11px] text-[#64737b]">Messzeilen</p>
              <p className="mt-0.5 text-lg font-bold">
                {archive.archiveStats.parkingRows +
                  archive.archiveStats.transitRows +
                  archive.archiveStats.environmentRows}
              </p>
            </div>
            <div
              className={`rounded-xl border p-2.5 ${
                dark ? 'border-slate-800 bg-slate-950/60' : 'border-white bg-white'
              }`}
            >
              <p className="text-[11px] text-[#64737b]">Archivgröße</p>
              <p className="mt-0.5 text-lg font-bold">
                {(archive.archiveStats.totalParquetBytes / 1024).toFixed(1).replace('.', ',')} KB
              </p>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-xs text-[#64737b]">
            Noch kein lokales Archiv gefunden — starte{' '}
            <code>uv run ulm-mining harvest</code> oder aktiviere den GitHub-Actions-Cron.
          </p>
        )}
      </section>

      {/* SWU-Mining: Ulm vs Neu-Ulm */}
      {archive && (
        <section className={cardCls(dark)}>
          <h3 className="text-sm font-bold">
            SWU-Mining: Ulm vs. Neu-Ulm
          </h3>

          <div className="mt-3 grid grid-cols-2 gap-2.5 tabular-nums">
            <div
              className={`rounded-xl border p-3 ${
                dark ? 'border-slate-800 bg-slate-800/60' : 'border-[#edf1f2] bg-[#f8fafa]'
              }`}
            >
              <p className="text-[11px] font-semibold text-[#64737b]">Ulm (6 Knoten)</p>
              <p className="mt-1 text-lg font-bold">
                {archive.swuMining.ulm.avgPunctualPct ?? '–'} % pünktl.
              </p>
              <p className="text-[11px] text-[#75848c]">
                Ø +{archive.swuMining.ulm.avgDelaySec ?? 0} s · Bus +
                {archive.swuMining.ulm.busAvgDelaySec ?? 0} s
              </p>
            </div>

            <div
              className={`rounded-xl border p-3 ${
                dark ? 'border-indigo-500/30 bg-indigo-950/30' : 'border-indigo-100 bg-indigo-50/50'
              }`}
            >
              <p className="text-[11px] font-semibold text-indigo-700">
                Neu-Ulm (3 Knoten)
              </p>
              <p className="mt-1 text-lg font-bold">
                {archive.swuMining.neuUlm.avgPunctualPct ?? '–'} % pünktl.
              </p>
              <p className="text-[11px] text-[#75848c]">
                Ø +{archive.swuMining.neuUlm.avgDelaySec ?? 0} s · Bus +
                {archive.swuMining.neuUlm.busAvgDelaySec ?? 0} s
              </p>
            </div>
          </div>

          <div className="mt-3.5 space-y-2">
            <p className="text-xs font-semibold text-[#64737b]">
              Knoten-Ranking nach Verzögerung
            </p>
            {archive.swuMining.hubs.slice(0, 6).map((h) => (
              <div
                key={h.stopCode}
                className="flex items-center justify-between text-xs tabular-nums"
              >
                <span className="truncate">
                  <span
                    className={`font-mono text-[11px] font-bold ${
                      dark ? 'text-teal-300' : 'text-[#0f6258]'
                    }`}
                  >
                    {h.stopCode}
                  </span>{' '}
                  {h.stopName}
                </span>
                <span className="shrink-0 text-[11px] text-[#55646b]">
                  Ø <strong className={dark ? 'text-white' : 'text-[#142024]'}>+{h.avgDelaySec} s</strong>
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
            : 'border-[#e0e7ff] bg-[#f4f6ff] text-[#1e293b]'
        }`}
      >
        <p className="flex items-center gap-1.5 text-xs font-bold text-indigo-800">
          <AlertTriangle className="h-3.5 w-3.5" />
          Open-Data-Transparenz: Was offen ist — und was fehlt
        </p>
        <ul className="mt-2 space-y-1.5 text-xs leading-relaxed opacity-90">
          <li>
            <strong>Stark:</strong> Stadt Ulm (<code>parken-in-ulm.de</code> +{' '}
            <code>datenhub.ulm.de</code> CC-0) und SWU Ulm/Neu-Ulm (350 Haltestellen,
            15s-Echtzeit).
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
          <Database className="h-4 w-4 text-[#0f6258]" />
          <h3 className="text-sm font-bold">
            Alle {snapshot.feeds.length} Open-Data-Quellen
          </h3>
        </div>
        <div
          className={`mt-2.5 divide-y ${
            dark ? 'divide-slate-800' : 'divide-[#edf1f2]'
          }`}
        >
          {snapshot.feeds.map((feed) => (
            <div key={feed.id} className="flex items-start justify-between gap-2 py-2.5 text-xs">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  {feed.status === 'live' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#169c6b]" />
                  ) : feed.status === 'static' ? (
                    <Info className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                  ) : feed.status === 'degraded' ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                  )}
                  <span className="truncate font-semibold">{feed.label}</span>
                </div>
                <p className="mt-0.5 pl-5 text-[11px] text-[#75848c]">
                  {feed.note} · {feed.license}
                </p>
              </div>
              <span className="shrink-0 text-[11px] font-medium text-[#75848c] tabular-nums">
                {feed.status === 'static' ? 'statisch' : `${feed.latencyMs} ms`}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
