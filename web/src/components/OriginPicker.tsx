'use client';

import { useEffect, useRef, useState } from 'react';
import { ORIGIN_PRESETS } from '@/lib/data/ulm-catalog';
import type { MapTheme, OriginPoint } from '@/lib/types';
import {
  ChevronDown,
  Crosshair,
  Loader2,
  LocateFixed,
  MapPin,
  Search,
  X,
} from 'lucide-react';

interface OriginPickerProps {
  origin: OriginPoint | null;
  theme: MapTheme;
  isPickingOnMap: boolean;
  onSelectOrigin: (origin: OriginPoint | null) => void;
  onToggleMapPick: () => void;
}

export function OriginPicker({
  origin,
  theme,
  isPickingOnMap,
  onSelectOrigin,
  onToggleMapPick,
}: OriginPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<OriginPoint[]>([]);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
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

  const handleUseGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Browser unterstützt keinen Standortabruf.');
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        onSelectOrigin({
          id: 'gps-current',
          label: 'Mein Standort (GPS)',
          subtitle: `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          kind: 'gps',
        });
        setOpen(false);
      },
      (err) => {
        setGpsLoading(false);
        setGpsError(
          err.code === err.PERMISSION_DENIED
            ? 'Standortfreigabe abgelehnt — nutze Suche oder Preset.'
            : 'Standort konnte gerade nicht ermittelt werden.'
        );
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  };

  return (
    <div ref={panelRef} className="relative">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={`inline-flex max-w-[210px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition sm:max-w-[240px] ${
            origin
              ? dark
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                : 'border-emerald-300 bg-emerald-50 text-emerald-950 hover:bg-emerald-100/70'
              : dark
                ? 'border-slate-700 bg-slate-800/90 text-slate-200 hover:border-cyan-500/60'
                : 'border-slate-300 bg-white text-slate-700 hover:border-teal-400'
          }`}
          title="Startpunkt für Anfahrtszeit, Parkhaus-Wahl & nächste SWU-Haltestelle"
        >
          <MapPin
            className={`h-3.5 w-3.5 shrink-0 ${
              origin ? 'text-emerald-400' : dark ? 'text-slate-400' : 'text-slate-400'
            }`}
          />
          <span className="truncate">
            {origin ? `Start: ${origin.label}` : 'Startpunkt wählen'}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
        </button>

        <button
          type="button"
          onClick={handleUseGps}
          disabled={gpsLoading}
          title="GPS-Standort lokal als Start setzen"
          className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
            dark
              ? 'border-slate-700 bg-slate-800/90 text-cyan-300 hover:border-cyan-500/60'
              : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400'
          }`}
        >
          {gpsLoading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <LocateFixed className="h-3.5 w-3.5" />
          )}
          <span className="hidden xl:inline">GPS</span>
        </button>

        {origin && (
          <button
            type="button"
            onClick={() => onSelectOrigin(null)}
            aria-label="Startpunkt entfernen"
            className={`inline-flex items-center rounded-xl border p-1.5 transition ${
              dark
                ? 'border-slate-700 bg-slate-800 text-slate-400 hover:text-white'
                : 'border-slate-200 bg-white text-slate-400 hover:text-slate-700'
            }`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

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
              Von wo startest du?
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
              placeholder="Adresse, Stadtteil oder Ort (Pfuhl, Senden)..."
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

          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleUseGps}
              disabled={gpsLoading}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold ${
                dark
                  ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                  : 'border-teal-200 bg-teal-50 text-teal-900 hover:bg-teal-100/70'
              }`}
            >
              <LocateFixed className="h-3.5 w-3.5" />
              Mein Standort
            </button>
            <button
              type="button"
              onClick={() => {
                onToggleMapPick();
                setOpen(false);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold ${
                isPickingOnMap
                  ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                  : dark
                    ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              Auf Karte klicken
            </button>
          </div>

          {gpsError && (
            <p className="mt-2 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-[11px] text-amber-400">
              {gpsError}
            </p>
          )}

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
                        onSelectOrigin(item);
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
              Start-Presets (Ulm, Neu-Ulm &amp; Umland)
            </p>
            <div className="grid max-h-48 grid-cols-2 gap-1 overflow-y-auto pr-0.5">
              {ORIGIN_PRESETS.map((preset) => {
                const selected = origin?.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onSelectOrigin(preset);
                      setOpen(false);
                    }}
                    className={`rounded-xl border px-2 py-1.5 text-left transition ${
                      selected
                        ? dark
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                          : 'border-emerald-400 bg-emerald-50 text-emerald-950'
                        : dark
                          ? 'border-slate-800 bg-slate-800/70 text-slate-200 hover:border-slate-600'
                          : 'border-slate-100 bg-slate-50 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <p className="truncate text-[11px] font-bold">{preset.label}</p>
                    {preset.subtitle && (
                      <p className="truncate text-[10px] text-slate-400">{preset.subtitle}</p>
                    )}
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
