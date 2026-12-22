import { z } from 'zod';
import { fetchJson, withServerCache } from '@/lib/cache';
import { cleanLineLabel } from '@/lib/transit/interpolate';
import { decodePolyline, simplifyCoords } from '@/lib/transit/polyline';
import type {
  FullTripDetail,
  LiveVehiclesResponse,
  StressDriver,
  TrafficCorridorItem,
  TripStopPoint,
  VehicleMode,
  VehicleSegment,
} from '@/lib/types';

const UA = 'UlmLiveDataHub/2.1 (https://github.com/dennisl-de/ulm-digital-twin)';

const TransitousTripSchema = z.object({
  mode: z.string(),
  realTime: z.boolean().optional().default(false),
  departure: z.string(),
  scheduledDeparture: z.string().optional(),
  arrival: z.string(),
  polyline: z.string().optional().default(''),
  routeColor: z.string().nullable().optional(),
  from: z.object({ name: z.string(), lat: z.number(), lon: z.number() }),
  to: z.object({ name: z.string(), lat: z.number(), lon: z.number() }),
  trips: z.array(z.object({ tripId: z.string(), routeShortName: z.string().optional().default('') })).min(1),
});

const FullTripStopSchema = z.object({
  name: z.string(), lat: z.number(), lon: z.number(),
  arrival: z.string().optional(), departure: z.string().optional(),
  scheduledArrival: z.string().optional(), scheduledDeparture: z.string().optional(),
});

const FullTripResponseSchema = z.object({
  legs: z.array(z.object({
    mode: z.string().default('BUS'),
    routeShortName: z.string().optional().default(''),
    routeColor: z.string().nullable().optional(),
    headsign: z.string().optional().default(''),
    from: FullTripStopSchema,
    to: FullTripStopSchema,
    intermediateStops: z.array(FullTripStopSchema).optional().default([]),
    legGeometry: z.object({ points: z.string().default(''), precision: z.number().optional().default(7) }).optional(),
  })).min(1),
});

const SwuDepSchema = z.object({
  StopPassage: z.object({ DepartureData: z.array(z.object({ DepartureDeviation: z.number() })).default([]) }),
});

const MODE_MAP: Record<string, VehicleMode> = {
  TRAM: 'tram', BUS: 'bus', REGIONAL_RAIL: 'regional_rail', REGIONAL_FAST_RAIL: 'regional_rail',
  SUBURBAN: 'regional_rail', RAIL: 'regional_rail', HIGHSPEED_RAIL: 'highspeed_rail',
  LONG_DISTANCE: 'highspeed_rail', COACH: 'coach',
};

const MODE_COLORS: Record<VehicleMode, string> = {
  tram: '#059669', bus: '#2563eb', regional_rail: '#dc2626', highspeed_rail: '#991b1b', coach: '#65a30d',
};

const SWU_PULSE_HUBS = [1008, 1350, 1002, 1010, 1700, 1743];

