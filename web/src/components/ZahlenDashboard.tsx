'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Database, Download, Flame, ParkingCircle, TrainFront, Wind } from 'lucide-react';
import { DonutGauge, Sparkline, occupancyColor } from '@/components/KpiPrimitives';
import type { AnalyticsPayload } from '@/lib/types';

type TabId = 'overview' | 'parking' | 'transit' | 'env' | 'archive';
type RangeId = '24h' | '7d' | 'all';

interface ChartPoint {
  ts: string;
  value: number;
  secondary?: number | null;
}

function filterRange<T extends { ts: string }>(rows: T[], range: RangeId): T[] {
  if (range === 'all' || rows.length === 0) return rows;
  const lastMs = Date.parse(rows[rows.length - 1].ts);
  const cutoff = lastMs - (range === '24h' ? 24 : 168) * 3600_000;
  const filtered = rows.filter((r) => Date.parse(r.ts) >= cutoff);
  return filtered.length >= 2 ? filtered : rows.slice(-Math.min(rows.length, 24));
}

function fmtShortTs(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function InteractiveLineChart({
  title,
  unit,
  color,
  secondaryLabel,
  secondaryColor,
  points,
  yMinFixed,
  yMaxFixed,
}: {
  title: string;
  unit: string;
  color: string;
  secondaryLabel?: string;
  secondaryColor?: string;
  points: ChartPoint[];
  yMinFixed?: number;
  yMaxFixed?: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (points.length < 2) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</div>
        <div className="mt-6 text-center text-xs text-slate-400">
          Sammelt Zeitreihen-Punkte (alle 30 Min via UlmMining) …
        </div>
      </div>
    );
  }

  const w = 640;
  const h = 190;
  const padL = 36;
  const padR = 14;
  const padT = 14;
  const padB = 24;

  const vals = points.map((p) => p.value);
  const minVal = yMinFixed ?? Math.min(...vals);
  const maxVal = yMaxFixed ?? Math.max(...vals);
  const span = maxVal - minVal || 1;

  const xAt = (i: number) => padL + (i / (points.length - 1)) * (w - padL - padR);
  const yAt = (v: number) => padT + (1 - (v - minVal) / span) * (h - padT - padB);

  const lineCoords = points.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.value).toFixed(1)}`).join(' ');
  const areaCoords = `${xAt(0).toFixed(1)},${(h - padB).toFixed(1)} ${lineCoords} ${xAt(points.length - 1).toFixed(1)},${(h - padB).toFixed(1)}`;

  const active = hoverIdx !== null ? points[hoverIdx] : points[points.length - 1];
  const activeIdx = hoverIdx ?? points.length - 1;

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{title}</div>
          <div className="tabular mt-0.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {active.value}
              <span className="ml-1 text-sm font-medium text-slate-500">{unit}</span>
            </span>
            {secondaryLabel && active.secondary != null ? (
              <span className="text-xs font-semibold" style={{ color: secondaryColor ?? '#64748b' }}>
                {secondaryLabel}: {active.secondary}
              </span>
            ) : null}
          </div>
        </div>
        <div className="tabular text-[11px] font-medium text-slate-400">{fmtShortTs(active.ts)}</div>
      </div>

      <div className="mt-3 w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="h-44 w-full touch-none select-none"
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * w;
            const ratio = Math.max(0, Math.min(1, (relX - padL) / (w - padL - padR)));
            setHoverIdx(Math.round(ratio * (points.length - 1)));
          }}
        >
          {/* Horizontal grid lines */}
          {[0, 0.5, 1].map((t) => {
            const y = padT + t * (h - padT - padB);
            const labelVal = Math.round(maxVal - t * span);
            return (
              <g key={t}>
                <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#e2e8f0" strokeDasharray="3 4" />
                <text x={padL - 6} y={y + 3.5} textAnchor="end" fontSize="10" fill="#94a3b8" className="tabular">
                  {labelVal}
                </text>
              </g>
            );
          })}

          {/* Area + Line */}
          <polygon points={areaCoords} fill={color} fillOpacity={0.11} />
          <polyline
            points={lineCoords}
            fill="none"
            stroke={color}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Interactive crosshair + active point */}
          <line
            x1={xAt(activeIdx)}
            y1={padT}
            x2={xAt(activeIdx)}
            y2={h - padB}
            stroke={color}
            strokeOpacity={0.35}
            strokeWidth={1.5}
          />
          <circle cx={xAt(activeIdx)} cy={yAt(active.value)} r={4.5} fill={color} stroke="#ffffff" strokeWidth={2} />

          {/* Start / End timestamps */}
          <text x={padL} y={h - 6} fontSize="10" fill="#94a3b8">
            {fmtShortTs(points[0].ts)}
          </text>
          <text x={w - padR} y={h - 6} textAnchor="end" fontSize="10" fill="#94a3b8">
            {fmtShortTs(points[points.length - 1].ts)}
          </text>
        </svg>
      </div>
    </div>
  );
}

export function ZahlenDashboard({ data }: { data: AnalyticsPayload | null }) {
  const [tab, setTab] = useState<TabId>('overview');
  const [range, setRange] = useState<RangeId>('all');

  const garages = useMemo(() => {
    if (!data) return [];
    return Object.values(data.parking.garages).sort((a, b) => b.latestOccupancyPct - a.latestOccupancyPct);
  }, [data]);

  const parkingPts = useMemo<ChartPoint[]>(() => {
    if (!data) return [];
    return filterRange(data.parking.series, range).map((r) => ({
      ts: r.ts,
      value: r.occupancyPct,
      secondary: r.vacant,
    }));
  }, [data, range]);

  const transitPts = useMemo<ChartPoint[]>(() => {
    if (!data) return [];
    return filterRange(data.transit.series, range)
      .filter((r) => r.punctualPct !== null)
      .map((r) => ({
        ts: r.ts,
        value: Math.round(r.punctualPct ?? 0),
        secondary: r.avgDelaySec,
      }));
  }, [data, range]);

  const tempPts = useMemo<ChartPoint[]>(() => {
    if (!data) return [];
    return filterRange(data.environment.series, range)
      .filter((r) => r.tempC !== null)
      .map((r) => ({ ts: r.ts, value: r.tempC!, secondary: r.pm25 }));
  }, [data, range]);

  const pmPts = useMemo<ChartPoint[]>(() => {
    if (!data) return [];
    return filterRange(data.environment.series, range)
      .filter((r) => r.pm25 !== null)
      .map((r) => ({ ts: r.ts, value: r.pm25!, secondary: r.aqiEu }));
  }, [data, range]);

  const fuelPts = useMemo<ChartPoint[]>(() => {
    if (!data) return [];
    return filterRange(data.fuel.series, range)
      .filter((r) => r.e10 !== null)
      .map((r) => ({ ts: r.ts, value: r.e10!, secondary: r.diesel }));
  }, [data, range]);

  if (!data) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 text-center">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline">
          <ArrowLeft className="h-4 w-4" /> Zur Live-Karte
        </Link>
        <h1 className="mt-4 text-xl font-bold">UlmMining Archiv wird geladen …</h1>
      </main>
    );
  }

  const latestPark = data.parking.series[data.parking.series.length - 1];
  const latestEnv = data.environment.series[data.environment.series.length - 1];
  const kb = (data.archive.totalParquetBytes / 1024).toFixed(1);

  return (
    <main className="min-h-dvh bg-[#f6f8fa] pb-16 text-slate-900">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Live-Karte</span>
            </Link>
            <div>
              <h1 className="text-base font-bold tracking-tight sm:text-lg">Ulm & Neu-Ulm in Zahlen</h1>
              <div className="tabular text-[11px] text-slate-500">
                {data.archive.totalSnapshots} Snapshots · Stand {fmtShortTs(data.generatedAtIso)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-full bg-slate-100 p-1">
            {(['24h', '7d', 'all'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
                  range === r ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {r === '24h' ? '24h' : r === '7d' ? '7 Tage' : 'Alles'}
              </button>
            ))}
          </div>
        </div>

        {/* Category Tabs */}
        <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2 no-scrollbar">
          {(
            [
              { id: 'overview', label: 'Überblick', icon: Flame },
              { id: 'parking', label: 'Parkhäuser', icon: ParkingCircle },
              { id: 'transit', label: 'ÖPNV & Bahn', icon: TrainFront },
              { id: 'env', label: 'Klima & Energie', icon: Wind },
              { id: 'archive', label: 'Parquet-Archiv', icon: Database },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-6 px-4 pt-6">
        {/* Hero KPI Strip */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <HeroCard label="Parken Ulm" sub={latestPark ? `${latestPark.vacant.toLocaleString('de-DE')} frei` : '—'}>
            <DonutGauge
              value={latestPark?.occupancyPct ?? 0}
              size={64}
              stroke={6}
              color={occupancyColor(latestPark?.occupancyPct ?? null)}
              label={latestPark ? `${latestPark.occupancyPct}%` : '—'}
            />
          </HeroCard>

          <HeroCard label="SWU Ulm" sub={`Ø +${Math.round(data.transit.ulm.avgDelaySec ?? 0)} s`}>
            <DonutGauge
              value={data.transit.ulm.avgPunctualPct ?? 0}
              size={64}
              stroke={6}
              color="#059669"
              label={data.transit.ulm.avgPunctualPct !== null ? `${Math.round(data.transit.ulm.avgPunctualPct)}%` : '—'}
            />
          </HeroCard>

          <HeroCard label="SWU Neu-Ulm" sub={`Ø +${Math.round(data.transit.neuUlm.avgDelaySec ?? 0)} s`}>
            <DonutGauge
              value={data.transit.neuUlm.avgPunctualPct ?? 0}
              size={64}
              stroke={6}
              color="#0284c7"
              label={
                data.transit.neuUlm.avgPunctualPct !== null
                  ? `${Math.round(data.transit.neuUlm.avgPunctualPct)}%`
                  : '—'
              }
            />
          </HeroCard>

          <HeroCard label="Archiv-Größe" sub={`${data.archive.files.length} Parquet-Dateien`}>
            <div className="tabular text-2xl font-bold text-slate-900">
              {kb} <span className="text-xs font-medium text-slate-500">KB</span>
            </div>
          </HeroCard>
        </section>

        {/* Overview & Specific Tabs */}
        {(tab === 'overview' || tab === 'parking') ? (
          <section className="space-y-4">
            <InteractiveLineChart
              title="Parkhaus-Auslastung Ulm im Zeitverlauf"
              unit="%"
              color="#0284c7"
              secondaryLabel="Freie Plätze"
              points={parkingPts}
              yMinFixed={0}
              yMaxFixed={100}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {garages.map((g) => {
                const col = occupancyColor(g.latestOccupancyPct);
                return (
                  <div
                    key={g.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-slate-900">{g.name}</div>
                      <div className="tabular mt-1 flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-800">{g.latestVacant} frei</span>
                        <span>/ {g.total}</span>
                        {g.deltaVacantPerHour !== null ? (
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                              g.deltaVacantPerHour >= 0
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {g.deltaVacantPerHour > 0 ? '+' : ''}
                            {g.deltaVacantPerHour}/h
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-2">
                        <Sparkline values={g.sparklinePct} width={140} height={24} color={col} />
                      </div>
                    </div>
                    <DonutGauge
                      value={g.latestOccupancyPct}
                      size={58}
                      stroke={6}
                      color={col}
                      label={`${g.latestOccupancyPct}%`}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {(tab === 'overview' || tab === 'transit') ? (
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <InteractiveLineChart
              title="ÖPNV-Pünktlichkeit (SWU Gesamt)"
              unit="%"
              color="#059669"
              secondaryLabel="Ø Verspätung (s)"
              points={transitPts}
              yMinFixed={0}
              yMaxFixed={100}
            />

            <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Knotenpunkte · Verspätung
                </span>
                <span className="text-[11px] text-slate-400">Ulm vs. Neu-Ulm</span>
              </div>
              <div className="space-y-2.5">
                {data.transit.hubs.map((h) => {
                  const pct = Math.min(100, Math.round(((h.avgDelaySec ?? 0) / 180) * 100));
                  return (
                    <div key={h.stopCode} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-800">{h.stopName}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-500">
                            {h.city}
                          </span>
                        </div>
                        <span className="tabular font-bold text-slate-700">
                          +{Math.round(h.avgDelaySec ?? 0)} s · {Math.round(h.avgPunctualPct ?? 0)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(5, pct)}%`,
                            backgroundColor: (h.avgDelaySec ?? 0) > 100 ? '#e11d48' : '#0f766e',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        ) : null}

        {(tab === 'overview' || tab === 'env') ? (
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <InteractiveLineChart
              title="Temperatur Ulm (DWD)"
              unit="°C"
              color="#ea580c"
              secondaryLabel="PM2.5"
              points={tempPts}
            />
            <InteractiveLineChart
              title="Feinstaub PM2.5 (Sensor.Community)"
              unit="µg/m³"
              color="#4f46e5"
              secondaryLabel="AQI EU"
              points={pmPts}
              yMinFixed={0}
            />
            {fuelPts.length >= 2 ? (
              <InteractiveLineChart
                title="Spritpreis E10 Median (Ulm & Neu-Ulm)"
                unit="€"
                color="#d97706"
                secondaryLabel="Diesel"
                points={fuelPts}
              />
            ) : null}
            {latestEnv ? (
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200/80 bg-white p-5">
                <MiniStat label="Börsenstrom" value={latestEnv.spotPriceEurMwh != null ? `${(latestEnv.spotPriceEurMwh / 10).toFixed(1)} ct` : '—'} sub="pro kWh" />
                <MiniStat label="Ökostrom" value={latestEnv.renewablePct != null ? `${latestEnv.renewablePct}%` : '—'} sub="DE-Anteil" />
                <MiniStat label="Gamma ODL" value={latestEnv.odlMeanUsv != null ? `${latestEnv.odlMeanUsv.toFixed(3)}` : '—'} sub="µSv/h BfS" />
                <MiniStat label="Weinhof Pax" value={latestEnv.paxWifi != null ? `${latestEnv.paxWifi}` : '—'} sub="WiFi-Signale" />
              </div>
            ) : null}
          </section>
        ) : null}

        {tab === 'archive' ? (
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Offenes Zstd-Parquet Langzeitarchiv</h2>
                <div className="text-xs text-slate-500">
                  Jede Datei direkt mit DuckDB, Polars oder Python analysierbar (0 € / Open Data)
                </div>
              </div>
              <div className="tabular rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
                Gesamt: {kb} KB
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {data.archive.files.map((f) => (
                <div key={f.path} className="flex items-center justify-between py-2.5 text-xs">
                  <span className="font-mono font-medium text-slate-700">{f.path}</span>
                  <div className="flex items-center gap-3">
                    <span className="tabular text-slate-500">{(f.bytes / 1024).toFixed(1)} KB</span>
                    <a
                      href={`https://raw.githubusercontent.com/dennisl-de/ulm-digital-twin/main/data/${f.path}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 font-semibold text-teal-700 hover:bg-teal-100"
                    >
                      <Download className="h-3 w-3" />
                      Parquet
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}

function HeroCard({
  label,
  sub,
  children,
}: {
  label: string;
  sub: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
      <div className="min-w-0">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
        <div className="tabular mt-1 truncate text-xs font-medium text-slate-600">{sub}</div>
      </div>
      {children}
    </div>
  );
}

function MiniStat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
      <div className="tabular mt-1 text-xl font-bold text-slate-900">{value}</div>
      <div className="text-[11px] text-slate-500">{sub}</div>
    </div>
  );
}
