import { z } from 'zod';
import { readDataJson, withServerCache } from '@/lib/cache';
import type {
  AnalyticsPayload,
  ChargingStationItem,
  FeedMeta,
  FuelAdvice,
  FuelKind,
  FuelStationItem,
  LayerResponse,
  ParkingGarageItem,
} from '@/lib/types';

/** Verified entrance coordinates from parken-in-ulm.de keyed by official facility ID. */
const ULM_GARAGE_COORDS: Record<string, [number, number]> = {
  'ulm-1': [9.99093, 48.39711],  // Am Rathaus (Neue Str.)
  'ulm-2': [9.99014, 48.40113],  // Salzstadel
  'ulm-3': [9.98535, 48.39765],  // Deutschhaus (Friedrich-Ebert-Str. 8)
  'ulm-4': [9.98839, 48.39653],  // Fischerviertel
  'ulm-5': [10.00243, 48.40152], // CCU Nord (Wichernstraße)
  'ulm-6': [10.0041, 48.40088],  // CCU Süd (Basteistraße)
  'ulm-7': [9.98676, 48.40137],  // Theater (Herbert-von-Karajan-Platz)
  'ulm-8': [9.98345, 48.39855],  // Am Bahnhof (Bahnhofplatz 15)
  'ulm-9': [9.99602, 48.4011],   // Frauenstraße (Rosengasse)
  'ulm-10': [9.99465, 48.40025], // Kornhaus (Kornhausgasse / Rosengasse 10)
  'ulm-13': [9.98605, 48.40011], // Sedelhöfe
};

const staticGarage = (id: string, name: string, lat: number, lon: number, total: number): ParkingGarageItem => ({
  id,
  name,
  city: 'neu-ulm',
  lat,
  lon,
  total,
  vacant: null,
  occupancyPct: null,
  status: 'static',
  isLive: false,
  ageMinutes: null,
  deltaVacantPerHour: null,
  forecastNextHourPct: null,
  daysCollected: 0,
  sparklinePct: [],
});

