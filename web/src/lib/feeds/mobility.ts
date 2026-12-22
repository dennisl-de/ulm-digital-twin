import { z } from 'zod';
import { fetchJson, readDataJson, withServerCache } from '@/lib/cache';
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
  id, name, city: 'neu-ulm', lat, lon, total, vacant: null, occupancyPct: null, status: 'static',
  isLive: false, ageMinutes: null, deltaVacantPerHour: null, forecastNextHourPct: null, daysCollected: 0, sparklinePct: [],
});

const NEU_ULM_STATIC_GARAGES: ParkingGarageItem[] = [
  staticGarage('nu-glacis', 'Glacis-Galerie (Neu-Ulm)', 48.3935, 10.0044, 1090),
  staticGarage('nu-petrusplatz', 'Tiefgarage Petrusplatz (Neu-Ulm)', 48.3948, 10.0012, 350),
  staticGarage('nu-rathaus', 'Tiefgarage Rathaus Neu-Ulm', 48.3959, 9.9985, 310),
  staticGarage('nu-donaucenter', 'Donaucenter / Edwin-Scharff-Haus', 48.3929, 9.9949, 420),
  staticGarage('nu-ratiopharm', 'ratiopharm arena Parkplatz', 48.3827, 9.9854, 1200),
];

const BERLIN_PARTS_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Berlin',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function berlinOffsetMs(utcMs: number): number {
  const parts = BERLIN_PARTS_FMT.formatToParts(new Date(utcMs));
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Parse Europe/Berlin naive local timestamps (CET +01:00 / CEST +02:00) or explicit ISO strings into UTC ms. */
export function parseBerlinTimestampMs(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return NaN;
  const normalized = trimmed.replace(' ', 'T');
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized)) {
    return Date.parse(normalized);
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(normalized);
  if (!m) return NaN;
  const [, yStr, moStr, dStr, hStr, miStr, sStr = '0', msStr = '0'] = m;
  const [y, mo, d, h, mi, s, ms] = [
    Number(yStr), Number(moStr), Number(dStr), Number(hStr),
    Number(miStr), Number(sStr), Number(msStr.padEnd(3, '0')),
  ];
  const naiveUtcMs = Date.UTC(y, mo - 1, d, h, mi, s, ms);
  const check = new Date(naiveUtcMs);
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d ||
    check.getUTCHours() !== h ||
    check.getUTCMinutes() !== mi ||
    check.getUTCSeconds() !== s
  ) {
    return NaN;
  }
  const firstCandidate = naiveUtcMs - berlinOffsetMs(naiveUtcMs);
  return naiveUtcMs - berlinOffsetMs(firstCandidate);
}

const UlmParkingRespSchema = z.object({
  result: z.object({
    facilities: z.array(z.object({
      id: z.union([z.string(), z.number()]),
      name: z.string(),
      total_parking_spaces: z.coerce.number().finite(),
      vacant_parking_spaces: z.coerce.number().finite(),
      last_update: z.string().nullable().optional(),
      lat: z.coerce.number().finite().optional(),
      lng: z.coerce.number().finite().optional(),
      lon: z.coerce.number().finite().optional(),
    })).default([]),
  }).optional(),
});

const MbwParkingRespSchema = z.object({
  items: z.array(z.object({
    id: z.union([z.string(), z.number()]),
    name: z.string(),
    lat: z.number(),
    lon: z.number(),
    purpose: z.string().optional(),
    has_realtime_data: z.boolean().optional(),
    capacity: z.number().nullable().optional(),
    realtime_free_capacity: z.number().nullable().optional(),
    realtime_data_updated_at: z.string().nullable().optional(),
  })).default([]),
});

const TankerkoenigSchema = z.object({
  ok: z.boolean(),
  stations: z.array(z.object({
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
  })).default([]),
});

