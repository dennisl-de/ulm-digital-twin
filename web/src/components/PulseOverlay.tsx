'use client';

import {
  AlertTriangle,
  CarFront,
  ParkingCircle,
  TrainFront,
  X,
} from 'lucide-react';
import { WeatherIcon } from '@/components/BrandEmblem';
import { DonutGauge, occupancyColor } from '@/components/KpiPrimitives';
import type { CityPulseResponse, LayerId } from '@/lib/types';

interface PulseOverlayProps {
  pulse: CityPulseResponse | null;
  liveVehicleCount?: number;
  loading: boolean;
  onClose: () => void;
  onJumpLayer: (id: LayerId) => void;
}

function stressColor(score: number): string {
  if (score >= 75) return '#e11d48';
  if (score >= 55) return '#d97706';
  if (score >= 32) return '#0284c7';
  return '#059669';
}

export function PulseOverlay({
  pulse,
  liveVehicleCount,
  loading,
  onClose,
  onJumpLayer,
}: PulseOverlayProps) {
  const shownVehicles =
    typeof liveVehicleCount === 'number' && liveVehicleCount > 0
      ? liveVehicleCount
      : (pulse?.transit.activeVehicles ?? 0);

  return (
    <div
      role="dialog"
      aria-label="City-Pulse"
      className="glass-panel pointer-events-auto fixed left-3 right-3 top-24 z-30 mx-auto max-w-xl rounded-2xl p-4 sm:top-16"
    >
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
          <h2 className="text-sm font-bold tracking-tight">City-Pulse</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Schließen"
          className="cursor-pointer rounded-full p-1 opacity-60 hover:bg-black/5 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {loading && !pulse ? (
        <div className="grid grid-cols-2 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-black/5 dark:bg-white/5" />
          ))}
        </div>
      ) : pulse ? (
        <div className="space-y-3">
          {/* Hero City Stress / Activity Score */}
          <div className="flex items-center justify-between gap-4 rounded-2xl bg-black/[0.04] px-4 py-3 dark:bg-white/[0.05]">
            <div className="flex items-center gap-3.5">
              <DonutGauge
                value={pulse.stressScore}
                size={68}
                stroke={7}
                color={stressColor(pulse.stressScore)}
                label={String(pulse.stressScore)}
                sublabel="/ 100"
              />
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider opacity-55">
                  Stadt-Stress
                </div>
                <div
                  className="text-xl font-black tracking-tight"
                  style={{ color: stressColor(pulse.stressScore) }}
                >
                  {pulse.stressLabel}
                </div>
              </div>
            </div>

            {pulse.alerts.ninaCount > 0 || pulse.alerts.maxFloodClass > 0 ? (
              <button
                type="button"
                onClick={() => onJumpLayer(pulse.alerts.ninaCount > 0 ? 'roadworks' : 'water')}
                className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-600"
              >
                <AlertTriangle className="h-4 w-4" />
                <span>{pulse.alerts.ninaCount > 0 ? `${pulse.alerts.ninaCount} NINA` : `Pegel ${pulse.alerts.maxFloodClass}`}</span>
              </button>
            ) : null}
          </div>

          {/* 4 Big-Icon Visual KPI Tiles */}
          <div className="grid grid-cols-2 gap-3">
            {/* 1. ÖPNV */}
            <PulseTile onClick={() => onJumpLayer('transit')}>
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600">
                  <TrainFront className="h-6 w-6" />
                </div>
                <DonutGauge
                  value={pulse.transit.punctualPct ?? 0}
                  size={54}
                  stroke={5.5}
                  color={
                    (pulse.transit.punctualPct ?? 100) >= 80
                      ? '#059669'
                      : (pulse.transit.punctualPct ?? 100) >= 65
                        ? '#d97706'
                        : '#e11d48'
                  }
                  label={pulse.transit.punctualPct !== null ? `${pulse.transit.punctualPct}%` : '—'}
                />
              </div>
              <div className="mt-2.5 flex items-baseline justify-between">
                <span className="tabular text-xl font-black leading-none">{shownVehicles}</span>
                <span className="text-[11px] font-semibold opacity-60">ÖPNV</span>
              </div>
            </PulseTile>

            {/* 2. Parken */}
            <PulseTile onClick={() => onJumpLayer('parking')}>
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600">
                  <ParkingCircle className="h-6 w-6" />
                </div>
                <DonutGauge
                  value={pulse.parking.occupancyPct}
                  size={54}
                  stroke={5.5}
                  color={occupancyColor(pulse.parking.occupancyPct)}
                  label={`${pulse.parking.occupancyPct}%`}
                />
              </div>
              <div className="mt-2.5 flex items-baseline justify-between">
                <span className="tabular text-xl font-black leading-none">
                  {pulse.parking.vacant.toLocaleString('de-DE')}
                </span>
                <span className="text-[11px] font-semibold opacity-60">frei</span>
              </div>
            </PulseTile>

            {/* 3. Verkehr & Stau */}
            <PulseTile onClick={() => onJumpLayer('traffic')}>
              <div className="flex items-center justify-between">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                    pulse.traffic.state === 'stau'
                      ? 'bg-rose-500/15 text-rose-600'
                      : pulse.traffic.state === 'zaeh'
                        ? 'bg-amber-500/15 text-amber-600'
                        : 'bg-emerald-500/15 text-emerald-600'
                  }`}
                >
                  <CarFront className="h-6 w-6" />
                </div>
                <span
                  className={`rounded-xl px-2.5 py-1 text-xs font-black uppercase ${
                    pulse.traffic.state === 'stau'
                      ? 'bg-rose-500/15 text-rose-600'
                      : pulse.traffic.state === 'zaeh'
                        ? 'bg-amber-500/15 text-amber-600'
                        : 'bg-emerald-500/15 text-emerald-600'
                  }`}
                >
                  {pulse.traffic.state === 'zaeh' ? 'Zäh' : pulse.traffic.state}
                </span>
              </div>
              <div className="mt-2.5 flex items-baseline justify-between">
                <span className="tabular text-xl font-black leading-none">
                  {pulse.traffic.roadworksCount}
                </span>
                <span className="text-[11px] font-semibold opacity-60">Baustellen</span>
              </div>
            </PulseTile>

            {/* 4. Wetter & Regen */}
            <PulseTile onClick={() => onJumpLayer('weather')}>
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/12">
                  <WeatherIcon icon={pulse.weather.icon} className="h-7 w-7" />
                </div>
                <span className="tabular rounded-xl bg-blue-500/12 px-2.5 py-1 text-xs font-bold text-blue-600 dark:text-sky-400">
                  {pulse.weather.rainProbNext2h ?? 0}% 🌧
                </span>
              </div>
              <div className="mt-2.5 flex items-baseline justify-between">
                <span className="tabular text-xl font-black leading-none">
                  {pulse.weather.tempC !== null ? `${Math.round(pulse.weather.tempC)}°` : '—'}
                </span>
                <span className="tabular text-[11px] font-semibold opacity-60">
                  AQI {pulse.weather.aqiEu ?? '—'}
                </span>
              </div>
            </PulseTile>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function PulseTile({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer rounded-2xl bg-black/[0.035] p-3.5 text-left transition hover:bg-black/[0.065] dark:bg-white/[0.045] dark:hover:bg-white/[0.08]"
    >
      {children}
    </button>
  );
}
