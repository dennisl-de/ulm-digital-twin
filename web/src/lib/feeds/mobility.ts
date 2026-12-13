import { z } from 'zod';
import { readDataJson, withServerCache } from '@/lib/cache';
import type {
  AnalyticsPayload,
  ChargingStationItem,
  FeedMeta,
  FuelStationItem,
  LayerResponse,
  ParkingGarageItem,
} from '@/lib/types';

/** Official coordinates for inner-city Ulm live garages + honest Neu-Ulm static catalog. */
const ULM_GARAGE_COORDS: Record<string, [number, number]> = {
  'ulm-1': [9.9834, 48.3991], // Am Bahnhof
  'ulm-2': [9.9918, 48.3971], // Am Rathaus
  'ulm-3': [9.9904, 48.4017], // Deutschhaus
  'ulm-4': [9.9885, 48.3961], // Fischerviertel
  'ulm-5': [9.9953, 48.3999], // Salzstadel
  'ulm-6': [9.9858, 48.3996], // Sedelhof
  'ulm-7': [10.0029, 48.4012], // CCU Nord
  'ulm-8': [10.0024, 48.3999], // CCU Süd
  'ulm-9': [9.9854, 48.4019], // Theater
  'ulm-10': [9.9916, 48.3987], // Münsterplatz / Kornhaus
  'ulm-11': [9.9927, 48.4024], // Frauenstraße / Kornhaus
};

const NEU_ULM_STATIC_GARAGES: ParkingGarageItem[] = [
  {
    id: 'nu-glacis',
    name: 'Glacis-Galerie (Neu-Ulm)',
    city: 'neu-ulm',
    lat: 48.3935,
    lon: 10.0044,
    total: 1090,
    vacant: null,
    occupancyPct: null,
    status: 'static',
    isLive: false,
    ageMinutes: null,
    deltaVacantPerHour: null,
    forecastNextHourPct: null,
    daysCollected: 0,
    sparklinePct: [],
  },
  {
    id: 'nu-petrusplatz',
    name: 'Tiefgarage Petrusplatz (Neu-Ulm)',
    city: 'neu-ulm',
    lat: 48.3948,
    lon: 10.0012,
    total: 350,
    vacant: null,
    occupancyPct: null,
    status: 'static',
    isLive: false,
    ageMinutes: null,
    deltaVacantPerHour: null,
    forecastNextHourPct: null,
    daysCollected: 0,
    sparklinePct: [],
  },
  {
    id: 'nu-rathaus',
    name: 'Tiefgarage Rathaus Neu-Ulm',
    city: 'neu-ulm',
    lat: 48.3959,
    lon: 9.9985,
    total: 310,
    vacant: null,
    occupancyPct: null,
    status: 'static',
    isLive: false,
    ageMinutes: null,
    deltaVacantPerHour: null,
    forecastNextHourPct: null,
    daysCollected: 0,
    sparklinePct: [],
  },
  {
    id: 'nu-donaucenter',
    name: 'Donaucenter / Edwin-Scharff-Haus',
    city: 'neu-ulm',
    lat: 48.3929,
    lon: 9.9949,
    total: 420,
    vacant: null,
    occupancyPct: null,
    status: 'static',
    isLive: false,
    ageMinutes: null,
    deltaVacantPerHour: null,
    forecastNextHourPct: null,
    daysCollected: 0,
    sparklinePct: [],
  },
  {
    id: 'nu-ratiopharm',
    name: 'ratiopharm arena Parkplatz',
    city: 'neu-ulm',
    lat: 48.3827,
    lon: 9.9854,
    total: 1200,
    vacant: null,
    occupancyPct: null,
    status: 'static',
    isLive: false,
    ageMinutes: null,
    deltaVacantPerHour: null,
    forecastNextHourPct: null,
    daysCollected: 0,
    sparklinePct: [],
  },
];

const UlmParkingRespSchema = z.object({
  result: z
    .object({
      facilities: z
        .array(
          z.object({
            id: z.union([z.string(), z.number()]),
            name: z.string(),
            total_parking_spaces: z.coerce.number(),
            vacant_parking_spaces: z.coerce.number(),
            last_update: z.string().nullable().optional(),
            lat: z.coerce.number().optional(),
            lng: z.coerce.number().optional(),
            lon: z.coerce.number().optional(),
          })
        )
        .default([]),
    })
    .optional(),
});

const MbwParkingRespSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.union([z.string(), z.number()]),
        name: z.string(),
        lat: z.number(),
        lon: z.number(),
        purpose: z.string().optional(),
        has_realtime_data: z.boolean().optional(),
        capacity: z.number().nullable().optional(),
        realtime_free_capacity: z.number().nullable().optional(),
        realtime_data_updated_at: z.string().nullable().optional(),
      })
    )
    .default([]),
});

