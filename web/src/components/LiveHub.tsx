'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Info, Layers, LocateFixed, Moon, Sun } from 'lucide-react';
import { EntityKpiCard } from '@/components/EntityKpiCard';
import { InfoModal } from '@/components/InfoModal';
import { MapStage } from '@/components/MapStage';
import { PulseOverlay } from '@/components/PulseOverlay';
import { TopBar } from '@/components/TopBar';
import type {
  CityPulseResponse,
  FeedMeta,
  LayerId,
  LayerResponse,
  LiveVehiclesResponse,
  SelectedEntity,
} from '@/lib/types';

export function LiveHub() {
  const [dark, setDark] = useState(false);
  const [is3D, setIs3D] = useState(false);
  const [aerial, setAerial] = useState(false);

  // Only live transit (buses, trams, trains) is active at 0s launch — everything else is on-demand!
  const [activeLayers, setActiveLayers] = useState<Set<LayerId>>(() => new Set(['transit']));
  const [loadingLayers, setLoadingLayers] = useState<Set<LayerId>>(() => new Set(['transit']));
  const [vehiclesData, setVehiclesData] = useState<LiveVehiclesResponse | null>(null);
  const [liveVehicleCount, setLiveVehicleCount] = useState(0);
  const [layerData, setLayerData] = useState<Partial<Record<LayerId, LayerResponse>>>({});

  const [selected, setSelected] = useState<SelectedEntity | null>(null);
  const [pulseOpen, setPulseOpen] = useState(false);
  const [pulse, setPulse] = useState<CityPulseResponse | null>(null);
  const [pulseLoading, setPulseLoading] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const [userPos, setUserPos] = useState<{ lon: number; lat: number } | null>(null);
  const [flyToUserSeq, setFlyToUserSeq] = useState(0);
  const fetchedOnceRef = useRef<Set<LayerId>>(new Set());

  // 1. Fetch & refresh live 60-FPS vehicle trajectories
  const loadVehicles = useCallback(async () => {
    try {
      const res = await fetch('/api/live/vehicles');
      if (!res.ok) return;
      const json = (await res.json()) as LiveVehiclesResponse;
      setVehiclesData(json);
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
      void loadVehicles();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [loadVehicles]);

  // 2. Request browser geolocation politely on first mount (silent fallback if denied)
  const requestLocation = useCallback((fly: boolean) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserPos({ lon: pos.coords.longitude, lat: pos.coords.latitude });
        if (fly) setFlyToUserSeq((n) => n + 1);
      },
      () => {
        // User declined or unavailable — stay silently centered on Ulm & Neu-Ulm
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 120_000 }
    );
  }, []);

  useEffect(() => {
    requestLocation(false);
  }, [requestLocation]);

  // 3. Lazy-fetch any layer ONLY when toggled ON
  const loadLayer = useCallback(async (id: LayerId) => {
    if (id === 'transit') {
      await loadVehicles();
      return;
    }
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
  }, [loadVehicles]);

  const toggleLayer = useCallback(
    (id: LayerId) => {
      setActiveLayers((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
          if (!fetchedOnceRef.current.has(id)) {
            void loadLayer(id);
          }
        }
        return next;
      });
    },
    [loadLayer]
  );

  // Periodic refresh for active dynamic layers (airspace 20s, others 60s)
  useEffect(() => {
    if (!activeLayers.has('airspace')) return;
    const t = window.setInterval(() => void loadLayer('airspace'), 20_000);
    return () => window.clearInterval(t);
  }, [activeLayers, loadLayer]);

  // 4. Lazy-load City-Pulse when opened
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

  const jumpFromPulse = useCallback(
    (id: LayerId) => {
      setPulseOpen(false);
      setActiveLayers((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      if (id !== 'transit' && !fetchedOnceRef.current.has(id)) {
        void loadLayer(id);
      }
    },
    [loadLayer]
  );

  // Badge counts per active layer
  const counts = useMemo<Partial<Record<LayerId, number>>>(
    () => ({
      transit: liveVehicleCount,
      parking: layerData.parking?.parking?.length,
      fuel: layerData.fuel?.fuel?.stations.length,
      charging: layerData.charging?.charging?.length,
      water: layerData.water?.water?.length,
      air: layerData.air?.air?.stations.length,
      airspace: layerData.airspace?.airspace?.length,
      roadworks: layerData.roadworks?.roadworks?.length,
      iot: layerData.iot?.iot?.nodes.length,
    }),
    [liveVehicleCount, layerData]
  );

  // Aggregate feed transparency rows for InfoModal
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

  // Compact active layer micro-KPI pill (only shown when weather, fuel key_required, or iot energy is ON)
  const weatherInfo = activeLayers.has('weather') ? layerData.weather?.weather : null;
  const fuelKeyMissing = activeLayers.has('fuel') && layerData.fuel?.status === 'key_required';
  const iotEnergy = activeLayers.has('iot') ? layerData.iot?.iot?.energy : null;

  return (
    <main className={`relative h-dvh w-screen overflow-hidden ${dark ? 'dark-surface' : ''}`}>
      <MapStage
        dark={dark}
        is3D={is3D}
        aerial={aerial}
        activeLayers={activeLayers}
        vehiclesData={vehiclesData}
        layerData={layerData}
        selected={selected}
        userPos={userPos}
        flyToUserSeq={flyToUserSeq}
        onSelect={setSelected}
        onActiveVehicleCount={setLiveVehicleCount}
      />

      <TopBar
        activeLayers={activeLayers}
        loadingLayers={loadingLayers}
        counts={counts}
        pulseOpen={pulseOpen}
        onToggleLayer={toggleLayer}
        onTogglePulse={togglePulse}
      />

      {/* Contextual compact numeric status pills (zero prose) */}
      {(weatherInfo || fuelKeyMissing || iotEnergy?.spotPriceCtKwh !== null) ? (
        <div className="pointer-events-none fixed left-3 top-28 z-20 flex flex-wrap gap-1.5 sm:top-16">
          {weatherInfo && weatherInfo.tempC !== null ? (
            <div className="glass-panel tabular rounded-full px-3 py-1 text-xs font-bold">
              {weatherInfo.tempC}°C · {weatherInfo.windKmh ?? '—'} km/h · AQI {weatherInfo.aqiEu ?? '—'}
            </div>
          ) : null}
          {iotEnergy && iotEnergy.spotPriceCtKwh !== null ? (
            <div className="glass-panel tabular rounded-full px-3 py-1 text-xs font-bold text-teal-700 dark:text-teal-300">
              {iotEnergy.spotPriceCtKwh.toFixed(1)} ct/kWh · {Math.round(iotEnergy.renewableSharePct ?? 0)}% Öko
            </div>
          ) : null}
          {fuelKeyMissing ? (
            <div className="glass-panel rounded-full px-3 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
              Tanken: TANKERKOENIG_API_KEY fehlt
            </div>
          ) : null}
        </div>
      ) : null}

      {pulseOpen ? (
        <PulseOverlay
          pulse={pulse}
          liveVehicleCount={liveVehicleCount}
          loading={pulseLoading}
          onClose={() => setPulseOpen(false)}
          onJumpLayer={jumpFromPulse}
        />
      ) : null}

      {selected ? <EntityKpiCard entity={selected} onClose={() => setSelected(null)} /> : null}

      {/* Ultra-Compact Bottom-Right Map Controls + Discreet (i) Info */}
      <div className="pointer-events-auto fixed bottom-10 right-3 z-30 flex flex-col gap-1.5">
        <CtrlBtn
          label="Mein Standort"
          active={Boolean(userPos)}
          onClick={() => requestLocation(true)}
        >
          <LocateFixed className="h-4 w-4" />
        </CtrlBtn>
        <CtrlBtn label={is3D ? '2D Ansicht' : '3D Gebäude'} active={is3D} onClick={() => setIs3D((v) => !v)}>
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

      {infoOpen ? (
        <InfoModal
          feeds={allFeeds}
          realTimeRatio={vehiclesData?.realTimeRatio ?? 0}
          onClose={() => setInfoOpen(false)}
        />
      ) : null}
    </main>
  );
}

function CtrlBtn({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={`glass-panel flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl transition ${
        active ? 'ring-2 ring-teal-600/80 text-teal-600' : 'hover:opacity-90'
      }`}
    >
      {children}
    </button>
  );
}