const FuelSnapSchema = z.object({
  updated_at_iso: z.string(),
  median_e5: z.number().nullable().optional(),
  median_e10: z.number().nullable().optional(),
  median_diesel: z.number().nullable().optional(),
  cheapest_e5: z.number().nullable().optional(),
  cheapest_e10: z.number().nullable().optional(),
  cheapest_diesel: z.number().nullable().optional(),
  stations: z.array(z.object({
    id: z.string(),
    name: z.string(),
    brand: z.string(),
    street: z.string(),
    place: z.string(),
    lat: z.number(),
    lon: z.number(),
    is_open: z.boolean(),
    e5: z.number().nullable(),
    e10: z.number().nullable(),
    diesel: z.number().nullable(),
  })).default([]),
});

const EvChargersSnapSchema = z.object({
  updatedAt: z.string().optional(),
  locations: z.array(z.object({
    id: z.string(),
    operator: z.string().optional(),
    address: z.string().optional(),
    lat: z.number(),
    lon: z.number(),
    totalEvses: z.number().optional(),
    availableCount: z.number().nullable().optional(),
    maxPowerKw: z.number().nullable().optional(),
  })).default([]),
});

const SharingSnapSchema = z.object({
  updatedAt: z.string().optional(),
  stations: z.array(z.object({
    id: z.string(),
    name: z.string(),
    provider: z.string(),
    lat: z.number(),
    lon: z.number(),
    vehiclesAvailable: z.number().nullable().optional(),
  })).default([]),
});

const numPrice = (v: number | boolean | null | undefined): number | null =>
  typeof v === 'number' && v >= 0.5 && v <= 4.0 ? Math.round(v * 1000) / 1000 : null;

const median = (vals: number[]): number | null => {
  if (!vals.length) return null;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return Math.round((s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2) * 1000) / 1000;
};

type GarageHist = AnalyticsPayload['parking']['garages'][string] | undefined;

const makeLiveGarage = (
  id: string, name: string, city: 'ulm' | 'neu-ulm', lat: number, lon: number,
  rawTotal: number, rawVacant: number, updMs: number, now: number, hist: GarageHist
): ParkingGarageItem => {
  const total = Math.round(rawTotal);
  const vacant = Math.max(0, Math.min(total, Math.round(rawVacant)));
  return {
    id, name: name.trim(), city, lat, lon, total, vacant,
    occupancyPct: Math.round(((total - vacant) / total) * 100),
    status: vacant === 0 ? 'closed' : 'open',
    isLive: true,
    ageMinutes: Number.isFinite(updMs) ? Math.max(0, Math.round((now - updMs) / 60_000)) : null,
    deltaVacantPerHour: hist?.deltaVacantPerHour ?? null,
    forecastNextHourPct: hist?.forecastNextHourPct ?? null,
    daysCollected: hist?.daysCollected ?? 0,
    sparklinePct: hist?.sparklinePct ?? [],
  };
};

