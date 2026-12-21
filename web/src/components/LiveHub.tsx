'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Box, Info, Layers, LocateFixed, Moon, Pause, Play, Sun } from 'lucide-react';
import { WeatherIcon } from '@/components/BrandEmblem';
import { EntityKpiCard } from '@/components/EntityKpiCard';
import { InfoModal } from '@/components/InfoModal';
import { MapStage } from '@/components/MapStage';
import { PulseOverlay } from '@/components/PulseOverlay';
import { TopBar } from '@/components/TopBar';
import type {
  CityPulseResponse,
  FeedMeta,
  FuelKind,
  FullTripDetail,
  LayerId,
  LayerResponse,
  LiveVehiclesResponse,
  SelectedEntity,
} from '@/lib/types';

const EXPLORE_ALL_LAYERS: LayerId[] = ['transit', 'parking', 'charging', 'bikes', 'water', 'air', 'iot'];
const FUEL_LABELS: Record<FuelKind, string> = { e10: 'E10', e5: 'E5', diesel: 'Diesel' };

export function LiveHub() {
  const [dark, setDark] = useState(false);
  const [is3D, setIs3D] = useState(false);
  const [aerial, setAerial] = useState(false);
  const [fuelKind, setFuelKind] = useState<FuelKind>('e10');

  const [activeLayer, setActiveLayer] = useState<LayerId | null>('transit');
  const [focusSeq, setFocusSeq] = useState(0);
  const [loadingLayers, setLoadingLayers] = useState<Set<LayerId>>(() => new Set(['transit']));
  const [vehiclesData, setVehiclesData] = useState<LiveVehiclesResponse | null>(null);
  const [liveVehicleCount, setLiveVehicleCount] = useState(0);
  const [layerData, setLayerData] = useState<Partial<Record<LayerId, LayerResponse>>>({});

  const [selected, setSelected] = useState<SelectedEntity | null>(null);
  const [selectedTrip, setSelectedTrip] = useState<FullTripDetail | null>(null);
  const [pulseOpen, setPulseOpen] = useState(false);
  const [pulse, setPulse] = useState<CityPulseResponse | null>(null);
  const [pulseLoading, setPulseLoading] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const [radarIdx, setRadarIdx] = useState(0);
  const [radarPlaying, setRadarPlaying] = useState(false);

  const [userPos, setUserPos] = useState<{ lon: number; lat: number } | null>(null);
  const [flyToUserSeq, setFlyToUserSeq] = useState(0);
  const fetchedOnceRef = useRef<Set<LayerId>>(new Set());

  const visibleLayers = useMemo<Set<LayerId>>(
    () => (activeLayer === null ? new Set(EXPLORE_ALL_LAYERS) : new Set([activeLayer])),
    [activeLayer]
  );

  const loadVehicles = useCallback(async () => {
    try {
      const res = await fetch('/api/live/vehicles');
      if (res.ok) setVehiclesData((await res.json()) as LiveVehiclesResponse);
    } finally {
      setLoadingLayers((prev) => {
        if (!prev.has('transit')) return prev;
        const next = new Set(prev);
        next.delete('transit');
        return next;
      });
    }
  }, []);

  useEffect(() => {
    void loadVehicles();
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadVehicles();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [loadVehicles]);

  // Silent background prefetch of City-Pulse 500ms after mount
  useEffect(() => {
    const t = window.setTimeout(() => {
      fetch('/api/live/pulse')
        .then((r) => (r.ok ? (r.json() as Promise<CityPulseResponse>) : null))
        .then((data) => {
          if (data) setPulse(data);
        })
        .catch(() => {});
    }, 500);
    return () => window.clearTimeout(t);
  }, []);

  const requestLocation = useCallback((fly: boolean) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserPos({ lon: pos.coords.longitude, lat: pos.coords.latitude });
        if (fly) setFlyToUserSeq((n) => n + 1);
      },
      () => {},
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 120_000 }
    );
  }, []);

  useEffect(() => {
    requestLocation(false);
  }, [requestLocation]);

  const loadLayer = useCallback(
    async (id: LayerId) => {
      if (id === 'transit') return loadVehicles();
      setLoadingLayers((prev) => new Set(prev).add(id));
      try {
        const res = await fetch(`/api/live/layer/${id}`);
        if (!res.ok) return;
        const json = (await res.json()) as LayerResponse;
        setLayerData((prev) => ({ ...prev, [id]: json }));
        fetchedOnceRef.current.add(id);
      } finally {
        setLoadingLayers((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    },
    [loadVehicles]
  );

  const handleSelectLayer = useCallback(
    (id: LayerId | null) => {
      setSelected(null);
      setSelectedTrip(null);
      setPulseOpen(false);
      setRadarPlaying(false);
      setActiveLayer(id);
      if (id !== null) {
        setFocusSeq((n) => n + 1);
        if (!fetchedOnceRef.current.has(id)) void loadLayer(id);
      } else {
        for (const lid of EXPLORE_ALL_LAYERS) {
          if (lid !== 'transit' && !fetchedOnceRef.current.has(lid)) void loadLayer(lid);
        }
      }
    },
    [loadLayer]
  );

  useEffect(() => {
    if (selected?.kind !== 'vehicle') {
      setSelectedTrip(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/live/trip?tripId=${encodeURIComponent(selected.data.tripId)}`)
      .then((r) => (r.ok ? (r.json() as Promise<FullTripDetail>) : null))
      .then((detail) => {
        if (!cancelled && detail) setSelectedTrip(detail);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selected]);

  useEffect(() => {
    if (activeLayer !== 'airspace' && activeLayer !== 'traffic') return;
    const t = window.setInterval(() => {
      if (!document.hidden) void loadLayer(activeLayer);
    }, 20_000);
    return () => window.clearInterval(t);
  }, [activeLayer, loadLayer]);

  const radarFrames = layerData.weather?.weather?.radarFrames ?? [];
  useEffect(() => {
    if (radarFrames.length > 0) setRadarIdx(radarFrames.length - 1);
  }, [radarFrames.length]);

  useEffect(() => {
    if (!radarPlaying || radarFrames.length < 2) return;
    const t = window.setInterval(() => setRadarIdx((i) => (i + 1) % radarFrames.length), 900);
    return () => window.clearInterval(t);
  }, [radarPlaying, radarFrames.length]);

  const activeRadarFrame = radarFrames[radarIdx] ?? null;

  const togglePulse = useCallback(() => {
    setPulseOpen((open) => {
      const next = !open;
      if (next && !pulse) {
        setPulseLoading(true);
        fetch('/api/live/pulse')
          .then((r) => (r.ok ? (r.json() as Promise<CityPulseResponse>) : null))
          .then((data) => {
            if (data) setPulse(data);
          })
          .finally(() => setPulseLoading(false));
      }
      return next;
    });
  }, [pulse]);

  const counts = useMemo<Partial<Record<LayerId, number>>>(
    () => ({
      transit: liveVehicleCount,
      traffic: layerData.traffic?.traffic?.corridors.length,
      parking: layerData.parking?.parking?.length,
      fuel: layerData.fuel?.fuel?.stations.length,
      charging: layerData.charging?.charging?.length,
      bikes: layerData.bikes?.bikes?.length,
      water: layerData.water?.water?.length,
      air: layerData.air?.air?.stations.length,
      airspace: layerData.airspace?.airspace?.length,
      roadworks: layerData.roadworks?.roadworks?.length,
      iot: layerData.iot?.iot?.nodes.length,
    }),
    [liveVehicleCount, layerData]
  );

  const allFeeds = useMemo<FeedMeta[]>(() => {
    const map = new Map<string, FeedMeta>();
    for (const f of pulse?.feeds ?? []) map.set(f.id, f);
    if (vehiclesData) {
      map.set('transitous-live', {
        id: 'transitous-live',
        label: 'Transitous Live-ÖPNV & Bahn (DELFI/MobiData BW)',
        status: vehiclesData.segments.length > 0 ? 'live' : 'offline',
        count: liveVehicleCount,
        license: 'Open Data / CC BY-SA 4.0',
        updatedAtIso: vehiclesData.updatedAtIso,
      });
    }
    for (const resp of Object.values(layerData)) {
      for (const f of resp?.meta ?? []) map.set(f.id, f);
    }
    return Array.from(map.values());
  }, [vehiclesData, liveVehicleCount, pulse, layerData]);

  const topicRibbon = useMemo(() => {
    if (!activeLayer || activeLayer === 'transit' || activeLayer === 'weather' || activeLayer === 'fuel') return null;
    if (activeLayer === 'traffic' && layerData.traffic?.traffic) {
      const t = layerData.traffic.traffic;
      const jams = t.corridors.filter((c) => c.severity === 'jam').length;
      return `Verkehr: ${t.state.toUpperCase()} · Ø +${Math.round(t.busAvgDelaySec / 60)} min Bus · ${jams} Stau-Abschnitte`;
    }
    if (activeLayer === 'parking' && layerData.parking?.parking) {
      const live = layerData.parking.parking.filter((g) => g.isLive && g.vacant !== null);
      const free = live.reduce((s, g) => s + (g.vacant ?? 0), 0);
      return `${free.toLocaleString('de-DE')} freie Plätze in ${live.length} Ulmer Parkhäusern`;
    }
    if (activeLayer === 'bikes' && layerData.bikes?.bikes) {
      const counters = layerData.bikes.bikes.filter((b) => b.kind === 'counter');
      const swu = layerData.bikes.bikes.filter((b) => b.kind === 'swu2go');
      const total = counters.reduce((s, c) => s + (c.latestCount ?? 0), 0);
      return `${total.toLocaleString('de-DE')} Räder/Tag · ${swu.length} swu2go Stationen`;
    }
    if (activeLayer === 'water' && layerData.water?.water) {
      const donau = layerData.water.water.find((w) => w.levelCm !== null);
      const blau = layerData.water.water.find((w) => w.waterTempC !== null);
      return `Donau ${donau?.levelCm ?? '—'} cm (Stufe ${donau?.floodClass ?? 0}) · Blau ${blau?.waterTempC != null ? String(blau.waterTempC).replace('.', ',') : '—'} °C`;
    }
    if (activeLayer === 'air' && layerData.air?.air) {
      const a = layerData.air.air;
      return `AQI ${a.aqiEu ?? '—'} · PM2.5 ${a.pm25Mean != null ? String(a.pm25Mean).replace('.', ',') : '—'} µg/m³ · Gamma ${a.odlMeanUsv?.toFixed(2).replace('.', ',') ?? '—'} µSv/h`;
    }
    if (activeLayer === 'roadworks' && layerData.roadworks?.roadworks) {
      const closures = layerData.roadworks.roadworks.filter((r) => r.severity === 'closure').length;
      return `${layerData.roadworks.roadworks.length} Baustellen & Warnungen · ${closures} Vollsperrungen`;
    }
    if (activeLayer === 'iot' && layerData.iot?.iot) {
      const e = layerData.iot.iot.energy;
      return e.spotPriceCtKwh !== null
        ? `Strom ${e.spotPriceCtKwh.toFixed(1).replace('.', ',')} ct/kWh · ${Math.round(e.renewableSharePct ?? 0)}% Öko · ${layerData.iot.iot.nodes.length} Sensoren`
        : `${layerData.iot.iot.nodes.length} Live-Sensoren`;
    }
    return null;
  }, [activeLayer, layerData]);

  const fuelData = activeLayer === 'fuel' ? layerData.fuel?.fuel : null;
  const activeFuelCheapest =
    fuelKind === 'diesel' ? fuelData?.cheapestDiesel : fuelKind === 'e5' ? fuelData?.cheapestE5 : fuelData?.cheapestE10;
  const activeFuelAdvice = fuelData?.advice?.[fuelKind] ?? null;
  const weatherData = activeLayer === 'weather' ? layerData.weather?.weather : null;

  return (
    <main className={`relative h-dvh w-screen overflow-hidden ${dark ? 'dark-surface' : ''}`}>
      <MapStage
        dark={dark}
        is3D={is3D}
        aerial={aerial}
        fuelKind={fuelKind}
        activeLayer={activeLayer}
        visibleLayers={visibleLayers}
        vehiclesData={vehiclesData}
        layerData={layerData}
        selected={selected}
        selectedTrip={selectedTrip}
        radarFramePath={activeRadarFrame?.path ?? null}
        userPos={userPos}
        flyToUserSeq={flyToUserSeq}
        focusSeq={focusSeq}
        onSelect={setSelected}
        onActiveVehicleCount={setLiveVehicleCount}
      />

      <TopBar
        activeLayer={activeLayer}
        loadingLayers={loadingLayers}
        counts={counts}
        pulseOpen={pulseOpen}
        onSelectLayer={handleSelectLayer}
        onTogglePulse={togglePulse}
      />

      {topicRibbon && !pulseOpen ? (
        <div className="pointer-events-none fixed left-3 top-28 z-20 sm:top-16">
          <div className="glass-panel tabular rounded-full px-3.5 py-1.5 text-xs font-bold">{topicRibbon}</div>
        </div>
      ) : null}

      {/* Interactive Fuel Bar: E10 / E5 / Diesel Toggle + Live Best Price + Timing Advice */}
      {activeLayer === 'fuel' && fuelData && !pulseOpen ? (
        <div className="pointer-events-auto fixed left-3 right-14 top-28 z-20 flex flex-wrap items-center gap-2 sm:right-auto sm:top-16">
          <div className="glass-panel flex items-center gap-0.5 rounded-full p-1">
            {(['e10', 'e5', 'diesel'] as const).map((fk) => (
              <button
                key={fk}
                type="button"
                onClick={() => setFuelKind(fk)}
                className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                  fuelKind === fk ? 'bg-orange-600 text-white shadow-xs' : 'opacity-70 hover:opacity-100'
                }`}
              >
                {FUEL_LABELS[fk]}
              </button>
            ))}
          </div>
          {activeFuelCheapest != null ? (
            <Link
              href="/zahlen?tab=fuel"
              className="glass-panel tabular flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold transition hover:opacity-90"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span>
                ab {activeFuelCheapest.toFixed(3).replace('.', ',')} €
                {activeFuelAdvice
                  ? activeFuelAdvice.action === 'now'
                    ? ' · Jetzt günstig'
                    : ` · Bestzeit ~${String(activeFuelAdvice.bestHour).padStart(2, '0')}h (-${activeFuelAdvice.potentialSavingsCt} ct)`
                  : ''}
              </span>
            </Link>
          ) : null}
        </div>
      ) : null}

      {/* Weather App & Animated Rain Radar Dock */}
      {weatherData && !selected ? (
        <section
          aria-label="Wetter & Regenradar"
          className="glass-panel pointer-events-auto fixed bottom-9 left-3 right-14 z-30 max-w-xl rounded-2xl p-3.5 sm:bottom-4 sm:right-auto sm:w-[460px]"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <WeatherIcon icon={weatherData.icon} className="h-10 w-10" />
              <div>
                <div className="tabular flex items-baseline gap-2">
                  <span className="text-2xl font-black leading-none">
                    {weatherData.tempC !== null ? `${String(weatherData.tempC).replace('.', ',')}°` : '—'}
                  </span>
                  <span className="text-xs font-semibold opacity-70">
                    {weatherData.windKmh ?? '—'} km/h · AQI {weatherData.aqiEu ?? '—'}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] font-medium opacity-65">
                  Regen (2h): {weatherData.rainProbNext2h ?? 0}% · UV {weatherData.uvIndex ?? 0}
                </div>
              </div>
            </div>
            {radarFrames.length >= 2 ? (
              <button
                type="button"
                onClick={() => setRadarPlaying((p) => !p)}
                className="flex cursor-pointer items-center gap-1.5 rounded-full bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-blue-700"
              >
                {radarPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span className="tabular">
                  {activeRadarFrame
                    ? new Date(activeRadarFrame.timeIso).toLocaleTimeString('de-DE', {
                        hour: '2-digit',
                        minute: '2-digit',
                        timeZone: 'Europe/Berlin',
                      })
                    : 'Radar'}
                </span>
              </button>
            ) : null}
          </div>

          {weatherData.hourly.length > 0 ? (
            <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-0.5">
              {weatherData.hourly.map((h) => (
                <div key={h.timeIso} className="flex min-w-[46px] flex-col items-center rounded-xl bg-black/[0.035] px-1.5 py-1.5 dark:bg-white/[0.06]">
                  <span className="tabular text-[10px] font-semibold opacity-60">{h.hourLabel}</span>
                  <WeatherIcon icon={h.icon} className="my-1 h-4 w-4" />
                  <span className="tabular text-xs font-bold">{Math.round(h.tempC)}°</span>
                  <span className="tabular text-[10px] font-semibold text-blue-600 dark:text-sky-400">{h.rainProbPct}%</span>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {pulseOpen ? (
        <PulseOverlay pulse={pulse} liveVehicleCount={liveVehicleCount} loading={pulseLoading} onClose={() => setPulseOpen(false)} onJumpLayer={handleSelectLayer} />
      ) : null}

      {selected ? (
        <EntityKpiCard
          entity={selected}
          fuelKind={fuelKind}
          tripDetail={selected.kind === 'vehicle' ? selectedTrip : null}
          onClose={() => {
            setSelected(null);
            setSelectedTrip(null);
          }}
        />
      ) : null}

      <div className="pointer-events-auto fixed bottom-10 right-3 z-30 flex flex-col gap-1.5">
        <CtrlBtn label="Mein Standort" active={Boolean(userPos)} onClick={() => requestLocation(true)}>
          <LocateFixed className="h-4 w-4" />
        </CtrlBtn>
        <CtrlBtn label={is3D ? '2D Ansicht' : '3D Gebäude & Busse'} active={is3D} onClick={() => setIs3D((v) => !v)}>
          <Box className="h-4 w-4" />
        </CtrlBtn>
        <CtrlBtn label="Luftbild (DOP20)" active={aerial} onClick={() => setAerial((v) => !v)}>
          <Layers className="h-4 w-4" />
        </CtrlBtn>
        <CtrlBtn label={dark ? 'Hell' : 'Dunkel'} active={dark} onClick={() => setDark((v) => !v)}>
          {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </CtrlBtn>
        <CtrlBtn label="Datenquellen & Info" active={infoOpen} onClick={() => setInfoOpen(true)}>
          <Info className="h-4 w-4" />
        </CtrlBtn>
      </div>

      {infoOpen ? <InfoModal feeds={allFeeds} realTimeRatio={vehiclesData?.realTimeRatio ?? 0} onClose={() => setInfoOpen(false)} /> : null}
    </main>
  );
}

function CtrlBtn({ label, active, onClick, children }: { label: string; active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={`glass-panel flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl transition ${
        active ? 'ring-2 ring-teal-500 text-teal-600 dark:text-teal-400' : 'hover:opacity-90'
      }`}
    >
      {children}
    </button>
  );
}
