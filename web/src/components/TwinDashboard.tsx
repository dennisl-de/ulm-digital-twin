'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildMobilityRecommendation,
  rankParkingForDestination,
} from '@/lib/analytics/stress-index';
import { buildGoogleMapsDirectionsUrl } from '@/lib/data/ulm-catalog';
import { findRoadworksNearRoute } from '@/lib/routing/route-service';
import type {
  MapTheme,
  NearestStopResult,
  OriginPoint,
  ParkingFacility,
  ParkingZone,
  RouteDestination,
  RouteProfile,
  StreetRouteResult,
  TransitDeparture,
  TwinLens,
  TwinSnapshot,
} from '@/lib/types';
import {
  DestinationPicker,
  destinationFromPreset,
} from '@/components/DestinationPicker';
import {
  ClimateLensPanel,
  MiningLensPanel,
  WaterLensPanel,
} from '@/components/LensPanels';
import { OriginPicker } from '@/components/OriginPicker';
import { StressGauge } from '@/components/StressGauge';
import { TwinMap3D, type MapFlyTarget } from '@/components/TwinMap3D';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Bike,
  Car,
  CloudSun,
  Construction,
  Database,
  ExternalLink,
  Footprints,
  Gauge,
  Globe,
  Loader2,
  Map as MapIcon,
  MapPin,
  Moon,
  Radio,
  RefreshCw,
  Route,
  Sun,
  TrainFront,
  Waves,
} from 'lucide-react';

type MobilitySubTab = 'pulse' | 'parking' | 'swu' | 'roads';
type SortMode = 'recommended' | 'vacant' | 'nearest' | 'fastest';
type RoadFilter = 'all' | 'closures' | 'autobahn';

function statusPill(f: ParkingFacility, dark: boolean) {
  switch (f.status) {
    case 'open':
      return {
        label: `${f.vacant} frei`,
        cls: dark
          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
          : 'bg-emerald-50 text-emerald-800 border-emerald-200',
        bar: 'bg-emerald-500',
      };
    case 'low':
      return {
        label: `${f.vacant} frei`,
        cls: dark
          ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
          : 'bg-amber-50 text-amber-800 border-amber-200',
        bar: 'bg-amber-500',
      };
    case 'critical':
      return {
        label: `${f.vacant} frei`,
        cls: dark
          ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
          : 'bg-rose-50 text-rose-800 border-rose-200',
        bar: 'bg-rose-500',
      };
    case 'static_only':
      return {
        label: `${f.total} Pl.`,
        cls: dark
          ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35'
          : 'bg-indigo-50 text-indigo-800 border-indigo-200',
        bar: 'bg-indigo-400',
      };
    default:
      return {
        label: '0 / Zu',
        cls: dark
          ? 'bg-slate-800 text-slate-400 border-slate-700'
          : 'bg-slate-100 text-slate-600 border-slate-200',
        bar: 'bg-slate-500',
      };
  }
}

function formatCountdown(sec: number): string {
  if (sec < 60) return 'Sofort';
  return `in ${Math.round(sec / 60)} Min`;
}

function formatDateShort(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    timeZone: 'Europe/Berlin',
  });
}