export async function fetchParkingLayer(): Promise<LayerResponse> {
  return withServerCache('layer-parking-v2', 45_000, async () => {
    const now = Date.now();
    const analytics = await readDataJson<AnalyticsPayload>('analytics.json');
    const histMap = analytics?.parking.garages ?? {};
    const liveGarages: ParkingGarageItem[] = [];
    const seenNames = new Set<string>();

    // 1. parken-in-ulm.de
    try {
      const res = await fetch('https://parken-in-ulm.de/get_parking_data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: '{}',
        cache: 'no-store',
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) {
        const parsed = UlmParkingRespSchema.safeParse(await res.json());
        if (parsed.success) {
          for (const f of parsed.data.result?.facilities ?? []) {
            if (f.total_parking_spaces <= 0) continue;
            const id = `ulm-${f.id}`;
            const fallback = ULM_GARAGE_COORDS[id] ?? [9.9916, 48.3984];
            const lon = f.lon ?? f.lng ?? fallback[0];
            const lat = f.lat ?? fallback[1];
            const vacant = Math.max(0, Math.min(f.total_parking_spaces, Math.round(f.vacant_parking_spaces)));
            const occ = Math.round(((f.total_parking_spaces - vacant) / f.total_parking_spaces) * 100);
            const h = histMap[id];
            const updMs = f.last_update ? Date.parse(f.last_update.replace(' ', 'T') + 'Z') : NaN;
            const ageMin = Number.isFinite(updMs) ? Math.max(0, Math.round((now - updMs) / 60_000)) : null;
            seenNames.add(f.name.trim().toLowerCase());
            liveGarages.push({
              id,
              name: f.name.trim(),
              city: 'ulm',
              lat,
              lon,
              total: Math.round(f.total_parking_spaces),
              vacant,
              occupancyPct: occ,
              status: vacant === 0 ? 'closed' : 'open',
              isLive: true,
              ageMinutes: ageMin,
              deltaVacantPerHour: h?.deltaVacantPerHour ?? null,
              forecastNextHourPct: h?.forecastNextHourPct ?? null,
              daysCollected: h?.daysCollected ?? 0,
              sparklinePct: h?.sparklinePct ?? [],
            });
          }
        }
      }
    } catch {
      // degraded gracefully
    }

    // 2. MobiData BW ParkAPI v3 (Uni Helmholtzstraße, B10 Lehr, etc.)
    try {
      const res = await fetch(
        'https://api.mobidata-bw.de/park-api/api/public/v3/parking-sites?lat=48.3984&lon=9.9916&radius=6500&limit=60',
        { headers: { Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(7000) }
      );
      if (res.ok) {
        const parsed = MbwParkingRespSchema.safeParse(await res.json());
        if (parsed.success) {
          for (const item of parsed.data.items) {
            if (!item.has_realtime_data || item.purpose !== 'CAR') continue;
            if (!item.capacity || item.capacity <= 0 || item.realtime_free_capacity == null) continue;
            const normName = item.name.trim().toLowerCase();
            if (seenNames.has(normName)) continue;
            seenNames.add(normName);
            const id = `mbw-${item.id}`;
            const vacant = Math.max(0, Math.min(item.capacity, item.realtime_free_capacity));
            const occ = Math.round(((item.capacity - vacant) / item.capacity) * 100);
            const h = histMap[id];
            const updMs = item.realtime_data_updated_at ? Date.parse(item.realtime_data_updated_at) : NaN;
            liveGarages.push({
              id,
              name: item.name.trim(),
              city: item.lon > 9.998 && item.lat < 48.397 ? 'neu-ulm' : 'ulm',
              lat: item.lat,
              lon: item.lon,
              total: item.capacity,
              vacant,
              occupancyPct: occ,
              status: vacant === 0 ? 'closed' : 'open',
              isLive: true,
              ageMinutes: Number.isFinite(updMs) ? Math.max(0, Math.round((now - updMs) / 60_000)) : null,
              deltaVacantPerHour: h?.deltaVacantPerHour ?? null,
              forecastNextHourPct: h?.forecastNextHourPct ?? null,
              daysCollected: h?.daysCollected ?? 0,
              sparklinePct: h?.sparklinePct ?? [],
            });
          }
        }
      }
    } catch {
      // degraded gracefully
    }

    const all = [...liveGarages, ...NEU_ULM_STATIC_GARAGES];
    const meta: FeedMeta[] = [
      {
        id: 'parking-ulm',
        label: 'Parken in Ulm + MobiData BW',
        status: liveGarages.length > 0 ? 'live' : 'offline',
        count: liveGarages.length,
        license: 'Open Data / MobiData BW',
        updatedAtIso: new Date(now).toISOString(),
      },
      {
        id: 'parking-nu',
        label: 'Neu-Ulm Parkhäuser (keine Live-API)',
        status: 'static',
        count: NEU_ULM_STATIC_GARAGES.length,
        license: 'Statischer Kapazitäts-Katalog',
        updatedAtIso: null,
      },
    ];

    return {
      layer: 'parking',
      updatedAtIso: new Date(now).toISOString(),
      status: liveGarages.length > 0 ? 'live' : 'cached',
      meta,
      parking: all,
    };
  });
}

const TankerkoenigSchema = z.object({
  ok: z.boolean(),
  stations: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().default('Tankstelle'),
        brand: z.string().default(''),
        street: z.string().default(''),
        houseNumber: z.string().default(''),
        place: z.string().default(''),
        lat: z.number(),
        lng: z.number(),
        isOpen: z.boolean().default(false),
        e5: z.union([z.number(), z.boolean(), z.null()]).optional(),
        e10: z.union([z.number(), z.boolean(), z.null()]).optional(),
        diesel: z.union([z.number(), z.boolean(), z.null()]).optional(),
      })
    )
    .default([]),
});