export async function fetchParkingLayer(): Promise<LayerResponse> {
  return withServerCache('layer-parking-v22', 45_000, async () => {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const [analytics, ulmRaw, mbwRaw] = await Promise.all([
      readDataJson<AnalyticsPayload>('analytics.json'),
      fetchJson<unknown>('https://parken-in-ulm.de/get_parking_data', 7000, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: '{}',
      }),
      fetchJson<unknown>(
        'https://api.mobidata-bw.de/park-api/api/public/v3/parking-sites?lat=48.3984&lon=9.9916&radius=6500&limit=60',
        7000,
        { headers: { Accept: 'application/json' } }
      ),
    ]);

    const histMap = analytics?.parking.garages ?? {};
    const liveGarages: ParkingGarageItem[] = [];
    const seenNames = new Set<string>();

    const ulmParsed = UlmParkingRespSchema.safeParse(ulmRaw);
    if (ulmParsed.success) {
      for (const f of ulmParsed.data.result?.facilities ?? []) {
        if (f.total_parking_spaces <= 0) continue;
        const id = `ulm-${f.id}`;
        const [fbLon, fbLat] = ULM_GARAGE_COORDS[id] ?? [9.9916, 48.3984];
        const updMs = f.last_update
          ? Date.parse(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(f.last_update.trim()) ? `${f.last_update.trim().replace(' ', 'T')}Z` : f.last_update.trim())
          : NaN;
        seenNames.add(f.name.trim().toLowerCase());
        liveGarages.push(makeLiveGarage(
          id, f.name, 'ulm', f.lat ?? fbLat, f.lon ?? f.lng ?? fbLon,
          f.total_parking_spaces, f.vacant_parking_spaces, updMs, now, histMap[id]
        ));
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
        const city = item.lon > 9.998 && item.lat < 48.397 ? 'neu-ulm' : 'ulm';
        const updMs = item.realtime_data_updated_at ? Date.parse(item.realtime_data_updated_at) : NaN;
        liveGarages.push(makeLiveGarage(
          id, item.name, city, item.lat, item.lon,
          item.capacity, item.realtime_free_capacity, updMs, now, histMap[id]
        ));
      }
    }

    return {
      layer: 'parking',
      updatedAtIso: nowIso,
      status: liveGarages.length > 0 ? 'live' : 'error',
      meta: [
        { id: 'parking-ulm', label: 'Parken in Ulm + MobiData BW', status: liveGarages.length > 0 ? 'live' : 'offline', count: liveGarages.length, license: 'Open Data / MobiData BW', updatedAtIso: nowIso },
        { id: 'parking-nu', label: 'Neu-Ulm Parkhäuser (keine Live-API)', status: 'static', count: NEU_ULM_STATIC_GARAGES.length, license: 'Statischer Kapazitäts-Katalog', updatedAtIso: null },
      ],
      parking: [...liveGarages, ...NEU_ULM_STATIC_GARAGES],
    };
  }, true, (r) => r.status !== 'error');
}

const buildFuelMeta = (label: string, status: FeedMeta['status'], count: number, updatedAtIso: string | null): FeedMeta[] => [
  { id: 'tankerkoenig', label, status, count, license: 'CC BY 4.0', updatedAtIso },
];

export async function fetchFuelLayer(): Promise<LayerResponse> {
  return withServerCache('layer-fuel-v22', 90_000, async () => {
    const nowIso = new Date().toISOString();
    const apiKey = process.env.TANKERKOENIG_API_KEY?.trim();
    const analytics = await readDataJson<AnalyticsPayload>('analytics.json');
    const advice: Partial<Record<FuelKind, FuelAdvice | null>> = analytics?.fuel.advice ?? {};

    if (apiKey) {
      const raw = await fetchJson<unknown>(
        `https://creativecommons.tankerkoenig.de/json/list.php?lat=48.4011&lng=9.9876&rad=8&sort=dist&type=all&apikey=${encodeURIComponent(apiKey)}`,
        8000
      );
      const parsed = TankerkoenigSchema.safeParse(raw);
      if (parsed.success && parsed.data.ok) {
        const stations: FuelStationItem[] = parsed.data.stations.map((s) => ({
          id: s.id, name: s.name.trim(), brand: s.brand.trim(),
          street: `${s.street} ${s.houseNumber}`.trim(), place: s.place.trim(),
          lat: s.lat, lon: s.lng, isOpen: s.isOpen,
          e5: numPrice(s.e5), e10: numPrice(s.e10), diesel: numPrice(s.diesel),
        }));
        const open = stations.filter((s) => s.isOpen);
        const pool = open.length ? open : stations;
        const pick = (k: FuelKind) => pool.map((s) => s[k]).filter((v): v is number => v !== null);
        const [e5s, e10s, ds] = [pick('e5'), pick('e10'), pick('diesel')];
        return {
          layer: 'fuel', updatedAtIso: nowIso, status: 'live',
          meta: buildFuelMeta('Tankerkönig Live-Spritpreise (MTS-K)', 'live', stations.length, nowIso),
          fuel: {
            medianE5: median(e5s), medianE10: median(e10s), medianDiesel: median(ds),
            cheapestE5: e5s.length ? Math.min(...e5s) : null,
            cheapestE10: e10s.length ? Math.min(...e10s) : null,
            cheapestDiesel: ds.length ? Math.min(...ds) : null,
            stations, advice,
          },
        };
      }
    }

    const snap = await readDataJson('fuel.json', FuelSnapSchema);
    const stations: FuelStationItem[] = (snap?.stations ?? []).map((s) => ({
      id: s.id, name: s.name, brand: s.brand, street: s.street, place: s.place,
      lat: s.lat, lon: s.lon, isOpen: s.is_open, e5: s.e5, e10: s.e10, diesel: s.diesel,
    }));
    const openE5 = stations.filter((s) => s.isOpen && s.e5 !== null).map((s) => s.e5!);
    const status: LayerResponse['status'] = stations.length > 0 ? 'cached' : apiKey ? 'error' : 'key_required';
    const metaStatus: FeedMeta['status'] = stations.length > 0 ? 'cached' : apiKey ? 'offline' : 'key_required';
    return {
      layer: 'fuel', updatedAtIso: snap?.updated_at_iso ?? nowIso, status,
      meta: buildFuelMeta('Tankerkönig Spritpreise (MTS-K)', metaStatus, stations.length, snap?.updated_at_iso ?? null),
      fuel: {
        medianE5: snap?.median_e5 ?? null, medianE10: snap?.median_e10 ?? null, medianDiesel: snap?.median_diesel ?? null,
        cheapestE5: snap?.cheapest_e5 ?? (openE5.length ? Math.min(...openE5) : null),
        cheapestE10: snap?.cheapest_e10 ?? null, cheapestDiesel: snap?.cheapest_diesel ?? null,
        stations, advice,
      },
    };
  }, true, (r) => r.status !== 'error');
}

