import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { FeedHealth, RoadworkFeature } from '@/lib/types';
export type { RoadworkFeature } from '@/lib/types';

const CoordPairSchema = z.tuple([z.number(), z.number()]);

const GeoJsonFeatureSchema = z.object({
  type: z.literal('Feature'),
  properties: z.object({
    id: z.string(),
    source: z.string().default('mobidata-bw-bemas'),
    road: z.string().default('Straße'),
    title: z.string().default('Baustelle'),
    description: z.string().default(''),
    severity: z.enum(['closure', 'restriction']).default('restriction'),
    isMajorBottleneck: z.boolean().optional(),
    startDate: z.string().nullable().optional(),
    endDate: z.string().nullable().optional(),
    lat: z.number().optional(),
    lon: z.number().optional(),
  }),
  geometry: z.discriminatedUnion('type', [
    z.object({
      type: z.literal('LineString'),
      coordinates: z.array(CoordPairSchema).min(2),
    }),
    z.object({
      type: z.literal('Point'),
      coordinates: CoordPairSchema,
    }),
  ]),
});

const BaustellenCollectionSchema = z.object({
  type: z.literal('FeatureCollection'),
  generatedAtIso: z.string().nullable().optional(),
  features: z.array(GeoJsonFeatureSchema),
});

function toRoadworkList(
  parsed: z.infer<typeof BaustellenCollectionSchema>
): RoadworkFeature[] {
  return parsed.features.map((f) => {
    const fallbackCoord =
      f.geometry.type === 'LineString'
        ? f.geometry.coordinates[0]
        : f.geometry.coordinates;
    return {
      id: f.properties.id,
      source: f.properties.source,
      road: f.properties.road,
      title: f.properties.title,
      description: f.properties.description,
      severity: f.properties.severity,
      isMajorBottleneck: f.properties.isMajorBottleneck,
      startDate: f.properties.startDate ?? null,
      endDate: f.properties.endDate ?? null,
      lon: f.properties.lon ?? fallbackCoord[0],
      lat: f.properties.lat ?? fallbackCoord[1],
      geometry: f.geometry,
    };
  });
}

export async function loadRegionalRoadworks(): Promise<{
  roadworks: RoadworkFeature[];
  feed: FeedHealth;
}> {
  const start = Date.now();
  const remoteBase = process.env.ULMMINING_DATA_BASE_URL?.trim();

  const tryLocal = async (
    directory: string
  ): Promise<z.infer<typeof BaustellenCollectionSchema> | null> => {
    try {
      const localPath = path.resolve(process.cwd(), directory, 'baustellen.geojson');
      const raw = await readFile(localPath, 'utf-8');
      return BaustellenCollectionSchema.parse(JSON.parse(raw));
    } catch {
      return null;
    }
  };

  const tryRemote = async (): Promise<z.infer<typeof BaustellenCollectionSchema> | null> => {
    if (!remoteBase) return null;
    try {
      const url = `${remoteBase.replace(/\/+$/, '')}/baustellen.geojson`;
      const res = await fetch(url, {
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return null;
      return BaustellenCollectionSchema.parse(await res.json());
    } catch {
      return null;
    }
  };

  const results = await Promise.all([
    tryRemote(),
    tryLocal('../data'),
    tryLocal('data/regional'),
  ]);
  const snapshotTime = (snapshot: z.infer<typeof BaustellenCollectionSchema>) =>
    Date.parse(snapshot.generatedAtIso ?? '') || 0;
  const parsed = results.filter((result) => result !== null)
    .sort((a, b) => snapshotTime(b) - snapshotTime(a))[0];

  if (!parsed) {
    return {
      roadworks: [],
      feed: {
        id: 'baustellen',
        label: 'Baustellen Ulm & Region (BEMaS BW)',
        license: 'MobiData BW / SVZ-BW',
        status: 'degraded',
        latencyMs: Date.now() - start,
        itemCount: 0,
        updatedAtIso: null,
        note: 'Noch keine baustellen.geojson im Archiv — Collector-Lauf abwarten',
      },
    };
  }

  const roadworks = toRoadworkList(parsed);
  const closures = roadworks.filter((r) => r.severity === 'closure').length;

  return {
    roadworks,
    feed: {
      id: 'baustellen',
      label: 'Baustellen Ulm & Region (BEMaS BW)',
      license: 'MobiData BW / SVZ-BW',
      status: Date.now() - snapshotTime(parsed) <= 3 * 3_600_000 ? 'live' : 'degraded',
      latencyMs: Date.now() - start,
      itemCount: roadworks.length,
      updatedAtIso: parsed.generatedAtIso ?? null,
      note: `${roadworks.length} gemeldete Maßnahmen (${closures} Vollsperrungen) · letzter Snapshot`,
    },
  };
}
