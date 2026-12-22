'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Clock, Flame, Fuel, Moon, ParkingCircle, Sun, TrainFront, Wind } from 'lucide-react';
import { BrandEmblem } from '@/components/BrandEmblem';
import { DonutGauge, FuelSup, Sparkline, fmtDe, occupancyColor, usePersistedDark } from '@/components/KpiPrimitives';
import type { AnalyticsPayload, FuelKind } from '@/lib/types';

type TabId = 'overview' | 'parking' | 'transit' | 'fuel' | 'env';
type RangeId = '24h' | '7d' | 'all';
interface ChartPoint { ts: string; value: number; secondary?: string | null; }

const FUEL_META: Record<FuelKind, { label: string; color: string }> = {
  e10: { label: 'Super E10', color: '#ea580c' },
  e5: { label: 'Super E5', color: '#d97706' },
  diesel: { label: 'Diesel', color: '#0284c7' },
};
const KEEP_UPPER = new Set(['HEM', 'RAN', 'OMV', 'JET', 'AVIA', 'ARAL', 'BP', 'ESSO', 'AGIP', 'BFT', 'ED', 'ENI', 'OIL', 'Q1', 'SVG', 'TSG', 'PIN', 'SWU', 'TOTAL']);
const GAP_MS = 24 * 3600_000;

const fmtDateDe = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
const fmtShortTs = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

function formatBrandName(raw: string): string {
  return raw
    .trim()
    .split(/(\s+|-)/)
    .map((part) => {
      if (!part || /^\s+$/.test(part) || part === '-') return part;
      const upper = part.toUpperCase();
      if (KEEP_UPPER.has(upper)) return upper;
      if (part.length <= 4 && part === upper) return upper;
      if (part === upper) return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
      return part;
    })
    .join('');
}

function filterRange<T extends { ts: string }>(rows: T[], range: RangeId): T[] {
  if (range === 'all' || !rows.length) return rows;
  const cutoff = Date.parse(rows[rows.length - 1].ts) - (range === '24h' ? 24 : 168) * 3600_000;
  const out = rows.filter((r) => Date.parse(r.ts) >= cutoff);
  return out.length >= 2 ? out : rows.slice(-Math.min(rows.length, 24));
}