const normalizeColor = (raw: string | null | undefined, mode: VehicleMode): string => {
  const hex = raw?.replace(/^#/, '').trim() ?? '';
  return /^[0-9a-fA-F]{6}$/.test(hex) ? `#${hex.toLowerCase()}` : MODE_COLORS[mode];
};

const emptyCounts = (): Record<VehicleMode, number> => ({
  tram: 0, bus: 0, regional_rail: 0, highspeed_rail: 0, coach: 0,
});

const driverTone = (pts: number, max: number): string => {
  const ratio = max > 0 ? pts / max : 0;
  return ratio >= 0.7 ? '#e11d48' : ratio >= 0.35 ? '#d97706' : '#059669';
};

export {
  classifyDelay,
  cleanLineLabel,
  extractActiveStops,
  shortStopName,
} from '@/lib/transit/interpolate';

export function parseTransitousTrips(rawItems: unknown[], nowMs: number): LiveVehiclesResponse {
  const counts = emptyCounts();
  const segments: VehicleSegment[] = [];
  const seenTripsByMode = new Set<string>();
  let rtCount = 0;

  for (const raw of rawItems) {
    const parsed = TransitousTripSchema.safeParse(raw);
    if (!parsed.success) continue;
    const item = parsed.data;
    const mode = MODE_MAP[item.mode];
    if (!mode) continue;

    const depMs = Date.parse(item.departure);
    const arrMs = Date.parse(item.arrival);
    if (!Number.isFinite(depMs) || !Number.isFinite(arrMs) || arrMs <= depMs) continue;

    const schedMs = item.scheduledDeparture ? Date.parse(item.scheduledDeparture) : depMs;
    const delaySec = Number.isFinite(schedMs) ? Math.max(0, Math.round((depMs - schedMs) / 1000)) : 0;
    const decoded = item.polyline ? decodePolyline(item.polyline, 5) : [];
    const coords: [number, number][] =
      decoded.length >= 2
        ? simplifyCoords(decoded, mode === 'highspeed_rail' || mode === 'regional_rail' ? 65 : 28)
        : [[item.from.lon, item.from.lat], [item.to.lon, item.to.lat]];

    const t0 = item.trips[0];
    const line = (cleanLineLabel(t0.routeShortName) || mode.toUpperCase()).slice(0, 14);
    const tripKey = `${mode}:${t0.tripId}`;
    if (!seenTripsByMode.has(tripKey)) {
      seenTripsByMode.add(tripKey);
      counts[mode] += 1;
    }
    if (item.realTime) rtCount += 1;

    segments.push({
      id: `${t0.tripId}:${depMs}`, tripId: t0.tripId, mode, line,
      color: normalizeColor(item.routeColor, mode),
      fromName: item.from.name, toName: item.to.name,
      depMs, arrMs, delaySec, realTime: item.realTime, coords,
    });
  }

  return {
    updatedAtIso: new Date(nowMs).toISOString(),
    source: 'transitous',
    windowStartMs: nowMs - 60_000,
    windowEndMs: nowMs + 8 * 60_000,
    realTimeRatio: segments.length > 0 ? Math.round((100 * rtCount) / segments.length) : 0,
    counts,
    segments,
  };
}

export async function fetchLiveVehicles(): Promise<LiveVehiclesResponse> {
  return withServerCache('live-vehicles-v2', 20_000, async () => {
    const nowMs = Date.now();
    const startIso = encodeURIComponent(new Date(nowMs - 60_000).toISOString());
    const endIso = encodeURIComponent(new Date(nowMs + 8 * 60_000).toISOString());
    const url = `https://api.transitous.org/api/v1/map/trips?min=48.48,9.86&max=48.32,10.12&startTime=${startIso}&endTime=${endIso}&zoom=14`;
    const json = await fetchJson<unknown>(url, 8_000, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (Array.isArray(json)) return parseTransitousTrips(json, nowMs);
    return {
      updatedAtIso: new Date(nowMs).toISOString(),
      source: 'swu-fallback',
      windowStartMs: nowMs - 60_000,
      windowEndMs: nowMs + 8 * 60_000,
      realTimeRatio: 0,
      counts: emptyCounts(),
      segments: [],
    };
  }, true, (v) => v.source === 'transitous');
}

/** Fetch complete line route (all stops + full polyline + real final destination) for a clicked tripId. */
export async function fetchFullTripDetail(tripId: string): Promise<FullTripDetail | null> {
  return withServerCache(`trip-detail:${tripId}`, 45_000, async () => {
    const url = `https://api.transitous.org/api/v1/trip?tripId=${encodeURIComponent(tripId)}`;
    const json = await fetchJson<unknown>(url, 7_000, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    const parsed = FullTripResponseSchema.safeParse(json);
    if (!parsed.success) return null;

    const leg = parsed.data.legs[0];
    const mode = MODE_MAP[leg.mode] ?? 'bus';
    const nowMs = Date.now();
    let nextMarked = false;
    const stops: TripStopPoint[] = [leg.from, ...leg.intermediateStops, leg.to].map((s) => {
      const actual = s.departure ?? s.arrival ?? null;
      const sched = s.scheduledDeparture ?? s.scheduledArrival ?? actual;
      const aMs = actual ? Date.parse(actual) : NaN;
      const sMs = sched ? Date.parse(sched) : aMs;
      const passed = Number.isFinite(aMs) ? aMs <= nowMs : false;
      const isNext = !passed && !nextMarked;
      if (isNext) nextMarked = true;
      return {
        name: s.name, lat: s.lat, lon: s.lon, timeIso: actual,
        delaySec: Number.isFinite(aMs) && Number.isFinite(sMs) ? Math.max(0, Math.round((aMs - sMs) / 1000)) : 0,
        passed, isNext,
      };
    });

    const decoded = leg.legGeometry?.points ? decodePolyline(leg.legGeometry.points, leg.legGeometry.precision ?? 7) : [];
    const coords = decoded.length >= 2 ? simplifyCoords(decoded, 240) : stops.map((s) => [s.lon, s.lat] as [number, number]);
    return {
      tripId,
      line: cleanLineLabel(leg.routeShortName) || mode.toUpperCase(),
      mode,
      color: normalizeColor(leg.routeColor, mode),
      headsign: leg.headsign || leg.to.name,
      originName: leg.from.name,
      destinationName: leg.to.name,
      coords,
      stops,
    };
  }, false);
}

/** Derive legal, real-time street traffic corridors across Ulm & Neu-Ulm from live bus arterial delays. */
export function buildBusTrafficCorridors(vehicles: LiveVehiclesResponse): {
  state: 'frei' | 'zaeh' | 'stau'; busAvgDelaySec: number; corridors: TrafficCorridorItem[];
} {
  const byCorridor = new Map<string, { label: string; delays: number[]; coords: [number, number][] }>();
  const allBusDelays: number[] = [];

  for (const seg of vehicles.segments) {
    if (seg.mode !== 'bus' || !seg.realTime || seg.coords.length < 2) continue;
    allBusDelays.push(seg.delaySec);
    const key = `${seg.fromName}→${seg.toName}`;
    const existing = byCorridor.get(key);
    if (existing) existing.delays.push(seg.delaySec);
    else byCorridor.set(key, { label: `${seg.fromName} → ${seg.toName}`, delays: [seg.delaySec], coords: seg.coords });
  }

  const order = { free: 0, slow: 1, jam: 2 };
  const corridors: TrafficCorridorItem[] = [...byCorridor.entries()].map(([key, item]): TrafficCorridorItem => {
    const avg = Math.round(item.delays.reduce((a, b) => a + b, 0) / item.delays.length);
    const mid = item.coords[Math.floor(item.coords.length / 2)];
    const severity: TrafficCorridorItem['severity'] = avg >= 210 ? 'jam' : avg >= 90 ? 'slow' : 'free';
    return {
      id: `bus-${key}`, label: item.label, severity, delaySec: avg,
      source: 'bus-radar', lon: mid[0], lat: mid[1], coords: item.coords,
    };
  }).sort((a, b) => order[a.severity] - order[b.severity]);

  const busAvgDelaySec = allBusDelays.length > 0
    ? Math.round(allBusDelays.reduce((a, b) => a + b, 0) / allBusDelays.length)
    : 0;
  return {
    state: busAvgDelaySec >= 180 ? 'stau' : busAvgDelaySec >= 80 ? 'zaeh' : 'frei',
    busAvgDelaySec,
    corridors,
  };
}

export async function fetchSwuPulse(): Promise<{
  punctualPct: number | null; avgDelaySec: number | null; sampleCount: number;
}> {
  return withServerCache('swu-pulse-v2', 45_000, async () => {
    const results = await Promise.all(
      SWU_PULSE_HUBS.map(async (stop) => {
        const json = await fetchJson<unknown>(
          `https://api.swu.de/mobility/v1/stop/passage/Departures?StopNumber=${stop}&Limit=10`,
          3500,
          { headers: { Accept: 'application/json' } }
        );
        const parsed = SwuDepSchema.safeParse(json);
        return parsed.success ? parsed.data.StopPassage.DepartureData.map((d) => Math.max(0, d.DepartureDeviation)) : [];
      })
    );
    const delays = results.flat();
    if (delays.length === 0) return { punctualPct: null, avgDelaySec: null, sampleCount: 0 };
    const punctual = delays.filter((d) => d <= 120).length;
    return {
      punctualPct: Math.round((100 * punctual) / delays.length),
      avgDelaySec: Math.round(delays.reduce((a, b) => a + b, 0) / delays.length),
      sampleCount: delays.length,
    };
  }, true, (v) => v.sampleCount > 0);
}

/** Pure City Stress / Activity Score (0..100) with transparent driver breakdown summing to 100. */
export function computeCityStressScore(input: {
  parkingOccupancyPct: number;
  busAvgDelaySec: number;
  roadworksCount: number;
  ninaCount: number;
  rainProbPct: number | null;
}): { score: number; label: 'Entspannt' | 'Lebhaft' | 'Voll' | 'Stau'; drivers: StressDriver[] } {
  const parkPts = Math.round(Math.min(40, Math.max(0, (input.parkingOccupancyPct / 100) * 40)));
  const trafficPts = Math.round(Math.min(38, Math.max(0, (input.busAvgDelaySec / 240) * 38)));
  const rwPts = Math.round(Math.min(10, Math.max(0, input.roadworksCount * 0.4)));
  const alertsPts = Math.min(12, (input.rainProbPct !== null && input.rainProbPct >= 50 ? 4 : 0) + (input.ninaCount > 0 ? 8 : 0));
  const score = Math.max(0, Math.min(100, parkPts + trafficPts + rwPts + alertsPts));
  const label = score >= 75 ? 'Stau' : score >= 55 ? 'Voll' : score >= 32 ? 'Lebhaft' : 'Entspannt';
  const drivers: StressDriver[] = [
    { id: 'parking', label: 'Parken', points: parkPts, maxPoints: 40, tone: driverTone(parkPts, 40) },
    { id: 'traffic', label: 'Bus-Verkehr', points: trafficPts, maxPoints: 38, tone: driverTone(trafficPts, 38) },
    { id: 'roadworks', label: 'Baustellen', points: rwPts, maxPoints: 10, tone: driverTone(rwPts, 10) },
    { id: 'alerts', label: 'Warnungen', points: alertsPts, maxPoints: 12, tone: driverTone(alertsPts, 12) },
  ];
  return { score, label, drivers };
}
