import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { FeedHealth, FloodGauge } from '@/lib/types';

const iso = z.string().datetime({ offset: true });
const day = z.string().date();
const httpsUrl = z.string().url().startsWith('https://');
const count = z.number().int().nonnegative();
const coords = { lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) };
const bbox = { lat: z.number().min(48.33).max(48.46), lon: z.number().min(9.88).max(10.10) };
const vehicleType = z.enum(['car', 'bike', 'scooter', 'cargo_bike']);

const gaugeSchema = z.object({
  id: z.string(), name: z.string(), water: z.string(), measuredAtText: z.string(),
  waterLevelCm: z.number().int().nullable(), dischargeM3s: z.number().nullable(),
  stationUrl: httpsUrl,
});
const gaugeSnapshotSchema = z.object({
  updatedAt: iso, source: z.literal('hnd-bayern'), gauges: z.array(gaugeSchema),
});

const chargerLocationSchema = z.object({
  id: z.string(), name: z.string().nullable().default(null),
  operator: z.string().nullable().default(null), address: z.string().nullable().default(null),
  city: z.string().nullable().default(null), ...bbox, lastUpdated: iso.nullable().default(null),
  availableCount: count.default(0), occupiedCount: count.default(0),
  outOfOrderCount: count.default(0), unknownCount: count.default(0), totalEvses: count,
  maxPowerKw: z.number().nonnegative().nullable().default(null),
}).refine((site) => site.availableCount + site.occupiedCount + site.outOfOrderCount
  + site.unknownCount === site.totalEvses, 'EVSE counts must add up');

export const evChargerSchema = z.object({
  updatedAt: iso, source: z.literal('mobidata-bw-ocpdb'), totalLocations: count,
  totalEvses: count, availableEvses: count, occupiedEvses: count,
  locations: z.array(chargerLocationSchema),
}).refine((snapshot) => snapshot.totalLocations === snapshot.locations.length
  && snapshot.totalEvses === snapshot.locations.reduce((n, site) => n + site.totalEvses, 0)
  && snapshot.availableEvses === snapshot.locations.reduce((n, site) => n + site.availableCount, 0)
  && snapshot.occupiedEvses === snapshot.locations.reduce((n, site) => n + site.occupiedCount, 0),
'EVSE totals must match locations');

const sharingSchema = z.object({
  updatedAt: iso, source: z.literal('mobidata-bw-sharing'), status: z.enum(['ok', 'empty']),
  providers: z.array(z.object({ name: z.string(), systemId: z.string(), vehicleType })),
  stations: z.array(z.object({
    id: z.string(), name: z.string(), provider: z.string(), vehicleType, ...bbox,
    vehiclesAvailable: count.nullable(), docksAvailable: count.nullable(),
  })),
  totalAvailableVehicles: count, freeFloatingCount: count,
});

const eventSchema = z.object({
  id: z.string(), title: z.string(), startDate: z.union([iso, day]).nullable(),
  venue: z.string(), sourceUrl: httpsUrl, isMajorTrafficEvent: z.boolean(),
  trafficHint: z.string().nullable(),
});
const eventSnapshotSchema = z.object({ updatedAt: iso, events: z.array(eventSchema).max(40) });

const bikeCounterSchema = z.object({
  id: z.string(), name: z.string(), city: z.enum(['ulm', 'neu-ulm']),
  lat: coords.lat.nullable(), lon: coords.lon.nullable(), status: z.enum(['ok', 'unavailable']),
  todayCount: count.nullable(), yesterdayCount: count.nullable(),
  last7Days: z.array(z.object({ date: day, count })).max(7),
  sourceUrl: httpsUrl, note: z.string().nullable(),
});
const bikeSnapshotSchema = z.object({ updatedAt: iso, counters: z.array(bikeCounterSchema) });

export type HndGaugeReading = z.infer<typeof gaugeSchema>;
export type EvChargerLocation = z.infer<typeof chargerLocationSchema>;
export type EvChargerSummary = z.infer<typeof evChargerSchema>;
export type SharingSummary = z.infer<typeof sharingSchema>;
export type CityEventItem = z.infer<typeof eventSchema>;
export type BikeCounterSummary = z.infer<typeof bikeCounterSchema>;

const MAX_AGE_MS = 3 * 3_600_000;

type SnapshotEnv = Readonly<Record<string, string | undefined>>;

