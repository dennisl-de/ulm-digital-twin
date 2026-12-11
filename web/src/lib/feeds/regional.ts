import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';

const iso = z.string().datetime({ offset: true });
const httpsUrl = z.string().url().startsWith('https://');
const coords = { lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) };

const traffic = z.object({
  id: z.string(),
  road: z.enum(['A7', 'A8']),
  title: z.string(),
  subtitle: z.string(),
  ...coords,
});
const trafficSnapshot = z.object({
  generatedAtIso: iso,
  successfulFeeds: z.number().int().min(0).max(6),
  completeIncidents: z.boolean().optional(),
  items: z.preprocess(
    (items) => Array.isArray(items) ? items.filter((item) => item?.kind !== 'webcam') : items,
    z.array(traffic.extend({ kind: z.enum(['roadwork', 'warning']) })),
  ),
});

const event = z.object({
  id: z.string(),
  title: z.string(),
  start_iso: iso,
  end_iso: iso.nullable(),
  venue_id: z.string(),
  venue_name: z.string(),
  city: z.enum(['ulm', 'neu-ulm']),
  expected_impact: z.enum(['low', 'medium', 'high']),
  source_url: httpsUrl,
});
const eventsSnapshot = z.object({ generatedAtIso: iso, events: z.array(event) });

const mobilityHub = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['charging', 'sharing']),
  source: z.string(),
  ...coords,
  available: z.number().int().nonnegative().nullable(),
  status: z.enum(['available', 'occupied', 'out_of_service', 'unknown']).nullable(),
});
const mobilitySnapshot = z.object({
  type: z.literal('FeatureCollection'),
  generatedAtIso: iso,
  chargingAvailable: z.boolean(),
  features: z.array(z.object({ type: z.literal('Feature'), properties: mobilityHub })),
});
const reading = z.object({
  id: z.string(),
  name: z.string(),
  water: z.string(),
  waterLevelCm: z.number().nullable(),
  dischargeM3s: z.number().nullable(),
  waterTemperatureC: z.number().nullable(),
  trend: z.string().nullable(),
  timestamp: z.string().nullable(),
  lhpClass: z.number().int().nullable(),
});
const riverSnapshot = z.object({ generatedAtIso: iso, gauges: z.array(reading) });

const bike = z.object({
  station_id: z.string(),
  city: z.enum(['ulm', 'neu-ulm']),
  timestamp: iso,
  ...coords,
  count_hour: z.number().int().nullable(),
  count_day: z.number().int().nullable(),
});
const climate = z.object({
  station_id: z.string(),
  source: z.string(),
  timestamp: iso,
  ...coords,
  temperature_c: z.number().nullable(),
  pm10: z.number().nullable(),
  pm25: z.number().nullable(),
});
const bikesClimate = z.object({
  generatedAtIso: iso,
  bikes: z.array(bike),
  climate: z.array(climate),
});

export type RegionalEvent = z.infer<typeof event>;
export type RegionalMobilityHub = z.infer<typeof mobilityHub>;

async function readSnapshot<T>(
  name: string,
  schema: z.ZodType<T & { generatedAtIso: string }, z.ZodTypeDef, unknown>,
  now: Date
): Promise<(T & { generatedAtIso: string }) | undefined> {
  const local = (directory: string) => async () => {
    const file = await readFile(path.resolve(process.cwd(), directory, name), 'utf8');
    return JSON.parse(file);
  };

  const remoteBase = process.env.ULMMINING_DATA_BASE_URL?.trim();
  const sources = [...(remoteBase ? [async () => {
    const response = await fetch(`${remoteBase.replace(/\/+$/, '')}/${name}`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) throw new Error(`Snapshot HTTP ${response.status}`);
    return response.json();
  }] : []), local('../data'), local('data/regional')];

  for (const load of sources) {
    try {
      const data = schema.parse(await load());
      const age = now.getTime() - Date.parse(data.generatedAtIso);
      if (age >= -60_000 && age <= 3 * 3_600_000) return data;
    } catch {
      // An absent or invalid snapshot does not take down the remaining live feeds.
    }
  }
  return undefined;
}

export async function readRegionalSnapshots(now: Date) {
  const [traffic, events, mobility, rivers, observations] = await Promise.all([
    readSnapshot('autobahn.json', trafficSnapshot, now),
    readSnapshot('venue-events.json', eventsSnapshot, now)
      .then((events) => events ?? readSnapshot('events.json', eventsSnapshot, now)),
    readSnapshot('mobility_hubs.geojson', mobilitySnapshot, now),
    readSnapshot('river_gauges.json', riverSnapshot, now),
    readSnapshot('bikes_climate_latest.json', bikesClimate, now),
  ]);

  return { traffic, events, mobility, rivers, observations };
}

export type RegionalSnapshots = Awaited<ReturnType<typeof readRegionalSnapshots>>;
