import { z } from 'zod';
import { withServerCache } from '@/lib/cache';
import { decodePolyline, simplifyCoords } from '@/lib/transit/polyline';
import type {
  FullTripDetail,
  LiveVehiclesResponse,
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
  trips: z
    .array(
      z.object({
        tripId: z.string(),
        routeShortName: z.string().optional().default(''),
      })
    )
    .min(1),
});

const MODE_MAP: Record<string, VehicleMode> = {
  TRAM: 'tram',
  BUS: 'bus',
  REGIONAL_RAIL: 'regional_rail',
  REGIONAL_FAST_RAIL: 'regional_rail',
  SUBURBAN: 'regional_rail',
  RAIL: 'regional_rail',
  HIGHSPEED_RAIL: 'highspeed_rail',
  LONG_DISTANCE: 'highspeed_rail',
  COACH: 'coach',
};

const MODE_COLORS: Record<VehicleMode, string> = {
  tram: '#059669',
  bus: '#2563eb',
  regional_rail: '#dc2626',
  highspeed_rail: '#991b1b',
  coach: '#65a30d',
};

function normalizeColor(raw: string | null | undefined, mode: VehicleMode): string {
  if (!raw) return MODE_COLORS[mode];
  const hex = raw.replace(/^#/, '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(hex)) return `#${hex.toLowerCase()}`;
  return MODE_COLORS[mode];
}

export function parseTransitousTrips(rawItems: unknown[], nowMs: number): LiveVehiclesResponse {
  const counts: Record<VehicleMode, number> = {
    tram: 0,
    bus: 0,
    regional_rail: 0,
    highspeed_rail: 0,
    coach: 0,
  };
  const segments: VehicleSegment[] = [];
  const seenTripsByMode = new Set<string>();
  let rtCount = 0;

  for (let i = 0; i < rawItems.length; i++) {
    const parsed = TransitousTripSchema.safeParse(rawItems[i]);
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
    const coords =
      decoded.length >= 2
        ? simplifyCoords(decoded, mode === 'highspeed_rail' || mode === 'regional_rail' ? 65 : 28)
        : ([
            [item.from.lon, item.from.lat],
            [item.to.lon, item.to.lat],
          ] as [number, number][]);

    const t0 = item.trips[0];
    const line = (t0.routeShortName || mode.toUpperCase()).trim().slice(0, 14);
    const tripKey = `${mode}:${t0.tripId}`;
    if (!seenTripsByMode.has(tripKey)) {
      seenTripsByMode.add(tripKey);
      counts[mode] += 1;
    }
    if (item.realTime) rtCount += 1;

    segments.push({
      id: `${t0.tripId}:${depMs}`,
      tripId: t0.tripId,
      mode,
      line,
      color: normalizeColor(item.routeColor, mode),
      fromName: item.from.name,
      toName: item.to.name,
      depMs,
      arrMs,
      delaySec,
      realTime: item.realTime,
      coords,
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
    const startIso = new Date(nowMs - 60_000).toISOString();
    const endIso = new Date(nowMs + 8 * 60_000).toISOString();
    const url =
      `https://api.transitous.org/api/v1/map/trips` +
      `?min=48.48,9.86&max=48.32,10.12` +
      `&startTime=${encodeURIComponent(startIso)}` +
      `&endTime=${encodeURIComponent(endIso)}` +
      `&zoom=14`;

    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) throw new Error(`Transitous HTTP ${res.status}`);
      const json = (await res.json()) as unknown;
      if (!Array.isArray(json)) throw new Error('Invalid Transitous array');
      return parseTransitousTrips(json, nowMs);
    } catch {
      return {
        updatedAtIso: new Date(nowMs).toISOString(),
        source: 'swu-fallback',
        windowStartMs: nowMs - 60_000,
        windowEndMs: nowMs + 8 * 60_000,
        realTimeRatio: 0,
        counts: { tram: 0, bus: 0, regional_rail: 0, highspeed_rail: 0, coach: 0 },
        segments: [],
      };
    }
  });
}

