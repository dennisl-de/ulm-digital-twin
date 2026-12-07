import { z } from 'zod';
import {
  NEU_ULM_STATIC_GARAGES,
  ULM_GARAGE_CATALOG,
} from '@/lib/data/ulm-catalog';
import type {
  FeedHealth,
  ParkingFacility,
  ParkingStatus,
  ParkingZone,
} from '@/lib/types';

const PARKEN_IN_ULM_URL = 'https://parken-in-ulm.de/get_parking_data';
const MOBIDATA_ULM_URL =
  'https://api.mobidata-bw.de/park-api/api/public/v3/parking-sites?lat=48.3984&lon=9.9916&radius=6500&limit=80';

const STALE_THRESHOLD_MINUTES = 20;

const ParkenInUlmFacilitySchema = z.object({
  id: z.number(),
  name: z.string(),
  vacant_parking_spaces: z.number(),
  total_parking_spaces: z.number(),
  last_update: z.string(),
});

const ParkenInUlmResponseSchema = z.object({
  result: z.object({
    facilities: z.array(ParkenInUlmFacilitySchema),
  }),
});

const MobiDataItemSchema = z.object({
  id: z.number(),
  name: z.string(),
  address: z.string().nullable().optional(),
  type: z.string().nullable().optional(),
  purpose: z.string().nullable().optional(),
  has_realtime_data: z.boolean().optional(),
  realtime_data_updated_at: z.string().nullable().optional(),
  lat: z.number(),
  lon: z.number(),
  capacity: z.number().nullable().optional(),
  realtime_free_capacity: z.number().nullable().optional(),
});

const MobiDataResponseSchema = z.object({
  items: z.array(MobiDataItemSchema),
});

export function parseParkenInUlmTimestamp(raw: string, fallbackNow: Date): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    const parsed = new Date(trimmed.replace(' ', 'T') + 'Z');
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  const direct = new Date(trimmed);
  if (!Number.isNaN(direct.getTime())) return direct.toISOString();
  return fallbackNow.toISOString();
}

export function classifyParkingStatus(vacant: number, total: number): ParkingStatus {
  if (total <= 0 || vacant <= 0) return 'full_or_closed';
  const freeRatio = vacant / total;
  if (vacant <= 15 || freeRatio < 0.08) return 'critical';
  if (freeRatio < 0.25) return 'low';
  return 'open';
}

function inferMobiDataZone(lat: number, lon: number, name: string): ParkingZone {
  const lower = name.toLowerCase();
  if (lower.includes('neu-ulm') || lat < 48.396) return 'neu-ulm';
  if (lower.includes('helmholtz') || lower.includes('uni') || lat > 48.418) return 'uni';
  if (lon > 9.999) return 'oststadt';
  if (lon < 9.986) return 'bahnhof';
  return 'zentrum';
}

function nearestHubForZone(zone: ParkingZone): { number: number; name: string } {
  switch (zone) {
    case 'neu-ulm':
      return { number: 1700, name: 'Neu-Ulm ZUP' };
    case 'uni':
      return { number: 1240, name: 'Universität Süd' };
    case 'oststadt':
      return { number: 1050, name: 'Willy-Brandt-Platz' };
    case 'bahnhof':
      return { number: 1008, name: 'Hauptbahnhof' };
    default:
      return { number: 1002, name: 'Rathaus Ulm' };
  }
}

export interface ParkingFeedResult {
  facilities: ParkingFacility[];
  feeds: FeedHealth[];
}

