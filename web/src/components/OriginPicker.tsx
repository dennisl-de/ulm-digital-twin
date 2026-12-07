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
          className={`inline-flex max-w-[195px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition sm:max-w-[230px] ${
            origin
              ? dark
                ? 'border-teal-500/50 bg-teal-500/15 text-teal-200 hover:bg-teal-500/25'
                : 'border-[#b6dbd5] bg-[#ebf5f3] text-[#0f6258] hover:bg-[#dff0ed]'
              : dark
                ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-teal-500/50'
                : 'border-[#dfe5e7] bg-white text-[#3b4b52] hover:border-[#b9c8cc] hover:bg-[#f8fafa]'
          }`}
          title="Startpunkt für Anfahrtszeit, Parkhaus-Wahl & nächste SWU-Haltestelle"
        >
          <MapPin
            className={`h-3.5 w-3.5 shrink-0 ${
              origin
                ? dark
                  ? 'text-teal-300'
                  : 'text-[#0f6258]'
                : 'text-[#75848c]'
            }`}
          />
          <span className="truncate">
            {origin ? `Start: ${origin.label}` : 'Route ab Startpunkt'}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
        </button>

        <button
          type="button"
          onClick={handleUseGps}
          disabled={gpsLoading}
          title="GPS-Standort lokal als Start setzen"
          className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-xs font-medium transition disabled:opacity-60 ${
            dark
              ? 'border-slate-700 bg-slate-900 text-teal-300 hover:border-teal-500/50'
              : 'border-[#dfe5e7] bg-white text-[#3b4b52] hover:border-[#b9c8cc] hover:bg-[#f8fafa]'
          }`}
        >
          {gpsLoading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <LocateFixed className="h-3.5 w-3.5 text-[#0f6258]" />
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
                ? 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
                : 'border-[#dfe5e7] bg-white text-[#75848c] hover:text-[#142024]'
            }`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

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
              Von wo startest du?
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
              placeholder="Adresse, Stadtteil oder Ort (Pfuhl, Senden)..."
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

          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleUseGps}
              disabled={gpsLoading}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                dark
                  ? 'border-teal-500/40 bg-teal-500/15 text-teal-200 hover:bg-teal-500/25'
                  : 'border-[#b6dbd5] bg-[#ebf5f3] text-[#0f6258] hover:bg-[#dff0ed]'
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
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                isPickingOnMap
                  ? 'border-[#0f6258] bg-[#0f6258] text-white'
                  : dark
                    ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    : 'border-[#dfe5e7] bg-white text-[#27373e] hover:bg-[#f5f8f8]'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              Auf Karte klicken
            </button>
          </div>

          {gpsError && (
            <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
              {gpsError}
            </p>
          )}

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
                        onSelectOrigin(item);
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
              Start-Presets (Ulm, Neu-Ulm &amp; Umland)
            </p>
            <div className="grid max-h-48 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">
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
                    className={`rounded-xl border px-2.5 py-1.5 text-left transition ${
                      selected
                        ? dark
                          ? 'border-teal-500/60 bg-teal-500/15 text-teal-100'
                          : 'border-[#b6dbd5] bg-[#ebf5f3] text-[#0f6258]'
                        : dark
                          ? 'border-slate-800 bg-slate-800/70 text-slate-200 hover:border-slate-600'
                          : 'border-[#edf1f2] bg-[#f8fafa] text-[#27373e] hover:border-[#cfdadd]'
                    }`}
                  >
                    <p className="truncate text-xs font-semibold">{preset.label}</p>
                    {preset.subtitle && (
                      <p className="truncate text-[10px] text-[#75848c]">
                        {preset.subtitle}
                      </p>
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