export function snapshotSources(name: string, env: SnapshotEnv = process.env) {
  const base = env.ULMMINING_DATA_BASE_URL?.trim().replace(/\/+$/, '');
  const remote = base ? `${base}/${name}` : null;
  const local = path.resolve(process.cwd(), '..', 'data', name);
  const ref = env.VERCEL_GIT_COMMIT_REF;
  if (env.VERCEL_ENV === 'preview' && ref && remote && base?.endsWith('/main/data')) {
    const branch = ref.split('/').map(encodeURIComponent).join('/');
    const branchBase = base.replace(/\/main\/data$/, `/${branch}/data`);
    return [{ url: `${branchBase}/${name}` }, { file: local }, { url: remote }];
  }
  return [...(remote ? [{ url: remote }] : []), { file: local }];
}

export async function readDetailSnapshot<S extends z.ZodTypeAny>(
  name: string, schema: S, env?: SnapshotEnv
): Promise<z.output<S> | null> {
  for (const source of snapshotSources(name, env)) {
    try {
      if ('file' in source && source.file) {
        return schema.parse(JSON.parse(await readFile(source.file, 'utf8')));
      }
      if ('url' in source && source.url) {
        const response = await fetch(source.url, {
          next: { revalidate: 300 },
          signal: AbortSignal.timeout(4500),
        });
        if (response.ok) return schema.parse(await response.json());
      }
    } catch {
      // Retry the next source if a snapshot is unavailable or fails validation.
    }
  }
  return null;
}

function health(
  now: Date, id: FeedHealth['id'], label: string, license: string,
  snapshot: { updatedAt: string } | null, itemCount: number, partial = false,
): FeedHealth {
  const age = snapshot ? now.getTime() - Date.parse(snapshot.updatedAt) : Infinity;
  return {
    id, label, license, itemCount, latencyMs: 0, updatedAtIso: snapshot?.updatedAt ?? null,
    status: !snapshot ? 'offline' : partial || age > MAX_AGE_MS || age < -60_000
      ? 'degraded' : 'live',
    note: !snapshot ? 'Snapshot nicht verfügbar' : age > MAX_AGE_MS
      ? 'Letzter verfügbarer Snapshot' : partial ? 'Ein Teil der Messwerte fehlt' : undefined,
  };
}

export async function loadRegionalDetailSnapshots(now: Date) {
  const [gauges, evChargers, sharing, events, bikeCounters] = await Promise.all([
    readDetailSnapshot('gauges-hnd.json', gaugeSnapshotSchema),
    readDetailSnapshot('ev-chargers.json', evChargerSchema),
    readDetailSnapshot('sharing.json', sharingSchema),
    readDetailSnapshot('events.json', eventSnapshotSchema),
    readDetailSnapshot('bike-counters.json', bikeSnapshotSchema),
  ]);

  const cityEvents = events?.events.filter((event) => {
    if (!event.startDate) return true;
    if (event.startDate.length === 10) {
      return event.startDate >= new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Europe/Berlin', dateStyle: 'short',
      }).format(now);
    }
    return Date.parse(event.startDate) >= now.getTime();
  }) ?? [];

  return {
    hndGauges: gauges?.gauges ?? [],
    evChargers,
    sharing,
    cityEvents,
    bikeCounters: bikeCounters?.counters ?? [],
    feeds: [
      health(now, 'hnd-bayern', 'Pegel Bayern', 'HND Bayern', gauges, gauges?.gauges.length ?? 0),
      health(now, 'ev-chargers', 'E-Ladesäulen', 'MobiData BW / OCPDB', evChargers,
        evChargers?.totalLocations ?? 0),
      health(now, 'sharing', 'Sharing-Mobilität', 'MobiData BW / GBFS', sharing,
        sharing?.stations.length ?? 0),
      health(now, 'city-events', 'Veranstaltungskalender', 'Stadt Ulm', events, cityEvents.length),
      health(now, 'bike-counters', 'Fahrradzähler', 'Eco-Counter', bikeCounters,
        bikeCounters?.counters.filter((counter) => counter.status === 'ok').length ?? 0,
        bikeCounters?.counters.some((counter) => counter.status === 'unavailable')),
    ],
  };
}

export function mergeHndGauges(gauges: FloodGauge[], readings: HndGaugeReading[]): FloodGauge[] {
  const key = (name: string, water: string) => `${name.trim().toLowerCase()}:${water.trim().toLowerCase()}`;
  const byStation = new Map(readings.map((row) => [key(row.name, row.water), row]));
  return gauges.map((gauge) => {
    const reading = byStation.get(key(gauge.name, gauge.water));
    return reading ? {
      ...gauge,
      waterLevelCm: reading.waterLevelCm,
      dischargeM3s: reading.dischargeM3s,
      measuredAtText: reading.measuredAtText,
    } : gauge;
  });
}