export async function fetchParkingFeeds(now: Date = new Date()): Promise<ParkingFeedResult> {
  const facilities: ParkingFacility[] = [];
  const feeds: FeedHealth[] = [];

  const pStart = Date.now();
  try {
    const res = await fetch(PARKEN_IN_ULM_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({}),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const parsed = ParkenInUlmResponseSchema.parse(await res.json());
    let newestUpdateIso: string | null = null;

    for (const raw of parsed.result.facilities) {
      const meta = ULM_GARAGE_CATALOG[raw.id];
      if (!meta) continue;

      const total = Math.max(0, raw.total_parking_spaces);
      const vacant = Math.max(0, Math.min(total, raw.vacant_parking_spaces));
      const occupied = Math.max(0, total - vacant);
      const occupancyPct = total > 0 ? Math.round((occupied / total) * 100) : 100;
      const lastUpdateIso = parseParkenInUlmTimestamp(raw.last_update, now);
      const ageMinutes = Math.max(
        0,
        Math.round((now.getTime() - new Date(lastUpdateIso).getTime()) / 60000)
      );
      if (!newestUpdateIso || lastUpdateIso > newestUpdateIso) newestUpdateIso = lastUpdateIso;

      facilities.push({
        id: `ulm-${raw.id}`,
        externalId: String(raw.id),
        name: meta.name,
        address: meta.address,
        city: 'ulm',
        zone: meta.zone,
        type: meta.type,
        lat: meta.lat,
        lon: meta.lon,
        hasRealtime: true,
        vacant,
        total,
        occupied,
        occupancyPct,
        status: classifyParkingStatus(vacant, total),
        lastUpdateIso,
        ageMinutes,
        isStale: ageMinutes > STALE_THRESHOLD_MINUTES,
        source: 'parken-in-ulm',
        deltaSpaces: null,
        nearestStopNumber: meta.nearestStopNumber,
        nearestStopName: meta.nearestStopName,
        note: meta.note,
      });
    }

    const anyFresh = facilities.some((f) => !f.isStale);
    feeds.push({
      id: 'parken-in-ulm',
      label: 'Parken in Ulm (Stadt)',
      license: 'dl-de/by-2-0',
      status: facilities.length === 0 ? 'offline' : anyFresh ? 'live' : 'degraded',
      latencyMs: Date.now() - pStart,
      itemCount: facilities.length,
      updatedAtIso: newestUpdateIso,
      note: anyFresh ? '11 Innenstadt-Parkhäuser (1-Min-Takt)' : 'Daten älter als 20 Min',
    });
  } catch (err) {
    feeds.push({
      id: 'parken-in-ulm',
      label: 'Parken in Ulm (Stadt)',
      license: 'dl-de/by-2-0',
      status: 'offline',
      latencyMs: Date.now() - pStart,
      itemCount: 0,
      updatedAtIso: null,
      note: err instanceof Error ? err.message : 'Abruf fehlgeschlagen',
    });
  }

  const mStart = Date.now();
  try {
    const res = await fetch(MOBIDATA_ULM_URL, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const parsed = MobiDataResponseSchema.parse(await res.json());
    let added = 0;
    let newestUpdateIso: string | null = null;

    for (const item of parsed.items) {
      if (
        !item.has_realtime_data ||
        item.purpose !== 'CAR' ||
        typeof item.capacity !== 'number' ||
        item.capacity <= 0 ||
        typeof item.realtime_free_capacity !== 'number'
      ) {
        continue;
      }
      const cleanName = item.name.trim();
      const duplicate = facilities.some(
        (e) => Math.abs(e.lat - item.lat) < 0.0008 && Math.abs(e.lon - item.lon) < 0.0008
      );
      if (duplicate) continue;

      const total = Math.max(0, item.capacity);
      const vacant = Math.max(0, Math.min(total, item.realtime_free_capacity));
      const occupied = Math.max(0, total - vacant);
      const occupancyPct = total > 0 ? Math.round((occupied / total) * 100) : 100;
      const lastUpdateIso = item.realtime_data_updated_at
        ? new Date(item.realtime_data_updated_at).toISOString()
        : now.toISOString();
      const ageMinutes = Math.max(
        0,
        Math.round((now.getTime() - new Date(lastUpdateIso).getTime()) / 60000)
      );
      if (!newestUpdateIso || lastUpdateIso > newestUpdateIso) newestUpdateIso = lastUpdateIso;

      const zone = inferMobiDataZone(item.lat, item.lon, cleanName);
      const hub = nearestHubForZone(zone);
      facilities.push({
        id: `mbw-${item.id}`,
        externalId: String(item.id),
        name: cleanName,
        address: item.address?.trim() || 'Ulm',
        city: zone === 'neu-ulm' ? 'neu-ulm' : 'ulm',
        zone,
        type:
          item.type === 'OFF_STREET_PARKING_GROUND'
            ? 'park_and_ride'
            : item.type === 'UNDERGROUND'
              ? 'underground'
              : 'car_park',
        lat: item.lat,
        lon: item.lon,
        hasRealtime: true,
        vacant,
        total,
        occupied,
        occupancyPct,
        status: classifyParkingStatus(vacant, total),
        lastUpdateIso,
        ageMinutes,
        isStale: ageMinutes > STALE_THRESHOLD_MINUTES,
        source: 'mobidata-bw',
        deltaSpaces: null,
        nearestStopNumber: hub.number,
        nearestStopName: hub.name,
      });
      added++;
    }

    feeds.push({
      id: 'mobidata-bw',
      label: 'MobiData BW (ParkAPI v3)',
      license: 'Open Data BW',
      status: added > 0 ? 'live' : 'degraded',
      latencyMs: Date.now() - mStart,
      itemCount: added,
      updatedAtIso: newestUpdateIso,
      note: added > 0 ? `${added} ergänzende Uni-/Außenstandorte` : 'Keine Zusatzstandorte',
    });
  } catch (err) {
    feeds.push({
      id: 'mobidata-bw',
      label: 'MobiData BW (ParkAPI v3)',
      license: 'Open Data BW',
      status: 'offline',
      latencyMs: Date.now() - mStart,
      itemCount: 0,
      updatedAtIso: null,
      note: err instanceof Error ? err.message : 'Abruf fehlgeschlagen',
    });
  }

  for (const nu of NEU_ULM_STATIC_GARAGES) {
    facilities.push({
      id: nu.id,
      externalId: nu.id,
      name: nu.name,
      address: nu.address,
      city: 'neu-ulm',
      zone: 'neu-ulm',
      type: nu.type,
      lat: nu.lat,
      lon: nu.lon,
      hasRealtime: false,
      vacant: null,
      total: nu.total,
      occupied: null,
      occupancyPct: null,
      status: 'static_only',
      lastUpdateIso: null,
      ageMinutes: null,
      isStale: false,
      source: 'neu-ulm-static',
      deltaSpaces: null,
      nearestStopNumber: nu.nearestStopNumber,
      nearestStopName: nu.nearestStopName,
      note: nu.note,
    });
  }

  feeds.push({
    id: 'neu-ulm-static',
    label: 'Parkhäuser Neu-Ulm (Stammdaten)',
    license: 'OSM / Stadt Neu-Ulm',
    status: 'static',
    latencyMs: 0,
    itemCount: NEU_ULM_STATIC_GARAGES.length,
    updatedAtIso: null,
    note: 'Open-Data-Lücke: Neu-Ulm bietet keine Live-Belegungs-API',
  });

  return { facilities, feeds };
}
