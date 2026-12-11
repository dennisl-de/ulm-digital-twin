import { applyEventImpact, computeStressIndex, getTrafficEvents } from '@/lib/analytics/stress-index';
import { fetchNinaAlerts } from '@/lib/feeds/nina';
import { fetchParkingFeeds } from '@/lib/feeds/parking';
import { readRegionalSnapshots } from '@/lib/feeds/regional';
import { loadRegionalDetailSnapshots, mergeHndGauges } from '@/lib/feeds/regional-snapshots';
import { loadRegionalRoadworks } from '@/lib/feeds/roadworks';
import { fetchParkAndRideDepartures, fetchSwuTransitFeed, readSwuNetwork2027, readSwuParkAndRideSites } from '@/lib/feeds/swu';
import {
  fetchAirQuality,
  fetchAutobahnIncidents,
  fetchDatenhubSensors,
  fetchFloodGauges,
  readArchiveSummary,
} from '@/lib/feeds/twin-sensors';
import { fetchWeatherFeed } from '@/lib/feeds/weather';
import type { ParkingFacility, TwinSnapshot } from '@/lib/types';

const CACHE_TTL_MS = 45_000;

interface TwinCacheState {
  snapshot: TwinSnapshot | null;
  fetchedAtMs: number;
  previousVacantById: Record<string, number>;
}

const globalForTwin = globalThis as unknown as {
  __ulmTwinCache?: TwinCacheState;
};

function getCacheState(): TwinCacheState {
  if (!globalForTwin.__ulmTwinCache) {
    globalForTwin.__ulmTwinCache = {
      snapshot: null,
      fetchedAtMs: 0,
      previousVacantById: {},
    };
  }
  return globalForTwin.__ulmTwinCache;
}

export async function getLiveTwinSnapshot(options?: {
  forceRefresh?: boolean;
}): Promise<TwinSnapshot> {
  const state = getCacheState();
  const now = new Date();
  const nowMs = now.getTime();

  if (
    !options?.forceRefresh &&
    state.snapshot &&
    nowMs - state.fetchedAtMs < CACHE_TTL_MS
  ) {
    return state.snapshot;
  }

  const swuParkAndRide = readSwuParkAndRideSites();
  const [
    parkingRes,
    transitRes,
    weatherRes,
    floodRes,
    datenhubRes,
    airRes,
    autobahnRes,
    roadworksRes,
    archive,
    swuNetwork2027,
    swuParkAndRideDepartures,
    nina,
    regional,
    details,
  ] = await Promise.all([
    fetchParkingFeeds(now),
    fetchSwuTransitFeed(),
    fetchWeatherFeed(now),
    fetchFloodGauges(),
    fetchDatenhubSensors(now),
    fetchAirQuality(),
    fetchAutobahnIncidents(),
    loadRegionalRoadworks(),
    readArchiveSummary(),
    readSwuNetwork2027(now),
    fetchParkAndRideDepartures(swuParkAndRide),
    fetchNinaAlerts(now),
    readRegionalSnapshots(now),
    loadRegionalDetailSnapshots(now),
  ]);

  const enrichedParking: ParkingFacility[] = parkingRes.facilities.map((f) => {
    const prev = state.previousVacantById[f.id];
    const deltaSpaces =
      f.hasRealtime && typeof f.vacant === 'number' && typeof prev === 'number'
        ? f.vacant - prev
        : null;
    return { ...f, deltaSpaces };
  });

  const nextVacantMap: Record<string, number> = {};
  for (const f of enrichedParking) {
    if (f.hasRealtime && typeof f.vacant === 'number') {
      nextVacantMap[f.id] = f.vacant;
    }
  }

  const activeEvents = getTrafficEvents(regional.events?.events ?? [], now);
  const stressIndex = applyEventImpact(computeStressIndex(
    enrichedParking,
    transitRes.summary,
    weatherRes.weather
  ), activeEvents);

  const realtimeFacilities = enrichedParking.filter((f) => f.hasRealtime);
  const staticFacilities = enrichedParking.filter((f) => !f.hasRealtime);
  const innerCity = realtimeFacilities.filter((f) => f.source === 'parken-in-ulm');
  const innerPool = innerCity.length > 0 ? innerCity : realtimeFacilities;
  const innerCap = innerPool.reduce((s, f) => s + f.total, 0);
  const innerOcc = innerPool.reduce((s, f) => s + (f.occupied ?? 0), 0);

  const totalVacant = realtimeFacilities.reduce((s, f) => s + (f.vacant ?? 0), 0);
  const totalCapacity = realtimeFacilities.reduce((s, f) => s + f.total, 0);
  const fullOrClosedCount = realtimeFacilities.filter(
    (f) => f.status === 'full_or_closed'
  ).length;
  const staleCount = realtimeFacilities.filter((f) => f.isStale).length;

  const snapshot: TwinSnapshot = {
    generatedAtIso: now.toISOString(),
    parking: enrichedParking,
    parkingTotals: {
      activeGarages: realtimeFacilities.length - fullOrClosedCount,
      realtimeGarages: realtimeFacilities.length,
      staticGarages: staticFacilities.length,
      totalGarages: enrichedParking.length,
      totalVacant,
      totalCapacity,
      innerCityOccupancyPct: innerCap > 0 ? Math.round((innerOcc / innerCap) * 100) : 0,
      fullOrClosedCount,
      staleCount,
    },
    transit: transitRes.summary,
    swuNetwork2027,
    swuParkAndRide,
    swuParkAndRideDepartures,
    autobahn: regional.traffic && (regional.traffic.completeIncidents ?? regional.traffic.successfulFeeds === 6)
      ? regional.traffic.items
      : autobahnRes.incidents,
    regional,
    roadworks: roadworksRes.roadworks,
    ninaAlerts: nina.alerts,
    quickAlerts: [
      ...nina.alerts.map(({ id, headline }) => ({ id, kind: 'nina' as const, title: headline })),
      ...activeEvents.map(({ id, title, venue_name }) => ({
        id, kind: 'event' as const, title: `${venue_name} · ${title}`,
      })),
    ],
    floodGauges: mergeHndGauges(floodRes.gauges, details.hndGauges),
    hndGauges: details.hndGauges,
    evChargers: details.evChargers,
    sharing: details.sharing,
    cityEvents: details.cityEvents,
    bikeCounters: details.bikeCounters,
    datenhub: datenhubRes.sensors,
    airQuality: airRes.airQuality,
    weather: weatherRes.weather,
    stressIndex,
    feeds: [
      ...parkingRes.feeds,
      ...details.feeds,
      transitRes.feed,
      roadworksRes.feed,
      nina.feed,
      floodRes.feed,
      datenhubRes.feed,
      airRes.feed,
      autobahnRes.feed,
      weatherRes.feed,
    ],
    archive,
  };

  state.snapshot = snapshot;
  state.fetchedAtMs = nowMs;
  state.previousVacantById = nextVacantMap;
  return snapshot;
}