export async function fetchChargingLayer(): Promise<LayerResponse> {
  return withServerCache('layer-charging-v22', 120_000, async () => {
    const nowIso = new Date().toISOString();
    const [ev, sharing] = await Promise.all([
      readDataJson('ev-chargers.json', EvChargersSnapSchema),
      readDataJson('sharing.json', SharingSnapSchema),
    ]);

    const evItems = (ev?.locations ?? []).map((loc): ChargingStationItem => ({
      id: `ev-${loc.id}`, name: loc.address || loc.operator || 'Ladepunkt', operator: loc.operator || 'OCPDB',
      lat: loc.lat, lon: loc.lon, totalPoints: loc.totalEvses ?? 1,
      availablePoints: typeof loc.availableCount === 'number' ? loc.availableCount : null,
      maxKw: typeof loc.maxPowerKw === 'number' ? loc.maxPowerKw : null, kind: 'ev',
    }));
    const shItems = (sharing?.stations ?? []).map((st): ChargingStationItem => ({
      id: `sh-${st.id}`, name: st.name, operator: st.provider, lat: st.lat, lon: st.lon,
      totalPoints: st.vehiclesAvailable ?? 0, availablePoints: st.vehiclesAvailable ?? 0,
      maxKw: null, kind: 'sharing', provider: st.provider,
    }));
    const charging = [...evItems, ...shItems];

    const meta: FeedMeta[] = [
      { id: 'ocpdb', label: 'MobiData BW Ladesäulen (OCPDB)', status: evItems.length ? 'cached' : 'offline', count: evItems.length, license: 'dl-de/by-2-0', updatedAtIso: ev?.updatedAt ?? null },
      { id: 'gbfs', label: 'Carsharing & Sharing (GBFS)', status: shItems.length ? 'cached' : 'offline', count: shItems.length, license: 'MobiData BW GBFS', updatedAtIso: sharing?.updatedAt ?? null },
    ];
    return { layer: 'charging', updatedAtIso: ev?.updatedAt ?? nowIso, status: charging.length ? 'cached' : 'error', meta, charging };
  }, true, (r) => r.status !== 'error');
}
