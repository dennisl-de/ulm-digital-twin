import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  estimateWalkMinutes,
  haversineMeters,
  getBerlinDate,
  SWU_NETWORK_2027_START,
  SWU_PARK_AND_RIDE_2027,
  SWU_KEY_HUBS,
  type StaticTransitHub,
} from '@/lib/data/ulm-catalog';
import type {
  BusTrafficState,
  FeedHealth,
  NearestStopResult,
  SwuNetwork2027,
  SwuParkAndRideSite,
  TransitDeparture,
  TransitHub,
  TransitSummary,
} from '@/lib/types';

const SWU_DEPARTURES_BASE =
  'https://api.swu.de/mobility/v1/stop/passage/Departures';
const SWU_STOPS_BASE =
  'https://api.swu.de/mobility/v1/stop/attributes/BaseData?ContentScope=basic';

const SwuDepartureSchema = z.object({
  PlatformName: z.string().nullable().optional(),
  VehicleNumber: z.number().nullable().optional(),
  VehicleCategory: z.number().nullable().optional(),
  RouteName: z.string(),
  DepartureDirectionText: z.string(),
  DepartureTimeScheduled: z.string(),
  DepartureTimeActual: z.string(),
  DepartureCountdown: z.number(),
  DepartureDeviation: z.number(),
});

const SwuResponseSchema = z.object({
  StopPassage: z.object({
    StopNumber: z.number(),
    StopCode: z.string().nullable().optional(),
    StopName: z.string(),
    CurrentTimestamp: z.string(),
    DepartureData: z.array(SwuDepartureSchema).default([]),
  }),
});

const SwuStopBaseSchema = z.object({
  StopNumber: z.number(),
  StopCode: z.string().nullable().optional(),
  StopName: z.string(),
  StopCoordinates: z
    .object({
      Latitude: z.number().nullable().optional(),
      Longitude: z.number().nullable().optional(),
    })
    .nullable()
    .optional(),
});

const SwuStopsBaseResponseSchema = z.object({
  StopAttributes: z.object({
    StopData: z.array(SwuStopBaseSchema),
  }),
});

interface CachedStopEntry {
  stopNumber: number;
  stopCode: string;
  name: string;
  lat: number;
  lon: number;
}

const STOPS_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const globalForSwuStops = globalThis as unknown as {
  __swuStopsCache?: { items: CachedStopEntry[]; fetchedAtMs: number };
};

export function classifyBusTrafficState(busAvgDelaySec: number | null): BusTrafficState {
  if (busAvgDelaySec === null || busAvgDelaySec <= 75) return 'frei';
  if (busAvgDelaySec <= 165) return 'zaeh';
  return 'stau';
}