function LineChart({ title, unit, color, secondaryLabel, points, decimals = 0, yMin, yMax, wide }: {
  title: string; unit: string; color: string; secondaryLabel?: string; points: ChartPoint[];
  decimals?: number; yMin?: number; yMax?: number; wide?: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (points.length < 2) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-white/10 dark:bg-[#111926]">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{title}</div>
        <div className="mt-5 text-center text-xs text-slate-400">Zeitreihe wird alle 30 Minuten aufgezeichnet …</div>
      </div>
    );
  }
  const w = wide ? 960 : 540, h = 200, padL = 46, padR = 16, padT = 14, padB = 26;
  const vals = points.map((p) => p.value);
  const lo = yMin ?? Math.min(...vals), hi = yMax ?? Math.max(...vals), span = hi - lo || 1;
  const rawTimes = points.map((p) => Date.parse(p.ts));
  const allValidTime = rawTimes.every((t) => Number.isFinite(t));
  const tMin = allValidTime ? Math.min(...rawTimes) : 0;
  const tMax = allValidTime ? Math.max(...rawTimes) : points.length - 1;
  const tSpan = tMax - tMin || 1;
  const xAt = (i: number) => padL + (allValidTime ? (rawTimes[i] - tMin) / tSpan : i / (points.length - 1)) * (w - padL - padR);
  const yAt = (v: number) => padT + (1 - (v - lo) / span) * (h - padT - padB);

  const segments: number[][] = [];
  for (let i = 0; i < points.length; i++) {
    const prev = segments[segments.length - 1];
    if (!prev || (allValidTime && rawTimes[i] - rawTimes[i - 1] > GAP_MS)) segments.push([i]);
    else prev.push(i);
  }
  const multiSegments = segments.filter((seg) => seg.length >= 2);
  const isolatedPts = segments.filter((seg) => seg.length === 1).map((seg) => seg[0]);
  const linePath = multiSegments
    .map((seg) => seg.map((i, k) => `${k === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(points[i].value).toFixed(1)}`).join(' '))
    .join(' ');
  const idx = hoverIdx !== null && hoverIdx < points.length ? hoverIdx : points.length - 1;
  const active = points[idx];

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5 dark:border-white/10 dark:bg-[#111926]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{title}</div>
          <div className="tabular mt-0.5 flex items-baseline gap-2.5">
            <span className="text-2xl font-bold">{fmtDe(active.value, decimals)}<span className="ml-1 text-sm font-medium opacity-60">{unit}</span></span>
            {secondaryLabel && active.secondary ? <span className="text-xs font-semibold opacity-65">{secondaryLabel}: {active.secondary}</span> : null}
          </div>
        </div>
        <div className="tabular text-[11px] font-medium opacity-55">{fmtShortTs(active.ts)}</div>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="mt-3 h-auto max-h-56 w-full touch-none select-none"
        onPointerLeave={() => setHoverIdx(null)}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const svgX = ((e.clientX - rect.left) / rect.width) * w;
          let best = 0;
          let bestDist = Infinity;
          for (let i = 0; i < points.length; i++) {
            const d = Math.abs(xAt(i) - svgX);
            if (d < bestDist) { bestDist = d; best = i; }
          }
          setHoverIdx(best);
        }}>
        {[0, 0.5, 1].map((t) => {
          const y = padT + t * (h - padT - padB);
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="currentColor" strokeOpacity={0.1} strokeDasharray="3 4" />
              <text x={padL - 8} y={y + 3.5} textAnchor="end" fontSize="10.5" fill="currentColor" opacity={0.5} className="tabular">{fmtDe(hi - t * span, decimals)}</text>
            </g>
          );
        })}
        {multiSegments.map((seg) => {
          const firstX = xAt(seg[0]).toFixed(1);
          const lastX = xAt(seg[seg.length - 1]).toFixed(1);
          const ptsStr = seg.map((i) => `${xAt(i).toFixed(1)},${yAt(points[i].value).toFixed(1)}`).join(' ');
          return <polygon key={seg[0]} points={`${firstX},${h - padB} ${ptsStr} ${lastX},${h - padB}`} fill={color} fillOpacity={0.13} />;
        })}
        {linePath ? (
          <path d={linePath} fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
        ) : null}
        {isolatedPts.map((i) => (
          <circle key={`dot-${i}`} cx={xAt(i)} cy={yAt(points[i].value)} r={3.2} fill={color} fillOpacity={0.85} />
        ))}
        <line x1={xAt(idx)} y1={padT} x2={xAt(idx)} y2={h - padB} stroke={color} strokeOpacity={0.35} strokeWidth={1.5} />
        <circle cx={xAt(idx)} cy={yAt(active.value)} r={4.5} fill={color} stroke="#fff" strokeWidth={2} />
        <text x={padL} y={h - 6} fontSize="10.5" fill="currentColor" opacity={0.5}>{fmtShortTs(points[0].ts)}</text>
        <text x={w - padR} y={h - 6} textAnchor="end" fontSize="10.5" fill="currentColor" opacity={0.5}>{fmtShortTs(points[points.length - 1].ts)}</text>
      </svg>
    </div>
  );
}

