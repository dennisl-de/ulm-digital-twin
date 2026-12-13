'use client';

import {
  AlertTriangle,
  CloudSun,
  Droplets,
  ParkingCircle,
  Radio,
  TrainFront,
  X,
  Zap,
} from 'lucide-react';
import { DonutGauge, occupancyColor } from '@/components/KpiPrimitives';
import type { CityPulseResponse, LayerId } from '@/lib/types';

interface PulseOverlayProps {
  pulse: CityPulseResponse | null;
  liveVehicleCount?: number;
  loading: boolean;
  onClose: () => void;
  onJumpLayer: (id: LayerId) => void;
}

export function PulseOverlay({ pulse, liveVehicleCount, loading, onClose, onJumpLayer }: PulseOverlayProps) {
  const shownVehicles =
    typeof liveVehicleCount === 'number' && liveVehicleCount > 0
      ? liveVehicleCount
      : (pulse?.transit.activeVehicles ?? 0);
  return (
    <div
      role="dialog"
      aria-label="City-Pulse"
      className="glass-panel pointer-events-auto fixed left-3 right-3 top-24 z-30 mx-auto max-w-2xl rounded-2xl p-4 sm:top-16"
    >
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          <h2 className="text-sm font-bold tracking-tight">City-Pulse · Ulm & Neu-Ulm</h2>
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
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl bg-black/5 dark:bg-white/5" />
          ))}
        </div>
      ) : pulse ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {/* 1. ÖPNV Pünktlichkeit */}
          <PulseTile onClick={() => onJumpLayer('transit')}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold opacity-65">ÖPNV Live</span>
              <TrainFront className="h-3.5 w-3.5 text-emerald-600" />
            </div>
            <div className="mt-2 flex items-center gap-3">
              <DonutGauge
                value={pulse.transit.punctualPct ?? 0}
                size={58}
                stroke={6}
                color={
                  (pulse.transit.punctualPct ?? 100) >= 80
                    ? '#059669'
                    : (pulse.transit.punctualPct ?? 100) >= 65
                      ? '#d97706'
                      : '#e11d48'
                }
                label={pulse.transit.punctualPct !== null ? `${pulse.transit.punctualPct}%` : '—'}
              />
              <div>
                <div className="tabular text-lg font-bold leading-none">{shownVehicles}</div>
                <div className="mt-0.5 text-[10px] opacity-60">live unterwegs</div>
                {pulse.transit.avgDelaySec !== null ? (
                  <div className="tabular mt-1 text-[10px] font-semibold opacity-75">
                    Ø +{Math.round(pulse.transit.avgDelaySec / 60)} min
                  </div>
                ) : null}
              </div>
            </div>
          </PulseTile>

          {/* 2. Parkhäuser */}
          <PulseTile onClick={() => onJumpLayer('parking')}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold opacity-65">Parken Ulm</span>
              <ParkingCircle className="h-3.5 w-3.5 text-sky-600" />
            </div>
            <div className="mt-2 flex items-center gap-3">
              <DonutGauge
                value={pulse.parking.occupancyPct}
                size={58}
                stroke={6}
                color={occupancyColor(pulse.parking.occupancyPct)}
                label={`${pulse.parking.occupancyPct}%`}
              />
              <div>
                <div className="tabular text-lg font-bold leading-none">{pulse.parking.vacant.toLocaleString('de-DE')}</div>
                <div className="mt-0.5 text-[10px] opacity-60">frei / {pulse.parking.total.toLocaleString('de-DE')}</div>
                <div className="tabular mt-1 text-[10px] font-semibold opacity-75">{pulse.parking.liveGarages} Live-Häuser</div>
              </div>
            </div>
          </PulseTile>

          {/* 3. Strom & Ökostrom */}
          <PulseTile onClick={() => onJumpLayer('iot')}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold opacity-65">Strom-Mix</span>
              <Zap className="h-3.5 w-3.5 text-teal-600" />
            </div>
            <div className="mt-2 flex items-center gap-3">
              <DonutGauge
                value={pulse.energy.renewableSharePct ?? 0}
                size={58}
                stroke={6}
                color="#0f766e"
                label={pulse.energy.renewableSharePct !== null ? `${Math.round(pulse.energy.renewableSharePct)}%` : '—'}
              />
              <div>
                <div className="tabular text-lg font-bold leading-none">
                  {pulse.energy.spotPriceCtKwh !== null ? `${pulse.energy.spotPriceCtKwh.toFixed(1)}` : '—'}
                </div>
                <div className="mt-0.5 text-[10px] opacity-60">ct/kWh Börse</div>
                <div className="mt-1 text-[10px] font-semibold text-teal-600">Ökostrom</div>
              </div>
            </div>
          </PulseTile>

          {/* 4. Wetter & Luft */}
          <PulseTile onClick={() => onJumpLayer('weather')}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold opacity-65">Wetter & AQI</span>
              <CloudSun className="h-3.5 w-3.5 text-blue-600" />
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="tabular text-2xl font-bold">
                {pulse.weather.tempC !== null ? `${pulse.weather.tempC}°` : '—'}
              </span>
              <span className="tabular rounded-lg bg-blue-500/12 px-2 py-0.5 text-xs font-bold text-blue-600">
                AQI {pulse.weather.aqiEu ?? '—'}
              </span>
            </div>
            <div className="mt-2 flex justify-between text-[11px] opacity-65">
              <span>{pulse.weather.windKmh !== null ? `${pulse.weather.windKmh} km/h` : 'Wind —'}</span>
              <span className="capitalize">{pulse.weather.condition}</span>
            </div>
          </PulseTile>

          {/* 5. Donau & Pegel */}
          <PulseTile onClick={() => onJumpLayer('water')}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold opacity-65">Donau & Blau</span>
              <Droplets className="h-3.5 w-3.5 text-cyan-600" />
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="tabular text-2xl font-bold">
                {pulse.water.donauLevelCm !== null ? `${pulse.water.donauLevelCm}` : '—'}
                <span className="ml-0.5 text-xs font-medium opacity-60">cm</span>
              </span>
              <span
                className={`rounded-lg px-2 py-0.5 text-xs font-bold ${
                  pulse.water.maxFloodClass > 0
                    ? 'bg-amber-500/15 text-amber-600'
                    : 'bg-cyan-500/12 text-cyan-600'
                }`}
              >
                Stufe {pulse.water.maxFloodClass}
              </span>
            </div>
            <div className="mt-2 text-[11px] opacity-65">
              Blau {pulse.water.waterTempC !== null ? `${pulse.water.waterTempC}°C` : '—'}
            </div>
          </PulseTile>

          {/* 6. Warnungen & Strahlung */}
          <PulseTile onClick={() => onJumpLayer(pulse.alerts.ninaCount > 0 ? 'roadworks' : 'air')}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold opacity-65">Lage & ODL</span>
              {pulse.alerts.ninaCount > 0 ? (
                <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
              ) : (
                <Radio className="h-3.5 w-3.5 text-indigo-600" />
              )}
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="tabular text-2xl font-bold">
                {pulse.alerts.ninaCount > 0 ? pulse.alerts.ninaCount : pulse.alerts.roadworksCount}
              </span>
              <span className="tabular rounded-lg bg-indigo-500/12 px-2 py-0.5 text-xs font-bold text-indigo-600">
                {pulse.radiation.meanUsv !== null ? `${pulse.radiation.meanUsv.toFixed(2)} µSv/h` : 'ODL —'}
              </span>
            </div>
            <div className="mt-2 text-[11px] opacity-65">
              {pulse.alerts.ninaCount > 0 ? 'NINA Warnung aktiv' : `${pulse.alerts.roadworksCount} Baustellen`}
            </div>
          </PulseTile>
        </div>
      ) : null}
    </div>
  );
}

function PulseTile({
  children,
  onClick,
}: {
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer rounded-xl bg-black/[0.035] p-3 text-left transition hover:bg-black/[0.06] dark:bg-white/[0.045] dark:hover:bg-white/[0.08]"
    >
      {children}
    </button>
  );
}
