'use client';

import Link from 'next/link';
import {
  Activity,
  BarChart3,
  Bike,
  CarFront,
  CloudRain,
  Compass,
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
  { id: 'traffic', label: 'Stau', color: '#e11d48', icon: CarFront },
  { id: 'parking', label: 'Parken', color: '#0284c7', icon: ParkingCircle },
  { id: 'fuel', label: 'Tanken', color: '#ea580c', icon: Fuel },
  { id: 'charging', label: 'Laden', color: '#16a34a', icon: Zap },
  { id: 'bikes', label: 'Rad', color: '#0284c7', icon: Bike },
  { id: 'weather', label: 'Wetter', color: '#2563eb', icon: CloudRain },
  { id: 'water', label: 'Wasser', color: '#0891b2', icon: Droplets },
  { id: 'air', label: 'Luft', color: '#4f46e5', icon: Wind },
  { id: 'airspace', label: 'Flug', color: '#dc2626', icon: Plane },
  { id: 'roadworks', label: 'Baustellen', color: '#d97706', icon: Construction },
  { id: 'iot', label: 'IoT', color: '#0f766e', icon: Cpu },
];

interface TopBarProps {
  /** Single focused layer, or null = "Alles / Erkunden" mode showing everything around you. */
  activeLayer: LayerId | null;
  loadingLayers: Set<LayerId>;
  counts: Partial<Record<LayerId, number>>;
  pulseOpen: boolean;
  onSelectLayer: (id: LayerId | null) => void;
  onTogglePulse: () => void;
}

export function TopBar({
  activeLayer,
  loadingLayers,
  counts,
  pulseOpen,
  onSelectLayer,
  onTogglePulse,
}: TopBarProps) {
  const renderChips = (mobile: boolean) => (
    <>
      <button
        type="button"
        onClick={() => onSelectLayer(null)}
        aria-pressed={activeLayer === null}
        title="Alle Daten auf der Karte erkunden"
        className={`flex shrink-0 cursor-pointer items-center gap-1 rounded-full font-semibold transition ${
          mobile ? 'px-3 py-1.5 text-xs' : 'px-2 py-1 text-[11px]'
        } ${
          activeLayer === null
            ? 'bg-slate-900 text-white shadow-sm dark:bg-teal-500 dark:text-slate-950'
            : mobile
              ? 'glass-panel'
              : 'opacity-75 hover:opacity-100'
        }`}
      >
        <Compass className="h-3.5 w-3.5" />
        <span>Alle</span>
      </button>

      {LAYER_CHIPS.map((chip) => {
        const Icon = chip.icon;
        const active = activeLayer === chip.id;
        const loading = loadingLayers.has(chip.id);
        const count = counts[chip.id];
        return (
          <button
            key={chip.id}
            type="button"
            onClick={() => onSelectLayer(active ? null : chip.id)}
            aria-pressed={active}
            className={`flex shrink-0 cursor-pointer items-center gap-1 rounded-full font-semibold transition ${
              mobile ? 'px-3 py-1.5 text-xs' : 'px-2 py-1 text-[11px]'
            } ${active ? 'text-white shadow-sm' : mobile ? 'glass-panel' : 'opacity-75 hover:opacity-100'}`}
            style={active ? { backgroundColor: chip.color } : undefined}
          >
            <Icon className={`h-3.5 w-3.5 ${loading ? 'animate-pulse' : ''}`} />
            <span>{chip.label}</span>
            {active && typeof count === 'number' && count > 0 ? (
              <span className="tabular rounded-full bg-black/20 px-1.5 text-[10px]">{count}</span>
            ) : null}
          </button>
        );
      })}
    </>
  );

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex flex-col gap-2 p-2.5 sm:p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
          <div className="glass-panel flex items-center gap-1.5 rounded-full px-2.5 py-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="text-[11px] font-bold tracking-wider uppercase">Ulm Live</span>
          </div>

          <button
            type="button"
            onClick={onTogglePulse}
            className={`glass-panel flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold transition ${
              pulseOpen ? 'ring-2 ring-teal-600/75' : 'hover:opacity-90'
            }`}
            aria-pressed={pulseOpen}
          >
            <Activity className="h-3.5 w-3.5 text-teal-600" />
            <span>Puls</span>
          </button>

          <Link
            href="/zahlen"
            className="glass-panel flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold transition hover:opacity-90"
          >
            <BarChart3 className="h-3.5 w-3.5 text-sky-600" />
            <span>Zahlen</span>
          </Link>
        </div>

        <nav
          aria-label="Daten-Layer"
          className="pointer-events-auto no-scrollbar hidden min-w-0 items-center gap-0.5 overflow-x-auto rounded-full p-1 glass-panel lg:flex"
        >
          {renderChips(false)}
        </nav>
      </div>

      <nav
        aria-label="Daten-Layer Mobil"
        className="pointer-events-auto no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 lg:hidden"
      >
        {renderChips(true)}
      </nav>
    </header>
  );
}
