'use client';

import Link from 'next/link';
import { AlertTriangle, ArrowUpRight, CarFront, CloudRain, Fuel, ParkingCircle, TrainFront, X } from 'lucide-react';
import { WeatherIcon } from '@/components/BrandEmblem';
import { DonutGauge, FuelSup, occupancyColor } from '@/components/KpiPrimitives';
import type { CityPulseResponse, LayerId } from '@/lib/types';

interface PulseOverlayProps {
  pulse: CityPulseResponse | null;
  liveVehicleCount?: number;
  loading: boolean;
  error?: boolean;
  onRetry?: () => void;
  onClose: () => void;
  onJumpLayer: (id: LayerId) => void;
}

const stressColor = (score: number): string =>
  score >= 75 ? '#e11d48' : score >= 55 ? '#d97706' : score >= 32 ? '#0284c7' : '#059669';

export function PulseOverlay({ pulse, liveVehicleCount, loading, error, onRetry, onClose, onJumpLayer }: PulseOverlayProps) {
  const shownVehicles =
    typeof liveVehicleCount === 'number' && liveVehicleCount > 0 ? liveVehicleCount : (pulse?.transit.activeVehicles ?? 0);
  const clock = pulse?.updatedAtIso
    ? new Date(pulse.updatedAtIso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })
    : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Stadtpuls"
      onClick={onClose}
      className="fixed inset-0 z-40 flex items-start justify-center bg-slate-950/25 px-3 pt-24 backdrop-blur-[2px] sm:pt-16"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-panel max-h-[calc(100dvh-7rem)] w-full max-w-xl overflow-y-auto rounded-2xl p-4 sm:p-5"
      >
        {/* Header */}
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            <h2 className="text-base font-extrabold tracking-tight">Stadtpuls</h2>
            <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[10px] font-semibold opacity-75 dark:bg-white/[0.1]">
              Ulm & Neu-Ulm{clock ? ` · ${clock}` : ''}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="cursor-pointer rounded-full p-1.5 opacity-70 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading && !pulse ? (
          <div className="grid grid-cols-2 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-2xl bg-black/5 dark:bg-white/10" />
            ))}
          </div>
        ) : pulse ? (
          <div className="space-y-3">
            {/* Deterministic 1-sentence Live Briefing */}
            {pulse.briefing ? (
              <p className="rounded-xl bg-teal-600/10 px-3.5 py-2 text-xs font-medium leading-relaxed text-teal-900 dark:bg-teal-400/12 dark:text-teal-100">
                {pulse.briefing}
              </p>
            ) : null}

            {/* Optional Alert Strip */}
            {pulse.alerts.ninaCount > 0 || pulse.alerts.maxFloodClass > 0 ? (
              <button
                type="button"
                onClick={() => onJumpLayer(pulse.alerts.ninaCount > 0 ? 'roadworks' : 'water')}
                className="flex w-full cursor-pointer items-center justify-between rounded-xl bg-rose-500/15 px-3.5 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-500/20 dark:text-rose-300"
              >
                <span className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4" />
                  {pulse.alerts.ninaCount > 0
                    ? `${pulse.alerts.ninaCount} aktive NINA-Warnung(en)`
                    : `Hochwasser-Meldestufe ${pulse.alerts.maxFloodClass}`}
                </span>
                <span className="text-[11px] opacity-80">Anzeigen →</span>
              </button>
            ) : null}

            {/* Hero Stress Score + Driver Breakdown */}
            <div className="grid grid-cols-1 gap-3 rounded-2xl bg-black/[0.04] p-3.5 sm:grid-cols-[auto_1fr] sm:items-center dark:bg-white/[0.06]">
              <div className="flex items-center gap-3">
                <DonutGauge
                  value={pulse.stressScore}
                  size={70}
                  stroke={7}
                  color={stressColor(pulse.stressScore)}
                  label={String(pulse.stressScore)}
                  sublabel="/ 100"
                />
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider opacity-65">Stadt-Stress</div>
                  <div className="text-xl font-black tracking-tight" style={{ color: stressColor(pulse.stressScore) }}>
                    {pulse.stressLabel}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 sm:border-l sm:border-black/10 sm:pl-4 dark:sm:border-white/10">
                {(pulse.stressDrivers ?? []).map((d) => {
                  const pct = d.maxPoints > 0 ? Math.min(100, Math.round((d.points / d.maxPoints) * 100)) : 0;
                  return (
                    <div key={d.id} className="flex items-center gap-2 text-[11px]">
                      <span className="w-24 shrink-0 font-semibold opacity-75">{d.label}</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                        <div className="h-full rounded-full transition-all" style={{ width: pct === 0 ? '0%' : `${Math.max(5, pct)}%`, backgroundColor: d.tone }} />
                      </div>
                      <span className="tabular w-9 text-right font-bold opacity-80">{d.points}/{d.maxPoints}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 5 Unambiguous Clickable KPI Tiles */}
            <div className="grid grid-cols-2 gap-2.5">
              <Tile onClick={() => onJumpLayer('transit')}>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider opacity-65">ÖPNV Live</span>
                  <TrainFront className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="tabular text-xl font-black">{shownVehicles}</span>
                  <span className="text-xs font-medium opacity-65">Fahrten</span>
                </div>
                <div className="tabular mt-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  {pulse.transit.punctualPct !== null ? `${pulse.transit.punctualPct} % pünktlich` : 'Live-Feed aktiv'}
                </div>
              </Tile>

              <Tile onClick={() => onJumpLayer('parking')}>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider opacity-65">Parken Ulm</span>
                  <ParkingCircle className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="tabular text-xl font-black">{pulse.parking.vacant.toLocaleString('de-DE')}</span>
                  <span className="text-xs font-medium opacity-65">frei</span>
                </div>
                <div className="tabular mt-0.5 text-[11px] font-semibold" style={{ color: occupancyColor(pulse.parking.occupancyPct) }}>
                  {pulse.parking.occupancyPct} % belegt · {pulse.parking.liveGarages} Häuser
                </div>
              </Tile>

              <Tile onClick={() => onJumpLayer('traffic')}>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider opacity-65">Verkehr</span>
                  <CarFront className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-extrabold uppercase ${
                      pulse.traffic.state === 'stau'
                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : pulse.traffic.state === 'zaeh'
                          ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {pulse.traffic.state === 'zaeh' ? 'Zäh' : pulse.traffic.state}
                  </span>
                  <span className="tabular text-xs font-bold opacity-80">Ø +{Math.round(pulse.traffic.busAvgDelaySec / 60)} min Bus</span>
                </div>
                <div className="tabular mt-1 text-[11px] font-medium opacity-65">
                  {pulse.traffic.roadworksCount} Baustellen aktiv
                </div>
              </Tile>

              <Tile onClick={() => onJumpLayer('fuel')}>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider opacity-65">Tanken E10</span>
                  <Fuel className="h-4 w-4 text-orange-600 dark:text-orange-400" />
                </div>
                <div className="mt-1.5 text-xl font-black text-emerald-700 dark:text-emerald-400">
                  {pulse.fuel?.cheapestE10 != null ? <>ab <FuelSup val={pulse.fuel.cheapestE10} /></> : <span className="opacity-50">—</span>}
                </div>
                <div className="tabular mt-0.5 text-[11px] font-medium opacity-70">
                  {pulse.fuel?.bestHour != null
                    ? pulse.fuel.action === 'now'
                      ? 'Jetzt nahe Tagestief'
                      : `Bestzeit ca. ${String(pulse.fuel.bestHour).padStart(2, '0')}:00 (−${pulse.fuel.savingsCt} ct)`
                    : 'Live-MTS-K Preise'}
                </div>
              </Tile>

              <button
                type="button"
                onClick={() => onJumpLayer('weather')}
                className="group col-span-2 flex cursor-pointer items-center justify-between rounded-2xl bg-black/[0.035] px-4 py-3 text-left transition hover:bg-black/[0.07] dark:bg-white/[0.06] dark:hover:bg-white/[0.1]"
              >
                <div className="flex items-center gap-3">
                  <WeatherIcon icon={pulse.weather.icon} className="h-8 w-8" />
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider opacity-65">Wetter & Luft</div>
                    <div className="tabular text-lg font-black leading-tight">
                      {pulse.weather.tempC !== null ? `${String(pulse.weather.tempC).replace('.', ',')} °C` : '—'}
                      <span className="ml-2 text-xs font-semibold opacity-65">
                        {pulse.weather.windKmh ?? '—'} km/h · AQI {pulse.weather.aqiEu ?? '—'}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="tabular inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-1 text-xs font-bold text-sky-700 dark:text-sky-300">
                    <CloudRain className="h-3.5 w-3.5" />
                    {pulse.weather.rainProbNext2h ?? 0} %
                  </span>
                  <ArrowUpRight className="h-4 w-4 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-60" />
                </div>
              </button>
            </div>

            <div className="flex justify-end pt-0.5">
              <Link
                href="/zahlen"
                onClick={onClose}
                className="text-xs font-semibold text-teal-700 transition hover:underline dark:text-teal-400"
              >
                Alle Verläufe & Tank-Timing →
              </Link>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-2xl bg-black/[0.035] px-4 py-8 text-center dark:bg-white/[0.06]">
            <AlertTriangle className="h-6 w-6 text-amber-500" />
            <div className="space-y-0.5">
              <p className="text-sm font-bold">Stadtpuls konnte nicht geladen werden</p>
              <p className="text-xs opacity-65">
                {error ? 'Der Live-Feed war nicht erreichbar. Bitte erneut versuchen.' : 'Bitte Verbindung prüfen oder erneut versuchen.'}
              </p>
            </div>
            {onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                className="cursor-pointer rounded-full bg-teal-600 px-4 py-1.5 text-xs font-bold text-white transition hover:bg-teal-700"
              >
                Erneut laden
              </button>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

const Tile = ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    className="group relative cursor-pointer rounded-2xl bg-black/[0.035] p-3.5 text-left transition hover:bg-black/[0.07] dark:bg-white/[0.06] dark:hover:bg-white/[0.1]"
  >
    {children}
    <ArrowUpRight className="pointer-events-none absolute bottom-3 right-3 h-3.5 w-3.5 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-55" />
  </button>
);