async function getAllSwuStops(): Promise<CachedStopEntry[]> {
  const existing = globalForSwuStops.__swuStopsCache;
  if (existing && Date.now() - existing.fetchedAtMs < STOPS_CACHE_TTL_MS) {
    return existing.items;
  }

  const res = await fetch(SWU_STOPS_BASE, {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`SWU Stop BaseData HTTP ${res.status}`);

  const parsed = SwuStopsBaseResponseSchema.parse(await res.json());
  const items: CachedStopEntry[] = parsed.StopAttributes.StopData.filter(
    (s) =>
      typeof s.StopCoordinates?.Latitude === 'number' &&
      typeof s.StopCoordinates?.Longitude === 'number'
  ).map((s) => ({
    stopNumber: s.StopNumber,
    stopCode: s.StopCode || String(s.StopNumber),
    name: s.StopName,
    lat: s.StopCoordinates!.Latitude!,
    lon: s.StopCoordinates!.Longitude!,
  }));

  globalForSwuStops.__swuStopsCache = { items, fetchedAtMs: Date.now() };
  return items;
}

function mapDepartures(raw: z.infer<typeof SwuDepartureSchema>[]): TransitDeparture[] {
  return raw.map((d) => ({
    routeName: d.RouteName,
    category: d.VehicleCategory === 1 ? 'tram' : 'bus',
    direction: d.DepartureDirectionText,
    platform: d.PlatformName || '–',
    countdownSec: Math.max(0, d.DepartureCountdown),
    deviationSec: d.DepartureDeviation,
    scheduledIso: d.DepartureTimeScheduled,
    actualIso: d.DepartureTimeActual,
    vehicleNumber: d.VehicleNumber ?? null,
  }));
}

export function summarizeHubDepartures(
  hub: StaticTransitHub,
  departures: TransitDeparture[],
  updatedAtIso: string
): TransitHub {
  if (departures.length === 0) {
    return {
      stopNumber: hub.stopNumber,
      stopCode: hub.stopCode,
      name: hub.name,
      city: hub.city,
      lat: hub.lat,
      lon: hub.lon,
      departures: [],
      avgDelaySec: 0,
      busAvgDelaySec: null,
      busTrafficState: 'frei',
      maxDelaySec: 0,
      punctualPct: 100,
      delayedCount: 0,
      updatedAtIso,
    };
  }

  let delaySum = 0;
  let busDelaySum = 0;
  let busCount = 0;
  let maxDelaySec = 0;
  let punctualCount = 0;
  let delayedCount = 0;

  for (const dep of departures) {
    const posDelay = Math.max(0, dep.deviationSec);
    delaySum += posDelay;
    if (dep.category === 'bus') {
      busDelaySum += posDelay;
      busCount++;
    }
    if (posDelay > maxDelaySec) maxDelaySec = posDelay;
    if (posDelay <= 60) punctualCount++;
    if (posDelay > 120) delayedCount++;
  }

  const busAvgDelaySec = busCount > 0 ? Math.round(busDelaySum / busCount) : null;

  return {
    stopNumber: hub.stopNumber,
    stopCode: hub.stopCode,
    name: hub.name,
    city: hub.city,
    lat: hub.lat,
    lon: hub.lon,
    departures,
    avgDelaySec: Math.round(delaySum / departures.length),
    busAvgDelaySec,
    busTrafficState: classifyBusTrafficState(busAvgDelaySec),
    maxDelaySec,
    punctualPct: Math.round((punctualCount / departures.length) * 100),
    delayedCount,
    updatedAtIso,
  };
}

export function aggregateTransitHubs(hubs: TransitHub[]): TransitSummary {
  const allDepartures = hubs.flatMap((h) => h.departures);
  const totalDepartures = allDepartures.length;

  const delayBuckets = { onTime: 0, minor: 0, moderate: 0, severe: 0 };

  if (totalDepartures === 0) {
    return {
      hubs,
      totalDepartures: 0,
      tramDepartures: 0,
      busDepartures: 0,
      avgDelaySec: 0,
      busAvgDelaySec: null,
      maxDelaySec: 0,
      punctualPct: 100,
      delayedCount: 0,
      delayBuckets,
    };
  }

  let tramDepartures = 0;
  let busDepartures = 0;
  let delaySum = 0;
  let busDelaySum = 0;
  let maxDelaySec = 0;
  let delayedCount = 0;

  for (const dep of allDepartures) {
    const posDelay = Math.max(0, dep.deviationSec);
    if (dep.category === 'tram') {
      tramDepartures++;
    } else {
      busDepartures++;
      busDelaySum += posDelay;
    }

    delaySum += posDelay;
    if (posDelay > maxDelaySec) maxDelaySec = posDelay;
    if (posDelay > 120) delayedCount++;

    if (posDelay <= 60) delayBuckets.onTime++;
    else if (posDelay <= 180) delayBuckets.minor++;
    else if (posDelay <= 360) delayBuckets.moderate++;
    else delayBuckets.severe++;
  }

  return {
    hubs,
    totalDepartures,
    tramDepartures,
    busDepartures,
    avgDelaySec: Math.round(delaySum / totalDepartures),
    busAvgDelaySec: busDepartures > 0 ? Math.round(busDelaySum / busDepartures) : null,
    maxDelaySec,
    punctualPct: Math.round((delayBuckets.onTime / totalDepartures) * 100),
    delayedCount,
    delayBuckets,
  };
}

async function fetchSingleHub(hub: StaticTransitHub): Promise<TransitHub> {
  const url = `${SWU_DEPARTURES_BASE}?StopNumber=${hub.stopNumber}&Limit=8`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`SWU ${hub.stopCode}: HTTP ${res.status}`);

  const parsed = SwuResponseSchema.parse(await res.json());
  return summarizeHubDepartures(
    hub,
    mapDepartures(parsed.StopPassage.DepartureData),
    parsed.StopPassage.CurrentTimestamp
  );
}

export async function findNearestSwuStopWithDepartures(
  lat: number,
  lon: number
): Promise<NearestStopResult | null> {
  const stops = await getAllSwuStops();
  if (stops.length === 0) return null;

  let best: CachedStopEntry | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const s of stops) {
    const dist = haversineMeters(lat, lon, s.lat, s.lon);
    if (dist < bestDist) {
      bestDist = dist;
      best = s;
    }
  }
  if (!best || bestDist > 6000) return null;

  const url = `${SWU_DEPARTURES_BASE}?StopNumber=${best.stopNumber}&Limit=8`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`SWU nearest HTTP ${res.status}`);

  const parsed = SwuResponseSchema.parse(await res.json());
  const summary = summarizeHubDepartures(
    {
      stopNumber: best.stopNumber,
      stopCode: best.stopCode,
      name: best.name,
      city: best.lat < 48.396 ? 'neu-ulm' : 'ulm',
      lat: best.lat,
      lon: best.lon,
    },
    mapDepartures(parsed.StopPassage.DepartureData),
    parsed.StopPassage.CurrentTimestamp
  );

  return {
    stopNumber: best.stopNumber,
    stopCode: best.stopCode,
    name: best.name,
    lat: best.lat,
    lon: best.lon,
    distanceMeters: bestDist,
    walkMinutes: estimateWalkMinutes(bestDist),
    departures: summary.departures,
    avgDelaySec: summary.avgDelaySec,
    punctualPct: summary.punctualPct,
    updatedAtIso: summary.updatedAtIso,
  };
}

