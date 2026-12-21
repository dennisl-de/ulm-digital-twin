'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Clock, Flame, Fuel, ParkingCircle, TrainFront, Wind } from 'lucide-react';
import { BrandEmblem } from '@/components/BrandEmblem';
import { DonutGauge, Sparkline, occupancyColor } from '@/components/KpiPrimitives';
import type { AnalyticsPayload, FuelKind } from '@/lib/types';

type TabId = 'overview' | 'parking' | 'transit' | 'fuel' | 'env';
type RangeId = '24h' | '7d' | 'all';

interface ChartPoint {
  ts: string;
  value: number;
  secondary?: string | null;
}

const FUEL_META: Record<FuelKind, { label: string; color: string }> = {
  e10: { label: 'Super E10', color: '#ea580c' },
  e5: { label: 'Super E5', color: '#d97706' },
  diesel: { label: 'Diesel', color: '#0284c7' },
};

function fmtDe(val: number, decimals = 0): string {
  return val.toLocaleString('de-DE', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function FuelSup({ val }: { val: number | null | undefined }) {
  if (val == null) return <span>—</span>;
  const s = val.toFixed(3).replace('.', ',');
  return (
    <span className="tabular">
      {s.slice(0, 4)}
      <sup className="ml-[1px] text-[0.65em] font-bold">{s.slice(4)}</sup> €
    </span>
  );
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
  return d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function InteractiveLineChart({
  title,
  unit,
  color,
  secondaryLabel,
  points,
  decimals = 0,
  yMinFixed,
  yMaxFixed,
  wide = false,
}: {
  title: string;
  unit: string;
  color: string;
  secondaryLabel?: string;
  points: ChartPoint[];
  decimals?: number;
  yMinFixed?: number;
  yMaxFixed?: number;
  wide?: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (points.length < 2) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</div>
        <div className="mt-5 text-center text-xs text-slate-400">
          Zeitreihe wird alle 30 Minuten automatisch aufgezeichnet …
        </div>
      </div>
    );
  }

  const w = wide ? 960 : 540;
  const h = 200;
  const padL = 44;
  const padR = 16;
  const padT = 14;
  const padB = 26;

  const vals = points.map((p) => p.value);
  const minVal = yMinFixed ?? Math.min(...vals);
  const maxVal = yMaxFixed ?? Math.max(...vals);
  const span = maxVal - minVal || 1;

  const xAt = (i: number) => padL + (i / (points.length - 1)) * (w - padL - padR);
  const yAt = (v: number) => padT + (1 - (v - minVal) / span) * (h - padT - padB);
  const lineCoords = points.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.value).toFixed(1)}`).join(' ');
  const areaCoords = `${xAt(0).toFixed(1)},${(h - padB).toFixed(1)} ${lineCoords} ${xAt(points.length - 1).toFixed(1)},${(h - padB).toFixed(1)}`;

  const activeIdx = hoverIdx ?? points.length - 1;
  const active = points[activeIdx];

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{title}</div>
          <div className="tabular mt-0.5 flex items-baseline gap-2.5">
            <span className="text-2xl font-bold text-slate-900">
              {fmtDe(active.value, decimals)}
              <span className="ml-1 text-sm font-medium text-slate-500">{unit}</span>
            </span>
            {secondaryLabel && active.secondary ? (
              <span className="text-xs font-semibold text-slate-500">
                {secondaryLabel}: {active.secondary}
              </span>
            ) : null}
          </div>
        </div>
        <div className="tabular text-[11px] font-medium text-slate-400">{fmtShortTs(active.ts)}</div>
      </div>

      <div className="mt-3 w-full">
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="h-auto max-h-56 w-full touch-none select-none"
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * w;
            const ratio = Math.max(0, Math.min(1, (relX - padL) / (w - padL - padR)));
            setHoverIdx(Math.round(ratio * (points.length - 1)));
          }}
        >
          {[0, 0.5, 1].map((t) => {
            const y = padT + t * (h - padT - padB);
            const labelVal = maxVal - t * span;
            return (
              <g key={t}>
                <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#e2e8f0" strokeDasharray="3 4" />
                <text x={padL - 8} y={y + 3.5} textAnchor="end" fontSize="10.5" fill="#94a3b8" className="tabular">
                  {fmtDe(labelVal, decimals)}
                </text>
              </g>
            );
          })}
          <polygon points={areaCoords} fill={color} fillOpacity={0.11} />
          <polyline points={lineCoords} fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
          <line x1={xAt(activeIdx)} y1={padT} x2={xAt(activeIdx)} y2={h - padB} stroke={color} strokeOpacity={0.35} strokeWidth={1.5} />
          <circle cx={xAt(activeIdx)} cy={yAt(active.value)} r={4.5} fill={color} stroke="#ffffff" strokeWidth={2} />
          <text x={padL} y={h - 6} fontSize="10.5" fill="#94a3b8">{fmtShortTs(points[0].ts)}</text>
          <text x={w - padR} y={h - 6} textAnchor="end" fontSize="10.5" fill="#94a3b8">{fmtShortTs(points[points.length - 1].ts)}</text>
        </svg>
      </div>
    </div>
  );
}

export function ZahlenDashboard({ data, initialTab = 'overview' }: { data: AnalyticsPayload | null; initialTab?: TabId }) {
  const [tab, setTab] = useState<TabId>(initialTab);
  const [range, setRange] = useState<RangeId>('all');
  const [fuelKind, setFuelKind] = useState<FuelKind>('e10');
  const [hoverHour, setHoverHour] = useState<number | null>(null);

  const garages = useMemo(
    () => (data ? Object.values(data.parking.garages).sort((a, b) => b.latestOccupancyPct - a.latestOccupancyPct) : []),
    [data]
  );

  const parkingPts = useMemo<ChartPoint[]>(
    () =>
      data
        ? filterRange(data.parking.series, range).map((r) => ({
            ts: r.ts,
            value: r.occupancyPct,
            secondary: r.vacant.toLocaleString('de-DE'),
          }))
        : [],
    [data, range]
  );

  const transitPts = useMemo<ChartPoint[]>(
    () =>
      data
        ? filterRange(data.transit.series, range)
            .filter((r) => r.punctualPct !== null)
            .map((r) => ({
              ts: r.ts,
              value: Math.round(r.punctualPct ?? 0),
              secondary: r.avgDelaySec != null ? `+${Math.round(r.avgDelaySec)} s` : null,
            }))
        : [],
    [data, range]
  );

  const tempPts = useMemo<ChartPoint[]>(
    () =>
      data
        ? filterRange(data.environment.series, range)
            .filter((r) => r.tempC !== null)
            .map((r) => ({ ts: r.ts, value: r.tempC! }))
        : [],
    [data, range]
  );

  const pmPts = useMemo<ChartPoint[]>(
    () =>
      data
        ? filterRange(data.environment.series, range)
            .filter((r) => r.pm25 !== null)
            .map((r) => ({ ts: r.ts, value: r.pm25!, secondary: r.aqiEu != null ? `${r.aqiEu}` : null }))
        : [],
    [data, range]
  );

  const fuelPts = useMemo<ChartPoint[]>(
    () =>
      data
        ? filterRange(data.fuel.series, range)
            .map((r) => {
              const v = fuelKind === 'diesel' ? r.diesel : fuelKind === 'e5' ? (r.e5 ?? null) : r.e10;
              return v !== null ? { ts: r.ts, value: v } : null;
            })
            .filter((x): x is ChartPoint => x !== null)
        : [],
    [data, range, fuelKind]
  );

  if (!data) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 text-center">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline">
          <ArrowLeft className="h-4 w-4" /> Zur Live-Karte
        </Link>
        <h1 className="mt-4 text-xl font-bold">Ulm Analytics wird geladen …</h1>
      </main>
    );
  }

  const latestPark = data.parking.series[data.parking.series.length - 1];
  const latestEnv = data.environment.series[data.environment.series.length - 1];
  const totalDatapoints = Object.values(data.archive.rowCounts).reduce((a, b) => a + b, 0);
  const fuelLatest = data.fuel.latest ?? null;
  const activeAdvice = data.fuel.advice?.[fuelKind] ?? null;
  const nowBerlinHour = Number(
    new Date().toLocaleTimeString('de-DE', { hour: '2-digit', hour12: false, timeZone: 'Europe/Berlin' })
  );

  return (
    <main className="min-h-dvh bg-[#f6f8fa] pb-16 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Live-Karte</span>
            </Link>
            <div>
              <h1 className="text-base font-bold tracking-tight sm:text-lg">Ulm & Neu-Ulm in Zahlen</h1>
              <div className="tabular text-[11px] text-slate-500">
                {data.archive.totalSnapshots} Messzyklen · Archiv-Stand {fmtShortTs(data.generatedAtIso)}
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

        <div className="no-scrollbar mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2">
          {(
            [
              { id: 'overview', label: 'Überblick', icon: Flame },
              { id: 'fuel', label: 'Tank-Timing', icon: Fuel },
              { id: 'parking', label: 'Parkhäuser', icon: ParkingCircle },
              { id: 'transit', label: 'ÖPNV & Bahn', icon: TrainFront },
              { id: 'env', label: 'Klima & Energie', icon: Wind },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  tab === t.id ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-100'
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
            <DonutGauge value={latestPark?.occupancyPct ?? 0} size={62} stroke={6} color={occupancyColor(latestPark?.occupancyPct ?? null)} label={latestPark ? `${latestPark.occupancyPct}%` : '—'} />
          </HeroCard>

          <HeroCard
            label="Günstigstes E10"
            sub={fuelLatest ? `${fuelLatest.openCount} offene Tankstellen` : 'Aktiv'}
          >
            <div className="text-xl font-black text-emerald-700">
              <FuelSup val={fuelLatest?.cheapestE10} />
            </div>
          </HeroCard>

          <HeroCard label="SWU Ulm / NU" sub={`Ø +${Math.round(data.transit.ulm.avgDelaySec ?? 0)} s / +${Math.round(data.transit.neuUlm.avgDelaySec ?? 0)} s`}>
            <DonutGauge value={data.transit.ulm.avgPunctualPct ?? 0} size={62} stroke={6} color="#059669" label={data.transit.ulm.avgPunctualPct !== null ? `${Math.round(data.transit.ulm.avgPunctualPct)}%` : '—'} />
          </HeroCard>

          <HeroCard label="Daten-Historie" sub={data.archive.firstSnapshotIso ? `seit ${data.archive.firstSnapshotIso.slice(0, 10)}` : 'aktiv'}>
            <div className="tabular text-2xl font-bold text-slate-900">{totalDatapoints.toLocaleString('de-DE')}</div>
          </HeroCard>
        </section>

        {/* TANK-TIMING & PRICE FORECAST STUDIO */}
        {(tab === 'fuel' || tab === 'overview') ? (
          <section className="space-y-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Tank-Vorhersage · Ulm & Neu-Ulm
                    </span>
                    {activeAdvice ? (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        {activeAdvice.modelMode === 'ulm_weekly'
                          ? `Ulmer Messmodell (${activeAdvice.collectedDays} Tage)`
                          : activeAdvice.modelMode === 'ulm_hourly'
                            ? `Ulmer Stundenprofil (${activeAdvice.collectedDays} Tage)`
                            : `MTS-K Richtwert · sammelt Ulm-Daten (${activeAdvice.collectedHours}/12 h)`}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                    {activeAdvice ? (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold ${
                          activeAdvice.action === 'now'
                            ? 'bg-emerald-100 text-emerald-800'
                            : activeAdvice.action === 'soon'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {activeAdvice.action === 'now' ? 'Jetzt tanken' : activeAdvice.action === 'soon' ? 'Okay' : 'Lieber warten'}
                      </span>
                    ) : null}
                    <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                      {activeAdvice ? activeAdvice.headline : 'Tankstellenpreise werden laufend erfasst …'}
                    </h2>
                  </div>
                </div>

                <div className="flex items-center gap-1 rounded-full bg-slate-100 p-1">
                  {(['e10', 'e5', 'diesel'] as const).map((fk) => (
                    <button
                      key={fk}
                      type="button"
                      onClick={() => setFuelKind(fk)}
                      className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
                        fuelKind === fk ? 'bg-orange-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {FUEL_META[fk].label}
                    </button>
                  ))}
                </div>
              </div>

              {activeAdvice ? (
                <>
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl bg-emerald-50/80 p-3">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">Günstigste jetzt</div>
                      <div className="mt-0.5 text-xl font-black text-emerald-900"><FuelSup val={activeAdvice.currentCheapest} /></div>
                      <div className="text-[11px] text-emerald-700">Ulm / Neu-Ulm offen</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-3">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Aktueller Schnitt</div>
                      <div className="mt-0.5 text-xl font-black text-slate-900"><FuelSup val={activeAdvice.currentMedian} /></div>
                      <div className="text-[11px] text-slate-500">
                        Spread: {fuelKind === 'diesel' ? (fuelLatest?.spreadDieselCt ?? 0) : (fuelLatest?.spreadE10Ct ?? 0)} ct/L
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-3">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Beste Uhrzeit</div>
                      <div className="tabular mt-0.5 text-xl font-black text-slate-900">ca. {String(activeAdvice.bestHour).padStart(2, '0')}:00</div>
                      <div className="text-[11px] text-slate-500">Ø <FuelSup val={activeAdvice.expectedBestPrice} /></div>
                    </div>
                    <div className="rounded-xl bg-amber-50/80 p-3">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-800">Sparpotenzial (50 L)</div>
                      <div className="tabular mt-0.5 text-xl font-black text-amber-900">
                        {activeAdvice.potentialSavingsCt > 0 ? `~${fmtDe(activeAdvice.savingsPer50L, 2)} €` : 'Optimal'}
                      </div>
                      <div className="text-[11px] text-amber-800">
                        {activeAdvice.potentialSavingsCt > 0 ? `${activeAdvice.potentialSavingsCt} ct/L gegenüber jetzt` : 'Nahe Tagestief'}
                      </div>
                    </div>
                  </div>

                  {/* 24h Intraday Bar Curve */}
                  <div className="mt-5">
                    <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-semibold uppercase tracking-wider">Tagesverlauf 00–23 Uhr ({FUEL_META[fuelKind].label})</span>
                      <span className="tabular font-semibold text-slate-700">
                        {hoverHour !== null
                          ? `${String(hoverHour).padStart(2, '0')}:00 Uhr · ${activeAdvice.curve24h[hoverHour]?.price.toFixed(3).replace('.', ',')} €`
                          : `Teuerste Stunde ~${String(activeAdvice.worstHour).padStart(2, '0')}:00 · Günstigste ~${String(activeAdvice.bestHour).padStart(2, '0')}:00`}
                      </span>
                    </div>
                    {(() => {
                      const prices = activeAdvice.curve24h.map((c) => c.price);
                      const minP = Math.min(...prices);
                      const maxP = Math.max(...prices);
                      const span = maxP - minP || 0.01;
                      return (
                        <div className="grid grid-cols-12 gap-1 sm:grid-cols-24">
                          {activeAdvice.curve24h.map((slot) => {
                            const norm = (slot.price - minP) / span;
                            const hPct = Math.round(22 + norm * 78);
                            const isBest = slot.hour === activeAdvice.bestHour;
                            const isNow = slot.hour === nowBerlinHour;
                            const barColor = isBest
                              ? 'bg-emerald-500'
                              : norm >= 0.72
                                ? 'bg-rose-400'
                                : norm >= 0.4
                                  ? 'bg-amber-400'
                                  : 'bg-emerald-300';
                            return (
                              <div
                                key={slot.hour}
                                onMouseEnter={() => setHoverHour(slot.hour)}
                                onMouseLeave={() => setHoverHour(null)}
                                className="flex flex-col items-center gap-1"
                              >
                                <div className="flex h-20 w-full items-end justify-center rounded-md bg-slate-100/80 p-0.5">
                                  <div
                                    className={`w-full rounded-sm transition-all ${barColor} ${isNow ? 'ring-2 ring-slate-900' : ''}`}
                                    style={{ height: `${hPct}%` }}
                                  />
                                </div>
                                <span className={`tabular text-[9px] font-semibold ${isNow ? 'text-slate-900 font-black' : isBest ? 'text-emerald-700 font-bold' : 'text-slate-400'}`}>
                                  {slot.hour % 2 === 0 || isNow || isBest ? `${slot.hour}` : ''}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                </>
              ) : null}
            </div>

            {tab === 'fuel' ? (
              <>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {/* Top 6 Cheapest Open Stations */}
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Aktuell günstigste offene Tankstellen
                      </span>
                      <span className="text-[11px] text-slate-400">Ulm & Neu-Ulm</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {(data.fuel.cheapestOpen ?? []).map((st) => {
                        const p = fuelKind === 'diesel' ? st.diesel : fuelKind === 'e5' ? st.e5 : st.e10;
                        return (
                          <div key={st.id} className="flex items-center justify-between gap-3 py-2.5">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <BrandEmblem name={st.brand || st.name} size={34} fallbackKind="fuel" />
                              <div className="min-w-0">
                                <div className="truncate text-xs font-bold text-slate-900">{st.brand || st.name}</div>
                                <div className="truncate text-[11px] text-slate-500">{st.street}, {st.place}</div>
                              </div>
                            </div>
                            <div className="text-right text-sm font-black text-emerald-700">
                              <FuelSup val={p} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Brand Price Comparison */}
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Marken-Durchschnitt ({FUEL_META[fuelKind].label})
                      </span>
                      <span className="text-[11px] text-slate-400">Offene Stationen</span>
                    </div>
                    <div className="space-y-2.5">
                      {(() => {
                        const rows = [...(data.fuel.byBrand ?? [])]
                          .map((b) => ({ ...b, val: fuelKind === 'diesel' ? b.avgDiesel : fuelKind === 'e5' ? b.avgE5 : b.avgE10 }))
                          .filter((b): b is typeof b & { val: number } => b.val !== null)
                          .sort((a, b) => a.val - b.val);
                        const minB = rows[0]?.val ?? 1;
                        const maxB = rows[rows.length - 1]?.val ?? minB + 0.05;
                        const spanB = maxB - minB || 0.01;
                        return rows.map((b, idx) => {
                          const pct = Math.round(35 + ((b.val - minB) / spanB) * 65);
                          return (
                            <div key={b.brand} className="space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-slate-800">{b.brand} <span className="font-normal text-slate-400">({b.count})</span></span>
                                <span className="font-bold text-slate-900"><FuelSup val={b.val} /></span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: idx === 0 ? '#059669' : '#ea580c' }} />
                              </div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  </div>
                </div>

                <InteractiveLineChart
                  title={`Spritpreis-Verlauf ${FUEL_META[fuelKind].label} Median (Ulm & Neu-Ulm)`}
                  unit="€"
                  color={FUEL_META[fuelKind].color}
                  points={fuelPts}
                  decimals={3}
                  wide
                />
              </>
            ) : null}
          </section>
        ) : null}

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
              wide
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {garages.map((g) => {
                const col = occupancyColor(g.latestOccupancyPct);
                return (
                  <div key={g.id} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-slate-900">{g.name}</div>
                      <div className="tabular mt-1 flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-800">{g.latestVacant.toLocaleString('de-DE')} frei</span>
                        <span>/ {g.total.toLocaleString('de-DE')}</span>
                        {g.deltaVacantPerHour !== null ? (
                          <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${g.deltaVacantPerHour >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                            {g.deltaVacantPerHour > 0 ? '+' : ''}{g.deltaVacantPerHour}/h
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-2">
                        <Sparkline values={g.sparklinePct} width={140} height={24} color={col} />
                      </div>
                    </div>
                    <DonutGauge value={g.latestOccupancyPct} size={58} stroke={6} color={col} label={`${g.latestOccupancyPct}%`} />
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
              secondaryLabel="Ø Verspätung"
              points={transitPts}
              yMinFixed={0}
              yMaxFixed={100}
            />

            <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Knotenpunkte · Verspätung</span>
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
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-500">{h.city}</span>
                        </div>
                        <span className="tabular font-bold text-slate-700">+{Math.round(h.avgDelaySec ?? 0)} s · {Math.round(h.avgPunctualPct ?? 0)}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full" style={{ width: `${Math.max(5, pct)}%`, backgroundColor: (h.avgDelaySec ?? 0) > 100 ? '#e11d48' : '#0f766e' }} />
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
            <InteractiveLineChart title="Temperatur Ulm (DWD)" unit="°C" color="#ea580c" points={tempPts} decimals={1} />
            <InteractiveLineChart title="Feinstaub PM2.5 (Sensor.Community)" unit="µg/m³" color="#4f46e5" secondaryLabel="AQI EU" points={pmPts} decimals={1} yMinFixed={0} />
            {latestEnv ? (
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 lg:col-span-2 lg:grid-cols-4">
                <MiniStat label="Börsenstrom" value={latestEnv.spotPriceEurMwh != null ? `${fmtDe(latestEnv.spotPriceEurMwh / 10, 1)} ct` : '—'} sub="pro kWh" />
                <MiniStat label="Ökostrom" value={latestEnv.renewablePct != null ? `${fmtDe(latestEnv.renewablePct, 1)}%` : '—'} sub="DE-Anteil" />
                <MiniStat label="Gamma ODL" value={latestEnv.odlMeanUsv != null ? fmtDe(latestEnv.odlMeanUsv, 3) : '—'} sub="µSv/h BfS" />
                <MiniStat label="Weinhof Pax" value={latestEnv.paxWifi != null ? latestEnv.paxWifi.toLocaleString('de-DE') : '—'} sub="WiFi-Signale" />
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </main>
  );
}

function HeroCard({ label, sub, children }: { label: string; sub: string; children: React.ReactNode }) {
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
