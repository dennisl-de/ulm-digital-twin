'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity, BarChart3, Bike, CarFront, ChevronDown, CloudRain, Compass,
  Construction, Cpu, Droplets, Fuel, ParkingCircle, Plane, TrainFront, Wind, Zap,
} from 'lucide-react';
import type { LayerId } from '@/lib/types';

export interface LayerChipMeta { id: LayerId; label: string; color: string; icon: typeof TrainFront; }

const PRIMARY_CHIPS: LayerChipMeta[] = [
  { id: 'transit', label: 'ÖPNV', color: '#059669', icon: TrainFront },
  { id: 'parking', label: 'Parken', color: '#0284c7', icon: ParkingCircle },
  { id: 'fuel', label: 'Tanken', color: '#ea580c', icon: Fuel },
  { id: 'traffic', label: 'Stau', color: '#e11d48', icon: CarFront },
  { id: 'weather', label: 'Wetter', color: '#2563eb', icon: CloudRain },
  { id: 'charging', label: 'Laden', color: '#16a34a', icon: Zap },
];

const MORE_CHIPS: LayerChipMeta[] = [
  { id: 'bikes', label: 'Rad', color: '#0284c7', icon: Bike },
  { id: 'water', label: 'Wasser', color: '#0891b2', icon: Droplets },
  { id: 'air', label: 'Luft', color: '#4f46e5', icon: Wind },
  { id: 'airspace', label: 'Flug', color: '#dc2626', icon: Plane },
  { id: 'roadworks', label: 'Baustellen', color: '#d97706', icon: Construction },
  { id: 'iot', label: 'IoT', color: '#0f766e', icon: Cpu },
];

const ALL_CHIPS = [...PRIMARY_CHIPS, ...MORE_CHIPS];

interface TopBarProps {
  activeLayer: LayerId | null;
  loadingLayers: Set<LayerId>;
  counts: Partial<Record<LayerId, number>>;
  pulseOpen: boolean;
  onSelectLayer: (id: LayerId | null) => void;
  onTogglePulse: () => void;
}

