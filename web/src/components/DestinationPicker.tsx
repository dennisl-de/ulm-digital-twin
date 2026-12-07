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
  Crosshair,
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
  const dark = theme === 'dark';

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
        className={`inline-flex w-full min-w-[195px] max-w-[260px] items-center gap-2 rounded-xl border px-3 py-2 text-[13px] font-medium transition sm:min-w-[230px] ${
          dark
            ? 'border-slate-700 bg-slate-900 text-slate-100 hover:border-teal-500/60'
            : 'border-[#dfe5e7] bg-[#f8fafa] text-[#1f2e34] hover:border-[#b9c8cc] hover:bg-white'
        }`}
        title="Zieladresse, POI oder Kartenpunkt wählen"
      >
        <Search
          className={`h-4 w-4 shrink-0 ${
            dark ? 'text-teal-400' : 'text-[#6c7b82]'
          }`}
        />
        <span className="truncate">
          <span className={dark ? 'text-slate-400' : 'text-[#6c7b82]'}>Ziel: </span>
          <span className="font-semibold">{destination.shortName}</span>
        </span>
      </button>

      {open && (
        <div
          className={`absolute top-full right-0 z-50 mt-2 w-[310px] rounded-2xl border p-3.5 shadow-xl sm:w-[350px] ${
            dark
              ? 'border-slate-700 bg-slate-900/98 text-slate-100 backdrop-blur'
              : 'border-[#e2e8ea] bg-white text-[#142024]'
          }`}
        >
          <div className="flex items-center justify-between">
            <p
              className={`text-xs font-semibold ${
                dark ? 'text-slate-300' : 'text-[#55646b]'
              }`}
            >
              Wohin möchtest du?
            </p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className={`rounded-md p-1 transition ${
                dark
                  ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                  : 'text-[#7b8a91] hover:bg-[#f2f5f6] hover:text-[#142024]'
              }`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="relative mt-2">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#7b8a91]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Adresse, POI oder Ziel in Ulm / Neu-Ulm..."
              className={`w-full rounded-xl border py-2 pr-8 pl-8 text-xs focus:outline-none ${
                dark
                  ? 'border-slate-700 bg-slate-800 text-white placeholder:text-slate-500 focus:border-teal-500'
                  : 'border-[#dfe5e7] bg-[#f7f9fa] text-[#142024] placeholder:text-[#88969d] focus:border-[#0f6258] focus:bg-white'
              }`}
              autoFocus
            />
            {searching && (
              <Loader2 className="absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-[#0f6258]" />
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              onToggleMapPick();
              setOpen(false);
            }}
            className={`mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
              isPickingOnMap
                ? 'border-[#0f6258] bg-[#0f6258] text-white'
                : dark
                  ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'border-[#dfe5e7] bg-white text-[#27373e] hover:bg-[#f5f8f8]'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            Ziel auf 3D-Karte anklicken
          </button>

          {query.trim().length >= 2 && (
            <div
              className={`mt-2.5 border-t pt-2 ${
                dark ? 'border-slate-800' : 'border-[#edf1f2]'
              }`}
            >
              <p className="mb-1 text-[11px] font-medium text-[#75848c]">
                OpenStreetMap-Treffer
              </p>
              {searchResults.length === 0 && !searching ? (
                <p className="py-1.5 text-xs text-[#75848c]">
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
                        dark ? 'hover:bg-slate-800' : 'hover:bg-[#f2f7f6]'
                      }`}
                    >
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0f6258]" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold">{item.label}</p>
                        {item.subtitle && (
                          <p className="truncate text-[11px] text-[#75848c]">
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

          <div
            className={`mt-2.5 border-t pt-2.5 ${
              dark ? 'border-slate-800' : 'border-[#edf1f2]'
            }`}
          >
            <p className="mb-1.5 text-[11px] font-medium text-[#75848c]">
              Beliebte Ziele (Ulm &amp; Neu-Ulm)
            </p>
            <div className="grid grid-cols-2 gap-1.5">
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
                    className={`rounded-xl border px-2.5 py-2 text-left transition ${
                      selected
                        ? dark
                          ? 'border-teal-500/60 bg-teal-500/15 text-teal-100'
                          : 'border-[#b6dbd5] bg-[#ebf5f3] text-[#0f6258]'
                        : dark
                          ? 'border-slate-800 bg-slate-800/70 text-slate-200 hover:border-slate-600'
                          : 'border-[#edf1f2] bg-[#f8fafa] text-[#27373e] hover:border-[#cfdadd]'
                    }`}
                  >
                    <p className="truncate text-xs font-semibold">{meta.shortName}</p>
                    <p className="truncate text-[10px] text-[#75848c]">{meta.subtitle}</p>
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