function numPrice(v: number | boolean | null | undefined): number | null {
  return typeof v === 'number' && v >= 0.5 && v <= 4.0 ? Math.round(v * 1000) / 1000 : null;
}

function median(vals: number[]): number | null {
  if (vals.length === 0) return null;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return Math.round((s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2) * 1000) / 1000;
}

export async function fetchFuelLayer(): Promise<LayerResponse> {
  return withServerCache('layer-fuel-v2', 90_000, async () => {
    const nowIso = new Date().toISOString();
    const apiKey = process.env.TANKERKOENIG_API_KEY?.trim();
    const analytics = await readDataJson<AnalyticsPayload>('analytics.json');
    const hourlyFuel = (analytics?.fuel.hourlyCurve ?? []).filter((h) => h.e10 !== null);
    const bestSlot = hourlyFuel.length
      ? hourlyFuel.reduce((best, cur) => ((cur.e10 ?? 9) < (best.e10 ?? 9) ? cur : best))
      : null;
    const bestHourAdvice =
      bestSlot && bestSlot.e10 !== null ? { hour: bestSlot.hour, avgE10: bestSlot.e10 } : null;

    if (apiKey) {
      try {
        const url = `https://creativecommons.tankerkoenig.de/json/list.php?lat=48.4011&lng=9.9876&rad=8&sort=dist&type=all&apikey=${encodeURIComponent(apiKey)}`;
        const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
        if (res.ok) {
          const parsed = TankerkoenigSchema.safeParse(await res.json());
          if (parsed.success && parsed.data.ok) {
            const stations: FuelStationItem[] = parsed.data.stations.map((s) => ({
              id: s.id,
              name: s.name.trim(),
              brand: s.brand.trim(),
              street: `${s.street} ${s.houseNumber}`.trim(),
              place: s.place.trim(),
              lat: s.lat,
              lon: s.lng,
              isOpen: s.isOpen,
              e5: numPrice(s.e5),
              e10: numPrice(s.e10),
              diesel: numPrice(s.diesel),
            }));
            const pool = stations.filter((s) => s.isOpen);
            const use = pool.length > 0 ? pool : stations;
            const e5s = use.map((s) => s.e5).filter((v): v is number => v !== null);
            const e10s = use.map((s) => s.e10).filter((v): v is number => v !== null);
            const ds = use.map((s) => s.diesel).filter((v): v is number => v !== null);
            return {
              layer: 'fuel',
              updatedAtIso: nowIso,
              status: 'live',
              meta: [
                {
                  id: 'tankerkoenig',
                  label: 'Tankerkönig Live-Spritpreise (MTS-K)',
                  status: 'live',
                  count: stations.length,
                  license: 'CC BY 4.0',
                  updatedAtIso: nowIso,
                },
              ],
              fuel: {
                medianE5: median(e5s),
                medianE10: median(e10s),
                medianDiesel: median(ds),
                cheapestE10: e10s.length ? Math.min(...e10s) : null,
                cheapestDiesel: ds.length ? Math.min(...ds) : null,
                stations,
                bestHourAdvice,
              },
            };
          }
        }
      } catch {
        // fallback to snapshot
      }
    }

    const snap = await readDataJson<{
      updated_at_iso: string;
      status: string;
      median_e5: number | null;
      median_e10: number | null;
      median_diesel: number | null;
      cheapest_e10: number | null;
      cheapest_diesel: number | null;
      stations: Array<{
        id: string;
        name: string;
        brand: string;
        street: string;
        place: string;
        lat: number;
        lon: number;
        is_open: boolean;
        e5: number | null;
        e10: number | null;
        diesel: number | null;
      }>;
    }>('fuel.json');

    const stations: FuelStationItem[] = (snap?.stations ?? []).map((s) => ({
      id: s.id,
      name: s.name,
      brand: s.brand,
      street: s.street,
      place: s.place,
      lat: s.lat,
      lon: s.lon,
      isOpen: s.is_open,
      e5: s.e5,
      e10: s.e10,
      diesel: s.diesel,
    }));
    const hasData = stations.length > 0;
    return {
      layer: 'fuel',
      updatedAtIso: snap?.updated_at_iso ?? nowIso,
      status: hasData ? 'cached' : 'key_required',
      meta: [
        {
          id: 'tankerkoenig',
          label: 'Tankerkönig Spritpreise (MTS-K)',
          status: hasData ? 'cached' : 'key_required',
          count: stations.length,
          license: 'CC BY 4.0 (kostenloser Key)',
          updatedAtIso: snap?.updated_at_iso ?? null,
        },
      ],
      fuel: {
        medianE5: snap?.median_e5 ?? null,
        medianE10: snap?.median_e10 ?? null,
        medianDiesel: snap?.median_diesel ?? null,
        cheapestE10: snap?.cheapest_e10 ?? null,
        cheapestDiesel: snap?.cheapest_diesel ?? null,
        stations,
        bestHourAdvice,
      },
    };
  });
}

