'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildMobilityRecommendation,
  rankParkingForDestination,
} from '@/lib/analytics/stress-index';
import { trackGoatCounterEvent } from '@/lib/analytics/goatcounter';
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
  AlertTriangle,
  ArrowLeftRight,
  Bike,
  Bus,
  Car,
  ChevronRight,
  ChevronUp,
  Compass,
  Construction,
  ExternalLink,
  Footprints,
  Gauge,
  Globe,
  Layers,
  Leaf,
  Loader2,
  Map as MapIcon,
  Moon,
  ParkingSquare,
  Radio,
  RefreshCw,
  Route,
  Sun,
  TrainFront,
  Waves,
  X,
} from 'lucide-react';

type MobilitySubTab = 'pulse' | 'parking' | 'swu' | 'roads';
type SortMode = 'recommended' | 'vacant' | 'nearest' | 'fastest';
type RoadFilter = 'all' | 'closures' | 'autobahn';

/** Minimal architectural Ulmer Münster & skyline mark */
function UlmSkylineMark({ dark }: { dark: boolean }) {
  return (
    <svg
      viewBox="0 0 44 36"
      className={`h-8 w-10 shrink-0 ${dark ? 'text-slate-100' : 'text-[#1c2c32]'}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* Left town roofs */}
      <path d="M2 32V23L6 19L10 23V32" />
      <path d="M10 32V21L13.5 17.5L17 21V32" />
      {/* Ulmer Münster spire & nave */}
      <path d="M22 3V32" />
      <path d="M18.5 32V15L22 4.5L25.5 15V32" />
      <path d="M19.8 18.5H24.2" />
      <path d="M19.3 24H24.7" />
      {/* Right historic roofs / Neu-Ulm side */}
      <path d="M27 32V20L31 16.5L35 20V32" />
      <path d="M35 32V24L38.5 21L42 24V32" />
      {/* Danube baseline */}
      <path d="M2 32H42" strokeWidth="1.5" />
    </svg>
  );
}

function statusPill(f: ParkingFacility, dark: boolean) {
  switch (f.status) {
    case 'open':
      return {
        label: `${f.vacant} frei`,
        cls: dark
          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
          : 'bg-[#e5f6ed] text-[#146c43] border-[#c8ebd8]',
        bar: 'bg-[#169c6b]',
      };
    case 'low':
      return {
        label: `${f.vacant} frei`,
        cls: dark
          ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
          : 'bg-[#fef3c7] text-[#92580c] border-[#fde68a]',
        bar: 'bg-[#f09427]',
      };
    case 'critical':
      return {
        label: `${f.vacant} frei`,
        cls: dark
          ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
          : 'bg-[#fee2e2] text-[#991b1b] border-[#fecaca]',
        bar: 'bg-[#dc3e3e]',
      };
    case 'static_only':
      return {
        label: `${f.total} Pl.`,
        cls: dark
          ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35'
          : 'bg-indigo-50 text-indigo-700 border-indigo-200',
        bar: 'bg-indigo-400',
      };
    default:
      return {
        label: '0 / Zu',
        cls: dark
          ? 'bg-slate-800 text-slate-400 border-slate-700'
          : 'bg-[#f1f5f6] text-[#64737b] border-[#e2e8ea]',
        bar: 'bg-slate-400',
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
        : 'bg-[#e5f6ed] text-[#146c43] border-[#c8ebd8]',
    };
  }
  const mins = Math.max(1, Math.round(dep.deviationSec / 60));
  if (dep.deviationSec <= 180) {
    return {
      text: `+${mins} Min`,
      cls: dark
        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
        : 'bg-[#fef3c7] text-[#92580c] border-[#fde68a]',
    };
  }
  return {
    text: `+${mins} Min`,
    cls: dark
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
      : 'bg-[#fee2e2] text-[#991b1b] border-[#fecaca]',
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

  // Street Routing state
  const [routeProfile, setRouteProfile] = useState<RouteProfile>('driving');
  const [routeViaGarage, setRouteViaGarage] = useState(false);
  const [activeRoute, setActiveRoute] = useState<StreetRouteResult | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const [mobileView, setMobileView] = useState<'panel' | 'map'>('map');
  const openMobilePanel = useCallback((source: string) => {
    setMobileView('panel');
    trackGoatCounterEvent(`mobile-cockpit-${source}`, 'Mobile Cockpit geöffnet');
  }, []);
  const [selectedGarageId, setSelectedGarageId] = useState<string | null>(null);
  const [selectedHubNumber, setSelectedHubNumber] = useState<number>(1005);
  const [zoneFilter, setZoneFilter] = useState<ParkingZone | 'all'>('all');
  const [sortMode, setSortMode] = useState<SortMode>('recommended');
  const [roadFilter, setRoadFilter] = useState<RoadFilter>('all');
  const [flyTarget, setFlyTarget] = useState<MapFlyTarget | null>(null);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [secondsToNextRefresh, setSecondsToNextRefresh] = useState(60);

  // Keep UI light & friendly in both Daylight and Satellite modes; only Dark Ops switches chrome dark
  const dark = theme === 'dark';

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
          shortName: `Karte (${lat.toFixed(3)}, ${lat.toFixed(3)})`,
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
  const busDelayDisplay =
    snapshot.transit.busAvgDelaySec ?? snapshot.transit.avgDelaySec;

  const cardBase = dark
    ? 'rounded-2xl border border-slate-800 bg-slate-900/95 text-slate-100'
    : 'rounded-2xl border border-[#e5eaeb] bg-white text-[#142024] shadow-[0_2px_12px_rgba(15,23,42,0.04)]';

  const domainNavItems = [
    { id: 'mobility', label: 'Mobilität', icon: Car },
    { id: 'water', label: 'Donau', icon: Waves },
    { id: 'climate', label: 'Klima', icon: Leaf },
    { id: 'mining', label: 'Mining', icon: Layers },
  ] as const;

  const currentDomainMeta =
    domainNavItems.find((d) => d.id === lens) ?? domainNavItems[0];

  return (
    <div
      className={`flex h-dvh flex-col overflow-hidden transition-colors ${
        dark ? 'bg-[#070d18] text-slate-100' : 'bg-[#f5f7f7] text-[#142024]'
      }`}
    >
      {/* Row 1: Clean Friendly Primary Top Header */}
      <header
        className={`z-30 shrink-0 border-b ${
          dark
            ? 'border-slate-800 bg-slate-950'
            : 'border-[#e6ecee] bg-white'
        }`}
      >
        <div className="flex items-center justify-between gap-3 px-3 py-2.5 lg:px-5">
          {/* Left: Skyline Mark + Brand + Live Pill */}
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex items-center gap-2.5">
              <UlmSkylineMark dark={dark} />
              <div className="min-w-0">
                <h1 className="truncate text-[16px] leading-tight font-bold tracking-tight sm:text-[17px]">
                  Ulm &amp; Neu-Ulm Twin
                </h1>
                <p
                  className={`truncate text-[11px] ${
                    dark ? 'text-slate-400' : 'text-[#64737b]'
                  }`}
                >
                  3D Open-Data &amp; UlmMining
                </p>
              </div>
            </div>

            <div
              className={`hidden h-6 w-px sm:block ${
                dark ? 'bg-slate-800' : 'bg-[#e6ecee]'
              }`}
            />

            <span
              title={`Letztes Live-Update: ${updatedTimeStr} Uhr`}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums ${
                dark
                  ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/35'
                  : 'bg-[#e6f7ed] text-[#157347]'
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-[#1fa95c]" />
              {liveFeedCount}/{eligibleFeeds} LIVE
            </span>
          </div>

          {/* Center: 4 Main Domain Tabs (Desktop — right in the header like the screenshot!) */}
          <nav
            aria-label="Themenbereiche"
            className="hidden items-center gap-1 lg:flex"
          >
            {domainNavItems.map(({ id, label, icon: Icon }) => {
              const active = lens === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLens(id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[14px] font-medium transition ${
                    active
                      ? dark
                        ? 'bg-teal-500/20 font-semibold text-teal-200'
                        : 'bg-[#e6f3f0] font-semibold text-[#0f6258]'
                      : dark
                        ? 'text-slate-300 hover:bg-slate-900 hover:text-white'
                        : 'text-[#3b4b52] hover:bg-[#f2f6f6] hover:text-[#142024]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={1.85} />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right: Clean Search/Destination Field + Mobile Panel/Map Toggle */}
          <div className="flex items-center gap-2">
            <div className="hidden lg:block">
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

            {/* Mobile 3D / Daten Switcher (3D-first) */}
            <div
              className={`flex rounded-xl border p-0.5 lg:hidden ${
                dark
                  ? 'border-slate-800 bg-slate-900'
                  : 'border-[#dfe5e7] bg-[#f2f5f6]'
              }`}
            >
              <button
                type="button"
                onClick={() => setMobileView('map')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  mobileView === 'map'
                    ? 'bg-[#0f6258] text-white'
                    : dark
                      ? 'text-slate-400'
                      : 'text-[#55646b]'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                3D
              </button>
              <button
                type="button"
                onClick={() => openMobilePanel('header')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  mobileView === 'panel'
                    ? 'bg-[#0f6258] text-white'
                    : dark
                      ? 'text-slate-400'
                      : 'text-[#55646b]'
                }`}
              >
                <Gauge className="h-3.5 w-3.5" />
                Daten
              </button>
            </div>
          </div>
        </div>

        {/* Row 2: Secondary Contextual Sub-Bar (Desktop) */}
        <div
          className={`hidden items-center justify-between gap-3 border-t px-5 py-2 lg:flex ${
            dark
              ? 'border-slate-800/80 bg-slate-950/80'
              : 'border-[#edf1f2] bg-[#fafcfc]'
          }`}
        >
          {/* Left: Domain Title + Mobility Sub-Tabs */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-sm font-bold">
              {lens === 'mobility' ? (
                <Gauge className="h-4 w-4 text-[#0f6258]" />
              ) : (
                <currentDomainMeta.icon className="h-4 w-4 text-[#0f6258]" />
              )}
              <span>{currentDomainMeta.label}</span>
            </div>

            <div
              className={`h-5 w-px ${dark ? 'bg-slate-800' : 'bg-[#dfe5e7]'}`}
            />

            {lens === 'mobility' ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMobilitySubTab('pulse')}
                  className={`rounded-xl px-4 py-1.5 text-[13px] font-semibold transition ${
                    mobilitySubTab === 'pulse'
                      ? 'bg-[#0f6258] text-white shadow-2xs'
                      : dark
                        ? 'text-slate-300 hover:bg-slate-800'
                        : 'text-[#3b4b52] hover:bg-[#edf2f3]'
                  }`}
                >
                  Pulse
                </button>

                <button
                  type="button"
                  onClick={() => setMobilitySubTab('parking')}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-[13px] font-medium transition ${
                    mobilitySubTab === 'parking'
                      ? 'bg-[#0f6258] font-semibold text-white shadow-2xs'
                      : dark
                        ? 'text-slate-300 hover:bg-slate-800'
                        : 'text-[#3b4b52] hover:bg-[#edf2f3]'
                  }`}
                >
                  <span>Parken</span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                      mobilitySubTab === 'parking'
                        ? 'bg-white/20 text-white'
                        : dark
                          ? 'bg-slate-800 text-teal-300'
                          : 'bg-[#e6f3f0] text-[#0f6258]'
                    }`}
                  >
                    {snapshot.parking.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setMobilitySubTab('swu')}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[13px] font-medium transition ${
                    mobilitySubTab === 'swu'
                      ? 'bg-[#0f6258] font-semibold text-white shadow-2xs'
                      : dark
                        ? 'text-slate-300 hover:bg-slate-800'
                        : 'text-[#3b4b52] hover:bg-[#edf2f3]'
                  }`}
                >
                  <Bus className="h-3.5 w-3.5" />
                  <span>SWU &amp; Stau</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMobilitySubTab('roads')}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-[13px] font-medium transition ${
                    mobilitySubTab === 'roads'
                      ? 'bg-[#0f6258] font-semibold text-white shadow-2xs'
                      : dark
                        ? 'text-slate-300 hover:bg-slate-800'
                        : 'text-[#3b4b52] hover:bg-[#edf2f3]'
                  }`}
                >
                  <Construction className="h-3.5 w-3.5" />
                  <span>Baustellen</span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                      mobilitySubTab === 'roads'
                        ? 'bg-white/20 text-white'
                        : dark
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-[#fdedd5] text-[#9a5412]'
                    }`}
                  >
                    {totalRoadworkCount}
                  </span>
                </button>
              </div>
            ) : (
              <p
                className={`text-xs ${
                  dark ? 'text-slate-400' : 'text-[#55646b]'
                }`}
              >
                {lens === 'water' &&
                  `Hochwasserportal Bayern/BW & Datenhub Ulm · ${snapshot.floodGauges.length} Pegel`}
                {lens === 'climate' &&
                  `DWD Ulm-Mähringen, Weinhof-Sensorik & ${snapshot.airQuality.sensors.length} Feinstaub-Knoten`}
                {lens === 'mining' &&
                  `UlmMining Langzeitarchiv (Zstd Parquet) · ${snapshot.archive?.archiveStats.totalSnapshots ?? 0} Snapshots`}
              </p>
            )}
          </div>

          {/* Right: Start Route Picker + Basemap Switcher + Refresh */}
          <div className="flex items-center gap-2">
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

            {origin && (
              <button
                type="button"
                onClick={handleSwapEndpoints}
                title="Start und Ziel tauschen"
                className={`rounded-xl border p-1.5 transition ${
                  dark
                    ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-teal-500/60 hover:text-teal-300'
                    : 'border-[#dfe5e7] bg-white text-[#4c5b63] hover:bg-[#f2f5f6]'
                }`}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
              </button>
            )}

            <div
              className={`h-5 w-px ${dark ? 'bg-slate-800' : 'bg-[#dfe5e7]'}`}
            />

            {/* Compact 3-Mode Basemap Switch */}
            <div
              className={`flex items-center rounded-xl border p-0.5 ${
                dark
                  ? 'border-slate-800 bg-slate-900'
                  : 'border-[#dfe5e7] bg-[#f2f5f6]'
              }`}
              role="group"
              aria-label="Kartenstil wechseln"
            >
              {(
                [
                  { id: 'daylight', label: 'Hell', icon: Sun, title: 'Daylight 3D' },
                  {
                    id: 'satellite',
                    label: 'Satellit',
                    icon: Globe,
                    title: 'Satellit 3D (Luftbild + 3D-Gebäude)',
                  },
                  { id: 'dark', label: 'Nacht', icon: Moon, title: 'Dark 3D' },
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
                        ? 'bg-[#0f6258] text-white shadow-2xs'
                        : dark
                          ? 'text-slate-400 hover:text-slate-100'
                          : 'text-[#55646b] hover:text-[#142024]'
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
              title={`Daten jetzt aktualisieren (Stand ${updatedTimeStr} Uhr)`}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-60 ${
                dark
                  ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-600'
                  : 'border-[#dfe5e7] bg-white text-[#4c5b63] hover:bg-[#f4f7f7]'
              }`}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-[#0f6258] ${
                  isRefreshing ? 'animate-spin' : ''
                }`}
              />
              <span className="text-[11px] text-[#75848c] tabular-nums">
                {secondsToNextRefresh}s
              </span>
            </button>
          </div>
        </div>

        {/* Mobile Slim Domain Nav Strip (maximizes 3D Map viewport) */}
        <div
          className={`border-t px-3 py-1.5 lg:hidden ${
            dark ? 'border-slate-800 bg-slate-950' : 'border-[#edf1f2] bg-[#fafcfc]'
          }`}
        >
          <div className="grid grid-cols-4 gap-1">
            {domainNavItems.map(({ id, label, icon: Icon }) => {
              const active = lens === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLens(id)}
                  className={`flex items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-xs font-semibold transition ${
                    active
                      ? dark
                        ? 'bg-teal-500/20 text-teal-200'
                        : 'bg-[#e6f3f0] text-[#0f6258]'
                      : dark
                        ? 'text-slate-400'
                        : 'text-[#55646b]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {refreshError && (
          <div className="mx-3 mb-2 flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 lg:mx-5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            Aktualisierung fehlgeschlagen ({refreshError}) — zeige letzten Stand.
          </div>
        )}
      </header>

      {/* Main Split Workspace (Desktop split, Mobile 3D-first + Bottom-Sheet Cockpit) */}
      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Mobile Bottom-Sheet Backdrop */}
        {mobileView === 'panel' && (
          <button
            type="button"
            aria-label="Cockpit schließen und zurück zur 3D-Karte"
            onClick={() => setMobileView('map')}
            className="fixed inset-0 z-30 bg-slate-950/45 backdrop-blur-[2px] transition-opacity lg:hidden"
          />
        )}

        {/* Left Sidebar (Desktop) / Animated Bottom-Sheet (Mobile) */}
        <aside
          className={`${
            mobileView === 'panel'
              ? 'translate-y-0 pointer-events-auto'
              : 'translate-y-full pointer-events-none lg:pointer-events-auto'
          } fixed inset-x-0 bottom-0 z-40 flex h-[84dvh] max-h-[84dvh] w-full shrink-0 flex-col rounded-t-3xl border-t shadow-[0_-16px_48px_rgba(15,23,42,0.28)] transition-transform duration-300 ease-out lg:static lg:z-auto lg:h-full lg:max-h-none lg:w-[375px] lg:translate-y-0 lg:rounded-none lg:border-t-0 lg:border-r lg:shadow-none xl:w-[395px] ${
            dark
              ? 'border-slate-800/90 bg-slate-950'
              : 'border-[#e5eaeb] bg-[#f5f7f7]'
          }`}
        >
          {/* Mobile Bottom-Sheet Handle + Header */}
          <div
            className={`shrink-0 rounded-t-3xl border-b px-3.5 pt-2 pb-2.5 lg:hidden ${
              dark
                ? 'border-slate-800 bg-slate-950'
                : 'border-[#e5eaeb] bg-white'
            }`}
          >
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-400/40" />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#1fa95c]" />
                <span className="text-xs font-bold tracking-tight">
                  Live-Cockpit · {currentDomainMeta.label}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileView('map')}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition ${
                  dark
                    ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                    : 'border-[#dfe5e7] bg-[#f5f7f7] text-[#324148] hover:bg-[#eaf0f1]'
                }`}
              >
                <X className="h-3.5 w-3.5" />
                3D-Karte
              </button>
            </div>
            {/* Mobile Start/Ziel Strip inside Bottom-Sheet */}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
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
          </div>

          {/* Mobile-Only Mobility Sub-Tabs */}
          {lens === 'mobility' && (
            <div
              className={`grid shrink-0 grid-cols-4 gap-1 border-b px-3 py-2 text-[11px] font-semibold lg:hidden ${
                dark
                  ? 'border-slate-800 bg-slate-900/60'
                  : 'border-[#e5eaeb] bg-white'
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
                  className={`rounded-lg py-1.5 transition ${
                    mobilitySubTab === t.id
                      ? 'bg-[#0f6258] text-white'
                      : dark
                        ? 'text-slate-400'
                        : 'text-[#55646b]'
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
                {/* Active Street Route Card (when Start is chosen) */}
                {origin && (
                  <section
                    className={`rounded-2xl border p-4 ${
                      dark
                        ? 'border-teal-500/35 bg-slate-900 text-slate-100'
                        : 'border-[#cde6e1] bg-white shadow-[0_2px_12px_rgba(15,23,42,0.04)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0f6258]">
                        <Route className="h-3.5 w-3.5" />
                        Echte Straßenroute (A → B)
                      </span>
                      {activeRoute && (
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                            dark
                              ? 'bg-slate-800 text-slate-300'
                              : 'bg-[#f2f5f6] text-[#55646b]'
                          }`}
                        >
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
                            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-semibold transition ${
                              active
                                ? 'border-[#0f6258] bg-[#0f6258] text-white'
                                : dark
                                  ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                                  : 'border-[#dfe5e7] bg-[#f8fafa] text-[#3b4b52] hover:bg-white'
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
                              ? 'border-[#b6dbd5] bg-[#ebf5f3] text-[#0f6258]'
                              : dark
                                ? 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                                : 'border-[#dfe5e7] bg-white text-[#55646b]'
                          }`}
                        >
                          {routeViaGarage ? '✓ über Parkhaus' : '+ über Parkhaus'}
                        </button>
                      )}
                    </div>

                    <div className="mt-3 flex items-baseline justify-between gap-2 tabular-nums">
                      {routeLoading ? (
                        <span className="inline-flex items-center gap-1.5 text-xs text-[#0f6258]">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Berechne Straßenweg...
                        </span>
                      ) : activeRoute ? (
                        <div className="flex items-baseline gap-2.5">
                          <span className="text-xl font-extrabold text-[#0f6258]">
                            {Math.max(1, Math.round(activeRoute.durationSeconds / 60))}{' '}
                            Min
                          </span>
                          <span className="text-sm font-semibold text-[#55646b]">
                            {(activeRoute.distanceMeters / 1000)
                              .toFixed(1)
                              .replace('.', ',')}{' '}
                            km
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-rose-600">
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
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0f6258] hover:underline"
                      >
                        Google Maps <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    {routeRoadworks.length > 0 && (
                      <div
                        className={`mt-3 space-y-1.5 rounded-xl border p-2.5 ${
                          dark
                            ? 'border-amber-500/40 bg-amber-500/10'
                            : 'border-[#f6d9ab] bg-[#fff9ef]'
                        }`}
                      >
                        <p
                          className={`flex items-center gap-1.5 text-xs font-semibold ${
                            dark ? 'text-amber-300' : 'text-[#9a5412]'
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
                                : 'bg-white hover:bg-[#fef6e7]'
                            }`}
                          >
                            <span className="truncate font-semibold">
                              <span className="font-mono text-[#9a5412]">
                                {rw.road}
                              </span>{' '}
                              · {rw.title}
                            </span>
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                rw.severity === 'closure'
                                  ? 'bg-[#fee2e2] text-[#991b1b]'
                                  : 'bg-[#fdedd5] text-[#9a5412]'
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

                {/* Unified Hero Stress Card (matching the screenshot's friendly white sidebar card) */}
                <StressGauge
                  stressIndex={snapshot.stressIndex}
                  theme={theme}
                  recommendationSlot={
                    <div
                      className={`rounded-xl border p-3 transition ${
                        dark
                          ? 'border-teal-500/30 bg-teal-950/35'
                          : 'border-[#d6ebe7] bg-[#ebf6f4]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                            dark ? 'text-teal-300' : 'text-[#0f6258]'
                          }`}
                        >
                          <Compass className="h-3.5 w-3.5" />
                          Empfehlung
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                            dark
                              ? 'bg-teal-500/20 text-teal-200'
                              : 'bg-white/80 text-[#0f6258]'
                          }`}
                        >
                          {recommendation.mode === 'auto'
                            ? 'Auto OK'
                            : recommendation.mode === 'oepnv'
                              ? 'ÖPNV Tipp'
                              : 'Abwägen'}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          if (topGarage) {
                            setSelectedGarageId(topGarage.facility.id);
                            setMobileView('map');
                          } else {
                            setMobilitySubTab('parking');
                          }
                        }}
                        className="mt-1 flex w-full items-center justify-between gap-2 text-left group"
                      >
                        <h3 className="text-[14px] leading-snug font-bold group-hover:text-[#0f6258]">
                          {recommendation.headline}
                        </h3>
                        <ChevronRight
                          className={`h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                            dark ? 'text-teal-300' : 'text-[#0f6258]'
                          }`}
                        />
                      </button>

                      <p
                        className={`mt-0.5 text-[11.5px] leading-snug ${
                          dark ? 'text-slate-300' : 'text-[#485a60]'
                        }`}
                      >
                        {recommendation.subline}
                      </p>

                      {origin && (
                        <div className="mt-3 grid grid-cols-2 gap-2 tabular-nums">
                          <div
                            className={`rounded-xl border p-2.5 ${
                              dark
                                ? 'border-slate-800 bg-slate-950/70'
                                : 'border-white bg-white'
                            }`}
                          >
                            <p className="flex items-center gap-1 text-[11px] font-medium text-[#64737b]">
                              <Car className="h-3.5 w-3.5 text-[#0f6258]" /> Auto + Parken
                            </p>
                            <p className="mt-0.5 text-base font-bold">
                              {recommendation.estimatedCarMinutes !== null
                                ? `~${recommendation.estimatedCarMinutes} Min`
                                : '–'}
                            </p>
                            <p className="truncate text-[10px] text-[#75848c]">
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
                            <p className="flex items-center gap-1 text-[11px] font-medium text-[#64737b]">
                              <TrainFront className="h-3.5 w-3.5 text-[#0f6258]" /> SWU
                              ÖPNV
                            </p>
                            <p className="mt-0.5 text-base font-bold">
                              {nearestLoading ? (
                                <Loader2 className="h-4 w-4 animate-spin text-[#0f6258]" />
                              ) : recommendation.estimatedTransitMinutes !== null ? (
                                `~${recommendation.estimatedTransitMinutes} Min`
                              ) : (
                                '–'
                              )}
                            </p>
                            <p className="truncate text-[10px] text-[#75848c]">
                              {nearestStop
                                ? `ab ${nearestStop.name}`
                                : 'SWU-Nahbereich'}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  }
                  footerSlot={
                    <div className="grid grid-cols-2 items-center divide-x divide-[#edf1f2] tabular-nums">
                      <button
                        type="button"
                        onClick={() => setMobilitySubTab('parking')}
                        className="flex items-center gap-2.5 pr-3 text-left transition hover:opacity-80"
                      >
                        <ParkingSquare
                          className={`h-6 w-6 shrink-0 ${
                            dark ? 'text-slate-300' : 'text-[#2c3a40]'
                          }`}
                          strokeWidth={1.65}
                        />
                        <div className="min-w-0">
                          <p className="text-[16px] leading-tight font-extrabold">
                            {snapshot.parkingTotals.totalVacant.toLocaleString('de-DE')}
                          </p>
                          <p
                            className={`truncate text-[11px] ${
                              dark ? 'text-slate-400' : 'text-[#64737b]'
                            }`}
                          >
                            freie Plätze
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setMobilitySubTab('swu')}
                        className="flex items-center gap-2.5 pl-3.5 text-left transition hover:opacity-80"
                      >
                        <Bus
                          className={`h-6 w-6 shrink-0 ${
                            dark ? 'text-slate-300' : 'text-[#2c3a40]'
                          }`}
                          strokeWidth={1.65}
                        />
                        <div className="min-w-0">
                          <p className="text-[16px] leading-tight font-extrabold">
                            +{busDelayDisplay} s
                          </p>
                          <p
                            className={`truncate text-[11px] ${
                              dark ? 'text-slate-400' : 'text-[#64737b]'
                            }`}
                          >
                            Bus-Verzögerung
                          </p>
                        </div>
                      </button>
                    </div>
                  }
                />

                {/* SWU-Bus-Stau-Radar Compact Card */}
                <section className={`${cardBase} p-4`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-sm font-bold">
                      <Radio className="h-4 w-4 text-[#f09427]" />
                      SWU Bus-Stau-Radar
                    </span>
                    <button
                      type="button"
                      onClick={() => setMobilitySubTab('swu')}
                      className="text-xs font-semibold text-[#0f6258] hover:underline"
                    >
                      Alle Knoten →
                    </button>
                  </div>
                  <div className="mt-3 space-y-1.5">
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
                            ? 'border-slate-800 bg-slate-800/50 hover:border-teal-500/40'
                            : 'border-[#edf1f2] bg-[#f8fafa] hover:border-[#b6dbd5] hover:bg-white'
                        }`}
                      >
                        <span className="truncate font-semibold">
                          {hub.name}{' '}
                          <span className="text-[11px] font-normal text-[#75848c]">
                            ({hub.city === 'neu-ulm' ? 'NU' : 'UL'})
                          </span>
                        </span>
                        <span
                          className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                            hub.busTrafficState === 'frei'
                              ? dark
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-[#e5f6ed] text-[#146c43]'
                              : hub.busTrafficState === 'zaeh'
                                ? dark
                                  ? 'bg-amber-500/15 text-amber-300'
                                  : 'bg-[#fef3c7] text-[#92580c]'
                                : dark
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-[#fee2e2] text-[#991b1b]'
                          }`}
                        >
                          +{hub.busAvgDelaySec} s ·{' '}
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
                <section className="grid grid-cols-3 gap-2 tabular-nums">
                  <button
                    type="button"
                    onClick={() => setLens('water')}
                    className={`${cardBase} p-3 text-left transition hover:border-[#b6dbd5]`}
                  >
                    <p className="text-[11px] font-medium text-[#64737b]">
                      Donau Pegel
                    </p>
                    <p className="mt-1 text-base font-bold text-[#0f6258]">
                      MS{' '}
                      {snapshot.floodGauges.reduce(
                        (m, g) => Math.max(m, g.lhpClass),
                        0
                      )}
                    </p>
                    <p className="truncate text-[10px] text-[#75848c]">
                      Blau {snapshot.datenhub.waterTempC ?? '–'} °C
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLens('climate')}
                    className={`${cardBase} p-3 text-left transition hover:border-[#b6dbd5]`}
                  >
                    <p className="text-[11px] font-medium text-[#64737b]">
                      Fahrbahn
                    </p>
                    <p className="mt-1 text-base font-bold text-[#1d6fd6]">
                      {snapshot.datenhub.roadSurfaceTempC !== null
                        ? `${snapshot.datenhub.roadSurfaceTempC.toFixed(1).replace('.', ',')} °C`
                        : '–'}
                    </p>
                    <p className="truncate text-[10px] text-[#75848c]">
                      AQI {snapshot.airQuality.aqiEu ?? '–'}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLens('mining')}
                    className={`${cardBase} p-3 text-left transition hover:border-[#b6dbd5]`}
                  >
                    <p className="text-[11px] font-medium text-[#64737b]">
                      UlmMining
                    </p>
                    <p className="mt-1 text-base font-bold text-[#146c43]">
                      {snapshot.archive?.archiveStats.totalSnapshots ?? 0} Snaps
                    </p>
                    <p className="truncate text-[10px] text-[#75848c]">
                      {snapshot.archive
                        ? `${(snapshot.archive.archiveStats.totalParquetBytes / 1024).toFixed(1).replace('.', ',')} KB`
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
                        className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                          zoneFilter === z.id
                            ? 'border-[#0f6258] bg-[#0f6258] text-white'
                            : dark
                              ? 'border-slate-700 bg-slate-900 text-slate-300'
                              : 'border-[#dfe5e7] bg-white text-[#4c5b63] hover:bg-[#f2f6f6]'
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
                    className={`rounded-xl border px-2.5 py-1 text-xs font-medium ${
                      dark
                        ? 'border-slate-700 bg-slate-900 text-slate-200'
                        : 'border-[#dfe5e7] bg-white text-[#27373e]'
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

                <div className="space-y-2.5">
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
                            ? 'ring-2 ring-[#0f6258]/50'
                            : 'hover:border-[#b6dbd5]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <h3 className="truncate text-sm font-bold">
                                {f.name}
                              </h3>
                              {f.city === 'neu-ulm' && (
                                <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                                  Neu-Ulm
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[11px] text-[#64737b]">
                              {item.driveMinutes !== null
                                ? `~${item.driveMinutes}m Fahrt + ~${item.walkMinutes}m Fuß`
                                : `~${item.walkMinutes} Min Fußweg`}{' '}
                              · {f.address}
                            </p>
                          </div>
                          <div className="shrink-0 text-right tabular-nums">
                            <span
                              className={`inline-block rounded-lg border px-2 py-0.5 text-xs font-bold ${pill.cls}`}
                            >
                              {pill.label}
                            </span>
                            <p className="mt-0.5 text-[10px] text-[#75848c]">
                              {f.hasRealtime && f.occupancyPct !== null
                                ? `von ${f.total} (${f.occupancyPct}%)`
                                : 'keine Live-API'}
                            </p>
                          </div>
                        </div>

                        <div
                          className={`mt-2.5 h-1.5 w-full overflow-hidden rounded-full ${
                            dark ? 'bg-slate-800' : 'bg-[#edf1f2]'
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
                            <div className="h-full w-full bg-indigo-200" />
                          )}
                        </div>

                        <div className="mt-2 flex items-center justify-between text-[11px] text-[#64737b]">
                          <span className="truncate">{item.reason}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRouteToGarage(f);
                            }}
                            className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#0f6258] hover:underline"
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
                        ? 'border-teal-500/40 bg-slate-900'
                        : 'border-[#cde6e1] bg-white shadow-[0_2px_12px_rgba(15,23,42,0.04)]'
                    }`}
                  >
                    <div
                      className={`border-b px-4 py-2.5 ${
                        dark
                          ? 'border-teal-500/20 bg-teal-500/10'
                          : 'border-[#d6ebe7] bg-[#ebf6f4]'
                      }`}
                    >
                      <p className="text-[11px] font-semibold text-[#0f6258]">
                        Nächste SWU-Haltestelle ab {origin.label}
                      </p>
                      <h3 className="text-sm font-bold">
                        {nearestStop.name} · ~{nearestStop.walkMinutes} Min (
                        {nearestStop.distanceMeters} m)
                      </h3>
                    </div>
                    <ul
                      className={`divide-y ${
                        dark ? 'divide-slate-800' : 'divide-[#edf1f2]'
                      }`}
                    >
                      {nearestStop.departures.slice(0, 5).map((dep, i) => {
                        const delay = formatDelayBadge(dep, dark);
                        return (
                          <li
                            key={`ns-${dep.routeName}-${i}`}
                            className="flex items-center justify-between px-4 py-2.5 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className={`flex h-6 w-8 items-center justify-center rounded-md text-[11px] font-bold text-white ${
                                  dep.category === 'tram'
                                    ? 'bg-rose-600'
                                    : 'bg-[#0f6258]'
                                }`}
                              >
                                {dep.routeName}
                              </span>
                              <span className="font-semibold">
                                {dep.direction}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 tabular-nums">
                              <span className="font-bold">
                                {formatCountdown(dep.countdownSec)}
                              </span>
                              <span
                                className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${delay.cls}`}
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
                        className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition tabular-nums ${
                          active
                            ? 'border-[#0f6258] bg-[#0f6258] text-white'
                            : dark
                              ? 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600'
                              : 'border-[#dfe5e7] bg-white text-[#3b4b52] hover:bg-[#f2f6f6]'
                        }`}
                      >
                        {hub.name}{' '}
                        <span className="text-[11px] opacity-75">
                          {hub.punctualPct}%
                        </span>
                      </button>
                    );
                  })}
                </div>

                {activeHub && (
                  <section className={`overflow-hidden ${cardBase}`}>
                    <div
                      className={`flex items-center justify-between border-b px-4 py-3 ${
                        dark
                          ? 'border-slate-800 bg-slate-900'
                          : 'border-[#edf1f2] bg-[#f8fafa]'
                      }`}
                    >
                      <div>
                        <h3 className="text-sm font-bold">{activeHub.name}</h3>
                        <p className="text-[11px] text-[#64737b] tabular-nums">
                          Bus Ø +{activeHub.busAvgDelaySec ?? 0} s · Gesamt Ø +
                          {activeHub.avgDelaySec} s
                        </p>
                      </div>
                      <span
                        className={`rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                          activeHub.busTrafficState === 'frei'
                            ? dark
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-[#e5f6ed] text-[#146c43]'
                            : activeHub.busTrafficState === 'zaeh'
                              ? dark
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-[#fef3c7] text-[#92580c]'
                              : dark
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-[#fee2e2] text-[#991b1b]'
                        }`}
                      >
                        {activeHub.busTrafficState === 'frei'
                          ? 'Frei'
                          : activeHub.busTrafficState === 'zaeh'
                            ? 'Zäh'
                            : 'Stau'}
                      </span>
                    </div>
                    <ul
                      className={`divide-y ${
                        dark ? 'divide-slate-800' : 'divide-[#edf1f2]'
                      }`}
                    >
                      {activeHub.departures.map((dep, i) => {
                        const delay = formatDelayBadge(dep, dark);
                        return (
                          <li
                            key={`${dep.routeName}-${dep.scheduledIso}-${i}`}
                            className="flex items-center justify-between gap-2 px-4 py-2.5"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={`flex h-7 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white ${
                                  dep.category === 'tram'
                                    ? 'bg-rose-600'
                                    : 'bg-[#0f6258]'
                                }`}
                              >
                                {dep.routeName}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold">
                                  {dep.direction}
                                </p>
                                <p className="text-[11px] text-[#75848c]">
                                  {dep.category === 'tram' ? 'Tram' : 'Bus'} ·
                                  Steig {dep.platform}
                                </p>
                              </div>
                            </div>
                            <div className="shrink-0 text-right tabular-nums">
                              <p className="text-xs font-bold">
                                {formatCountdown(dep.countdownSec)}
                              </p>
                              <span
                                className={`mt-0.5 inline-block rounded-md border px-1.5 py-0.2 text-[10px] font-semibold ${delay.cls}`}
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

            {/* Baustellen Ulm & Region (BEMaS BW) + Autobahn A7/A8 */}
            {lens === 'mobility' && mobilitySubTab === 'roads' && (
              <div className="space-y-3 pb-4">
                <section className={`${cardBase} p-4`}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold">
                      Baustellen &amp; Sperrungen
                    </p>
                    <span className="rounded-lg bg-[#fee2e2] px-2 py-0.5 text-[11px] font-bold text-[#991b1b] tabular-nums">
                      {closureCount} Vollsperrungen
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#64737b]">
                    Offizielle BEMaS-Baustellen (MobiData BW / SVZ-BW) inkl.
                    Straßengeometrie + Autobahn GmbH A7/A8. Klicke zum Anfliegen
                    auf der Karte.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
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
                        className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                          roadFilter === f.id
                            ? 'border-[#0f6258] bg-[#0f6258] text-white'
                            : dark
                              ? 'border-slate-700 bg-slate-900 text-slate-300'
                              : 'border-[#dfe5e7] bg-[#f8fafa] text-[#4c5b63] hover:bg-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </section>

                {roadFilter !== 'autobahn' && (
                  <div className="space-y-2">
                    {sortedRoadworks.length === 0 ? (
                      <p className={`${cardBase} p-4 text-xs text-[#64737b]`}>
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
                          className={`w-full p-3.5 text-left transition hover:border-[#f09427] ${cardBase}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold">
                              <Construction
                                className={`h-3.5 w-3.5 ${
                                  rw.severity === 'closure'
                                    ? 'text-[#dc3e3e]'
                                    : 'text-[#ea7626]'
                                }`}
                              />
                              {rw.road}
                            </span>
                            <span
                              className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                                rw.severity === 'closure'
                                  ? 'bg-[#fee2e2] text-[#991b1b]'
                                  : 'bg-[#fdedd5] text-[#9a5412]'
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
                            <p className="mt-0.5 text-[11px] text-[#64737b]">
                              {rw.description}
                            </p>
                          )}
                          {(rw.startDate || rw.endDate) && (
                            <p className="mt-1 text-[11px] text-[#75848c] tabular-nums">
                              {formatDateShort(rw.startDate) ?? 'aktiv'} –{' '}
                              {formatDateShort(rw.endDate) ?? 'offen'}
                            </p>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                )}

                {roadFilter !== 'closures' && snapshot.autobahn.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <p className="px-1 text-xs font-semibold text-[#64737b]">
                      Autobahn A7 &amp; A8 Korridor
                    </p>
                    {snapshot.autobahn.map((inc) => (
                      <button
                        key={inc.id}
                        type="button"
                        onClick={() => triggerFlyTo(inc.lat, inc.lon, 13.5)}
                        className={`w-full p-3.5 text-left transition hover:border-[#f09427] ${cardBase}`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                            <Construction
                              className={`h-3.5 w-3.5 ${
                                inc.kind === 'warning'
                                  ? 'text-[#dc3e3e]'
                                  : 'text-[#ea7626]'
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
                          <p className="mt-0.5 text-[11px] text-[#64737b]">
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
            className={`shrink-0 border-t px-3.5 py-2 text-[10px] leading-snug ${
              dark
                ? 'border-slate-800 bg-slate-950 text-slate-500'
                : 'border-[#e5eaeb] bg-white text-[#75848c]'
            }`}
          >
            Open Data (0 €): Parken in Ulm (dl-de/by-2-0) · MobiData BW / BEMaS
            · SWU (CC-0) · Datenhub Ulm (CC-0) · LHP · DWD · Sensor.Community ·
            Autobahn GmbH · ORS/OSRM · AWS Terrain · Esri · Mapillary · © OSM
          </footer>
        </aside>

        {/* Right 3D MapLibre Canvas (always mounted so Bottom-Sheet opens with zero WebGL reload) */}
        <section className="relative block h-full min-w-0 flex-1">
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
            onOpenClimate={() => {
              setLens('climate');
              openMobilePanel('map-hud');
            }}
            onOpenParking={() => {
              setLens('mobility');
              setMobilitySubTab('parking');
              openMobilePanel('map-hud');
            }}
          />

          {/* Mobile Compact Live-Data Teaser Dock (bottom edge over 3D Map) */}
          {mobileView === 'map' && !pickMode && (
            <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex justify-center lg:hidden">
              <button
                type="button"
                onClick={() => openMobilePanel('dock')}
                className={`pointer-events-auto flex w-full max-w-md items-center justify-between gap-2.5 rounded-2xl border px-3 py-2.5 text-left shadow-[0_12px_36px_rgba(15,23,42,0.22)] backdrop-blur-md transition active:scale-[0.985] ${
                  dark
                    ? 'border-slate-700/90 bg-slate-950/90 text-slate-100'
                    : 'border-[#dce4e6] bg-white/95 text-[#142024]'
                }`}
              >
                {/* Compact Live Glance */}
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#1fa95c]" />
                  </span>

                  {lens === 'mobility' && (
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
                      <span className="inline-flex items-center gap-1 font-bold tabular-nums">
                        <span
                          className={
                            snapshot.stressIndex.score >= 70
                              ? 'text-rose-500'
                              : snapshot.stressIndex.score >= 45
                                ? 'text-amber-500'
                                : 'text-[#148a5b]'
                          }
                        >
                          Stress {snapshot.stressIndex.score}
                        </span>
                      </span>
                      <span
                        className={dark ? 'text-slate-600' : 'text-slate-300'}
                      >
                        ·
                      </span>
                      <span className="truncate font-semibold tabular-nums">
                        {snapshot.parkingTotals.totalVacant.toLocaleString(
                          'de-DE'
                        )}{' '}
                        Plätze frei
                      </span>
                      {totalRoadworkCount > 0 && (
                        <>
                          <span
                            className={`hidden sm:inline ${dark ? 'text-slate-600' : 'text-slate-300'}`}
                          >
                            ·
                          </span>
                          <span
                            className={`hidden text-[11px] font-medium sm:inline ${dark ? 'text-slate-400' : 'text-[#64737b]'}`}
                          >
                            {totalRoadworkCount} Baustellen
                          </span>
                        </>
                      )}
                    </div>
                  )}

                  {lens === 'water' && (
                    <div className="flex min-w-0 items-center gap-2 text-xs">
                      <span className="font-bold">
                        {snapshot.floodGauges.length} Pegel
                      </span>
                      <span
                        className={dark ? 'text-slate-600' : 'text-slate-300'}
                      >
                        ·
                      </span>
                      <span className="truncate font-medium">
                        {snapshot.datenhub.waterTempC !== null
                          ? `Donau ${snapshot.datenhub.waterTempC.toFixed(1)} °C`
                          : (snapshot.floodGauges[0]?.stateClassName ??
                            'Donau Live')}
                      </span>
                    </div>
                  )}

                  {lens === 'climate' && (
                    <div className="flex min-w-0 items-center gap-2 text-xs">
                      <span className="font-bold tabular-nums">
                        {snapshot.weather
                          ? `${Math.round(snapshot.weather.temperatureC)} °C`
                          : 'Klima'}
                      </span>
                      <span
                        className={dark ? 'text-slate-600' : 'text-slate-300'}
                      >
                        ·
                      </span>
                      <span className="truncate font-medium">
                        Luft: {snapshot.airQuality.aqiLabelDe}
                      </span>
                    </div>
                  )}

                  {lens === 'mining' && (
                    <div className="flex min-w-0 items-center gap-2 text-xs">
                      <span className="font-bold tabular-nums">
                        UlmMining
                      </span>
                      <span
                        className={dark ? 'text-slate-600' : 'text-slate-300'}
                      >
                        ·
                      </span>
                      <span className="truncate font-medium tabular-nums">
                        {snapshot.archive
                          ? `${snapshot.archive.archiveStats.totalSnapshots.toLocaleString('de-DE')} Snapshots`
                          : `${liveFeedCount}/${eligibleFeeds} Feeds live`}
                      </span>
                    </div>
                  )}
                </div>

                {/* Inviting CTA Pill */}
                <span className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#0f6258] px-3 py-1.5 text-xs font-bold text-white shadow-sm ring-2 ring-teal-500/20">
                  <span>Daten</span>
                  <ChevronUp className="h-3.5 w-3.5 animate-bounce" />
                </span>
              </button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
