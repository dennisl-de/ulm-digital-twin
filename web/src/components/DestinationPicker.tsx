'use client';

import { useEffect, useRef, useState } from 'react';
import { ULM_DESTINATIONS } from '@/lib/data/ulm-catalog';
import type {
  DestinationId,
  MapTheme,
  OriginPoint,
  RouteDestination,
} from '@/lib/types';
import {
  ChevronDown,
  Crosshair,
  Flag,
  Loader2,
  MapPin,
  Search,
  X,
} from 'lucide-react';

const DEST_PRESET_IDS: DestinationId[] = [
  'muenster',
  'bahnhof',
  'neu-ulm',
  'ccu',
  'uni',
];

export function destinationFromPreset(id: DestinationId): RouteDestination {
  const meta = ULM_DESTINATIONS[id];
  return {
    id: `preset-${meta.id}`,
    label: meta.name,
    shortName: meta.shortName,
    subtitle: meta.subtitle,
    lat: meta.lat,
    lon: meta.lon,
    city: meta.city,
    presetId: meta.id,
    preferredHubNumber: meta.preferredHubNumber,
    kind: 'preset',
  };
}

interface DestinationPickerProps {
  destination: RouteDestination;
  theme: MapTheme;
  isPickingOnMap: boolean;
  onSelectDestination: (destination: RouteDestination) => void;
  onToggleMapPick: () => void;
}

export function DestinationPicker({
  destination,
  theme,
  isPickingOnMap,
  onSelectDestination,
  onToggleMapPick,
}: DestinationPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<OriginPoint[]>([]);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dark = theme !== 'daylight';

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data: { results?: OriginPoint[] } = await res.json();
        setSearchResults(data.results ?? []);
      } catch {
        // ignore abort
      } finally {
        setSearching(false);
      }
    }, 320);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  return (
    <div ref={panelRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex max-w-[215px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition sm:max-w-[250px] ${
          dark
            ? 'border-cyan-500/45 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25'
            : 'border-cyan-300 bg-cyan-50 text-cyan-950 hover:bg-cyan-100/70'
        }`}
        title="Zieladresse, POI oder Kartenpunkt wählen"
      >
        <Flag className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
        <span className="truncate">Ziel: {destination.shortName}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
      </button>

      {open && (
        <div
          className={`absolute top-full left-0 z-50 mt-2 w-[310px] rounded-2xl border p-3 shadow-2xl sm:w-[350px] ${
            dark
              ? 'border-slate-700 bg-slate-900/98 text-slate-100 backdrop-blur'
              : 'border-slate-200 bg-white text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
              Wohin möchtest du?
            </p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md p-0.5 text-slate-400 hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="relative mt-2">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Adresse, POI oder Ziel in Ulm / Neu-Ulm..."
              className={`w-full rounded-xl border py-2 pr-8 pl-8 text-xs focus:outline-none ${
                dark
                  ? 'border-slate-700 bg-slate-800 text-white placeholder:text-slate-500 focus:border-cyan-500'
                  : 'border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:bg-white'
              }`}
              autoFocus
            />
            {searching && (
              <Loader2 className="absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-cyan-400" />
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              onToggleMapPick();
              setOpen(false);
            }}
            className={`mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold ${
              isPickingOnMap
                ? 'border-cyan-400 bg-cyan-500 text-slate-950'
                : dark
                  ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            Ziel auf 3D-Karte anklicken
          </button>

          {query.trim().length >= 2 && (
            <div className="mt-2.5 border-t border-slate-700/40 pt-2">
              <p className="mb-1 text-[10px] font-semibold text-slate-400 uppercase">
                OpenStreetMap-Treffer
              </p>
              {searchResults.length === 0 && !searching ? (
                <p className="py-1.5 text-xs text-slate-400">
                  Kein Treffer in der Region Ulm / Neu-Ulm.
                </p>
              ) : (
                <div className="space-y-1">
                  {searchResults.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectDestination({
                          id: item.id,
                          label: item.label,
                          shortName: item.label.slice(0, 24),
                          subtitle: item.subtitle,
                          lat: item.lat,
                          lon: item.lon,
                          kind: 'search',
                        });
                        setQuery('');
                        setOpen(false);
                      }}
                      className={`flex w-full items-start gap-2 rounded-xl px-2 py-1.5 text-left ${
                        dark ? 'hover:bg-slate-800' : 'hover:bg-slate-50'
                      }`}
                    >
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold">{item.label}</p>
                        {item.subtitle && (
                          <p className="truncate text-[11px] text-slate-400">
                            {item.subtitle}
                          </p>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="mt-2.5 border-t border-slate-700/40 pt-2">
            <p className="mb-1.5 text-[10px] font-semibold text-slate-400 uppercase">
              Schnell-Ziele (Ulm &amp; Neu-Ulm)
            </p>
            <div className="grid grid-cols-2 gap-1">
              {DEST_PRESET_IDS.map((id) => {
                const meta = ULM_DESTINATIONS[id];
                const selected = destination.presetId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      onSelectDestination(destinationFromPreset(id));
                      setOpen(false);
                    }}
                    className={`rounded-xl border px-2 py-1.5 text-left transition ${
                      selected
                        ? dark
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                          : 'border-cyan-500 bg-cyan-50 text-cyan-950'
                        : dark
                          ? 'border-slate-800 bg-slate-800/70 text-slate-200 hover:border-slate-600'
                          : 'border-slate-100 bg-slate-50 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <p className="truncate text-[11px] font-bold">{meta.shortName}</p>
                    <p className="truncate text-[10px] text-slate-400">{meta.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
