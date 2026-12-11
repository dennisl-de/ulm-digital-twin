'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildMobilityRecommendation,
  rankParkingForDestination,
} from '@/lib/analytics/stress-index';
import { trackGoatCounterEvent } from '@/lib/analytics/goatcounter';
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
  TwinLens,
  TwinSnapshot,
} from '@/lib/types';
import { destinationFromPreset } from '@/components/DestinationPicker';
import { TwinMap3D, type MapFlyTarget } from '@/components/TwinMap3D';
import { domainNavItems } from './dashboard/dashboard-display';
import type { MobilitySubTab, SortMode, RoadFilter } from './dashboard/dashboard-display';
import { TopNavBar } from './dashboard/TopNavBar';
import { RegionalDataPanel } from './dashboard/RegionalDataPanel';
import { DetailDrawer } from './dashboard/DetailDrawer';
import { MobilityPulse } from './dashboard/MobilityPulse';
import { ParkingPanel } from './dashboard/ParkingPanel';
import { TransitPanel } from './dashboard/TransitPanel';
import { RoadworksPanel } from './dashboard/RoadworksPanel';
import { ClimateLensPanel, MiningLensPanel, WaterLensPanel } from '@/components/LensPanels';
import { QuickDecisionBar } from './dashboard/QuickDecisionBar';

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

  const currentDomainMeta =
    domainNavItems.find((d) => d.id === lens) ?? domainNavItems[0];

  return (
    <div
      className={`flex h-dvh flex-col overflow-hidden transition-colors ${
        dark ? 'bg-[#070d18] text-slate-100' : 'bg-[#f5f7f7] text-[#142024]'
      }`}
    >
      <TopNavBar
        dark={dark}
        updatedTimeStr={updatedTimeStr}
        liveFeedCount={liveFeedCount}
        eligibleFeeds={eligibleFeeds}
        domainNavItems={domainNavItems}
        lens={lens}
        setLens={setLens}
        destination={destination}
        theme={theme}
        pickMode={pickMode}
        handleSelectDestination={handleSelectDestination}
        setPickMode={setPickMode}
        setMobileView={setMobileView}
        mobileView={mobileView}
        openMobilePanel={openMobilePanel}
        currentDomainMeta={currentDomainMeta}
        setMobilitySubTab={setMobilitySubTab}
        mobilitySubTab={mobilitySubTab}
        snapshot={snapshot}
        totalRoadworkCount={totalRoadworkCount}
        origin={origin}
        setOrigin={setOrigin}
        handleSwapEndpoints={handleSwapEndpoints}
        setTheme={setTheme}
        refreshTwin={refreshTwin}
        isRefreshing={isRefreshing}
        secondsToNextRefresh={secondsToNextRefresh}
        refreshError={refreshError}
      />
      {/* Main Split Workspace (Desktop split, Mobile 3D-first + Bottom-Sheet Cockpit) */}
      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        <DetailDrawer
          mobileView={mobileView}
          setMobileView={setMobileView}
          dark={dark}
          currentDomainMeta={currentDomainMeta}
          origin={origin}
          theme={theme}
          pickMode={pickMode}
          setOrigin={setOrigin}
          setPickMode={setPickMode}
          destination={destination}
          handleSelectDestination={handleSelectDestination}
          lens={lens}
          snapshot={snapshot}
          totalRoadworkCount={totalRoadworkCount}
          setMobilitySubTab={setMobilitySubTab}
          mobilitySubTab={mobilitySubTab}
        >
          {(lens !== 'mobility' || mobilitySubTab === 'roads' || mobilitySubTab === 'pulse') && (
            <RegionalDataPanel snapshot={snapshot} lens={lens} cardBase={cardBase}
              showRoads={mobilitySubTab === 'roads'} />
          )}
          {lens === 'mobility' && mobilitySubTab === 'pulse' && (
            <MobilityPulse
              origin={origin}
              dark={dark}
              activeRoute={activeRoute}
              destination={destination}
              routeProfile={routeProfile}
              setRouteProfile={setRouteProfile}
              topGarage={topGarage}
              setRouteViaGarage={setRouteViaGarage}
              routeViaGarage={routeViaGarage}
              routeLoading={routeLoading}
              routeError={routeError}
              routeRoadworks={routeRoadworks}
              triggerFlyTo={triggerFlyTo}
              snapshot={snapshot}
              theme={theme}
              recommendation={recommendation}
              setSelectedGarageId={setSelectedGarageId}
              setMobileView={setMobileView}
              setMobilitySubTab={setMobilitySubTab}
              nearestLoading={nearestLoading}
              nearestStop={nearestStop}
              busDelayDisplay={busDelayDisplay}
              cardBase={cardBase}
              busyBusHubs={busyBusHubs}
              setSelectedHubNumber={setSelectedHubNumber}
              setLens={setLens}
            />
          )}

          {lens === 'mobility' && mobilitySubTab === 'parking' && (
            <ParkingPanel
              setZoneFilter={setZoneFilter}
              zoneFilter={zoneFilter}
              dark={dark}
              sortMode={sortMode}
              setSortMode={setSortMode}
              origin={origin}
              filteredParking={filteredParking}
              setSelectedGarageId={setSelectedGarageId}
              setMobileView={setMobileView}
              cardBase={cardBase}
              selectedGarageId={selectedGarageId}
              handleRouteToGarage={handleRouteToGarage}
            />
          )}

          {lens === 'mobility' && mobilitySubTab === 'swu' && (
            <TransitPanel
              origin={origin}
              nearestStop={nearestStop}
              dark={dark}
              snapshot={snapshot}
              activeHub={activeHub}
              setSelectedHubNumber={setSelectedHubNumber}
              cardBase={cardBase}
            />
          )}

          {/* Baustellen Ulm & Region (BEMaS BW) + Autobahn A7/A8 */}
          {lens === 'mobility' && mobilitySubTab === 'roads' && (
            <RoadworksPanel
              cardBase={cardBase}
              closureCount={closureCount}
              totalRoadworkCount={totalRoadworkCount}
              snapshot={snapshot}
              setRoadFilter={setRoadFilter}
              roadFilter={roadFilter}
              dark={dark}
              sortedRoadworks={sortedRoadworks}
              triggerFlyTo={triggerFlyTo}
            />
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
        </DetailDrawer>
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

          <QuickDecisionBar
            mobileView={mobileView}
            pickMode={pickMode}
            openMobilePanel={openMobilePanel}
            dark={dark}
            snapshot={snapshot}
            rankedParking={rankedParking}
          />
        </section>
      </main>
    </div>
  );
}