function formatDelayBadge(
  dep: TransitDeparture,
  dark: boolean
): { text: string; cls: string } {
  if (dep.deviationSec <= 60) {
    return {
      text: 'Pünktlich',
      cls: dark
        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
        : 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  const mins = Math.max(1, Math.round(dep.deviationSec / 60));
  if (dep.deviationSec <= 180) {
    return {
      text: `+${mins} Min`,
      cls: dark
        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
        : 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  return {
    text: `+${mins} Min`,
    cls: dark
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
      : 'bg-rose-50 text-rose-800 border-rose-200',
  };
}

interface TwinDashboardProps {
  initialSnapshot: TwinSnapshot;
}

export function TwinDashboard({ initialSnapshot }: TwinDashboardProps) {
  const [snapshot, setSnapshot] = useState<TwinSnapshot>(initialSnapshot);
  const [theme, setTheme] = useState<MapTheme>('daylight');
  const [lens, setLens] = useState<TwinLens>('mobility');
  const [mobilitySubTab, setMobilitySubTab] = useState<MobilitySubTab>('pulse');

  const [origin, setOrigin] = useState<OriginPoint | null>(null);
  const [destination, setDestination] = useState<RouteDestination>(() =>
    destinationFromPreset('muenster')
  );
  const [pickMode, setPickMode] = useState<'origin' | 'destination' | null>(null);
  const [nearestStop, setNearestStop] = useState<NearestStopResult | null>(null);
  const [nearestLoading, setNearestLoading] = useState(false);

  // Street Routing state (Task 001)
  const [routeProfile, setRouteProfile] = useState<RouteProfile>('driving');
  const [routeViaGarage, setRouteViaGarage] = useState(false);
  const [activeRoute, setActiveRoute] = useState<StreetRouteResult | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const [mobileView, setMobileView] = useState<'panel' | 'map'>('panel');
  const [selectedGarageId, setSelectedGarageId] = useState<string | null>(null);
  const [selectedHubNumber, setSelectedHubNumber] = useState<number>(1005);
  const [zoneFilter, setZoneFilter] = useState<ParkingZone | 'all'>('all');
  const [sortMode, setSortMode] = useState<SortMode>('recommended');
  const [roadFilter, setRoadFilter] = useState<RoadFilter>('all');
  const [flyTarget, setFlyTarget] = useState<MapFlyTarget | null>(null);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [secondsToNextRefresh, setSecondsToNextRefresh] = useState(60);

  const dark = theme !== 'daylight';

  const rankedParking = useMemo(
    () => rankParkingForDestination(snapshot.parking, destination, origin),
    [snapshot.parking, destination, origin]
  );

  const recommendation = useMemo(
    () =>
      buildMobilityRecommendation(
        destination,
        snapshot.stressIndex,
        rankedParking,
        snapshot.transit,
        snapshot.weather,
        origin,
        nearestStop
      ),
    [
      destination,
      snapshot.stressIndex,
      rankedParking,
      snapshot.transit,
      snapshot.weather,
      origin,
      nearestStop,
    ]
  );

  const topGarage =
    rankedParking.find((r) => r.facility.id === recommendation.topGarageId) ?? null;

  const viaGarageFacility = useMemo(() => {
    if (!routeViaGarage || routeProfile !== 'driving') return null;
    const chosenId = selectedGarageId ?? recommendation.topGarageId;
    if (!chosenId) return null;
    return rankedParking.find((r) => r.facility.id === chosenId)?.facility ?? null;
  }, [
    routeViaGarage,
    routeProfile,
    selectedGarageId,
    recommendation.topGarageId,
    rankedParking,
  ]);

  // Fetch real street route whenever Start, Ziel, Profile, or Via-Garage changes
  useEffect(() => {
    if (!origin) {
      setActiveRoute(null);
      setRouteLoading(false);
      setRouteError(null);
      return;
    }

    const controller = new AbortController();
    const loadRoute = async () => {
      setRouteLoading(true);
      setRouteError(null);
      try {
        const params = new URLSearchParams({
          fromLat: origin.lat.toFixed(5),
          fromLon: origin.lon.toFixed(5),
          toLat: destination.lat.toFixed(5),
          toLon: destination.lon.toFixed(5),
          profile: routeProfile,
        });
        if (viaGarageFacility) {
          params.set('viaLat', viaGarageFacility.lat.toFixed(5));
          params.set('viaLon', viaGarageFacility.lon.toFixed(5));
        }
        const res = await fetch(`/api/route?${params.toString()}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as Partial<StreetRouteResult>;
        if (
          data &&
          Array.isArray(data.coordinates) &&
          data.coordinates.length >= 2 &&
          typeof data.distanceMeters === 'number' &&
          typeof data.durationSeconds === 'number' &&
          data.profile &&
          data.provider
        ) {
          setActiveRoute(data as StreetRouteResult);
        } else {
          setActiveRoute(null);
        }
      } catch (err) {
        if ((err as { name?: string }).name === 'AbortError') return;
        setActiveRoute(null);
        setRouteError(err instanceof Error ? err.message : 'Routing fehlgeschlagen');
      } finally {
        if (!controller.signal.aborted) {
          setRouteLoading(false);
        }
      }
    };

    void loadRoute();
    return () => controller.abort();
  }, [origin, destination, routeProfile, viaGarageFacility]);

  const routeRoadworks = useMemo(() => {
    if (!activeRoute) return [];
    return findRoadworksNearRoute(activeRoute.coordinates, snapshot.roadworks, 140);
  }, [activeRoute, snapshot.roadworks]);

  const filteredParking = useMemo(() => {
    const base =
      zoneFilter === 'all'
        ? rankedParking
        : rankedParking.filter((r) => r.facility.zone === zoneFilter);
    if (sortMode === 'vacant') {
      return [...base].sort(
        (a, b) => (b.facility.vacant ?? -1) - (a.facility.vacant ?? -1)
      );
    }
    if (sortMode === 'nearest') {
      return [...base].sort((a, b) => a.distanceMeters - b.distanceMeters);
    }
    if (sortMode === 'fastest' && origin) {
      return [...base].sort(
        (a, b) => (a.totalCarMinutes ?? 999) - (b.totalCarMinutes ?? 999)
      );
    }
    return base;
  }, [rankedParking, zoneFilter, sortMode, origin]);

  const sortedRoadworks = useMemo(() => {
    const list = [...snapshot.roadworks].sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === 'closure' ? -1 : 1;
      return a.road.localeCompare(b.road, 'de');
    });
    if (roadFilter === 'closures') {
      return list.filter((r) => r.severity === 'closure');
    }
    return list;
  }, [snapshot.roadworks, roadFilter]);

  const activeHub = useMemo(
    () =>
      snapshot.transit.hubs.find((h) => h.stopNumber === selectedHubNumber) ??
      snapshot.transit.hubs[0] ??
      null,
    [snapshot.transit.hubs, selectedHubNumber]
  );

  const busyBusHubs = useMemo(
    () =>
      [...snapshot.transit.hubs]
        .filter((h) => h.busAvgDelaySec !== null)
        .sort((a, b) => (b.busAvgDelaySec ?? 0) - (a.busAvgDelaySec ?? 0)),
    [snapshot.transit.hubs]
  );

  const fetchNearestStop = useCallback(async (pt: OriginPoint | null) => {
    if (!pt) {
      setNearestStop(null);
      setNearestLoading(false);
      return;
    }
    setNearestLoading(true);
    try {
      const res = await fetch(
        `/api/swu/nearest?lat=${pt.lat.toFixed(5)}&lon=${pt.lon.toFixed(5)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) {
        setNearestStop(null);
        return;
      }
      const data: { nearest?: NearestStopResult | null } = await res.json();
      setNearestStop(data.nearest ?? null);
    } catch {
      setNearestStop(null);
    } finally {
      setNearestLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchNearestStop(origin);
  }, [origin, fetchNearestStop]);

  const refreshTwin = useCallback(
    async (force = false) => {
      setIsRefreshing(true);
      setRefreshError(null);
      try {
        const res = await fetch(`/api/twin${force ? '?refresh=1' : ''}`, {
          cache: 'no-store',
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const next: TwinSnapshot = await res.json();
        setSnapshot(next);
        setSecondsToNextRefresh(60);
        if (origin) void fetchNearestStop(origin);
      } catch (err) {
        setRefreshError(
          err instanceof Error ? err.message : 'Aktualisierung fehlgeschlagen'
        );
      } finally {
        setIsRefreshing(false);
      }
    },
    [origin, fetchNearestStop]
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsToNextRefresh((prev) => {
        if (prev <= 1) {
          void refreshTwin(false);
          return 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [refreshTwin]);

  const triggerFlyTo = useCallback(
    (lat: number, lon: number, zoom = 15, roadworkId?: string) => {
      setFlyTarget((prev) => ({
        lat,
        lon,
        zoom,
        roadworkId,
        seq: (prev?.seq ?? 0) + 1,
      }));
      setMobileView('map');
    },
    []
  );

  const handleSelectDestination = (next: RouteDestination) => {
    setDestination(next);
    setSelectedGarageId(null);
    if (next.preferredHubNumber) {
      setSelectedHubNumber(next.preferredHubNumber);
    }
    if (lens !== 'mobility') setLens('mobility');
  };

  const handleSwapEndpoints = () => {
    if (!origin) return;
    const prevOrigin = origin;
    const prevDest = destination;
    setOrigin({
      id: `swap-${prevDest.id}`,
      label: prevDest.shortName,
      subtitle: prevDest.subtitle,
      lat: prevDest.lat,
      lon: prevDest.lon,
      kind: 'search',
    });
    setDestination({
      id: `swap-${prevOrigin.id}`,
      label: prevOrigin.label,
      shortName: prevOrigin.label.slice(0, 24),
      subtitle: prevOrigin.subtitle,
      lat: prevOrigin.lat,
      lon: prevOrigin.lon,
      kind: 'search',
    });
  };

  const handleRouteToGarage = useCallback((facility: ParkingFacility) => {
    setDestination({
      id: `garage-${facility.id}`,
      label: facility.name,
      shortName: facility.name.slice(0, 24),
      subtitle: facility.address,
      lat: facility.lat,
      lon: facility.lon,
      city: facility.city,
      preferredHubNumber: facility.nearestStopNumber,
      kind: 'garage',
    });
    setRouteViaGarage(false);
    setRouteProfile('driving');
    setMobileView('map');
  }, []);

  const handlePickPointOnMap = useCallback(
    (lat: number, lon: number) => {
      if (pickMode === 'origin') {
        setOrigin({
          id: `map-${lat.toFixed(4)}-${lon.toFixed(4)}`,
          label: `Kartenpunkt (${lat.toFixed(3)}, ${lon.toFixed(3)})`,
          subtitle: 'Per Kartenklick gewählt',
          lat,
          lon,
          kind: 'map-click',
        });
      } else if (pickMode === 'destination') {
        setDestination({
          id: `dest-map-${lat.toFixed(4)}-${lon.toFixed(4)}`,
          label: `Kartenpunkt (${lat.toFixed(3)}, ${lon.toFixed(3)})`,
          shortName: `Karte (${lat.toFixed(3)}, ${lon.toFixed(3)})`,
          subtitle: 'Per Kartenklick gewählt',
          lat,
          lon,
          kind: 'map-click',
        });
      }
      setPickMode(null);
    },
    [pickMode]
  );

  const updatedTimeStr = new Date(snapshot.generatedAtIso).toLocaleTimeString(
    'de-DE',
    {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Berlin',
    }
  );
  const liveFeedCount = snapshot.feeds.filter(
    (f) => f.status === 'live' || f.status === 'degraded'
  ).length;
  const eligibleFeeds = snapshot.feeds.filter((f) => f.status !== 'static').length;
  const totalRoadworkCount = snapshot.roadworks.length + snapshot.autobahn.length;
  const closureCount = snapshot.roadworks.filter(
    (r) => r.severity === 'closure'
  ).length;

  const cardBase = dark
    ? 'rounded-2xl border border-slate-800 bg-slate-900/90 text-slate-100'
    : 'rounded-2xl border border-slate-200/90 bg-white text-slate-900 shadow-xs';

  return (
    <div
      className={`flex h-dvh flex-col overflow-hidden transition-colors ${
        dark ? 'bg-[#070d18] text-slate-100' : 'bg-[#f4f6f8] text-slate-900'
      }`}
    >
      {/* Top Command Header */}
      <header
        className={`z-30 shrink-0 border-b px-3 py-2 backdrop-blur lg:px-5 ${
          dark
            ? 'border-slate-800/90 bg-slate-950/90'
            : 'border-slate-200/90 bg-white/95'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-teal-600 text-slate-950 shadow-sm">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-extrabold tracking-tight sm:text-base">
                  Ulm &amp; Neu-Ulm Twin
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                    dark
                      ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40'
                      : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                  }`}
                >
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                  {liveFeedCount}/{eligibleFeeds} LIVE
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                3D Open-Data &amp; UlmMining · {updatedTimeStr} Uhr
              </p>
            </div>
          </div>

          {/* Desktop Start <-> Ziel Bar (Free A->B Street Routing) */}
          <div className="hidden flex-wrap items-center gap-1.5 lg:flex">
            <OriginPicker
              origin={origin}
              theme={theme}
              isPickingOnMap={pickMode === 'origin'}
              onSelectOrigin={setOrigin}
              onToggleMapPick={() => {
                setPickMode((m) => (m === 'origin' ? null : 'origin'));
                setMobileView('map');
              }}
            />

            {origin ? (
              <button
                type="button"
                onClick={handleSwapEndpoints}
                title="Start und Ziel tauschen"
                className={`rounded-lg border p-1.5 transition ${
                  dark
                    ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-500/60 hover:text-cyan-300'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
            )}

            <DestinationPicker
              destination={destination}
              theme={theme}
              isPickingOnMap={pickMode === 'destination'}
              onSelectDestination={handleSelectDestination}
              onToggleMapPick={() => {
                setPickMode((m) => (m === 'destination' ? null : 'destination'));
                setMobileView('map');
              }}
            />
          </div>

          {/* Right Controls: 3-Mode Basemap Switch + Refresh + Mobile Switch */}
          <div className="flex items-center gap-1.5">
            <div
              className={`flex items-center rounded-xl border p-0.5 ${
                dark
                  ? 'border-slate-800 bg-slate-900'
                  : 'border-slate-200 bg-slate-100'
              }`}
              role="group"
              aria-label="Kartenstil wechseln"
            >
              {(
                [
                  { id: 'daylight', label: 'Hell', icon: Sun, title: 'Daylight 3D' },
                  { id: 'dark', label: 'Dark', icon: Moon, title: 'Dark Ops 3D' },
                  {
                    id: 'satellite',
                    label: 'Satellit',
                    icon: Globe,
                    title: 'Satellit 3D (Esri Luftbild + 3D-Gebäude + Gelände)',
                  },
                ] as const
              ).map(({ id, label, icon: Icon, title }) => {
                const active = theme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTheme(id)}
                    title={title}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                      active
                        ? id === 'daylight'
                          ? 'bg-slate-900 text-white'
                          : 'bg-cyan-500 text-slate-950'
                        : dark
                          ? 'text-slate-400 hover:text-slate-100'
                          : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    <span className="hidden xl:inline">{label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void refreshTwin(true)}
              disabled={isRefreshing}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
                dark
                  ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-600'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-cyan-400 ${
                  isRefreshing ? 'animate-spin' : ''
                }`}
              />
              <span className="font-mono text-[11px] text-slate-400">
                {secondsToNextRefresh}s
              </span>
            </button>

            <div
              className={`flex rounded-xl border p-0.5 lg:hidden ${
                dark
                  ? 'border-slate-800 bg-slate-900'
                  : 'border-slate-200 bg-slate-100'
              }`}
            >
              <button
                type="button"
                onClick={() => setMobileView('panel')}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold ${
                  mobileView === 'panel'
                    ? dark
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-white text-slate-900'
                    : 'text-slate-400'
                }`}
              >
                <Gauge className="h-3.5 w-3.5" />
                Daten
              </button>
              <button
                type="button"
                onClick={() => setMobileView('map')}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold ${
                  mobileView === 'map'
                    ? dark
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-white text-slate-900'
                    : 'text-slate-400'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                3D
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Start + Ziel Strip */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5 lg:hidden">
          <OriginPicker
            origin={origin}
            theme={theme}
            isPickingOnMap={pickMode === 'origin'}
            onSelectOrigin={setOrigin}
            onToggleMapPick={() => {
              setPickMode((m) => (m === 'origin' ? null : 'origin'));
              setMobileView('map');
            }}
          />
          <DestinationPicker
            destination={destination}
            theme={theme}
            isPickingOnMap={pickMode === 'destination'}
            onSelectDestination={handleSelectDestination}
            onToggleMapPick={() => {
              setPickMode((m) => (m === 'destination' ? null : 'destination'));
              setMobileView('map');
            }}
          />
        </div>

        {refreshError && (
          <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-rose-500/15 px-2.5 py-1 text-xs text-rose-400">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            Aktualisierung fehlgeschlagen ({refreshError}) — zeige letzten Stand.
          </div>
        )}
      </header>

      {/* Main Split Workspace */}
      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Left Sidebar */}
        <aside
          className={`${
            mobileView === 'panel' ? 'flex' : 'hidden'
          } h-full w-full shrink-0 flex-col border-r lg:flex lg:w-[445px] xl:w-[465px] ${
            dark
              ? 'border-slate-800/90 bg-slate-950/95'
              : 'border-slate-200/90 bg-[#f4f6f8]'
          }`}
        >
          {/* 4 Main Twin Lens Tabs */}
          <nav
            className={`grid shrink-0 grid-cols-4 gap-1 border-b px-2.5 py-2 ${
              dark ? 'border-slate-800 bg-slate-950' : 'border-slate-200 bg-white'
            }`}
          >
            {(
              [
                { id: 'mobility', label: 'Mobilität', icon: Car },
                { id: 'water', label: 'Donau', icon: Waves },
                { id: 'climate', label: 'Klima', icon: CloudSun },
                { id: 'mining', label: 'Mining', icon: Database },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = lens === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLens(id)}
                  className={`flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-bold transition ${
                    active
                      ? dark
                        ? 'bg-cyan-500 text-slate-950 shadow-sm'
                        : 'bg-slate-900 text-white'
                      : dark
                        ? 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Sub-Nav inside Mobility Lens */}
          {lens === 'mobility' && (
            <div
              className={`grid shrink-0 grid-cols-4 gap-1 border-b px-3 py-1.5 text-[11px] font-semibold ${
                dark
                  ? 'border-slate-800/80 bg-slate-900/50'
                  : 'border-slate-200/80 bg-slate-50'
              }`}
            >
              {(
                [
                  { id: 'pulse', label: 'Pulse' },
                  { id: 'parking', label: `Parken (${snapshot.parking.length})` },
                  { id: 'swu', label: 'SWU & Stau' },
                  { id: 'roads', label: `Baust. (${totalRoadworkCount})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMobilitySubTab(t.id)}
                  className={`rounded-lg py-1 transition ${
                    mobilitySubTab === t.id
                      ? dark
                        ? 'bg-slate-800 text-cyan-300'
                        : 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          {/* Scrollable Body */}
          <div className="twin-scroll min-h-0 flex-1 overflow-y-auto p-3.5">
            {lens === 'mobility' && mobilitySubTab === 'pulse' && (
              <div className="space-y-3.5 pb-4">
                {/* Active Street Route Card (Task 001 + Task 002 Route Intersection Warning) */}
                {origin && (
                  <section
                    className={`rounded-2xl border p-4 ${
                      dark
                        ? 'border-emerald-500/35 bg-gradient-to-br from-slate-900 to-emerald-950/30'
                        : 'border-emerald-200 bg-emerald-50/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-emerald-400 uppercase">
                        <Route className="h-3.5 w-3.5" />
                        Echte Straßenroute (A → B)
                      </span>
                      {activeRoute && (
                        <span className="rounded-full bg-slate-800/70 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                          {activeRoute.provider === 'openrouteservice'
                            ? 'OpenRouteService'
                            : 'OSRM'}
                        </span>
                      )}
                    </div>

                    <p className="mt-1 truncate text-xs font-semibold">
                      {origin.label} → {destination.shortName}
                    </p>

                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'driving', label: 'Auto', icon: Car },
                          { id: 'cycling', label: 'Fahrrad', icon: Bike },
                          { id: 'walking', label: 'Zu Fuß', icon: Footprints },
                        ] as const
                      ).map(({ id, label, icon: Icon }) => {
                        const active = routeProfile === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setRouteProfile(id)}
                            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-bold transition ${
                              active
                                ? 'border-cyan-400 bg-cyan-500 text-slate-950'
                                : dark
                                  ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                                  : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            {label}
                          </button>
                        );
                      })}
                      {routeProfile === 'driving' && topGarage && (
                        <button
                          type="button"
                          onClick={() => setRouteViaGarage((v) => !v)}
                          className={`rounded-xl border px-2.5 py-1 text-xs font-semibold transition ${
                            routeViaGarage
                              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                              : dark
                                ? 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                                : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          {routeViaGarage ? '✓ über Parkhaus' : '+ über Parkhaus'}
                        </button>
                      )}
                    </div>

                    <div className="mt-3 flex items-baseline justify-between gap-2">
                      {routeLoading ? (
                        <span className="inline-flex items-center gap-1.5 text-xs text-cyan-400">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Berechne Straßenweg...
                        </span>
                      ) : activeRoute ? (
                        <div className="flex items-baseline gap-3">
                          <span className="font-mono text-xl font-bold text-emerald-400">
                            {Math.max(1, Math.round(activeRoute.durationSeconds / 60))}{' '}
                            Min
                          </span>
                          <span className="font-mono text-sm font-semibold text-slate-300">
                            {(activeRoute.distanceMeters / 1000)
                              .toFixed(1)
                              .replace('.', ',')}{' '}
                            km
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-rose-400">
                          {routeError ?? 'Keine Route berechnet'}
                        </span>
                      )}

                      <a
                        href={buildGoogleMapsDirectionsUrl(
                          destination.lat,
                          destination.lon,
                          origin,
                          routeProfile === 'cycling'
                            ? 'bicycling'
                            : routeProfile === 'walking'
                              ? 'walking'
                              : 'driving'
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-400 hover:underline"
                      >
                        Google Maps <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    {routeRoadworks.length > 0 && (
                      <div
                        className={`mt-3 space-y-1.5 rounded-xl border p-2.5 ${
                          dark
                            ? 'border-amber-500/40 bg-amber-500/10'
                            : 'border-amber-300 bg-amber-50'
                        }`}
                      >
                        <p
                          className={`flex items-center gap-1.5 text-[11px] font-bold ${
                            dark ? 'text-amber-300' : 'text-amber-800'
                          }`}
                        >
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          {routeRoadworks.length}{' '}
                          {routeRoadworks.length === 1
                            ? 'Baustelle liegt'
                            : 'Baustellen liegen'}{' '}
                          entlang deiner Route:
                        </p>
                        {routeRoadworks.slice(0, 3).map((rw) => (
                          <button
                            key={rw.id}
                            type="button"
                            onClick={() =>
                              triggerFlyTo(rw.lat, rw.lon, 15.2, rw.id)
                            }
                            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-[11px] ${
                              dark
                                ? 'bg-slate-950/50 hover:bg-slate-900'
                                : 'bg-white/90 hover:bg-white'
                            }`}
                          >
                            <span
                              className={`truncate font-semibold ${
                                dark ? 'text-slate-200' : 'text-slate-800'
                              }`}
                            >
                              <span
                                className={`font-mono ${
                                  dark ? 'text-amber-300' : 'text-amber-700'
                                }`}
                              >
                                {rw.road}
                              </span>{' '}
                              · {rw.title}
                            </span>
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                                rw.severity === 'closure'
                                  ? 'bg-rose-500 text-white'
                                  : dark
                                    ? 'bg-amber-500/25 text-amber-300'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {rw.severity === 'closure' ? 'Sperrung' : 'Baust.'}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                <StressGauge stressIndex={snapshot.stressIndex} theme={theme} />

                {/* 5-Sekunden-Empfehlung + Start->Ziel Auto vs ÖPNV */}
                <section
                  className={`rounded-2xl border p-4 ${
                    dark
                      ? 'border-cyan-500/35 bg-gradient-to-br from-slate-900 to-cyan-950/35'
                      : 'border-teal-200 bg-teal-50/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                      {origin
                        ? `${origin.label} → ${destination.shortName}`
                        : `5-Sekunden-Empfehlung · ${destination.shortName}`}
                    </span>
                    <span className="shrink-0 rounded-full bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-400 uppercase">
                      {recommendation.mode === 'auto'
                        ? 'Auto OK'
                        : recommendation.mode === 'oepnv'
                          ? 'ÖPNV Tipp'
                          : 'Abwägen'}
                    </span>
                  </div>
                  <h2 className="mt-1.5 text-sm font-bold">
                    {recommendation.headline}
                  </h2>
                  <p
                    className={`mt-1 text-xs ${
                      dark ? 'text-slate-300' : 'text-slate-700'
                    }`}
                  >
                    {recommendation.subline}
                  </p>

                  {origin && (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <div
                        className={`rounded-xl border p-2.5 ${
                          dark
                            ? 'border-slate-800 bg-slate-950/70'
                            : 'border-white bg-white'
                        }`}
                      >
                        <p className="flex items-center gap-1 text-[10px] font-bold text-slate-400 uppercase">
                          <Car className="h-3 w-3 text-cyan-400" /> Auto + Parkhaus
                        </p>
                        <p className="mt-1 font-mono text-base font-bold">
                          {recommendation.estimatedCarMinutes !== null
                            ? `~${recommendation.estimatedCarMinutes} Min`
                            : '–'}
                        </p>
                        <p className="truncate text-[10px] text-slate-400">
                          {topGarage
                            ? `${topGarage.driveMinutes}m + ${topGarage.walkMinutes}m Fuß`
                            : 'Kein Haus frei'}
                        </p>
                      </div>
                      <div
                        className={`rounded-xl border p-2.5 ${
                          dark
                            ? 'border-slate-800 bg-slate-950/70'
                            : 'border-white bg-white'
                        }`}
                      >
                        <p className="flex items-center gap-1 text-[10px] font-bold text-slate-400 uppercase">
                          <TrainFront className="h-3 w-3 text-indigo-400" /> SWU
                          ÖPNV
                        </p>
                        <p className="mt-1 font-mono text-base font-bold">
                          {nearestLoading ? (
                            <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                          ) : recommendation.estimatedTransitMinutes !== null ? (
                            `~${recommendation.estimatedTransitMinutes} Min`
                          ) : (
                            '–'
                          )}
                        </p>
                        <p className="truncate text-[10px] text-slate-400">
                          {nearestStop
                            ? `ab ${nearestStop.name}`
                            : 'SWU-Nahbereich'}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap gap-2">
                    {topGarage && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedGarageId(topGarage.facility.id);
                          setMobileView('map');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        Top-Parkhaus zeigen
                      </button>
                    )}
                    {snapshot.roadworks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setMobilitySubTab('roads')}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                          dark
                            ? 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                            : 'border-amber-300 bg-amber-50 text-amber-900'
                        }`}
                      >
                        <Construction className="h-3.5 w-3.5" />
                        {snapshot.roadworks.length} Baustellen
                      </button>
                    )}
                  </div>
                </section>

                {/* SWU-Bus-Stau-Radar Teaser */}
                <section className={`${cardBase} p-4`}>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-slate-400 uppercase">
                      <Radio className="h-3.5 w-3.5 text-amber-400" />
                      SWU-Bus-Stau-Radar (CC-0 Verkehrsproxy)
                    </span>
                    <button
                      type="button"
                      onClick={() => setMobilitySubTab('swu')}
                      className="text-xs font-semibold text-cyan-400 hover:underline"
                    >
                      Details →
                    </button>
                  </div>
                  <div className="mt-2.5 space-y-1.5">
                    {busyBusHubs.slice(0, 3).map((hub) => (
                      <button
                        key={hub.stopNumber}
                        type="button"
                        onClick={() => {
                          setSelectedHubNumber(hub.stopNumber);
                          triggerFlyTo(hub.lat, hub.lon, 15.2);
                        }}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs transition ${
                          dark
                            ? 'border-slate-800 bg-slate-800/50 hover:border-cyan-500/40'
                            : 'border-slate-100 bg-slate-50 hover:border-teal-300'
                        }`}
                      >
                        <span className="truncate font-semibold">
                          {hub.name}{' '}
                          <span className="font-mono text-[10px] text-slate-400">
                            ({hub.city === 'neu-ulm' ? 'NU' : 'UL'})
                          </span>
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                            hub.busTrafficState === 'frei'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : hub.busTrafficState === 'zaeh'
                                ? 'bg-amber-500/15 text-amber-400'
                                : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          Bus Ø +{hub.busAvgDelaySec} s ·{' '}
                          {hub.busTrafficState === 'frei'
                            ? 'Frei'
                            : hub.busTrafficState === 'zaeh'
                              ? 'Zäh'
                              : 'Stau'}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>

                {/* Cross-Lens Quick Glance */}
                <section className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setLens('water')}
                    className={`${cardBase} p-3 text-left transition hover:border-cyan-500/50`}
                  >
                    <p className="text-[10px] font-bold text-slate-400 uppercase">
                      Donau Pegel
                    </p>
                    <p className="mt-1 font-mono text-base font-bold text-cyan-400">
                      MS{' '}
                      {snapshot.floodGauges.reduce(
                        (m, g) => Math.max(m, g.lhpClass),
                        0
                      )}
                    </p>
                    <p className="truncate text-[10px] text-slate-400">
                      Blau {snapshot.datenhub.waterTempC ?? '–'} °C
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLens('climate')}
                    className={`${cardBase} p-3 text-left transition hover:border-cyan-500/50`}
                  >
                    <p className="text-[10px] font-bold text-slate-400 uppercase">
                      Fahrbahn
                    </p>
                    <p className="mt-1 font-mono text-base font-bold text-sky-400">
                      {snapshot.datenhub.roadSurfaceTempC !== null
                        ? `${snapshot.datenhub.roadSurfaceTempC.toFixed(1)} °C`
                        : '–'}
                    </p>
                    <p className="truncate text-[10px] text-slate-400">
                      AQI {snapshot.airQuality.aqiEu ?? '–'}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLens('mining')}
                    className={`${cardBase} p-3 text-left transition hover:border-cyan-500/50`}
                  >
                    <p className="text-[10px] font-bold text-slate-400 uppercase">
                      UlmMining
                    </p>
                    <p className="mt-1 font-mono text-base font-bold text-emerald-400">
                      {snapshot.archive?.archiveStats.totalSnapshots ?? 0} Snaps
                    </p>
                    <p className="truncate text-[10px] text-slate-400">
                      {snapshot.archive
                        ? `${(snapshot.archive.archiveStats.totalParquetBytes / 1024).toFixed(1)} KB`
                        : 'Parquet'}
                    </p>
                  </button>
                </section>
              </div>
            )}

            {lens === 'mobility' && mobilitySubTab === 'parking' && (
              <div className="space-y-3 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        { id: 'all', label: 'Alle' },
                        { id: 'zentrum', label: 'Ulm' },
                        { id: 'bahnhof', label: 'Hbf' },
                        { id: 'neu-ulm', label: 'Neu-Ulm' },
                        { id: 'oststadt', label: 'CCU' },
                        { id: 'uni', label: 'Uni' },
                      ] as const
                    ).map((z) => (
                      <button
                        key={z.id}
                        type="button"
                        onClick={() => setZoneFilter(z.id)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                          zoneFilter === z.id
                            ? dark
                              ? 'border-cyan-400 bg-cyan-500 text-slate-950'
                              : 'border-slate-900 bg-slate-900 text-white'
                            : dark
                              ? 'border-slate-700 bg-slate-900 text-slate-300'
                              : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        {z.label}
                      </button>
                    ))}
                  </div>

                  <select
                    aria-label="Parkhäuser sortieren"
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value as SortMode)}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                      dark
                        ? 'border-slate-700 bg-slate-900 text-slate-200'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <option value="recommended">Empfehlung</option>
                    {origin && (
                      <option value="fastest">Schnellste Gesamtzeit</option>
                    )}
                    <option value="vacant">Meiste frei</option>
                    <option value="nearest">Kürzester Fußweg</option>
                  </select>
                </div>

                <div className="space-y-2">
                  {filteredParking.map((item) => {
                    const f = item.facility;
                    const pill = statusPill(f, dark);
                    return (
                      <article
                        key={f.id}
                        onClick={() => {
                          setSelectedGarageId(f.id);
                          setMobileView('map');
                        }}
                        className={`cursor-pointer p-3.5 transition ${cardBase} ${
                          f.id === selectedGarageId
                            ? 'ring-2 ring-cyan-500/60'
                            : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <h3 className="truncate text-sm font-bold">
                                {f.name}
                              </h3>
                              {f.city === 'neu-ulm' && (
                                <span className="rounded-full bg-indigo-500/20 px-1.5 py-0.5 text-[9px] font-bold text-indigo-300">
                                  NU · INFO
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              {item.driveMinutes !== null
                                ? `~${item.driveMinutes}m Fahrt + ~${item.walkMinutes}m Fuß`
                                : `~${item.walkMinutes} Min Fußweg`}{' '}
                              · {f.address}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <span
                              className={`inline-block rounded-full border px-2 py-0.5 font-mono text-xs font-bold ${pill.cls}`}
                            >
                              {pill.label}
                            </span>
                            <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                              {f.hasRealtime && f.occupancyPct !== null
                                ? `von ${f.total} (${f.occupancyPct}%)`
                                : 'keine Live-API'}
                            </p>
                          </div>
                        </div>

                        <div
                          className={`mt-2.5 h-1.5 w-full overflow-hidden rounded-full ${
                            dark ? 'bg-slate-800' : 'bg-slate-100'
                          }`}
                        >
                          {f.hasRealtime && f.occupancyPct !== null ? (
                            <div
                              className={`h-full rounded-full ${pill.bar}`}
                              style={{
                                width: `${Math.max(3, f.occupancyPct)}%`,
                              }}
                            />
                          ) : (
                            <div className="h-full w-full bg-indigo-500/25" />
                          )}
                        </div>

                        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                          <span className="truncate">{item.reason}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRouteToGarage(f);
                            }}
                            className="inline-flex shrink-0 items-center gap-1 font-semibold text-cyan-400 hover:underline"
                          >
                            <Route className="h-3 w-3" /> Als Ziel
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}

            {lens === 'mobility' && mobilitySubTab === 'swu' && (
              <div className="space-y-3 pb-4">
                {origin && nearestStop && (
                  <section
                    className={`overflow-hidden rounded-2xl border ${
                      dark
                        ? 'border-emerald-500/40 bg-slate-900'
                        : 'border-emerald-300 bg-white'
                    }`}
                  >
                    <div
                      className={`border-b px-4 py-2.5 ${
                        dark
                          ? 'border-emerald-500/20 bg-emerald-500/10'
                          : 'border-emerald-100 bg-emerald-50'
                      }`}
                    >
                      <p className="text-[10px] font-bold tracking-wider text-emerald-400 uppercase">
                        Nächste SWU-Haltestelle ab {origin.label}
                      </p>
                      <h3 className="text-sm font-bold">
                        {nearestStop.name} · ~{nearestStop.walkMinutes} Min (
                        {nearestStop.distanceMeters} m)
                      </h3>
                    </div>
                    <ul className="divide-y divide-slate-800/30">
                      {nearestStop.departures.slice(0, 5).map((dep, i) => {
                        const delay = formatDelayBadge(dep, dark);
                        return (
                          <li
                            key={`ns-${dep.routeName}-${i}`}
                            className="flex items-center justify-between px-4 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className={`flex h-6 w-8 items-center justify-center rounded font-mono text-[11px] font-bold text-white ${
                                  dep.category === 'tram'
                                    ? 'bg-rose-600'
                                    : 'bg-teal-600'
                                }`}
                              >
                                {dep.routeName}
                              </span>
                              <span className="font-semibold">
                                {dep.direction}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold">
                                {formatCountdown(dep.countdownSec)}
                              </span>
                              <span
                                className={`rounded-full border px-1.5 text-[10px] font-semibold ${delay.cls}`}
                              >
                                {delay.text}
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {snapshot.transit.hubs.map((hub) => {
                    const active = activeHub?.stopNumber === hub.stopNumber;
                    return (
                      <button
                        key={hub.stopNumber}
                        type="button"
                        onClick={() => setSelectedHubNumber(hub.stopNumber)}
                        className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                          active
                            ? dark
                              ? 'border-cyan-400 bg-cyan-500 text-slate-950'
                              : 'border-slate-900 bg-slate-900 text-white'
                            : dark
                              ? 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600'
                              : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {hub.name}{' '}
                        <span className="font-mono text-[10px] opacity-70">
                          {hub.punctualPct}%
                        </span>
                      </button>
                    );
                  })}
                </div>

                {activeHub && (
                  <section className={`overflow-hidden ${cardBase}`}>
                    <div
                      className={`flex items-center justify-between border-b px-4 py-2.5 ${
                        dark
                          ? 'border-slate-800 bg-slate-900'
                          : 'border-slate-100 bg-slate-50'
                      }`}
                    >
                      <div>
                        <h3 className="text-sm font-bold">{activeHub.name}</h3>
                        <p className="text-[11px] text-slate-400">
                          Bus Ø +{activeHub.busAvgDelaySec ?? 0} s · Gesamt Ø +
                          {activeHub.avgDelaySec} s
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                          activeHub.busTrafficState === 'frei'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : activeHub.busTrafficState === 'zaeh'
                              ? 'bg-amber-500/15 text-amber-400'
                              : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {activeHub.busTrafficState.toUpperCase()}
                      </span>
                    </div>
                    <ul className="divide-y divide-slate-800/30">
                      {activeHub.departures.map((dep, i) => {
                        const delay = formatDelayBadge(dep, dark);
                        return (
                          <li
                            key={`${dep.routeName}-${dep.scheduledIso}-${i}`}
                            className="flex items-center justify-between gap-2 px-4 py-2.5"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={`flex h-7 w-9 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold text-white ${
                                  dep.category === 'tram'
                                    ? 'bg-rose-600'
                                    : 'bg-teal-600'
                                }`}
                              >
                                {dep.routeName}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold">
                                  {dep.direction}
                                </p>
                                <p className="text-[11px] text-slate-400">
                                  {dep.category === 'tram' ? 'Tram' : 'Bus'} ·
                                  Steig {dep.platform}
                                </p>
                              </div>
                            </div>
                            <div className="shrink-0 text-right">
                              <p className="font-mono text-xs font-bold">
                                {formatCountdown(dep.countdownSec)}
                              </p>
                              <span
                                className={`mt-0.5 inline-block rounded-full border px-1.5 text-[10px] font-semibold ${delay.cls}`}
                              >
                                {delay.text}
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}
              </div>
            )}

            {/* Task 002: Baustellen Ulm & Region (BEMaS BW) + Autobahn A7/A8 */}
            {lens === 'mobility' && mobilitySubTab === 'roads' && (
              <div className="space-y-3 pb-4">
                <section className={`${cardBase} p-3.5`}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-amber-400">
                      Baustellen &amp; Sperrungen Ulm / Region
                    </p>
                    <span className="rounded-full bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-300">
                      {closureCount} Vollsperr.
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Offizielle BEMaS-Baustellen (MobiData BW / SVZ-BW) inkl.
                    Straßengeometrie + Autobahn GmbH A7/A8. Klicke zum Anfliegen
                    auf der 3D-Karte.
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {(
                      [
                        { id: 'all', label: `Alle (${totalRoadworkCount})` },
                        {
                          id: 'closures',
                          label: `Vollsperrung (${closureCount})`,
                        },
                        {
                          id: 'autobahn',
                          label: `A7 / A8 (${snapshot.autobahn.length})`,
                        },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setRoadFilter(f.id)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                          roadFilter === f.id
                            ? dark
                              ? 'border-amber-400 bg-amber-500 text-slate-950'
                              : 'border-slate-900 bg-slate-900 text-white'
                            : dark
                              ? 'border-slate-700 bg-slate-900 text-slate-300'
                              : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </section>

                {/* Regional BEMaS Roadworks */}
                {roadFilter !== 'autobahn' && (
                  <div className="space-y-2">
                    {sortedRoadworks.length === 0 ? (
                      <p className={`${cardBase} p-4 text-xs text-slate-400`}>
                        Keine passenden regionalen Baustellen gemeldet.
                      </p>
                    ) : (
                      sortedRoadworks.map((rw) => (
                        <button
                          key={rw.id}
                          type="button"
                          onClick={() =>
                            triggerFlyTo(rw.lat, rw.lon, 14.6, rw.id)
                          }
                          className={`w-full p-3.5 text-left transition hover:border-amber-500/50 ${cardBase}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold">
                              <Construction
                                className={`h-3.5 w-3.5 ${
                                  rw.severity === 'closure'
                                    ? 'text-rose-400'
                                    : 'text-amber-400'
                                }`}
                              />
                              {rw.road}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                rw.severity === 'closure'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {rw.severity === 'closure'
                                ? 'Vollsperrung'
                                : 'Einschränkung'}
                            </span>
                          </div>
                          <p className="mt-1 text-xs font-semibold">
                            {rw.title}
                          </p>
                          {rw.description && (
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              {rw.description}
                            </p>
                          )}
                          {(rw.startDate || rw.endDate) && (
                            <p className="mt-1 font-mono text-[10px] text-slate-500">
                              {formatDateShort(rw.startDate) ?? 'aktiv'} –{' '}
                              {formatDateShort(rw.endDate) ?? 'offen'}
                            </p>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                )}

                {/* Autobahn A7 & A8 Incidents */}
                {roadFilter !== 'closures' && snapshot.autobahn.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <p className="px-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                      Autobahn A7 &amp; A8 Korridor
                    </p>
                    {snapshot.autobahn.map((inc) => (
                      <button
                        key={inc.id}
                        type="button"
                        onClick={() => triggerFlyTo(inc.lat, inc.lon, 13.5)}
                        className={`w-full p-3.5 text-left transition hover:border-amber-500/50 ${cardBase}`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                            <Construction
                              className={`h-3.5 w-3.5 ${
                                inc.kind === 'warning'
                                  ? 'text-rose-400'
                                  : 'text-amber-400'
                              }`}
                            />
                            {inc.road} ·{' '}
                            {inc.kind === 'warning' ? 'Warnung' : 'Baustelle'}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-semibold">
                          {inc.title}
                        </p>
                        {inc.subtitle && (
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {inc.subtitle}
                          </p>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {lens === 'water' && (
              <WaterLensPanel
                snapshot={snapshot}
                theme={theme}
                onFlyTo={triggerFlyTo}
              />
            )}
            {lens === 'climate' && (
              <ClimateLensPanel
                snapshot={snapshot}
                theme={theme}
                onFlyTo={triggerFlyTo}
              />
            )}
            {lens === 'mining' && (
              <MiningLensPanel snapshot={snapshot} theme={theme} />
            )}
          </div>

          {/* Legal Open-Data Attribution Footer */}
          <footer
            className={`shrink-0 border-t px-3.5 py-2 text-[10px] leading-snug text-slate-500 ${
              dark
                ? 'border-slate-800 bg-slate-950'
                : 'border-slate-200 bg-white'
            }`}
          >
            Open Data (0 €): Parken in Ulm (dl-de/by-2-0) · MobiData BW / BEMaS
            · SWU (CC-0) · Datenhub Ulm (CC-0) · LHP · DWD · Sensor.Community ·
            Autobahn GmbH · ORS/OSRM · AWS Terrain · Esri · Mapillary · © OSM
          </footer>
        </aside>

        {/* Right 3D MapLibre Canvas */}
        <section
          className={`${
            mobileView === 'map' ? 'block' : 'hidden'
          } relative h-full min-w-0 flex-1 lg:block`}
        >
          <TwinMap3D
            snapshot={snapshot}
            lens={lens}
            theme={theme}
            rankedParking={rankedParking}
            destination={destination}
            origin={origin}
            activeRoute={activeRoute}
            routeLoading={routeLoading}
            routeProfile={routeProfile}
            routeViaGarage={routeViaGarage}
            routeRoadworks={routeRoadworks}
            pickMode={pickMode}
            selectedGarageId={selectedGarageId}
            topGarageId={recommendation.topGarageId}
            flyTarget={flyTarget}
            onSelectGarage={setSelectedGarageId}
            onChangeRouteProfile={setRouteProfile}
            onToggleRouteViaGarage={() => setRouteViaGarage((v) => !v)}
            onRouteToGarage={handleRouteToGarage}
            onPickPointOnMap={handlePickPointOnMap}
            onCancelPickMode={() => setPickMode(null)}
          />
        </section>
      </main>
    </div>
  );
}