const FullTripStopSchema = z.object({
  name: z.string(),
  lat: z.number(),
  lon: z.number(),
  arrival: z.string().optional(),
  departure: z.string().optional(),
  scheduledArrival: z.string().optional(),
  scheduledDeparture: z.string().optional(),
});

const FullTripResponseSchema = z.object({
  legs: z
    .array(
      z.object({
        mode: z.string().default('BUS'),
        routeShortName: z.string().optional().default(''),
        routeColor: z.string().nullable().optional(),
        headsign: z.string().optional().default(''),
        from: FullTripStopSchema,
        to: FullTripStopSchema,
        intermediateStops: z.array(FullTripStopSchema).optional().default([]),
        legGeometry: z
          .object({
            points: z.string().default(''),
            precision: z.number().optional().default(7),
          })
          .optional(),
      })
    )
    .min(1),
});

/** Fetch complete line route (all stops + full polyline + real final destination) for a clicked tripId. */
export async function fetchFullTripDetail(tripId: string): Promise<FullTripDetail | null> {
  return withServerCache(`trip-detail:${tripId}`, 45_000, async () => {
    try {
      const url = `https://api.transitous.org/api/v1/trip?tripId=${encodeURIComponent(tripId)}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(7_000),
      });
      if (!res.ok) return null;
      const parsed = FullTripResponseSchema.safeParse(await res.json());
      if (!parsed.success) return null;
      const leg = parsed.data.legs[0];
      const mode = MODE_MAP[leg.mode] ?? 'bus';
      const color = normalizeColor(leg.routeColor, mode);
      const nowMs = Date.now();

      const allRawStops = [leg.from, ...leg.intermediateStops, leg.to];
      const stops: TripStopPoint[] = allRawStops.map((s) => {
        const actual = s.departure ?? s.arrival ?? null;
        const sched = s.scheduledDeparture ?? s.scheduledArrival ?? actual;
        const aMs = actual ? Date.parse(actual) : NaN;
        const sMs = sched ? Date.parse(sched) : aMs;
        const delaySec =
          Number.isFinite(aMs) && Number.isFinite(sMs)
            ? Math.max(0, Math.round((aMs - sMs) / 1000))
            : 0;
        return {
          name: s.name,
          lat: s.lat,
          lon: s.lon,
          timeIso: actual,
          delaySec,
          passed: Number.isFinite(aMs) ? aMs <= nowMs : false,
        };
      });

      const decoded = leg.legGeometry?.points
        ? decodePolyline(leg.legGeometry.points, leg.legGeometry.precision ?? 7)
        : [];
      const coords =
        decoded.length >= 2
          ? simplifyCoords(decoded, 240)
          : stops.map((s) => [s.lon, s.lat] as [number, number]);

      return {
        tripId,
        line: (leg.routeShortName || mode.toUpperCase()).trim(),
        mode,
        color,
        headsign: leg.headsign || leg.to.name,
        originName: leg.from.name,
        destinationName: leg.to.name,
        coords,
        stops,
      };
    } catch {
      return null;
    }
  }, false);
}

/** Derive legal, real-time street traffic corridors across Ulm & Neu-Ulm from live bus arterial delays. */
export function buildBusTrafficCorridors(vehicles: LiveVehiclesResponse): {
  state: 'frei' | 'zaeh' | 'stau';
  busAvgDelaySec: number;
  corridors: TrafficCorridorItem[];
} {
  const byCorridor = new Map<string, { label: string; delays: number[]; coords: [number, number][] }>();
  const allBusDelays: number[] = [];

  for (const seg of vehicles.segments) {
    if (seg.mode !== 'bus' || !seg.realTime || seg.coords.length < 2) continue;
    allBusDelays.push(seg.delaySec);
    const key = `${seg.fromName}→${seg.toName}`;
    const existing = byCorridor.get(key);
    if (existing) {
      existing.delays.push(seg.delaySec);
    } else {
      byCorridor.set(key, {
        label: `${seg.fromName} → ${seg.toName}`,
        delays: [seg.delaySec],
        coords: seg.coords,
      });
    }
  }

  const corridors: TrafficCorridorItem[] = [];
  for (const [key, item] of byCorridor.entries()) {
    const avg = Math.round(item.delays.reduce((a, b) => a + b, 0) / item.delays.length);
    const mid = item.coords[Math.floor(item.coords.length / 2)];
    const severity = avg >= 210 ? 'jam' : avg >= 90 ? 'slow' : 'free';
    corridors.push({
      id: `bus-${key}`,
      label: item.label,
      severity,
      delaySec: avg,
      source: 'bus-radar',
      lon: mid[0],
      lat: mid[1],
      coords: item.coords,
    });
  }

  // Sort jammed/slow on top so red/amber render clearly over green
  const order = { free: 0, slow: 1, jam: 2 };
  corridors.sort((a, b) => order[a.severity] - order[b.severity]);

  const busAvgDelaySec =
    allBusDelays.length > 0
      ? Math.round(allBusDelays.reduce((a, b) => a + b, 0) / allBusDelays.length)
      : 0;
  const state = busAvgDelaySec >= 180 ? 'stau' : busAvgDelaySec >= 80 ? 'zaeh' : 'frei';
  return { state, busAvgDelaySec, corridors };
}

const SWU_PULSE_HUBS = [1008, 1350, 1002, 1010, 1700, 1743];

const SwuDepSchema = z.object({
  StopPassage: z.object({
    DepartureData: z.array(z.object({ DepartureDeviation: z.number() })).default([]),
  }),
});

export async function fetchSwuPulse(): Promise<{
  punctualPct: number | null;
  avgDelaySec: number | null;
  sampleCount: number;
}> {
  return withServerCache('swu-pulse-v2', 45_000, async () => {
    const results = await Promise.all(
      SWU_PULSE_HUBS.map(async (stop) => {
        try {
          const res = await fetch(
            `https://api.swu.de/mobility/v1/stop/passage/Departures?StopNumber=${stop}&Limit=10`,
            { headers: { Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(3500) }
          );
          if (!res.ok) return [];
          const parsed = SwuDepSchema.safeParse(await res.json());
          return parsed.success
            ? parsed.data.StopPassage.DepartureData.map((d) => Math.max(0, d.DepartureDeviation))
            : [];
        } catch {
          return [];
        }
      })
    );
    const delays = results.flat();
    if (delays.length === 0) return { punctualPct: null, avgDelaySec: null, sampleCount: 0 };
    const punctual = delays.filter((d) => d <= 120).length;
    const avg = delays.reduce((a, b) => a + b, 0) / delays.length;
    return {
      punctualPct: Math.round((100 * punctual) / delays.length),
      avgDelaySec: Math.round(avg),
      sampleCount: delays.length,
    };
  });
}

/** Pure City Stress / Activity Score (0..100) from real Ulm/Neu-Ulm live signals. */
export function computeCityStressScore(input: {
  parkingOccupancyPct: number;
  busAvgDelaySec: number;
  roadworksCount: number;
  ninaCount: number;
  rainProbPct: number | null;
}): { score: number; label: 'Entspannt' | 'Lebhaft' | 'Voll' | 'Stau' } {
  const parkPart = Math.min(40, (input.parkingOccupancyPct / 100) * 40);
  const trafficPart = Math.min(38, (input.busAvgDelaySec / 240) * 38);
  const rwPart = Math.min(12, input.roadworksCount * 0.4);
  const wxPart = input.rainProbPct !== null && input.rainProbPct >= 50 ? 6 : 0;
  const ninaPart = input.ninaCount > 0 ? 10 : 0;
  const score = Math.max(0, Math.min(100, Math.round(parkPart + trafficPart + rwPart + wxPart + ninaPart)));
  const label = score >= 75 ? 'Stau' : score >= 55 ? 'Voll' : score >= 32 ? 'Lebhaft' : 'Entspannt';
  return { score, label };
}
