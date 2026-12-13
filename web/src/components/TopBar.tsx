'use client';

import Link from 'next/link';
import {
  Activity,
  BarChart3,
  CloudRain,
  Construction,
  Cpu,
  Droplets,
  Fuel,
  ParkingCircle,
  Plane,
  TrainFront,
  Wind,
  Zap,
} from 'lucide-react';
import type { LayerId } from '@/lib/types';

export interface LayerChipMeta {
  id: LayerId;
  label: string;
  color: string;
  icon: typeof TrainFront;
}

export const LAYER_CHIPS: LayerChipMeta[] = [
  { id: 'transit', label: 'ÖPNV', color: '#059669', icon: TrainFront },
  { id: 'parking', label: 'Parken', color: '#0284c7', icon: ParkingCircle },
  { id: 'fuel', label: 'Tanken', color: '#ea580c', icon: Fuel },
  { id: 'charging', label: 'Laden', color: '#16a34a', icon: Zap },
  { id: 'water', label: 'Wasser', color: '#0891b2', icon: Droplets },
  { id: 'air', label: 'Luft', color: '#4f46e5', icon: Wind },
  { id: 'weather', label: 'Radar', color: '#2563eb', icon: CloudRain },
  { id: 'airspace', label: 'Flug', color: '#dc2626', icon: Plane },
  { id: 'roadworks', label: 'Störung', color: '#d97706', icon: Construction },
  { id: 'iot', label: 'IoT', color: '#0f766e', icon: Cpu },
];

interface TopBarProps {
  activeLayers: Set<LayerId>;
  loadingLayers: Set<LayerId>;
  counts: Partial<Record<LayerId, number>>;
  pulseOpen: boolean;
  onToggleLayer: (id: LayerId) => void;
  onTogglePulse: () => void;
}

export function TopBar({
  activeLayers,
  loadingLayers,
  counts,
  pulseOpen,
  onToggleLayer,
  onTogglePulse,
}: TopBarProps) {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex flex-col gap-2 p-2.5 sm:p-3">
      <div className="flex items-center justify-between gap-2">
        {/* Brand + Primary Actions */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <div className="glass-panel flex items-center gap-2 rounded-full px-3 py-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="text-xs font-bold tracking-wider uppercase">Ulm Live</span>
          </div>

          <button
            type="button"
            onClick={onTogglePulse}
            className={`glass-panel flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              pulseOpen ? 'ring-2 ring-teal-600/70' : 'hover:opacity-90'
            }`}
            aria-pressed={pulseOpen}
          >
            <Activity className="h-3.5 w-3.5 text-teal-600" />
            <span>Puls</span>
          </button>

          <Link
            href="/zahlen"
            className="glass-panel flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-90"
          >
            <BarChart3 className="h-3.5 w-3.5 text-sky-600" />
            <span>Zahlen</span>
          </Link>
        </div>

        {/* Desktop Inline Layer Dock */}
        <nav
          aria-label="Daten-Layer"
          className="pointer-events-auto no-scrollbar hidden max-w-[70vw] items-center gap-1 overflow-x-auto rounded-full p-1 glass-panel md:flex"
        >
          {LAYER_CHIPS.map((chip) => {
            const Icon = chip.icon;
            const active = activeLayers.has(chip.id);
            const loading = loadingLayers.has(chip.id);
            const count = counts[chip.id];
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => onToggleLayer(chip.id)}
                aria-pressed={active}
                className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                  active
                    ? 'text-white shadow-sm'
                    : 'opacity-75 hover:opacity-100'
                }`}
                style={active ? { backgroundColor: chip.color } : undefined}
              >
                <Icon className={`h-3.5 w-3.5 ${loading ? 'animate-pulse' : ''}`} />
                <span>{chip.label}</span>
                {active && typeof count === 'number' && count > 0 ? (
                  <span className="tabular rounded-full bg-black/20 px-1.5 py-0.2 text-[10px]">
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Mobile Scrollable Layer Dock */}
      <nav
        aria-label="Daten-Layer Mobil"
        className="pointer-events-auto no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 md:hidden"
      >
        {LAYER_CHIPS.map((chip) => {
          const Icon = chip.icon;
          const active = activeLayers.has(chip.id);
          const loading = loadingLayers.has(chip.id);
          const count = counts[chip.id];
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => onToggleLayer(chip.id)}
              aria-pressed={active}
              className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                active ? 'text-white shadow-sm' : 'glass-panel'
              }`}
              style={active ? { backgroundColor: chip.color } : undefined}
            >
              <Icon className={`h-3.5 w-3.5 ${loading ? 'animate-pulse' : ''}`} />
              <span>{chip.label}</span>
              {active && typeof count === 'number' && count > 0 ? (
                <span className="tabular rounded-full bg-black/20 px-1.5 text-[10px]">
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
