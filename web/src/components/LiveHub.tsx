'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Box, Info, Layers, LocateFixed, Moon, Pause, Play, Sun } from 'lucide-react';
import { WeatherIcon } from '@/components/BrandEmblem';
import { EntityKpiCard } from '@/components/EntityKpiCard';
import { InfoModal } from '@/components/InfoModal';
import { FuelSup, usePersistedDark } from '@/components/KpiPrimitives';
import { MapStage } from '@/components/MapStage';
import { PulseOverlay } from '@/components/PulseOverlay';
import { TopBar } from '@/components/TopBar';
import { extractActiveStops } from '@/lib/transit/interpolate';
import type {
  CityPulseResponse, FeedMeta, FuelKind, FullTripDetail, LayerId,
  LayerResponse, LiveVehiclesResponse, SelectedEntity,
} from '@/lib/types';

const EXPLORE_ALL: LayerId[] = ['transit', 'parking', 'charging', 'bikes', 'water', 'air', 'iot'];
const FUEL_LABELS: Record<FuelKind, string> = { e10: 'E10', e5: 'E5', diesel: 'Diesel' };
const LAYER_TTL_MS = 90_000;

export function LiveHub() {
  const { dark, hydrated, toggleDark } = usePersistedDark();
  const [is3D, setIs3D] = useState(false);
  const [aerial, setAerial] = useState(false);
  const [fuelKind, setFuelKind] = useState<FuelKind>('e10');
  const [activeLayer, setActiveLayer] = useState<LayerId | null>('transit');
  const [focusSeq, setFocusSeq] = useState(0);
  const [panTarget, setPanTarget] = useState<{ lon: number; lat: number; zoom?: number; seq: number } | null>(null);
  const [loadingLayers, setLoadingLayers] = useState<Set<LayerId>>(() => new Set(['transit']));
  const [layerErrors, setLayerErrors] = useState<Partial<Record<LayerId, boolean>>>({});
  const [vehiclesData, setVehiclesData] = useState<LiveVehiclesResponse | null>(null);
  const [liveVehicleCount, setLiveVehicleCount] = useState(0);
  const [layerData, setLayerData] = useState<Partial<Record<LayerId, LayerResponse>>>({});
  const [selected, setSelected] = useState<SelectedEntity | null>(null);
  const [selectedTrip, setSelectedTrip] = useState<FullTripDetail | null>(null);
  const [tripLoading, setTripLoading] = useState(false);
  const [tripError, setTripError] = useState(false);
  const [pulseOpen, setPulseOpen] = useState(false);
  const [pulse, setPulse] = useState<CityPulseResponse | null>(null);
  const [pulseLoading, setPulseLoading] = useState(false);
  const [pulseError, setPulseError] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [radarIdx, setRadarIdx] = useState(0);
  const [radarPlaying, setRadarPlaying] = useState(false);
  const [userPos, setUserPos] = useState<{ lon: number; lat: number } | null>(null);
  const [flyToUserSeq, setFlyToUserSeq] = useState(0);
  const fetchedAtRef = useRef<Map<LayerId, number>>(new Map());
  const layerAbortRef = useRef<Map<LayerId, AbortController>>(new Map());
  const vehiclesAbortRef = useRef<AbortController | null>(null);
  const pulseAbortRef = useRef<AbortController | null>(null);
  const pulseInFlightRef = useRef(false);
  const tripAbortRef = useRef<AbortController | null>(null);

  // Abort all in-flight fetches on unmount
  useEffect(() => () => {
    vehiclesAbortRef.current?.abort();
    vehiclesAbortRef.current = null;
    pulseAbortRef.current?.abort();
    pulseAbortRef.current = null;
    tripAbortRef.current?.abort();
    tripAbortRef.current = null;
    for (const ctrl of layerAbortRef.current.values()) ctrl.abort();
    layerAbortRef.current.clear();
    pulseInFlightRef.current = false;
  }, []);

  // Global Escape handler to close active overlays cleanly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (infoOpen) setInfoOpen(false);
      else if (pulseOpen) setPulseOpen(false);
      else if (selected) { setSelected(null); setSelectedTrip(null); setTripError(false); setTripLoading(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [infoOpen, pulseOpen, selected]);

  const visibleLayers = useMemo<Set<LayerId>>(
    () => (activeLayer === null ? new Set(EXPLORE_ALL) : new Set([activeLayer])),
    [activeLayer]
  );

  // Client-derived live bus & tram stops (zero extra API call!)
  const activeStops = useMemo(
    () => (vehiclesData ? extractActiveStops(vehiclesData.segments, Date.now()) : []),
    [vehiclesData]
  );

  const loadVehicles = useCallback(async () => {
    vehiclesAbortRef.current?.abort();
    const ctrl = new AbortController();
    vehiclesAbortRef.current = ctrl;
    setLoadingLayers((prev) => new Set(prev).add('transit'));
    try {
      const res = await fetch('/api/live/vehicles', { signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as LiveVehiclesResponse;
      if (vehiclesAbortRef.current === ctrl) {
        setVehiclesData(json);
        fetchedAtRef.current.set('transit', Date.now());
        setLayerErrors((prev) => (prev.transit ? { ...prev, transit: false } : prev));
      }
    } catch (err) {
      if (ctrl.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) return;
      if (vehiclesAbortRef.current === ctrl) {
        setLayerErrors((prev) => ({ ...prev, transit: true }));
      }
    } finally {
      if (vehiclesAbortRef.current === ctrl) {
        vehiclesAbortRef.current = null;
        setLoadingLayers((prev) => { if (!prev.has('transit')) return prev; const n = new Set(prev); n.delete('transit'); return n; });
      }
    }
  }, []);

  const fetchPulse = useCallback(async () => {
    if (pulseInFlightRef.current) return;
    pulseInFlightRef.current = true;
    const ctrl = new AbortController();
    pulseAbortRef.current = ctrl;
    setPulseLoading(true);
    setPulseError(false);
    try {
      const res = await fetch('/api/live/pulse', { signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as CityPulseResponse;
      if (pulseAbortRef.current === ctrl) setPulse(json);
    } catch (err) {
      if (ctrl.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) return;
      if (pulseAbortRef.current === ctrl) setPulseError(true);
    } finally {
      if (pulseAbortRef.current === ctrl) {
        pulseAbortRef.current = null;
        pulseInFlightRef.current = false;
        setPulseLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadVehicles();
    const timer = window.setInterval(() => { if (!document.hidden) void loadVehicles(); }, 60_000);
    return () => window.clearInterval(timer);
  }, [loadVehicles]);

  useEffect(() => {
    const t = window.setTimeout(() => { void fetchPulse(); }, 500);
    return () => window.clearTimeout(t);
  }, [fetchPulse]);

  const requestLocation = useCallback((fly: boolean) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => { setUserPos({ lon: pos.coords.longitude, lat: pos.coords.latitude }); if (fly) setFlyToUserSeq((n) => n + 1); },
      () => {},
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 120_000 }
    );
  }, []);

  const loadLayer = useCallback(async (id: LayerId) => {
    if (id === 'transit') return loadVehicles();
    layerAbortRef.current.get(id)?.abort();
    const ctrl = new AbortController();
    layerAbortRef.current.set(id, ctrl);
    setLoadingLayers((prev) => new Set(prev).add(id));
    setLayerErrors((prev) => (prev[id] ? { ...prev, [id]: false } : prev));
    try {
      const res = await fetch(`/api/live/layer/${id}`, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as LayerResponse;
      if (layerAbortRef.current.get(id) === ctrl) {
        setLayerData((prev) => ({ ...prev, [id]: json }));
        fetchedAtRef.current.set(id, Date.now());
      }
    } catch (err) {
      if (ctrl.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) return;
      if (layerAbortRef.current.get(id) === ctrl) {
        setLayerErrors((prev) => ({ ...prev, [id]: true }));
      }
    } finally {
      if (layerAbortRef.current.get(id) === ctrl) {
        layerAbortRef.current.delete(id);
        setLoadingLayers((prev) => { const n = new Set(prev); n.delete(id); return n; });
      }
    }
  }, [loadVehicles]);

  const isLayerStale = useCallback((id: LayerId) => {
    const ts = fetchedAtRef.current.get(id);
    return ts === undefined || Date.now() - ts > LAYER_TTL_MS;
  }, []);

  const handleSelectLayer = useCallback((id: LayerId | null) => {
    setSelected(null); setSelectedTrip(null); setTripError(false); setTripLoading(false); setPulseOpen(false); setRadarPlaying(false);
    setActiveLayer(id);
    setFocusSeq((n) => n + 1);
    if (id !== null) {
      if (isLayerStale(id)) void loadLayer(id);
    } else {
      for (const lid of EXPLORE_ALL) if (lid !== 'transit' && isLayerStale(lid)) void loadLayer(lid);
    }
  }, [isLayerStale, loadLayer]);

  const fetchTrip = useCallback((tripId: string) => {
    tripAbortRef.current?.abort();
    const ctrl = new AbortController();
    tripAbortRef.current = ctrl;
    setSelectedTrip(null);
    setTripLoading(true);
    setTripError(false);
    fetch(`/api/live/trip?tripId=${encodeURIComponent(tripId)}`, { signal: ctrl.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<FullTripDetail>;
      })
      .then((d) => { if (tripAbortRef.current === ctrl) setSelectedTrip(d); })
      .catch((err) => {
        if (ctrl.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) return;
        if (tripAbortRef.current === ctrl) setTripError(true);
      })
      .finally(() => {
        if (tripAbortRef.current === ctrl) {
          tripAbortRef.current = null;
          setTripLoading(false);
        }
      });
  }, []);

  // Race-safe full trip fetch keyed on selected vehicle tripId
  const selectedTripId = selected?.kind === 'vehicle' ? selected.data.tripId : null;
  useEffect(() => {
    if (!selectedTripId) {
      tripAbortRef.current?.abort();
      tripAbortRef.current = null;
      setSelectedTrip(null);
      setTripLoading(false);
      setTripError(false);
      return;
    }
    fetchTrip(selectedTripId);
    return () => {
      tripAbortRef.current?.abort();
      tripAbortRef.current = null;
    };
  }, [selectedTripId, fetchTrip]);

  useEffect(() => {
    if (activeLayer !== 'airspace' && activeLayer !== 'traffic') return;
    const t = window.setInterval(() => { if (!document.hidden) void loadLayer(activeLayer); }, 20_000);
    return () => window.clearInterval(t);
  }, [activeLayer, loadLayer]);

  const radarFrames = layerData.weather?.weather?.radarFrames ?? [];
  useEffect(() => { if (radarFrames.length > 0) setRadarIdx(radarFrames.length - 1); }, [radarFrames.length]);
  useEffect(() => {
    if (!radarPlaying || radarFrames.length < 2) return;
    const t = window.setInterval(() => setRadarIdx((i) => (i + 1) % radarFrames.length), 900);
    return () => window.clearInterval(t);
  }, [radarPlaying, radarFrames.length]);
  const activeRadarFrame = radarFrames[radarIdx] ?? null;

  const togglePulse = useCallback(() => {
    const next = !pulseOpen;
    setPulseOpen(next);
    if (next && !pulse) void fetchPulse();
  }, [pulseOpen, pulse, fetchPulse]);

  const counts = useMemo<Partial<Record<LayerId, number>>>(() => ({
    transit: liveVehicleCount,
    traffic: layerData.traffic?.traffic?.corridors.filter((c) => c.severity === 'jam').length,
    parking: layerData.parking?.parking?.filter((g) => g.isLive).length,
    fuel: layerData.fuel?.fuel?.stations.length,
    charging: layerData.charging?.charging?.length,
    bikes: layerData.bikes?.bikes?.length,
    water: layerData.water?.water?.length,
    air: layerData.air?.air?.stations.length,
    airspace: layerData.airspace?.airspace?.length,
    roadworks: layerData.roadworks?.roadworks?.length,
    iot: layerData.iot?.iot?.nodes.length,
  }), [liveVehicleCount, layerData]);

  const allFeeds = useMemo<FeedMeta[]>(() => {
    const map = new Map<string, FeedMeta>();
    for (const f of pulse?.feeds ?? []) map.set(f.id, f);
    if (vehiclesData) map.set('transitous-live', { id: 'transitous-live', label: 'Transitous Live-ÖPNV & Bahn (DELFI/MobiData BW)', status: vehiclesData.segments.length ? 'live' : 'offline', count: liveVehicleCount, license: 'Open Data / CC BY-SA 4.0', updatedAtIso: vehiclesData.updatedAtIso });
    for (const resp of Object.values(layerData)) for (const f of resp?.meta ?? []) map.set(f.id, f);
    return Array.from(map.values());
  }, [vehiclesData, liveVehicleCount, pulse, layerData]);

  const topicRibbon = useMemo(() => {
    if (!activeLayer || activeLayer === 'transit' || activeLayer === 'weather' || activeLayer === 'fuel') return null;
    if (activeLayer === 'traffic' && layerData.traffic?.traffic) {
      const t = layerData.traffic.traffic;
      const lbl = t.state === 'zaeh' ? 'Zäh' : t.state === 'stau' ? 'Stau' : 'Frei';
      return `Verkehr: ${lbl} · Ø +${Math.round(t.busAvgDelaySec / 60)} min Bus · ${t.corridors.filter((c) => c.severity === 'jam').length} Stau-Abschnitte`;
    }
    if (activeLayer === 'parking' && layerData.parking?.parking) {
      const live = layerData.parking.parking.filter((g) => g.isLive && g.vacant !== null);
      return `${live.reduce((s, g) => s + (g.vacant ?? 0), 0).toLocaleString('de-DE')} freie Plätze · ${live.length} Ulmer Parkhäuser`;
    }
    if (activeLayer === 'bikes' && layerData.bikes?.bikes) {
      const total = layerData.bikes.bikes.filter((b) => b.kind === 'counter').reduce((s, c) => s + (c.latestCount ?? 0), 0);
      return `${total.toLocaleString('de-DE')} Räder/Tag · ${layerData.bikes.bikes.filter((b) => b.kind === 'swu2go').length} swu2go Stationen`;
    }
    if (activeLayer === 'water' && layerData.water?.water) {
      const donau = layerData.water.water.find((w) => w.levelCm !== null);
      const blau = layerData.water.water.find((w) => w.waterTempC !== null);
      const parts = [donau ? `Donau ${donau.levelCm} cm (Stufe ${donau.floodClass})` : null, blau?.waterTempC != null ? `Blau ${String(blau.waterTempC).replace('.', ',')} °C` : null].filter(Boolean);
      return parts.join(' · ') || null;
    }
    if (activeLayer === 'air' && layerData.air?.air) {
      const a = layerData.air.air;
      return `AQI ${a.aqiEu ?? '—'} · PM2.5 ${a.pm25Mean != null ? String(a.pm25Mean).replace('.', ',') : '—'} µg/m³ · Gamma ${a.odlMeanUsv?.toFixed(2).replace('.', ',') ?? '—'} µSv/h`;
    }
    if (activeLayer === 'roadworks' && layerData.roadworks?.roadworks) {
      return `${layerData.roadworks.roadworks.length} Baustellen · ${layerData.roadworks.roadworks.filter((r) => r.severity === 'closure').length} Vollsperrungen`;
    }
    if (activeLayer === 'iot' && layerData.iot?.iot) {
      const e = layerData.iot.iot.energy;
      return e.spotPriceCtKwh !== null ? `Strom ${e.spotPriceCtKwh.toFixed(1).replace('.', ',')} ct/kWh · ${Math.round(e.renewableSharePct ?? 0)} % Öko` : `${layerData.iot.iot.nodes.length} Sensoren`;
    }
    return null;
  }, [activeLayer, layerData]);

  const fuelData = activeLayer === 'fuel' ? layerData.fuel?.fuel : null;
  const activeFuelCheapest = fuelKind === 'diesel' ? fuelData?.cheapestDiesel : fuelKind === 'e5' ? fuelData?.cheapestE5 : fuelData?.cheapestE10;
  const activeFuelAdvice = fuelData?.advice?.[fuelKind] ?? null;
  const weatherData = activeLayer === 'weather' ? layerData.weather?.weather : null;
  const activeLayerError = activeLayer !== null && Boolean(layerErrors[activeLayer]);
  const activeLayerLoading = activeLayer !== null && loadingLayers.has(activeLayer);
  const matchedTrip = selected?.kind === 'vehicle' && selectedTrip?.tripId === selected.data.tripId ? selectedTrip : null;

  return (
    <main className={`relative h-dvh w-screen overflow-hidden ${dark ? 'dark-surface' : ''}`}>
      {hydrated ? (
        <MapStage
          dark={dark} is3D={is3D} aerial={aerial} fuelKind={fuelKind}
          activeLayer={activeLayer} visibleLayers={visibleLayers}
          vehiclesData={vehiclesData} activeStops={activeStops} layerData={layerData}
          selected={selected} selectedTrip={matchedTrip}
          radarFramePath={activeRadarFrame?.path ?? null}
          userPos={userPos} flyToUserSeq={flyToUserSeq} focusSeq={focusSeq} panTarget={panTarget}
          onSelect={setSelected} onActiveVehicleCount={setLiveVehicleCount}
        />
      ) : (
        <div className="h-full w-full" style={{ background: 'var(--bg)' }} aria-hidden="true" />
      )}

      <TopBar activeLayer={activeLayer} loadingLayers={loadingLayers} counts={counts} pulseOpen={pulseOpen} onSelectLayer={handleSelectLayer} onTogglePulse={togglePulse} />

      {activeLayerError && activeLayer && !activeLayerLoading && !pulseOpen && !(activeLayer === 'fuel' && fuelData) ? (
        <div className="pointer-events-auto fixed left-3 top-28 z-20 sm:top-16">
          <button
            type="button"
            onClick={() => void loadLayer(activeLayer)}
            className="glass-panel flex cursor-pointer items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold text-rose-700 ring-1 ring-rose-500/35 transition hover:bg-rose-500/10 dark:text-rose-300"
          >
            <span className="h-2 w-2 rounded-full bg-rose-500" />
            <span>Daten nicht erreichbar · Erneut laden</span>
          </button>
        </div>
      ) : topicRibbon && !pulseOpen ? (
        <div className="pointer-events-none fixed left-3 top-28 z-20 sm:top-16">
          <div className="glass-panel tabular rounded-full px-3.5 py-1.5 text-xs font-bold">{topicRibbon}</div>
        </div>
      ) : null}

      {activeLayer === 'fuel' && fuelData && !pulseOpen ? (
        <div className="pointer-events-auto fixed left-3 right-16 top-28 z-20 flex flex-wrap items-center gap-2 sm:right-auto sm:top-16">
          <div className="glass-panel flex items-center gap-0.5 rounded-full p-1">
            {(['e10', 'e5', 'diesel'] as const).map((fk) => (
              <button key={fk} type="button" onClick={() => setFuelKind(fk)} className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-bold transition ${fuelKind === fk ? 'bg-orange-600 text-white shadow-xs' : 'opacity-70 hover:opacity-100'}`}>
                {FUEL_LABELS[fk]}
              </button>
            ))}
          </div>
          {activeLayerError && !activeLayerLoading ? (
            <button
              type="button"
              onClick={() => void loadLayer('fuel')}
              className="glass-panel flex cursor-pointer items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold text-rose-700 ring-1 ring-rose-500/35 transition hover:bg-rose-500/10 dark:text-rose-300"
            >
              <span className="h-2 w-2 rounded-full bg-rose-500" />
              <span>Daten nicht erreichbar · Erneut laden</span>
            </button>
          ) : activeFuelCheapest != null ? (
            <Link href="/zahlen?tab=fuel" className="glass-panel tabular flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold transition hover:opacity-90">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span>
                ab <FuelSup val={activeFuelCheapest} />
                {activeFuelAdvice ? (activeFuelAdvice.action === 'now' ? ' · Jetzt günstig' : ` · Bestzeit ca. ${String(activeFuelAdvice.bestHour).padStart(2, '0')}:00 (−${activeFuelAdvice.potentialSavingsCt} ct)`) : ''}
              </span>
            </Link>
          ) : null}
        </div>
      ) : null}

      {weatherData && !selected && !pulseOpen ? (
        <section aria-label="Wetter & Regenradar" className="glass-panel pointer-events-auto fixed bottom-9 left-3 right-16 z-30 max-w-xl rounded-2xl p-3.5 sm:bottom-4 sm:right-auto sm:w-[460px]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <WeatherIcon icon={weatherData.icon} className="h-10 w-10" />
              <div>
                <div className="tabular flex items-baseline gap-2">
                  <span className="text-2xl font-black leading-none">{weatherData.tempC !== null ? `${String(weatherData.tempC).replace('.', ',')}°` : '—'}</span>
                  <span className="text-xs font-semibold opacity-70">{weatherData.windKmh ?? '—'} km/h · AQI {weatherData.aqiEu ?? '—'}</span>
                </div>
                <div className="mt-0.5 text-[11px] font-medium opacity-65">
                  Regen (2h): {weatherData.rainProbNext2h ?? 0} % · UV {weatherData.uvIndex != null ? String(weatherData.uvIndex).replace('.', ',') : '0'}
                </div>
              </div>
            </div>
            {radarFrames.length >= 2 ? (
              <button type="button" onClick={() => setRadarPlaying((p) => !p)} className="flex cursor-pointer items-center gap-1.5 rounded-full bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-blue-700">
                {radarPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span className="tabular">{activeRadarFrame ? new Date(activeRadarFrame.timeIso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }) : 'Radar'}</span>
              </button>
            ) : null}
          </div>
          {weatherData.hourly.length > 0 ? (
            <div className="no-scrollbar scroll-fade-x mt-3 flex gap-1.5 overflow-x-auto pb-0.5 pr-6">
              {weatherData.hourly.map((h) => (
                <div key={h.timeIso} className="flex min-w-[48px] flex-col items-center rounded-xl bg-black/[0.04] px-1.5 py-1.5 dark:bg-white/[0.07]">
                  <span className="tabular text-[10px] font-semibold opacity-65">{h.hourLabel}</span>
                  <WeatherIcon icon={h.icon} className="my-1 h-4 w-4" />
                  <span className="tabular text-xs font-bold">{Math.round(h.tempC)}°</span>
                  <span className="tabular text-[10px] font-semibold text-blue-600 dark:text-sky-400">{h.rainProbPct} %</span>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {pulseOpen ? (
        <PulseOverlay
          pulse={pulse}
          liveVehicleCount={liveVehicleCount}
          loading={pulseLoading}
          error={pulseError}
          onRetry={() => void fetchPulse()}
          onClose={() => setPulseOpen(false)}
          onJumpLayer={handleSelectLayer}
        />
      ) : null}

      {selected ? (
        <EntityKpiCard
          entity={selected}
          fuelKind={fuelKind}
          tripDetail={matchedTrip}
          tripLoading={selected.kind === 'vehicle' ? tripLoading : false}
          tripError={selected.kind === 'vehicle' ? tripError : false}
          onRetryTrip={selected.kind === 'vehicle' ? () => fetchTrip(selected.data.tripId) : undefined}
          onFocusPoint={(lon, lat, zoom) => setPanTarget((p) => ({ lon, lat, zoom, seq: (p?.seq ?? 0) + 1 }))}
          onClose={() => { setSelected(null); setSelectedTrip(null); setTripError(false); setTripLoading(false); }}
        />
      ) : null}

      <div className="pointer-events-auto fixed bottom-10 right-3 z-30 flex flex-col gap-1.5">
        <CtrlBtn label="Mein Standort" active={Boolean(userPos)} onClick={() => requestLocation(true)}><LocateFixed className="h-4 w-4" /></CtrlBtn>
        <CtrlBtn label={is3D ? '2D Ansicht' : '3D Gebäude & Busse'} active={is3D} onClick={() => setIs3D((v) => !v)}><Box className="h-4 w-4" /></CtrlBtn>
        <CtrlBtn label="Luftbild (DOP20)" active={aerial} onClick={() => setAerial((v) => !v)}><Layers className="h-4 w-4" /></CtrlBtn>
        <CtrlBtn label={dark ? 'Hell' : 'Dunkel'} active={dark} onClick={toggleDark}>{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</CtrlBtn>
        <CtrlBtn label="Datenquellen & Info" active={infoOpen} onClick={() => setInfoOpen(true)}><Info className="h-4 w-4" /></CtrlBtn>
      </div>

      {infoOpen ? <InfoModal feeds={allFeeds} realTimeRatio={vehiclesData?.realTimeRatio ?? 0} onClose={() => setInfoOpen(false)} /> : null}
    </main>
  );
}

const CtrlBtn = ({ label, active, onClick, children }: { label: string; active: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" title={label} aria-label={label} aria-pressed={active} onClick={onClick}
    className={`glass-panel flex h-11 w-11 sm:h-10 sm:w-10 cursor-pointer items-center justify-center rounded-xl transition ${active ? 'text-teal-600 ring-2 ring-teal-500 dark:text-teal-400' : 'hover:opacity-90'}`}>
    {children}
  </button>
);