export function ZahlenDashboard({ data, initialTab = 'overview' }: { data: AnalyticsPayload | null; initialTab?: TabId }) {
  const { dark, toggleDark } = usePersistedDark();
  const [tab, setTab] = useState<TabId>(initialTab);
  const [range, setRange] = useState<RangeId>('all');
  const [fuelKind, setFuelKind] = useState<FuelKind>('e10');
  const [hoverHour, setHoverHour] = useState<number | null>(null);
  const [nowHour, setNowHour] = useState<number | null>(null);
  const [isArchiveStand, setIsArchiveStand] = useState(false);

  const generatedAtIso = data?.generatedAtIso ?? '';
  useEffect(() => {
    const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Europe/Berlin' }).format(new Date())) % 24;
    setNowHour(h);
    const ms = Date.parse(generatedAtIso);
    setIsArchiveStand(Number.isFinite(ms) && Date.now() - ms > 45 * 60_000);
  }, [generatedAtIso]);

  const garages = useMemo(() => (data ? Object.values(data.parking.garages).sort((a, b) => b.latestOccupancyPct - a.latestOccupancyPct) : []), [data]);
  const parkingPts = useMemo(() => (data ? filterRange(data.parking.series, range).map((r) => ({ ts: r.ts, value: r.occupancyPct, secondary: r.vacant.toLocaleString('de-DE') })) : []), [data, range]);
  const transitPts = useMemo(() => (data ? filterRange(data.transit.series, range).filter((r) => r.punctualPct !== null).map((r) => ({ ts: r.ts, value: Math.round(r.punctualPct ?? 0), secondary: r.avgDelaySec != null ? `+${Math.round(r.avgDelaySec)} s` : null })) : []), [data, range]);
  const tempPts = useMemo(() => (data ? filterRange(data.environment.series, range).filter((r) => r.tempC !== null).map((r) => ({ ts: r.ts, value: r.tempC! })) : []), [data, range]);
  const pmPts = useMemo(() => (data ? filterRange(data.environment.series, range).filter((r) => r.pm25 !== null).map((r) => ({ ts: r.ts, value: r.pm25!, secondary: r.aqiEu != null ? `${r.aqiEu}` : null })) : []), [data, range]);
  const fuelPts = useMemo(() => (data ? filterRange(data.fuel.series, range).map((r) => { const v = fuelKind === 'diesel' ? r.diesel : fuelKind === 'e5' ? (r.e5 ?? null) : r.e10; return v !== null ? { ts: r.ts, value: v } : null; }).filter((x): x is ChartPoint => x !== null) : []), [data, range, fuelKind]);

  if (!data) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 text-center">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline"><ArrowLeft className="h-4 w-4" /> Zur Live-Karte</Link>
        <h1 className="mt-4 text-xl font-bold">Ulm Analytics wird geladen …</h1>
      </main>
    );
  }

  const latestPark = data.parking.series[data.parking.series.length - 1];
  const latestEnv = data.environment.series[data.environment.series.length - 1];
  const totalPoints = Object.values(data.archive.rowCounts).reduce((a, b) => a + b, 0);
  const fuelLatest = data.fuel.latest ?? null;
  const adv = data.fuel.advice?.[fuelKind] ?? null;

  return (
    <main className={`min-h-dvh pb-16 transition-colors ${dark ? 'dark-surface bg-[#0b1117] text-slate-100' : 'bg-[#f4f6f9] text-slate-900'}`}>
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-white/10 dark:bg-[#0f1722]/95">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold transition hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:hover:bg-white/10">
              <ArrowLeft className="h-3.5 w-3.5" /><span>Live-Karte</span>
            </Link>
            <div>
              <h1 className="text-base font-extrabold tracking-tight sm:text-lg">Ulm & Neu-Ulm in Zahlen</h1>
              <div className="tabular text-[11px] opacity-60">
                {data.archive.totalSnapshots} Messzyklen · Stand {fmtShortTs(data.generatedAtIso)}
                {isArchiveStand ? ' · Archiv-Stand' : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-full bg-slate-100 p-1 dark:bg-white/10">
              {(['24h', '7d', 'all'] as const).map((r) => (
                <button key={r} type="button" onClick={() => setRange(r)} className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${range === r ? 'bg-white text-slate-900 shadow-xs dark:bg-teal-500 dark:text-slate-950' : 'opacity-70 hover:opacity-100'}`}>
                  {r === '24h' ? '24h' : r === '7d' ? '7 Tage' : 'Alles'}
                </button>
              ))}
            </div>
            <button type="button" onClick={toggleDark} aria-label={dark ? 'Hell' : 'Dunkel'} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-white transition hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:hover:bg-white/10">
              {dark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="no-scrollbar scroll-fade-x mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2 pr-8">
          {([
            ['overview', 'Überblick', Flame], ['fuel', 'Tank-Timing', Fuel], ['parking', 'Parkhäuser', ParkingCircle], ['transit', 'ÖPNV & Bahn', TrainFront], ['env', 'Klima & Energie', Wind],
          ] as const).map(([id, lbl, Icon]) => (
            <button key={id} type="button" onClick={() => setTab(id)} className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${tab === id ? 'bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950' : 'opacity-75 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10'}`}>
              <Icon className="h-3.5 w-3.5" /><span>{lbl}</span>
            </button>
          ))}
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-6 px-4 pt-6">
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <HeroCard label="Parken Ulm" sub={latestPark ? `${latestPark.vacant.toLocaleString('de-DE')} Plätze frei` : '—'}>
            <DonutGauge value={latestPark?.occupancyPct ?? 0} size={66} stroke={6} color={occupancyColor(latestPark?.occupancyPct ?? null)} label={latestPark ? `${latestPark.occupancyPct}%` : '—'} sublabel="belegt" />
          </HeroCard>
          <HeroCard label="Günstigstes E10" sub={fuelLatest ? `${fuelLatest.openCount} offene Stationen` : 'Aktiv'}>
            <div className="text-xl font-black text-emerald-700 dark:text-emerald-400"><FuelSup val={fuelLatest?.cheapestE10} /></div>
          </HeroCard>
          <HeroCard label="SWU Ulm / NU" sub={`Ø +${Math.round(data.transit.ulm.avgDelaySec ?? 0)} s / +${Math.round(data.transit.neuUlm.avgDelaySec ?? 0)} s`}>
            <DonutGauge value={data.transit.ulm.avgPunctualPct ?? 0} size={66} stroke={6} color="#059669" label={data.transit.ulm.avgPunctualPct !== null ? `${Math.round(data.transit.ulm.avgPunctualPct)}%` : '—'} sublabel="pünktl." />
          </HeroCard>
          <HeroCard label="Daten-Archiv" sub={`seit ${fmtDateDe(data.archive.firstSnapshotIso)}`}>
            <div className="text-right">
              <div className="tabular text-2xl font-black leading-none">{totalPoints.toLocaleString('de-DE')}</div>
              <div className="mt-1 text-[10px] font-semibold uppercase tracking-wide opacity-55">Messpunkte</div>
            </div>
          </HeroCard>
        </section>

        {(tab === 'fuel' || tab === 'overview') ? (
          <section className="space-y-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-[#111926]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider opacity-60">Tank-Vorhersage · Ulm & Neu-Ulm</span>
                    {adv ? (
                      <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[10px] font-semibold opacity-75 dark:bg-white/[0.1]">
                        {adv.modelMode === 'ulm_weekly' ? `Ulmer Messmodell (${adv.collectedDays} Tage)` : adv.modelMode === 'ulm_hourly' ? `Ulmer Stundenprofil (${adv.collectedDays} Tage)` : `MTS-K Richtwert · sammelt (${adv.collectedHours}/12 h)`}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                    {adv ? (
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold ${adv.action === 'now' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : adv.action === 'soon' ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300' : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'}`}>
                        <Clock className="h-3.5 w-3.5" />
                        {adv.action === 'now' ? 'Jetzt tanken' : adv.action === 'soon' ? 'Okay' : 'Lieber warten'}
                      </span>
                    ) : null}
                    <h2 className="text-base font-bold sm:text-lg">
                      {adv ? adv.headline.replace(/^(Lieber warten|Okay|Jetzt günstig tanken)\s*[—-]?\s*/i, '') || adv.headline : 'Tankstellenpreise werden laufend erfasst …'}
                    </h2>
                  </div>
                </div>
                <div className="flex items-center gap-1 rounded-full bg-slate-100 p-1 dark:bg-white/10">
                  {(['e10', 'e5', 'diesel'] as const).map((fk) => (
                    <button key={fk} type="button" onClick={() => setFuelKind(fk)} className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${fuelKind === fk ? 'bg-orange-600 text-white shadow-xs' : 'opacity-70 hover:opacity-100'}`}>
                      {FUEL_META[fk].label}
                    </button>
                  ))}
                </div>
              </div>

              {adv && adv.curve24h.length > 0 ? (() => {
                const prices = adv.curve24h.map((c) => c.price);
                const minP = Math.min(...prices), maxP = Math.max(...prices), span = maxP - minP || 0.01;
                return (
                  <>
                    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="rounded-xl bg-emerald-500/10 p-3">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Günstigste jetzt</div>
                        <div className="mt-0.5 text-xl font-black text-emerald-800 dark:text-emerald-200"><FuelSup val={adv.currentCheapest} /></div>
                        <div className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">Ulm / Neu-Ulm offen</div>
                      </div>
                      <div className="rounded-xl bg-black/[0.035] p-3 dark:bg-white/[0.06]">
                        <div className="text-[10px] font-semibold uppercase tracking-wider opacity-60">Aktueller Schnitt</div>
                        <div className="mt-0.5 text-xl font-black"><FuelSup val={adv.currentMedian} /></div>
                        <div className="text-[11px] opacity-60">Spread: {fuelKind === 'diesel' ? (fuelLatest?.spreadDieselCt ?? 0) : (fuelLatest?.spreadE10Ct ?? 0)} ct/L</div>
                      </div>
                      <div className="rounded-xl bg-black/[0.035] p-3 dark:bg-white/[0.06]">
                        <div className="text-[10px] font-semibold uppercase tracking-wider opacity-60">Beste Uhrzeit</div>
                        <div className="tabular mt-0.5 text-xl font-black">ca. {String(adv.bestHour).padStart(2, '0')}:00</div>
                        <div className="text-[11px] opacity-60">Ø <FuelSup val={adv.expectedBestPrice} /></div>
                      </div>
                      <div className="rounded-xl bg-amber-500/10 p-3">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">Sparpotenzial (50 L)</div>
                        <div className="tabular mt-0.5 text-xl font-black text-amber-900 dark:text-amber-200">{adv.potentialSavingsCt > 0 ? `~${fmtDe(adv.savingsPer50L, 2)} €` : 'Optimal'}</div>
                        <div className="text-[11px] text-amber-800/80 dark:text-amber-300/80">{adv.potentialSavingsCt > 0 ? `${adv.potentialSavingsCt} ct/L vs. jetzt` : 'Nahe Tagestief'}</div>
                      </div>
                    </div>

                    <div className="mt-5">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] opacity-70">
                        <span className="font-semibold uppercase tracking-wider">Tagesverlauf 00–23 Uhr ({FUEL_META[fuelKind].label})</span>
                        <span className="tabular font-semibold">
                          {hoverHour !== null ? (
                            <>{String(hoverHour).padStart(2, '0')}:00 Uhr · <FuelSup val={adv.curve24h[hoverHour]?.price} /></>
                          ) : (
                            <>Min <FuelSup val={minP} /> ({String(adv.bestHour).padStart(2, '0')}h) · Max <FuelSup val={maxP} /> ({String(adv.worstHour).padStart(2, '0')}h)</>
                          )}
                        </span>
                      </div>
                      <div className="grid grid-cols-12 gap-1 sm:grid-cols-24">
                        {adv.curve24h.map((slot) => {
                          const norm = (slot.price - minP) / span;
                          const isBest = slot.hour === adv.bestHour;
                          const isNow = nowHour !== null && slot.hour === nowHour;
                          const bar = isBest ? 'bg-emerald-500' : norm >= 0.72 ? 'bg-rose-400' : norm >= 0.4 ? 'bg-amber-400' : 'bg-emerald-300';
                          return (
                            <div key={slot.hour} onMouseEnter={() => setHoverHour(slot.hour)} onMouseLeave={() => setHoverHour(null)} className="flex flex-col items-center gap-1">
                              <div className="flex h-20 w-full items-end rounded-md bg-black/[0.04] p-0.5 dark:bg-white/[0.06]">
                                <div className={`w-full rounded-sm transition-all ${bar} ${isNow ? 'ring-2 ring-slate-900 dark:ring-white' : ''}`} style={{ height: `${Math.round(22 + norm * 78)}%` }} />
                              </div>
                              <span className={`tabular text-[9.5px] font-semibold ${isNow ? 'font-black opacity-100' : isBest ? 'font-bold text-emerald-600 dark:text-emerald-400' : 'opacity-45'}`}>
                                {slot.hour % 2 === 0 || isNow || isBest ? slot.hour : ''}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </>
                );
              })() : null}
            </div>

            {tab === 'fuel' ? (
              <>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-white/10 dark:bg-[#111926]">
                    <div className="mb-3 flex items-center justify-between"><span className="text-[11px] font-semibold uppercase tracking-wider opacity-60">Günstigste offene Tankstellen</span><span className="text-[11px] opacity-50">Ulm & Neu-Ulm</span></div>
                    <div className="divide-y divide-black/6 dark:divide-white/8">
                      {(data.fuel.cheapestOpen ?? []).map((st) => (
                        <div key={st.id} className="flex items-center justify-between gap-3 py-2.5">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <BrandEmblem name={st.brand || st.name} size={34} fallbackKind="fuel" />
                            <div className="min-w-0"><div className="truncate text-xs font-bold">{st.brand || st.name}</div><div className="truncate text-[11px] opacity-60">{st.street}, {st.place}</div></div>
                          </div>
                          <div className="text-right text-sm font-black text-emerald-700 dark:text-emerald-400"><FuelSup val={fuelKind === 'diesel' ? st.diesel : fuelKind === 'e5' ? st.e5 : st.e10} /></div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-white/10 dark:bg-[#111926]">
                    <div className="mb-3 flex items-center justify-between"><span className="text-[11px] font-semibold uppercase tracking-wider opacity-60">Marken-Durchschnitt ({FUEL_META[fuelKind].label})</span><span className="text-[11px] opacity-50">Offen</span></div>
                    <div className="space-y-2.5">
                      {(() => {
                        const rows = (data.fuel.byBrand ?? []).map((b) => ({ ...b, val: fuelKind === 'diesel' ? b.avgDiesel : fuelKind === 'e5' ? b.avgE5 : b.avgE10 })).filter((b): b is typeof b & { val: number } => b.val !== null).sort((a, b) => a.val - b.val);
                        const minB = rows[0]?.val ?? 1;
                        const maxDiffCt = rows.length ? Math.round((rows[rows.length - 1].val - minB) * 1000) / 10 : 0;
                        return rows.map((b) => {
                          const diffCt = Math.round((b.val - minB) * 1000) / 10;
                          const widthPct = Math.max(18, Math.min(100, 28 + (diffCt / Math.max(4, maxDiffCt)) * 72));
                          const barColor = diffCt <= 1 ? '#059669' : diffCt <= 3 ? '#d97706' : '#e11d48';
                          const badgeTone = diffCt <= 1
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : diffCt <= 3
                              ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                              : 'bg-rose-500/15 text-rose-700 dark:text-rose-300';
                          return (
                            <div key={b.brand} className="space-y-1">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="truncate font-semibold">{formatBrandName(b.brand)} <span className="font-normal opacity-50">({b.count})</span></span>
                                <div className="flex shrink-0 items-center gap-2">
                                  <span className={`tabular rounded-full px-1.5 py-0.5 text-[10px] font-bold ${badgeTone}`}>
                                    {diffCt === 0 ? 'Bestpreis' : `+${fmtDe(diffCt, Number.isInteger(diffCt) ? 0 : 1)} ct`}
                                  </span>
                                  <span className="font-bold"><FuelSup val={b.val} /></span>
                                </div>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/6 dark:bg-white/10">
                                <div className="h-full rounded-full" style={{ width: `${widthPct}%`, backgroundColor: barColor }} />
                              </div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  </div>
                </div>
                <LineChart title={`Spritpreis-Verlauf ${FUEL_META[fuelKind].label} Median`} unit="€" color={FUEL_META[fuelKind].color} points={fuelPts} decimals={3} wide />
              </>
            ) : null}
          </section>
        ) : null}

        {(tab === 'overview' || tab === 'parking') ? (
          <section className="space-y-4">
            <LineChart title="Parkhaus-Auslastung Ulm im Zeitverlauf" unit="%" color="#0284c7" secondaryLabel="Freie Plätze" points={parkingPts} yMin={0} yMax={100} wide />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {garages.map((g) => {
                const col = occupancyColor(g.latestOccupancyPct);
                return (
                  <div key={g.id} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-[#111926]">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold">{g.name}</div>
                      <div className="tabular mt-1 flex items-center gap-1.5 text-xs opacity-70">
                        <span className="font-semibold opacity-100">{g.latestVacant.toLocaleString('de-DE')} frei</span>
                        <span> / {g.total.toLocaleString('de-DE')}</span>
                        {g.deltaVacantPerHour !== null ? (
                          <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${g.deltaVacantPerHour >= 0 ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'}`}>
                            {g.deltaVacantPerHour > 0 ? '+' : ''}{g.deltaVacantPerHour}/h
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-2"><Sparkline values={g.sparklinePct} width={140} height={24} color={col} /></div>
                    </div>
                    <DonutGauge value={g.latestOccupancyPct} size={60} stroke={6} color={col} label={`${g.latestOccupancyPct}%`} sublabel="belegt" />
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {(tab === 'overview' || tab === 'transit') ? (
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <LineChart title="ÖPNV-Pünktlichkeit (SWU Gesamt)" unit="%" color="#059669" secondaryLabel="Ø Verspätung" points={transitPts} yMin={0} yMax={100} />
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-white/10 dark:bg-[#111926]">
              <div className="mb-3 flex items-center justify-between"><span className="text-[11px] font-semibold uppercase tracking-wider opacity-60">Knotenpunkte · Verspätung</span><span className="text-[11px] opacity-50">Ulm vs. Neu-Ulm</span></div>
              <div className="space-y-2.5">
                {data.transit.hubs.map((h) => (
                  <div key={h.stopCode} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2"><span className="font-semibold">{h.stopName}</span><span className="rounded bg-black/[0.06] px-1.5 py-0.5 text-[10px] font-medium opacity-75 dark:bg-white/[0.1]">{h.city === 'neu-ulm' ? 'Neu-Ulm' : 'Ulm'}</span></div>
                      <span className="tabular font-bold opacity-80">+{Math.round(h.avgDelaySec ?? 0)} s · {Math.round(h.avgPunctualPct ?? 0)} %</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/6 dark:bg-white/10"><div className="h-full rounded-full" style={{ width: `${Math.max(5, Math.min(100, Math.round(((h.avgDelaySec ?? 0) / 180) * 100)))}%`, backgroundColor: (h.avgDelaySec ?? 0) > 100 ? '#e11d48' : '#0f766e' }} /></div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        {(tab === 'overview' || tab === 'env') ? (
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <LineChart title="Temperatur Ulm (DWD)" unit="°C" color="#ea580c" points={tempPts} decimals={1} />
            <LineChart title="Feinstaub PM2.5 (Sensor.Community)" unit="µg/m³" color="#4f46e5" secondaryLabel="AQI EU" points={pmPts} decimals={1} yMin={0} />
            {latestEnv ? (
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 lg:col-span-2 lg:grid-cols-4 dark:border-white/10 dark:bg-[#111926]">
                <MiniStat label="Börsenstrom" value={latestEnv.spotPriceEurMwh != null ? `${fmtDe(latestEnv.spotPriceEurMwh / 10, 1)} ct` : '—'} sub="pro kWh" />
                <MiniStat label="Ökostrom" value={latestEnv.renewablePct != null ? `${fmtDe(latestEnv.renewablePct, 1)} %` : '—'} sub="DE-Anteil" />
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

const HeroCard = ({ label, sub, children }: { label: string; sub: string; children: React.ReactNode }) => (
  <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-white/10 dark:bg-[#111926]">
    <div className="min-w-0">
      <div className="text-[11px] font-semibold uppercase tracking-wider opacity-60">{label}</div>
      <div className="tabular mt-1 truncate text-xs font-medium opacity-75">{sub}</div>
    </div>
    {children}
  </div>
);

const MiniStat = ({ label, value, sub }: { label: string; value: string; sub: string }) => (
  <div className="rounded-xl bg-black/[0.035] p-3 dark:bg-white/[0.06]">
    <div className="text-[10px] font-semibold uppercase tracking-wider opacity-60">{label}</div>
    <div className="tabular mt-1 text-xl font-bold">{value}</div>
    <div className="text-[11px] opacity-60">{sub}</div>
  </div>
);
