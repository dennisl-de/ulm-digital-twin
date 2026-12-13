import { z } from 'zod';
import { withServerCache } from '@/lib/cache';
import { decodePolyline, simplifyCoords } from '@/lib/transit/polyline';
import type { LiveVehiclesResponse, VehicleMode, VehicleSegment } from '@/lib/types';

const UA = 'UlmLiveDataHub/2.0 (https://github.com/dennisl-de/ulm-digital-twin)';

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

/** Live moving trams, buses, regional rail & ICE/IC trains around Ulm & Neu-Ulm (0 EUR, zero key). */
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
        signal: AbortSignal.timeout(10_000),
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

const SWU_PULSE_HUBS = [1008, 1350, 1002, 1010, 1700, 1743];

const SwuDepSchema = z.object({
  StopPassage: z.object({
    DepartureData: z
      .array(
        z.object({
          DepartureDeviation: z.number(),
        })
      )
      .default([]),
  }),
});

/** Lightweight live SWU punctuality check across 6 core Ulm & Neu-Ulm hubs (cached 45s). */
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
            `https://api.swu.de/mobility/v1/stop/passage/Departures?StopNumber=${stop}&Limit=12`,
            { headers: { Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(5000) }
          );
          if (!res.ok) return [];
          const parsed = SwuDepSchema.safeParse(await res.json());
          return parsed.success ? parsed.data.StopPassage.DepartureData.map((d) => Math.max(0, d.DepartureDeviation)) : [];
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
