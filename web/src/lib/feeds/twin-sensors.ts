import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type {
  AircraftTrack,
  AirQualitySummary,
  AirSensorNode,
  ArchiveSummary,
  AutobahnIncident,
  DatenhubSensors,
  FeedHealth,
  FloodGauge,
} from '@/lib/types';

const LhpFeatureSchema = z.object({
  geometry: z.object({
    coordinates: z.tuple([z.number(), z.number()]).or(z.array(z.number()).min(2)),
  }),
  properties: z.object({
    name: z.string(),
    water: z.string().optional().default('Gewässer'),
    stateId: z.string().optional().default(''),
    timestamp: z.string().optional().default(''),
    lhpClass: z.number().optional().default(0),
    stateClassName: z.string().optional().default('Keine Meldestufe'),
    stationLink: z.string().nullable().optional(),
  }),
});

export async function fetchFloodGauges(): Promise<{
  gauges: FloodGauge[];
  feed: FeedHealth;
}> {
  const start = Date.now();
  try {
    const res = await fetch('https://api.hochwasserzentralen.de/public/v1/data/stations', {
      // LHP returns GeoJSON `features` with default Accept; `application/json` switches format
      headers: { Accept: '*/*' },
      cache: 'no-store',
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const raw = (await res.json()) as { features?: unknown[] };
    const gauges: FloodGauge[] = [];
    for (const item of raw.features ?? []) {
      const parsed = LhpFeatureSchema.safeParse(item);
      if (!parsed.success) continue;
      const [lon, lat] = parsed.data.geometry.coordinates;
      if (lat < 48.28 || lat > 48.50 || lon < 9.75 || lon > 10.22) continue;
      const p = parsed.data.properties;
      gauges.push({
        id: `${p.stateId}-${p.name}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        name: p.name,
        water: p.water,
        stateId: p.stateId,
        lat,
        lon,
        lhpClass: p.lhpClass,
        stateClassName: p.stateClassName,
        timestamp: p.timestamp,
        stationLink: p.stationLink ?? null,
      });
    }

    gauges.sort((a, b) => b.lhpClass - a.lhpClass || a.name.localeCompare(b.name));
    const maxClass = gauges.reduce((m, g) => Math.max(m, g.lhpClass), 0);

    return {
      gauges,
      feed: {
        id: 'lhp-flood',
        label: 'LHP Hochwasser-Pegel (Donau & Iller)',
        license: 'CC / LHP Bayern & BW',
        status: gauges.length > 0 ? 'live' : 'degraded',
        latencyMs: Date.now() - start,
        itemCount: gauges.length,
        updatedAtIso: new Date().toISOString(),
        note:
          gauges.length > 0
            ? `${gauges.length} Pegel (Neu-Ulm/Donau, Wiblingen/Iller …) · Max Stufe ${maxClass}`
            : 'Keine Pegel im Umkreis',
      },
    };
  } catch (err) {
    return {
      gauges: [],
      feed: {
        id: 'lhp-flood',
        label: 'LHP Hochwasser-Pegel (Donau & Iller)',
        license: 'CC / LHP',
        status: 'offline',
        latencyMs: Date.now() - start,
        itemCount: 0,
        updatedAtIso: null,
        note: err instanceof Error ? err.message : 'LHP nicht erreichbar',
      },
    };
  }
}

async function fetchDatenhubLatest(
  dataset: string,
  resource: string,
  now: Date
): Promise<Record<string, unknown> | null> {
  const since = new Date(now.getTime() - 3 * 3600 * 1000).toISOString();
  const where = encodeURIComponent(`timestamp>'${since}'`);
  const url = `https://datenhub.ulm.de/api/v1/datasets/${dataset}/resources/${encodeURIComponent(resource)}?limit=50&where=${where}`;
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { records?: Record<string, unknown>[] };
    const recs = json.records ?? [];
    if (recs.length === 0) return null;
    return recs.reduce((latest, cur) =>
      String(cur.timestamp ?? '') > String(latest.timestamp ?? '') ? cur : latest
    );
  } catch {
    return null;
  }
}

export async function fetchDatenhubSensors(now: Date = new Date()): Promise<{
  sensors: DatenhubSensors;
  feed: FeedHealth;
}> {
  const start = Date.now();
  const [flood, water, ice, weinhof, pax] = await Promise.all([
    fetchDatenhubLatest('lorapark_hochwassersensor', 'LoRaPark_Hochwassersensor', now),
    fetchDatenhubLatest('lorapark_wassertemperatur', 'LoRaPark_Wassertemperatur', now),
    fetchDatenhubLatest('glatteis', 'Glatteis', now),
    fetchDatenhubLatest('wetterstation-weinhof', 'LoRaPark Wetterstation', now),
    fetchDatenhubLatest('lorapark_besucherstrommessung', 'LoRaPark_Besucherstrommessung', now),
  ]);

  const num = (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? v : null;
  const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

  const sensors: DatenhubSensors = {
    floodUltrasonicMm: num(flood?.distance) !== null ? Math.round(num(flood?.distance)!) : null,
    floodUltrasonicTs: str(flood?.timestamp),
    waterTempC:
      num(water?.externalTemperature) !== null
        ? Number(num(water?.externalTemperature)!.toFixed(1))
        : null,
    waterTempTs: str(water?.timestamp),
    roadSurfaceTempC:
      num(ice?.surface_temperature) !== null
        ? Number(num(ice?.surface_temperature)!.toFixed(1))
        : null,
    roadAirTempC:
      num(ice?.air_temperature) !== null
        ? Number(num(ice?.air_temperature)!.toFixed(1))
        : null,
    roadIceSensorId: str(ice?.id),
    roadIceTs: str(ice?.timestamp),
    weinhofTempC:
      num(weinhof?.temperature) !== null
        ? Number(num(weinhof?.temperature)!.toFixed(1))
        : null,
    weinhofDayRainMm:
      num(weinhof?.dayrain) !== null ? Number(num(weinhof?.dayrain)!.toFixed(1)) : null,
    weinhofSolarW:
      num(weinhof?.solarradiation) !== null ? Math.round(num(weinhof?.solarradiation)!) : null,
    weinhofTs: str(weinhof?.timestamp),
    weinhofPaxWifi: num(pax?.wifi) !== null ? Math.round(num(pax?.wifi)!) : null,
    weinhofPaxTs: str(pax?.timestamp),
  };

  const active = [
    sensors.floodUltrasonicMm,
    sensors.waterTempC,
    sensors.roadSurfaceTempC,
    sensors.weinhofTempC,
    sensors.weinhofPaxWifi,
  ].filter((v) => v !== null).length;

  return {
    sensors,
    feed: {
      id: 'datenhub-ulm',
      label: 'Datenhub Ulm IoT (LoRaWAN)',
      license: 'CC-0 / Stadt Ulm',
      status: active >= 3 ? 'live' : active >= 1 ? 'degraded' : 'offline',
      latencyMs: Date.now() - start,
      itemCount: active,
      updatedAtIso: sensors.roadIceTs ?? sensors.floodUltrasonicTs ?? sensors.weinhofTs,
      note: `${active}/5 Live-Sensoren (Glatteis, Hochwasser, Blau, Weinhof)`,
    },
  };
}

function labelAqi(aqi: number | null): string {
  if (aqi === null) return 'Keine Daten';
  if (aqi <= 20) return 'Sehr gut';
  if (aqi <= 40) return 'Gut';
  if (aqi <= 60) return 'Mäßig';
  if (aqi <= 80) return 'Schlecht';
  return 'Sehr schlecht';
}

export async function fetchAirQuality(): Promise<{
  airQuality: AirQualitySummary;
  feed: FeedHealth;
}> {
  const start = Date.now();
  let aqiEu: number | null = null;
  let pm25City: number | null = null;
  let pm10City: number | null = null;
  let no2City: number | null = null;
  let ozoneCity: number | null = null;
  const sensors: AirSensorNode[] = [];
  let okParts = 0;

  await Promise.all([
    (async () => {
      try {
        const res = await fetch(
          'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=48.3984&longitude=9.9916&current=european_aqi,pm10,pm2_5,nitrogen_dioxide,ozone&timezone=Europe/Berlin',
          { cache: 'no-store', signal: AbortSignal.timeout(7000) }
        );
        if (!res.ok) return;
        const json = (await res.json()) as { current?: Record<string, unknown> };
        const c = json.current;
        if (!c) return;
        if (typeof c.european_aqi === 'number') aqiEu = Math.round(c.european_aqi);
        if (typeof c.pm2_5 === 'number') pm25City = Number(c.pm2_5.toFixed(1));
        if (typeof c.pm10 === 'number') pm10City = Number(c.pm10.toFixed(1));
        if (typeof c.nitrogen_dioxide === 'number') no2City = Number(c.nitrogen_dioxide.toFixed(1));
        if (typeof c.ozone === 'number') ozoneCity = Number(c.ozone.toFixed(1));
        okParts++;
      } catch {
        // graceful fallback
      }
    })(),
    (async () => {
      try {
        const res = await fetch(
          'https://data.sensor.community/airrohr/v1/filter/area=48.398,9.995,8',
          { cache: 'no-store', signal: AbortSignal.timeout(10000) }
        );
        if (!res.ok) return;
        const rows = (await res.json()) as Array<{
          timestamp?: string;
          sensor?: { id?: number };
          location?: { latitude?: string; longitude?: string };
          sensordatavalues?: Array<{ value_type?: string; value?: string }>;
        }>;

        const byCoord = new Map<string, AirSensorNode>();
        for (const row of rows) {
          const lat = Number(row.location?.latitude);
          const lon = Number(row.location?.longitude);
          const id = row.sensor?.id;
          if (!id || Number.isNaN(lat) || Number.isNaN(lon)) continue;

          const coordKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
          const node = byCoord.get(coordKey) ?? {
            id,
            lat,
            lon,
            pm25: null,
            pm10: null,
            temperatureC: null,
            timestamp: row.timestamp ?? '',
          };

          for (const v of row.sensordatavalues ?? []) {
            const val = Number(v.value);
            if (Number.isNaN(val)) continue;
            if (v.value_type === 'P2' && val >= 0 && val <= 500) node.pm25 = Number(val.toFixed(1));
            if (v.value_type === 'P1' && val >= 0 && val <= 500) node.pm10 = Number(val.toFixed(1));
            if (v.value_type === 'temperature' && val > -40 && val < 60) {
              node.temperatureC = Number(val.toFixed(1));
            }
          }
          byCoord.set(coordKey, node);
        }

        for (const node of byCoord.values()) {
          if (node.pm25 !== null || node.pm10 !== null) sensors.push(node);
        }
        if (sensors.length > 0) okParts++;
      } catch {
        // graceful fallback
      }
    })(),
  ]);

  const pm25List = sensors.map((s) => s.pm25).filter((v): v is number => v !== null);
  const pm10List = sensors.map((s) => s.pm10).filter((v): v is number => v !== null);
  const pm25SensorMean =
    pm25List.length > 0
      ? Number((pm25List.reduce((a, b) => a + b, 0) / pm25List.length).toFixed(1))
      : null;
  const pm10SensorMean =
    pm10List.length > 0
      ? Number((pm10List.reduce((a, b) => a + b, 0) / pm10List.length).toFixed(1))
      : null;

  return {
    airQuality: {
      aqiEu,
      aqiLabelDe: labelAqi(aqiEu),
      pm25City,
      pm10City,
      no2City,
      ozoneCity,
      pm25SensorMean,
      pm10SensorMean,
      sensors,
    },
    feed: {
      id: 'air-quality',
      label: 'Luft & Feinstaub (Sensor.Community + AQI)',
      license: 'ODbL / CC-BY 4.0',
      status: okParts === 2 ? 'live' : okParts === 1 ? 'degraded' : 'offline',
      latencyMs: Date.now() - start,
      itemCount: sensors.length,
      updatedAtIso: new Date().toISOString(),
      note: `AQI ${aqiEu ?? '–'} (${labelAqi(aqiEu)}) · ${sensors.length} Feinstaub-Standorte`,
    },
  };
}

export async function fetchAutobahnIncidents(): Promise<{
  incidents: AutobahnIncident[];
  feed: FeedHealth;
}> {
  const start = Date.now();
  const incidents: AutobahnIncident[] = [];
  let okRoads = 0;

  await Promise.all(
    (['A8', 'A7'] as const).map(async (road) => {
      try {
        const [rwRes, wRes] = await Promise.all([
          fetch(`https://verkehr.autobahn.de/o/autobahn/${road}/services/roadworks`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(7000),
          }),
          fetch(`https://verkehr.autobahn.de/o/autobahn/${road}/services/warning`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(7000),
          }),
        ]);
        if (!rwRes.ok || !wRes.ok) return;

        const rwJson = (await rwRes.json()) as {
          roadworks?: Array<{
            identifier?: string;
            title?: string;
            subtitle?: string;
            coordinate?: { lat?: string; long?: string };
          }>;
        };
        const wJson = (await wRes.json()) as {
          warning?: Array<{
            identifier?: string;
            title?: string;
            subtitle?: string;
            coordinate?: { lat?: string; long?: string };
          }>;
        };

        const addList = (
          arr: typeof rwJson.roadworks,
          kind: 'roadwork' | 'warning'
        ) => {
          for (const it of arr ?? []) {
            const lat = Number(it.coordinate?.lat);
            const lon = Number(it.coordinate?.long);
            if (
              Number.isNaN(lat) ||
              Number.isNaN(lon) ||
              lat < 48.25 ||
              lat > 48.55 ||
              lon < 9.75 ||
              lon > 10.25
            ) {
              continue;
            }
            incidents.push({
              id: `${road}-${kind}-${it.identifier ?? `${lat}-${lon}`}`,
              road,
              kind,
              title: (it.title ?? `${road} Meldung`).trim(),
              subtitle: (it.subtitle ?? '').trim(),
              lat,
              lon,
            });
          }
        };

        addList(wJson.warning, 'warning');
        addList(rwJson.roadworks, 'roadwork');
        okRoads++;
      } catch {
        // graceful
      }
    })
  );

  const warnings = incidents.filter((i) => i.kind === 'warning').length;
  const roadworks = incidents.filter((i) => i.kind === 'roadwork').length;

  return {
    incidents,
    feed: {
      id: 'autobahn',
      label: 'Autobahn A7 & A8 (Bund Open Data)',
      license: 'Autobahn GmbH Open Data',
      status: okRoads === 2 ? 'live' : okRoads === 1 ? 'degraded' : 'offline',
      latencyMs: Date.now() - start,
      itemCount: incidents.length,
      updatedAtIso: new Date().toISOString(),
      note: `${warnings} Warnungen · ${roadworks} Baustellen im Raum Ulm`,
    },
  };
}

export async function fetchNearbyAircraft(): Promise<AircraftTrack[]> {
  try {
    const res = await fetch('https://api.adsb.lol/v2/lat/48.3984/lon/9.9916/dist/30', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      ac?: Array<{
        hex?: string;
        flight?: string;
        t?: string;
        lat?: number;
        lon?: number;
        alt_baro?: number | string;
        gs?: number;
        track?: number;
      }>;
    };

    const tracks: AircraftTrack[] = [];
    for (const a of json.ac ?? []) {
      if (typeof a.lat !== 'number' || typeof a.lon !== 'number') continue;
      tracks.push({
        hex: a.hex ?? `${a.lat}-${a.lon}`,
        flight: (a.flight ?? a.hex ?? 'UNBEKANNT').trim(),
        aircraftType: a.t ?? '–',
        lat: a.lat,
        lon: a.lon,
        altitudeFt: typeof a.alt_baro === 'number' ? Math.round(a.alt_baro) : null,
        speedKt: typeof a.gs === 'number' ? Math.round(a.gs) : null,
        trackDeg: typeof a.track === 'number' ? Math.round(a.track) : null,
      });
    }
    return tracks;
  } catch {
    return [];
  }
}

export async function readArchiveSummary(): Promise<ArchiveSummary | null> {
  const remoteBase = process.env.ULMMINING_DATA_BASE_URL?.trim();
  if (remoteBase) {
    try {
      const url = `${remoteBase.replace(/\/+$/, '')}/latest-summary.json`;
      const res = await fetch(url, {
        cache: 'no-store',
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        return (await res.json()) as ArchiveSummary;
      }
    } catch {
      // fall through to local file
    }
  }

  try {
    const localPath = path.resolve(process.cwd(), '..', 'data', 'latest-summary.json');
    const raw = await readFile(localPath, 'utf-8');
    return JSON.parse(raw) as ArchiveSummary;
  } catch {
    return null;
  }
}