export async function fetchChargingLayer(): Promise<LayerResponse> {
  return withServerCache('layer-charging-v2', 120_000, async () => {
    const nowIso = new Date().toISOString();
    const [ev, sharing] = await Promise.all([
      readDataJson<{
        updatedAt?: string;
        locations?: Array<{
          id: string;
          operator?: string;
          address?: string;
          city?: string;
          lat: number;
          lon: number;
          totalEvses?: number;
          availableCount?: number;
          maxPowerKw?: number | null;
        }>;
      }>('ev-chargers.json'),
      readDataJson<{
        updatedAt?: string;
        stations?: Array<{
          id: string;
          name: string;
          provider: string;
          lat: number;
          lon: number;
          vehiclesAvailable?: number;
        }>;
      }>('sharing.json'),
    ]);

    const items: ChargingStationItem[] = [];
    for (const loc of ev?.locations ?? []) {
      items.push({
        id: `ev-${loc.id}`,
        name: loc.address || loc.operator || 'Ladepunkt',
        operator: loc.operator || 'OCPDB',
        lat: loc.lat,
        lon: loc.lon,
        totalPoints: loc.totalEvses ?? 1,
        availablePoints: typeof loc.availableCount === 'number' ? loc.availableCount : null,
        maxKw: typeof loc.maxPowerKw === 'number' ? loc.maxPowerKw : null,
        kind: 'ev',
      });
    }
    for (const st of sharing?.stations ?? []) {
      items.push({
        id: `sh-${st.id}`,
        name: st.name,
        operator: st.provider,
        lat: st.lat,
        lon: st.lon,
        totalPoints: st.vehiclesAvailable ?? 0,
        availablePoints: st.vehiclesAvailable ?? 0,
        maxKw: null,
        kind: 'sharing',
        provider: st.provider,
      });
    }

    return {
      layer: 'charging',
      updatedAtIso: ev?.updatedAt ?? nowIso,
      status: items.length > 0 ? 'cached' : 'error',
      meta: [
        {
          id: 'ocpdb',
          label: 'MobiData BW Ladesäulen (OCPDB)',
          status: (ev?.locations?.length ?? 0) > 0 ? 'cached' : 'offline',
          count: ev?.locations?.length ?? 0,
          license: 'dl-de/by-2-0',
          updatedAtIso: ev?.updatedAt ?? null,
        },
        {
          id: 'gbfs',
          label: 'Carsharing & Sharing (GBFS)',
          status: (sharing?.stations?.length ?? 0) > 0 ? 'cached' : 'offline',
          count: sharing?.stations?.length ?? 0,
          license: 'MobiData BW GBFS',
          updatedAtIso: sharing?.updatedAt ?? null,
        },
      ],
      charging: items,
    };
  });
}