export interface TransitFeedResult {
  summary: TransitSummary;
  feed: FeedHealth;
}

export async function fetchSwuTransitFeed(): Promise<TransitFeedResult> {
  const start = Date.now();
  const settled = await Promise.allSettled(SWU_KEY_HUBS.map((h) => fetchSingleHub(h)));

  const hubs: TransitHub[] = [];
  let failedCount = 0;
  for (const result of settled) {
    if (result.status === 'fulfilled') hubs.push(result.value);
    else failedCount++;
  }

  const summary = aggregateTransitHubs(hubs);
  const status: FeedHealth['status'] =
    hubs.length === 0 ? 'offline' : failedCount > 0 ? 'degraded' : 'live';

  return {
    summary,
    feed: {
      id: 'swu',
      label: 'SWU ÖPNV & Bus-Stau-Radar (Ulm + NU)',
      license: 'CC-0 (SWU)',
      status,
      latencyMs: Date.now() - start,
      itemCount: summary.totalDepartures,
      updatedAtIso: hubs[0]?.updatedAtIso ?? null,
      note:
        hubs.length === 0
          ? 'SWU-API nicht erreichbar'
          : `${hubs.length}/9 Knoten (6 Ulm + 3 NU) · Bus Ø +${summary.busAvgDelaySec ?? 0} s`,
    },
  };
}


const SwuNetworkSchema = z.object({
  validThrough: z.string().date(),
  lines: z.array(z.string().regex(/^(?:[1-9]|1[0-8]|N[1-9])$/)).min(1).max(27),
});

export async function readSwuNetwork2027(now: Date): Promise<SwuNetwork2027 | undefined> {
  const base = process.env.ULMMINING_DATA_BASE_URL?.trim();
  const candidates = [
    ...(base ? [async () => {
      const response = await fetch(`${base.replace(/\/+$/, '')}/swu_2027.json`, {
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) throw new Error(`SWU schedule HTTP ${response.status}`);
      return response.json();
    }] : []),
    async () => JSON.parse(await readFile(path.resolve(process.cwd(), '../data/swu_2027.json'), 'utf8')),
  ];
  for (const load of candidates) {
    try {
      const network = SwuNetworkSchema.parse(await load());
      if (network.validThrough >= SWU_NETWORK_2027_START &&
          network.validThrough >= getBerlinDate(now)) return network;
    } catch {
      // The live SWU feed still works when the separate schedule is unavailable.
    }
  }
  return undefined;
}

const ParkAndRideDataSchema = z.record(z.object({
  lat: z.number().min(48.28).max(48.50),
  lon: z.number().min(9.80).max(10.18),
  capacity: z.number().int().positive(),
  stopNumber: z.number().int().positive().optional(),
  sourceUrl: z.string().url().startsWith('https://'),
}));

export function readSwuParkAndRideSites(
  raw: string | undefined = process.env.SWU_PARK_AND_RIDE_2027_JSON
): SwuParkAndRideSite[] {
  try {
    const data = ParkAndRideDataSchema.parse(JSON.parse(raw ?? '{}'));
    return SWU_PARK_AND_RIDE_2027.flatMap((site) => {
      const details = data[site.id];
      return details ? [{ ...site, ...details, stopNumber: details.stopNumber ?? site.stopNumber }] : [];
    });
  } catch {
    return [];
  }
}

export async function fetchParkAndRideDepartures(sites: SwuParkAndRideSite[]): Promise<TransitHub[]> {
  if (sites.length === 0) return [];
  try {
    const stops = await getAllSwuStops();
    const hubs = sites.flatMap((site) => {
      const stop = stops.find((item) => item.stopNumber === site.stopNumber);
      if (!stop || haversineMeters(stop.lat, stop.lon, site.lat, site.lon) > 600) return [];
      return [{ ...stop, city: 'ulm' as const }];
    });
    const uniqueHubs = [...new Map(hubs.map((hub) => [hub.stopNumber, hub])).values()];
    const settled = await Promise.allSettled(uniqueHubs.map(fetchSingleHub));
    return settled.flatMap((item) => item.status === 'fulfilled' ? [item.value] : []);
  } catch {
    return [];
  }
}