const NEU_ULM_STATIC_GARAGES: ParkingGarageItem[] = [
  staticGarage('nu-glacis', 'Glacis-Galerie (Neu-Ulm)', 48.3935, 10.0044, 1090),
  staticGarage('nu-petrusplatz', 'Tiefgarage Petrusplatz (Neu-Ulm)', 48.3948, 10.0012, 350),
  staticGarage('nu-rathaus', 'Tiefgarage Rathaus Neu-Ulm', 48.3959, 9.9985, 310),
  staticGarage('nu-donaucenter', 'Donaucenter / Edwin-Scharff-Haus', 48.3929, 9.9949, 420),
  staticGarage('nu-ratiopharm', 'ratiopharm arena Parkplatz', 48.3827, 9.9854, 1200),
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
  return withServerCache('layer-parking-v22', 45_000, async () => {
    const now = Date.now();
    const [analytics, ulmRaw, mbwRaw] = await Promise.all([
      readDataJson<AnalyticsPayload>('analytics.json'),
      fetch('https://parken-in-ulm.de/get_parking_data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: '{}',
        cache: 'no-store',
        signal: AbortSignal.timeout(7000),
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch('https://api.mobidata-bw.de/park-api/api/public/v3/parking-sites?lat=48.3984&lon=9.9916&radius=6500&limit=60', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(7000),
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);

    const histMap = analytics?.parking.garages ?? {};
    const liveGarages: ParkingGarageItem[] = [];
    const seenNames = new Set<string>();

    const ulmParsed = UlmParkingRespSchema.safeParse(ulmRaw);
    if (ulmParsed.success) {
      for (const f of ulmParsed.data.result?.facilities ?? []) {
        if (f.total_parking_spaces <= 0) continue;
        const id = `ulm-${f.id}`;
        const fallback = ULM_GARAGE_COORDS[id] ?? [9.9916, 48.3984];
        const total = Math.round(f.total_parking_spaces);
        const vacant = Math.max(0, Math.min(total, Math.round(f.vacant_parking_spaces)));
        const h = histMap[id];
        const updMs = f.last_update ? Date.parse(f.last_update.replace(' ', 'T') + 'Z') : NaN;
        seenNames.add(f.name.trim().toLowerCase());
        liveGarages.push({
          id,
          name: f.name.trim(),
          city: 'ulm',
          lat: f.lat ?? fallback[1],
          lon: f.lon ?? f.lng ?? fallback[0],
          total,
          vacant,
          occupancyPct: Math.round(((total - vacant) / total) * 100),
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

    const mbwParsed = MbwParkingRespSchema.safeParse(mbwRaw);
    if (mbwParsed.success) {
      for (const item of mbwParsed.data.items) {
        if (!item.has_realtime_data || item.purpose !== 'CAR') continue;
        if (!item.capacity || item.capacity <= 0 || item.realtime_free_capacity == null) continue;
        const normName = item.name.trim().toLowerCase();
        if (seenNames.has(normName)) continue;
        seenNames.add(normName);
        const id = `mbw-${item.id}`;
        const vacant = Math.max(0, Math.min(item.capacity, item.realtime_free_capacity));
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
          occupancyPct: Math.round(((item.capacity - vacant) / item.capacity) * 100),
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

    return {
      layer: 'parking',
      updatedAtIso: new Date(now).toISOString(),
      status: liveGarages.length > 0 ? 'live' : 'cached',
      meta: [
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
      ],
      parking: [...liveGarages, ...NEU_ULM_STATIC_GARAGES],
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

const numPrice = (v: number | boolean | null | undefined): number | null =>
  typeof v === 'number' && v >= 0.5 && v <= 4.0 ? Math.round(v * 1000) / 1000 : null;

function median(vals: number[]): number | null {
  if (!vals.length) return null;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return Math.round((s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2) * 1000) / 1000;
}

export async function fetchFuelLayer(): Promise<LayerResponse> {
  return withServerCache('layer-fuel-v22', 90_000, async () => {
    const nowIso = new Date().toISOString();
    const apiKey = process.env.TANKERKOENIG_API_KEY?.trim();
    const analytics = await readDataJson<AnalyticsPayload>('analytics.json');
    const advice: Partial<Record<FuelKind, FuelAdvice | null>> = analytics?.fuel.advice ?? {};

    if (apiKey) {
      try {
        const res = await fetch(
          `https://creativecommons.tankerkoenig.de/json/list.php?lat=48.4011&lng=9.9876&rad=8&sort=dist&type=all&apikey=${encodeURIComponent(apiKey)}`,
          { cache: 'no-store', signal: AbortSignal.timeout(8000) }
        );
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
            const open = stations.filter((s) => s.isOpen);
            const use = open.length ? open : stations;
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
                cheapestE5: e5s.length ? Math.min(...e5s) : null,
                cheapestE10: e10s.length ? Math.min(...e10s) : null,
                cheapestDiesel: ds.length ? Math.min(...ds) : null,
                stations,
                advice,
              },
            };
          }
        }
      } catch {
        // sanitized fallback to 30-min harvested snapshot
      }
    }

    const snap = await readDataJson<{
      updated_at_iso: string;
      median_e5: number | null;
      median_e10: number | null;
      median_diesel: number | null;
      cheapest_e5?: number | null;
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
    const openE5 = stations.filter((s) => s.isOpen && s.e5 !== null).map((s) => s.e5!);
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
          license: 'CC BY 4.0',
          updatedAtIso: snap?.updated_at_iso ?? null,
        },
      ],
      fuel: {
        medianE5: snap?.median_e5 ?? null,
        medianE10: snap?.median_e10 ?? null,
        medianDiesel: snap?.median_diesel ?? null,
        cheapestE5: snap?.cheapest_e5 ?? (openE5.length ? Math.min(...openE5) : null),
        cheapestE10: snap?.cheapest_e10 ?? null,
        cheapestDiesel: snap?.cheapest_diesel ?? null,
        stations,
        advice,
      },
    };
  });
}

export async function fetchChargingLayer(): Promise<LayerResponse> {
  return withServerCache('layer-charging-v22', 120_000, async () => {
    const nowIso = new Date().toISOString();
    const [ev, sharing] = await Promise.all([
      readDataJson<{
        updatedAt?: string;
        locations?: Array<{
          id: string;
          operator?: string;
          address?: string;
          lat: number;
          lon: number;
          totalEvses?: number;
          availableCount?: number;
          maxPowerKw?: number | null;
        }>;
      }>('ev-chargers.json'),
      readDataJson<{
        updatedAt?: string;
        stations?: Array<{ id: string; name: string; provider: string; lat: number; lon: number; vehiclesAvailable?: number }>;
      }>('sharing.json'),
    ]);

    const items: ChargingStationItem[] = [
      ...(ev?.locations ?? []).map((loc) => ({
        id: `ev-${loc.id}`,
        name: loc.address || loc.operator || 'Ladepunkt',
        operator: loc.operator || 'OCPDB',
        lat: loc.lat,
        lon: loc.lon,
        totalPoints: loc.totalEvses ?? 1,
        availablePoints: typeof loc.availableCount === 'number' ? loc.availableCount : null,
        maxKw: typeof loc.maxPowerKw === 'number' ? loc.maxPowerKw : null,
        kind: 'ev' as const,
      })),
      ...(sharing?.stations ?? []).map((st) => ({
        id: `sh-${st.id}`,
        name: st.name,
        operator: st.provider,
        lat: st.lat,
        lon: st.lon,
        totalPoints: st.vehiclesAvailable ?? 0,
        availablePoints: st.vehiclesAvailable ?? 0,
        maxKw: null,
        kind: 'sharing' as const,
        provider: st.provider,
      })),
    ];

    const meta: FeedMeta[] = [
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
    ];

    return {
      layer: 'charging',
      updatedAtIso: ev?.updatedAt ?? nowIso,
      status: items.length > 0 ? 'cached' : 'error',
      meta,
      charging: items,
    };
  });
}