export function TopBar({ activeLayer, loadingLayers, counts, pulseOpen, onSelectLayer, onTogglePulse }: TopBarProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [railFade, setRailFade] = useState<{ left: boolean; right: boolean }>({ left: false, right: true });
  const popRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLElement>(null);
  const activeMore = MORE_CHIPS.find((c) => c.id === activeLayer) ?? null;

  useEffect(() => {
    if (!moreOpen) return;
    const onDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setMoreOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreOpen]);

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const update = () => {
      const left = el.scrollLeft > 4;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setRailFade((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const updateRailFade = () => {
    const el = railRef.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setRailFade((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  };

  const railMask =
    railFade.left && railFade.right
      ? 'linear-gradient(to right, transparent 0, black 24px, black calc(100% - 28px), transparent 100%)'
      : railFade.left
        ? 'linear-gradient(to right, transparent 0, black 24px, black 100%)'
        : railFade.right
          ? 'linear-gradient(to right, black 0, black calc(100% - 28px), transparent 100%)'
          : 'none';

  const chip = (meta: LayerChipMeta, mobile: boolean) => {
    const Icon = meta.icon;
    const active = activeLayer === meta.id;
    const count = counts[meta.id];
    return (
      <button
        key={meta.id}
        type="button"
        onClick={() => { onSelectLayer(active ? null : meta.id); setMoreOpen(false); }}
        aria-pressed={active}
        className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full font-semibold transition ${
          mobile ? 'min-h-[40px] px-3.5 py-2 text-xs' : 'px-2.5 py-1.5 text-xs'
        } ${active ? 'text-white shadow-sm' : mobile ? 'glass-panel' : 'opacity-75 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10'}`}
        style={active ? { backgroundColor: meta.color } : undefined}
      >
        <Icon className={`h-3.5 w-3.5 ${loadingLayers.has(meta.id) ? 'animate-pulse' : ''}`} />
        <span>{meta.label}</span>
        {active && typeof count === 'number' && count > 0 ? (
          <span className="tabular rounded-full bg-black/20 px-1.5 text-[10px] leading-4">{count}</span>
        ) : null}
      </button>
    );
  };

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex flex-col gap-2 p-2.5 sm:p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
          <div className="glass-panel flex items-center gap-1.5 rounded-full px-3 py-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="text-[11px] font-extrabold tracking-wider uppercase">Ulm Live</span>
          </div>

          <button
            type="button"
            onClick={onTogglePulse}
            aria-pressed={pulseOpen}
            className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
              pulseOpen
                ? 'bg-teal-600 text-white shadow-sm ring-2 ring-teal-500/40'
                : 'glass-panel hover:opacity-90'
            }`}
          >
            <Activity className={`h-3.5 w-3.5 ${pulseOpen ? 'text-white' : 'text-teal-600 dark:text-teal-400'}`} />
            <span>Stadtpuls</span>
          </button>

          <Link
            href="/zahlen"
            className="glass-panel flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-90"
          >
            <BarChart3 className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            <span>Zahlen</span>
          </Link>
        </div>

        {/* Spacious Desktop Dock: Alle + 6 Primary + Active Specialist + Mehr Popover */}
        <nav aria-label="Daten-Layer" className="pointer-events-auto relative hidden items-center gap-0.5 rounded-full p-1 glass-panel lg:flex">
          <button
            type="button"
            onClick={() => { onSelectLayer(null); setMoreOpen(false); }}
            aria-pressed={activeLayer === null}
            className={`flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold transition ${
              activeLayer === null
                ? 'bg-slate-900 text-white shadow-sm dark:bg-teal-500 dark:text-slate-950'
                : 'opacity-75 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10'
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            <span>Alle</span>
          </button>

          {PRIMARY_CHIPS.map((m) => chip(m, false))}
          {activeMore ? chip(activeMore, false) : null}

          <div ref={popRef} className="relative">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              className={`flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold transition ${
                moreOpen ? 'bg-black/10 dark:bg-white/15' : 'opacity-75 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10'
              }`}
            >
              <span>Mehr</span>
              <ChevronDown className={`h-3.5 w-3.5 transition ${moreOpen ? 'rotate-180' : ''}`} />
            </button>

            {moreOpen ? (
              <div role="menu" className="glass-panel absolute right-0 top-11 z-40 grid w-64 grid-cols-2 gap-1.5 rounded-2xl p-2">
                {MORE_CHIPS.map((m) => {
                  const Icon = m.icon;
                  const active = activeLayer === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="menuitem"
                      onClick={() => { onSelectLayer(active ? null : m.id); setMoreOpen(false); }}
                      className={`flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition ${
                        active ? 'text-white shadow-xs' : 'hover:bg-black/5 dark:hover:bg-white/10'
                      }`}
                      style={active ? { backgroundColor: m.color } : undefined}
                    >
                      <Icon className="h-4 w-4 shrink-0" style={active ? undefined : { color: m.color }} />
                      <span className="truncate">{m.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        </nav>
      </div>

      {/* Mobile Scroll Rail with scroll-aware left/right fade mask */}
      <nav
        ref={railRef}
        aria-label="Daten-Layer Mobil"
        onScroll={updateRailFade}
        style={{ maskImage: railMask, WebkitMaskImage: railMask }}
        className="pointer-events-auto no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 pr-2 lg:hidden"
      >
        <button
          type="button"
          onClick={() => onSelectLayer(null)}
          aria-pressed={activeLayer === null}
          className={`flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
            activeLayer === null ? 'bg-slate-900 text-white shadow-sm dark:bg-teal-500 dark:text-slate-950' : 'glass-panel'
          }`}
        >
          <Compass className="h-3.5 w-3.5" />
          <span>Alle</span>
        </button>
        {ALL_CHIPS.map((m) => chip(m, true))}
      </nav>
    </header>
  );
}
