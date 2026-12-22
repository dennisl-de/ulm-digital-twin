import { z } from 'zod';
import { fetchJson, readDataJson, withServerCache } from '@/lib/cache';
import { buildBusTrafficCorridors, fetchLiveVehicles } from '@/lib/feeds/vehicles';
import type { AircraftItem, AirStationItem, BikeItem, FeedMeta, IotItem, LayerResponse, RoadworkItem, WaterGaugeItem, WeatherHourPoint, WeatherLayerPayload } from '@/lib/types';

const HND_COORDS: Record<string, [number, number]> = {
  'neu-ulm': [10.0022, 48.3991], wiblingen: [9.9854, 48.3614],
  unterkirchberg: [9.9973, 48.3321], blaubeuren: [9.7867, 48.4126],
};
const RW_PRIORITY: Record<RoadworkItem['severity'], number> = { closure: 4, nina: 3, autobahn: 2, restriction: 1 };
const ALLOWED_RADAR_HOSTS = new Set(['https://tilecache.rainviewer.com']);
const SAFE_RADAR_PATH = /^\/[A-Za-z0-9/_-]+$/;

const toNum = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') return Number.isFinite(Number(v)) ? Number(v) : null;
  return null;
};
const isCoordPair = (c: unknown): c is [number, number] =>
  Array.isArray(c) && c.length >= 2 && typeof c[0] === 'number' && typeof c[1] === 'number' && Number.isFinite(c[0]) && Number.isFinite(c[1]);
const feedMeta = (id: string, label: string, status: FeedMeta['status'], count: number, license: string, updatedAtIso: string | null): FeedMeta =>
  ({ id, label, status, count, license, updatedAtIso });

const LhpStationsSchema = z.object({
  features: z.array(z.object({
    geometry: z.object({ coordinates: z.array(z.number()).min(2) }).optional(),
    properties: z.object({
      name: z.string().optional(), water: z.string().optional(),
      lhpClass: z.number().optional(), stateClassName: z.string().optional(), timestamp: z.string().optional(),
    }).optional(),
  })).default([]),
});
const CkanLatestSchema = z.object({ result: z.object({ records: z.array(z.record(z.string(), z.unknown())).default([]) }).optional() });
const SensorCommunitySchema = z.array(z.object({
  timestamp: z.string().optional(),
  location: z.object({ id: z.union([z.number(), z.string()]), latitude: z.coerce.number().finite(), longitude: z.coerce.number().finite() }),
  sensordatavalues: z.array(z.object({ value_type: z.string(), value: z.coerce.number().finite() })).default([]),
}));
const OpenMeteoAirQualitySchema = z.object({
  current: z.object({
    european_aqi: z.number().nullable().optional(),
    pm2_5: z.number().nullable().optional(),
    pm10: z.number().nullable().optional(),
    uv_index: z.number().nullable().optional(),
  }).optional(),
});
const BrightSkyWeatherEntrySchema = z.object({
  timestamp: z.string().optional(),
  temperature: z.number().nullable().optional(),
  wind_speed: z.number().nullable().optional(),
  wind_speed_10: z.number().nullable().optional(),
  dew_point: z.number().nullable().optional(),
  relative_humidity: z.number().nullable().optional(),
  precipitation: z.number().nullable().optional(),
  precipitation_60: z.number().nullable().optional(),
  precipitation_probability: z.number().nullable().optional(),
  condition: z.string().nullable().optional(),
  icon: z.string().nullable().optional(),
});
const BrightSkyCurrentSchema = z.object({ weather: BrightSkyWeatherEntrySchema.optional() });
const BrightSkyHourlySchema = z.object({ weather: z.array(BrightSkyWeatherEntrySchema).default([]) });
const RainViewerSchema = z.object({
  host: z.string().optional(),
  radar: z.object({
    past: z.array(z.object({ time: z.number(), path: z.string() })).default([]),
  }).optional(),
});
const AdsbSchema = z.object({
  ac: z.array(z.object({
    hex: z.union([z.string(), z.number()]).optional(), flight: z.string().optional(), r: z.string().optional(),
    t: z.string().optional(), lat: z.number(), lon: z.number(),
    alt_baro: z.union([z.number(), z.string()]).optional(), gs: z.number().optional(), track: z.number().optional(), category: z.string().optional(),
  })).default([]),
});
const AutobahnSchema = z.object({
  warning: z.array(z.object({
    identifier: z.union([z.string(), z.number()]).optional(),
    title: z.string().optional(),
    subtitle: z.string().optional(),
    startTimestamp: z.string().optional(),
    coordinate: z.object({
      lat: z.union([z.string(), z.number()]).optional(),
      long: z.union([z.string(), z.number()]).optional(),
    }).optional(),
  })).default([]),
});
const NinaArraySchema = z.array(z.object({
  id: z.union([z.string(), z.number()]).optional(),
  title: z.string().optional(),
  i18nTitle: z.object({ de: z.string().optional() }).optional(),
  sent: z.string().optional(),
  severity: z.string().optional(),
}));
const Swu2goStationsSchema = z.object({
  data: z.object({
    stations: z.array(z.object({ station_id: z.string(), name: z.string(), lat: z.number(), lon: z.number() })).default([]),
  }).optional(),
});
const Swu2goBikesSchema = z.object({
  data: z.object({
    bikes: z.array(z.object({
      station_id: z.string().nullable().optional(),
      current_fuel_percent: z.number().nullable().optional(),
      current_range_meters: z.number().nullable().optional(),
      is_disabled: z.boolean().optional(),
      is_reserved: z.boolean().optional(),
    })).default([]),
  }).optional(),
});
const HndGaugesSnapSchema = z.object({
  updatedAt: z.string().optional(),
  gauges: z.array(z.object({
    id: z.string(),
    name: z.string(),
    water: z.string(),
    measuredAtText: z.string().nullable().optional(),
    waterLevelCm: z.number().nullable().optional(),
    dischargeM3s: z.number().nullable().optional(),
  })).default([]),
});
const BikeCountersSnapSchema = z.object({
  updatedAt: z.string().optional(),
  counters: z.array(z.object({
    id: z.string(),
    name: z.string(),
    city: z.enum(['ulm', 'neu-ulm']),
    lat: z.number().nullable(),
    lon: z.number().nullable(),
    status: z.string(),
    todayCount: z.number().nullable().optional(),
    yesterdayCount: z.number().nullable().optional(),
    last7Days: z.array(z.object({ date: z.string(), count: z.number() })).default([]),
  })).default([]),
});
const CivicFileSchema = z.object({
  updated_at_iso: z.string().optional(),
  radiation: z.array(z.object({
    id: z.string(),
    name: z.string(),
    lat: z.number().refine(Number.isFinite),
    lon: z.number().refine(Number.isFinite),
    value_usv_h: z.number().refine(Number.isFinite),
    timestamp: z.string().nullable().optional(),
  })).default([]),
  energy: z.object({
    spot_price_eur_mwh: z.number().nullable().optional(),
    spot_price_ct_kwh: z.number().nullable().optional(),
    renewable_share_pct: z.number().nullable().optional(),
    solar_gw: z.number().nullable().optional(),
    wind_gw: z.number().nullable().optional(),
  }).optional(),
  sense_boxes: z.array(z.object({
    id: z.string(),
    name: z.string(),
    lat: z.number(),
    lon: z.number(),
    temp_c: z.number().nullable().optional(),
    humidity_pct: z.number().nullable().optional(),
    pm25: z.number().nullable().optional(),
    pm10: z.number().nullable().optional(),
    updated_at: z.string().nullable().optional(),
  })).default([]),
  iot_nodes: z.array(z.object({
    id: z.string(),
    label: z.string(),
    category: z.string(),
    lat: z.number(),
    lon: z.number(),
    value: z.number().nullable().optional(),
    unit: z.string(),
    secondary: z.string().nullable().optional(),
    timestamp: z.string().nullable().optional(),
  })).default([]),
});
const BaustellenGeoJsonSchema = z.object({
  features: z.array(z.object({
    id: z.union([z.string(), z.number()]).optional(),
    geometry: z.object({ type: z.string().optional(), coordinates: z.unknown().optional() }).optional(),
    properties: z.record(z.string(), z.unknown()).optional(),
  })).default([]),
});
const EventsSnapSchema = z.object({
  events: z.array(z.object({
    id: z.string(),
    title: z.string(),
    startDate: z.string().optional(),
    venue: z.string().optional(),
    lat: z.number().nullable().optional(),
    lon: z.number().nullable().optional(),
  })).default([]),
});

type OpenMeteoAqCurrent = z.infer<typeof OpenMeteoAirQualitySchema>['current'];

/** Shared cached Open-Meteo Air Quality request reused by both air and weather layers. */
async function fetchOpenMeteoAirQuality(): Promise<OpenMeteoAqCurrent | null> {
  return withServerCache<OpenMeteoAqCurrent | null>(
    'open-meteo-aq-v1',
    90_000,
    async () => {
      const raw = await fetchJson<unknown>(
        'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=48.4011&longitude=9.9876&current=european_aqi,pm2_5,pm10,uv_index',
        6000
      );
      const parsed = OpenMeteoAirQualitySchema.safeParse(raw);
      return parsed.success && parsed.data.current ? parsed.data.current : null;
    },
    false
  );
}

const parseLatestCkan = (raw: unknown) => {
  const parsed = CkanLatestSchema.safeParse(raw);
  return parsed.success ? parsed.data.result?.records[0] : undefined;
};

/** Pure builder for weather payload; never maps dew_point into feelsLikeC and allowlists radarHost. */
export function buildWeatherPayload(input: {
  now: Date;
  currentRaw: unknown;
  hourlyRaw: unknown;
  openMeteoCurrent: OpenMeteoAqCurrent | null;
  rainViewerRaw: unknown;
}): WeatherLayerPayload {
  const nowIso = input.now.toISOString();
  const bsParsed = BrightSkyCurrentSchema.safeParse(input.currentRaw);
  const bsHourlyParsed = BrightSkyHourlySchema.safeParse(input.hourlyRaw);
  const rvParsed = RainViewerSchema.safeParse(input.rainViewerRaw);
  const w = bsParsed.success ? (bsParsed.data.weather ?? {}) : {};

  const rawHost = rvParsed.success && rvParsed.data.host ? rvParsed.data.host.replace(/\/+$/, '') : null;
  const radarHost = rawHost && ALLOWED_RADAR_HOSTS.has(rawHost) ? rawHost : null;
  const radarFrames = radarHost && rvParsed.success
    ? (rvParsed.data.radar?.past ?? [])
        .filter((f) => Number.isFinite(f.time) && SAFE_RADAR_PATH.test(f.path))
        .slice(-6)
        .map((f) => ({ timeIso: new Date(f.time * 1000).toISOString(), path: f.path }))
    : [];
  const latestFrame = radarFrames[radarFrames.length - 1] ?? null;

  const cutoffMs = input.now.getTime() - 30 * 60_000;
  const hourly: WeatherHourPoint[] = [];
  for (const h of bsHourlyParsed.success ? bsHourlyParsed.data.weather : []) {
    const ts = h.timestamp ?? '';
    const ms = Date.parse(ts);
    const t = toNum(h.temperature);
    if (!Number.isFinite(ms) || ms < cutoffMs || t === null) continue;
    hourly.push({
      timeIso: ts,
      hourLabel: new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).slice(0, 2) + 'h',
      tempC: Math.round(t * 10) / 10,
      rainProbPct: Math.round(toNum(h.precipitation_probability) ?? 0),
      rainMm: Math.round((toNum(h.precipitation) ?? 0) * 10) / 10,
      windKmh: Math.round(toNum(h.wind_speed) ?? 0),
      icon: h.icon ?? 'cloudy',
    });
    if (hourly.length >= 12) break;
  }

  const [curTemp, curWind, curHum, curPrec] = [
    toNum(w.temperature),
    toNum(w.wind_speed_10),
    toNum(w.relative_humidity),
    toNum(w.precipitation_60),
  ];
  const [omAqi, omUv] = [
    toNum(input.openMeteoCurrent?.european_aqi),
    toNum(input.openMeteoCurrent?.uv_index),
  ];

  return {
    updatedAtIso: nowIso,
    tempC: curTemp !== null ? Math.round(curTemp * 10) / 10 : (hourly[0]?.tempC ?? null),
    // DWD Bright Sky only provides dew_point (Taupunkt), not apparent/feels-like temperature.
    feelsLikeC: null,
    humidityPct: curHum !== null ? Math.round(curHum) : null,
    windKmh: curWind !== null ? Math.round(curWind) : (hourly[0]?.windKmh ?? null),
    precipitationMm: curPrec !== null ? Math.round(curPrec * 10) / 10 : null,
    condition: w.condition ?? w.icon ?? 'klar',
    icon: w.icon ?? hourly[0]?.icon ?? 'partly-cloudy-day',
    aqiEu: omAqi !== null ? Math.round(omAqi) : null,
    uvIndex: omUv !== null ? Math.round(omUv * 10) / 10 : null,
    rainProbNext2h: hourly.length ? Math.max(...hourly.slice(0, 3).map((h) => h.rainProbPct)) : null,
    radarHost,
    radarPath: latestFrame?.path ?? null,
    radarTimeIso: latestFrame?.timeIso ?? null,
    radarFrames,
    hourly,
  };
}

export async function fetchWaterLayer(): Promise<LayerResponse> {
  return withServerCache('layer-water-v22', 90_000, async () => {
    const nowIso = new Date().toISOString();
    const [hnd, lhpRaw, blauRaw] = await Promise.all([
      readDataJson('gauges-hnd.json', HndGaugesSnapSchema),
      fetchJson<unknown>('https://api.hochwasserzentralen.de/public/v1/data/stations', 7000, { headers: { Accept: '*/*' } }),
      fetchJson<unknown>('https://datenhub.ulm.de/ckan/api/3/action/datastore_search?resource_id=b2c32136-1bf8-4015-bf79-5a1f80e347a7&limit=1&sort=_id%20desc', 5000),
    ]);

    const hndByName = new Map((hnd?.gauges ?? []).map((g) => [g.name.toLowerCase(), { level: toNum(g.waterLevelCm), discharge: toNum(g.dischargeM3s), text: g.measuredAtText ?? null }]));
    const gauges: WaterGaugeItem[] = [];
    const seen = new Set<string>();
    const lhp = LhpStationsSchema.safeParse(lhpRaw);
    if (lhp.success) {
      for (const f of lhp.data.features) {
        const coords = f.geometry?.coordinates;
        if (!coords) continue;
        const [lon, lat] = coords;
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 48.28 || lat > 48.5 || lon < 9.75 || lon > 10.22) continue;
        const name = f.properties?.name ?? 'Pegel';
        const key = name.toLowerCase();
        const m = hndByName.get(key);
        seen.add(key);
        gauges.push({
          id: `lhp-${key.replace(/[^a-z0-9]+/g, '-')}`, name, water: f.properties?.water ?? 'Gewässer', lat, lon,
          levelCm: m?.level ?? null, dischargeM3s: m?.discharge ?? null, floodClass: toNum(f.properties?.lhpClass) ?? 0,
          stageLabel: f.properties?.stateClassName ?? 'Normal', waterTempC: null, updatedAt: f.properties?.timestamp ?? m?.text ?? null, isLive: true,
        });
      }
    }
    for (const g of hnd?.gauges ?? []) {
      const key = g.name.toLowerCase();
      if (seen.has(key)) continue;
      const [lon, lat] = HND_COORDS[key] ?? [9.995, 48.392];
      gauges.push({
        id: `hnd-${g.id}`, name: g.name, water: g.water, lat, lon,
        levelCm: toNum(g.waterLevelCm), dischargeM3s: toNum(g.dischargeM3s), floodClass: 0,
        stageLabel: 'HND Bayern', waterTempC: null, updatedAt: g.measuredAtText ?? hnd?.updatedAt ?? null, isLive: true,
      });
    }
    const rec = parseLatestCkan(blauRaw);
    const temp = rec ? toNum(rec.temperature ?? rec.temp_c ?? rec.value) : null;
    if (temp !== null && temp > -2 && temp < 35) {
      gauges.push({
        id: 'ulm-blau-temp', name: 'Blau Fischerviertel', water: 'Blau (IoT)', lat: 48.3958, lon: 9.9888,
        levelCm: null, dischargeM3s: null, floodClass: 0, stageLabel: 'Wassertemperatur',
        waterTempC: Math.round(temp * 10) / 10, updatedAt: String(rec?.timestamp ?? nowIso), isLive: true,
      });
    }
    const hasLiveSource = lhp.success || (temp !== null && temp > -2 && temp < 35);
    const status = hasLiveSource ? 'live' : gauges.length ? 'cached' : 'error';
    return {
      layer: 'water', updatedAtIso: nowIso, status,
      meta: [feedMeta('lhp-hnd', 'LHP + HND Bayern Pegel (Donau & Iller)', hasLiveSource ? 'live' : gauges.length ? 'cached' : 'offline', gauges.length, 'Open Data LHP / HND Bayern', nowIso)],
      water: gauges,
    };
  }, true, (r) => r.status !== 'error');
}

export async function fetchAirLayer(): Promise<LayerResponse> {
  return withServerCache('layer-air-v22', 90_000, async () => {
    const nowIso = new Date().toISOString();
    const [scRes, omCurrent, civic] = await Promise.all([
      fetchJson<unknown>('https://data.sensor.community/airrohr/v1/filter/area=48.4011,9.9876,8', 7000),
      fetchOpenMeteoAirQuality(),
      readDataJson('civic-sensors.json', CivicFileSchema),
    ]);
    const byLoc = new Map<string, AirStationItem>();
    const parsedSc = SensorCommunitySchema.safeParse(scRes);
    if (parsedSc.success) {
      for (const row of parsedSc.data) {
        const key = `sc-${row.location.id}`;
        const cur = byLoc.get(key) ?? { id: key, name: `Luftsensor #${row.location.id}`, kind: 'pm' as const, lat: row.location.latitude, lon: row.location.longitude, pm25: null, pm10: null, radiationUsv: null, tempC: null, humidityPct: null, updatedAt: row.timestamp ?? null };
        for (const v of row.sensordatavalues) {
          if (v.value_type === 'P2' && v.value >= 0 && v.value < 500) cur.pm25 = Math.round(v.value * 10) / 10;
          if (v.value_type === 'P1' && v.value >= 0 && v.value < 500) cur.pm10 = Math.round(v.value * 10) / 10;
          if (v.value_type === 'temperature' && v.value > -35 && v.value < 55) cur.tempC = Math.round(v.value * 10) / 10;
          if (v.value_type === 'humidity' && v.value >= 0 && v.value <= 100) cur.humidityPct = Math.round(v.value);
        }
        if (cur.pm25 !== null || cur.pm10 !== null) byLoc.set(key, cur);
      }
    }
    const validRadiation = (civic?.radiation ?? []).filter(
      (r) => Number.isFinite(r.value_usv_h) && Number.isFinite(r.lat) && Number.isFinite(r.lon)
    );
    const stations: AirStationItem[] = [
      ...byLoc.values(),
      ...validRadiation.map((r) => ({ id: `odl-${r.id}`, name: `BfS ODL ${r.name}`, kind: 'radiation' as const, lat: r.lat, lon: r.lon, pm25: null, pm10: null, radiationUsv: r.value_usv_h, tempC: null, humidityPct: null, updatedAt: r.timestamp ?? civic?.updated_at_iso ?? null })),
      ...(civic?.sense_boxes ?? []).map((sb) => ({ id: `sb-${sb.id}`, name: sb.name, kind: 'sensebox' as const, lat: sb.lat, lon: sb.lon, pm25: sb.pm25 ?? null, pm10: sb.pm10 ?? null, radiationUsv: null, tempC: sb.temp_c ?? null, humidityPct: sb.humidity_pct ?? null, updatedAt: sb.updated_at ?? null })),
    ];
    const pm25Vals = [...byLoc.values()].map((s) => s.pm25).filter((v): v is number => v !== null);
    const odlVals = validRadiation.map((r) => r.value_usv_h);
    const aqiEu = toNum(omCurrent?.european_aqi);
    const status = byLoc.size > 0 || omCurrent !== null ? 'live' : stations.length ? 'cached' : 'error';
    return {
      layer: 'air', updatedAtIso: nowIso, status,
      meta: [
        feedMeta('sensor-community', 'Sensor.Community Feinstaub', byLoc.size ? 'live' : 'offline', byLoc.size, 'ODbL 1.0', nowIso),
        feedMeta('bfs-odl', 'BfS ODL Gamma-Strahlung', odlVals.length ? 'cached' : 'offline', odlVals.length, 'dl-de/by-2-0 (BfS)', civic?.updated_at_iso ?? null),
      ],
      air: {
        aqiEu: aqiEu !== null ? Math.round(aqiEu) : null,
        pm25Mean: pm25Vals.length ? Math.round((pm25Vals.reduce((a, b) => a + b, 0) / pm25Vals.length) * 10) / 10 : null,
        odlMeanUsv: odlVals.length ? Math.round((odlVals.reduce((a, b) => a + b, 0) / odlVals.length) * 1000) / 1000 : null,
        stations,
      },
    };
  }, true, (r) => r.status !== 'error');
}

export async function fetchWeatherLayer(): Promise<LayerResponse> {
  return withServerCache('layer-weather-v22', 60_000, async () => {
    const now = new Date();
    const nowIso = now.toISOString();
    const dateStart = nowIso.slice(0, 10);
    const tomorrowIso = new Date(now.getTime() + 36 * 3600_000).toISOString().slice(0, 10);
    const [bs, bsHourly, omCurrent, rv] = await Promise.all([
      fetchJson<unknown>('https://api.brightsky.dev/current_weather?lat=48.4011&lon=9.9876', 4500),
      fetchJson<unknown>(`https://api.brightsky.dev/weather?lat=48.4011&lon=9.9876&date=${dateStart}&last_date=${tomorrowIso}`, 4500),
      fetchOpenMeteoAirQuality(),
      fetchJson<unknown>('https://api.rainviewer.com/public/weather-maps.json', 4500),
    ]);
    const weather = buildWeatherPayload({
      now,
      currentRaw: bs,
      hourlyRaw: bsHourly,
      openMeteoCurrent: omCurrent,
      rainViewerRaw: rv,
    });
    return {
      layer: 'weather', updatedAtIso: nowIso, status: weather.tempC !== null || weather.radarPath !== null ? 'live' : 'error',
      meta: [
        feedMeta('brightsky-dwd', 'Bright Sky / DWD Ulm-Mähringen (12h Prognose)', weather.tempC !== null ? 'live' : 'offline', weather.hourly.length || (weather.tempC !== null ? 1 : 0), 'DWD Open Data (CC BY 4.0)', nowIso),
        feedMeta('rainviewer', 'RainViewer Live-Regenradar', weather.radarPath ? 'live' : 'offline', weather.radarFrames.length, 'RainViewer Public API', weather.radarTimeIso),
      ],
      weather,
    };
  }, true, (r) => r.status !== 'error');
}

export async function fetchAirspaceLayer(): Promise<LayerResponse> {
  return withServerCache('layer-airspace-v22', 15_000, async () => {
    const nowIso = new Date().toISOString();
    const parsed = AdsbSchema.safeParse(await fetchJson<unknown>('https://api.adsb.lol/v2/point/48.4011/9.9876/30', 6000));
    const aircraft: AircraftItem[] = (parsed.success ? parsed.data.ac : [])
      .filter((a) => Number.isFinite(a.lat) && Number.isFinite(a.lon))
      .map((a) => {
        const callsign = String(a.flight ?? a.r ?? a.hex ?? '').trim();
        const type = a.t ?? null;
        return {
          hex: String(a.hex ?? ''), callsign: callsign || 'Unbekannt', lat: a.lat, lon: a.lon,
          altitudeFt: typeof a.alt_baro === 'number' ? Math.round(a.alt_baro) : null,
          speedKt: a.gs !== undefined ? Math.round(a.gs) : null, heading: a.track !== undefined ? Math.round(a.track) : 0, aircraftType: type,
          isRescue: /CHX|CHRISTOPH|DRF|ADAC|SAR|POL/i.test(callsign) || a.category === 'A7' || (type !== null && /EC35|EC45|H135|H145|BK17/i.test(type)),
        };
      });
    return {
      layer: 'airspace', updatedAtIso: nowIso, status: parsed.success ? 'live' : 'error',
      meta: [feedMeta('adsb-lol', 'adsb.lol Live-Luftraum (30 nm)', parsed.success ? 'live' : 'offline', aircraft.length, 'ODbL (Community ADS-B)', nowIso)],
      airspace: aircraft,
    };
  }, true, (r) => r.status !== 'error');
}

export async function fetchRoadworksLayer(): Promise<LayerResponse> {
  return withServerCache('layer-roadworks-v22', 60_000, async () => {
    const nowIso = new Date().toISOString();
    const [geojson, ninaUlmRaw, ninaNuRaw, a8Raw, a7Raw] = await Promise.all([
      readDataJson('baustellen.geojson', BaustellenGeoJsonSchema),
      fetchJson<unknown>('https://warnung.bund.de/api31/dashboard/084210000000.json', 5000),
      fetchJson<unknown>('https://warnung.bund.de/api31/dashboard/097750000000.json', 5000),
      fetchJson<unknown>('https://verkehr.autobahn.de/o/autobahn/A8/services/warning', 5000),
      fetchJson<unknown>('https://verkehr.autobahn.de/o/autobahn/A7/services/warning', 5000),
    ]);
    const rawItems: RoadworkItem[] = [];
    for (const f of geojson?.features ?? []) {
      const p = f.properties ?? {};
      let coords: [number, number][] | undefined;
      let [lon, lat] = [9.9916, 48.3984];
      if (f.geometry?.type === 'LineString' && Array.isArray(f.geometry.coordinates)) {
        coords = f.geometry.coordinates.filter(isCoordPair);
        if (coords.length) [lon, lat] = coords[Math.floor(coords.length / 2)];
      } else if (f.geometry?.type === 'Point' && isCoordPair(f.geometry.coordinates)) [lon, lat] = f.geometry.coordinates;
      const isClosure = Boolean(p.isFullClosure || p.severity === 'closure' || String(p.title ?? '').toLowerCase().includes('voll'));
      const startVal = p.startDate ?? p.start;
      const endVal = p.endDate ?? p.end;
      rawItems.push({
        id: `rw-${f.id ?? rawItems.length}`, title: String(p.title ?? p.road ?? 'Baustelle'), road: String(p.road ?? 'Stadtgebiet'),
        severity: isClosure ? 'closure' : 'restriction', lat, lon,
        startIso: typeof startVal === 'string' ? startVal : null,
        endIso: typeof endVal === 'string' ? endVal : null,
        description: String(p.description ?? p.subtitle ?? '').slice(0, 140), coords,
      });
    }
    const bemasOk = geojson !== null;
    let autobahnOk = false;
    for (const [road, raw] of [['A8', a8Raw], ['A7', a7Raw]] as const) {
      const parsed = AutobahnSchema.safeParse(raw);
      if (!parsed.success) continue;
      autobahnOk = true;
      for (const w of parsed.data.warning) {
        const [lat, lon] = [toNum(w.coordinate?.lat), toNum(w.coordinate?.long)];
        if (lat === null || lon === null || lat < 48.18 || lat > 48.62 || lon < 9.65 || lon > 10.35) continue;
        rawItems.push({
          id: `ab-${w.identifier ?? rawItems.length}`,
          title: w.title ?? `${road} Warnung`,
          road,
          severity: 'autobahn',
          lat,
          lon,
          startIso: w.startTimestamp ?? null,
          endIso: null,
          description: (w.subtitle ?? '').slice(0, 140),
        });
      }
    }
    let ninaOk = false;
    const ninaSeen = new Set<string>();
    for (const [city, raw, lat, lon] of [['Ulm', ninaUlmRaw, 48.3984, 9.9916], ['Neu-Ulm', ninaNuRaw, 48.3945, 10.002]] as const) {
      const parsed = NinaArraySchema.safeParse(raw);
      if (!parsed.success) continue;
      ninaOk = true;
      for (const item of parsed.data) {
        const id = item.id !== undefined ? String(item.id) : '';
        if (!id || ninaSeen.has(id)) continue;
        ninaSeen.add(id);
        rawItems.push({
          id: `nina-${id}`,
          title: item.i18nTitle?.de ?? item.title ?? `NINA Warnung ${city}`,
          road: `NINA ${city}`,
          severity: 'nina',
          lat,
          lon,
          startIso: item.sent ?? null,
          endIso: null,
          description: item.severity ?? 'Amtliche Meldung',
        });
      }
    }
    // Deduplicate overlapping pins (~11m grid), preferring closure > nina > autobahn > restriction.
    const byCoord = new Map<string, RoadworkItem>();
    for (const item of rawItems) {
      if (!Number.isFinite(item.lat) || !Number.isFinite(item.lon)) continue;
      const key = `${item.lat.toFixed(4)},${item.lon.toFixed(4)}`;
      const prev = byCoord.get(key);
      if (!prev || RW_PRIORITY[item.severity] > RW_PRIORITY[prev.severity]) byCoord.set(key, item);
    }
    const items = [...byCoord.values()];
    const ninaCount = items.filter((i) => i.severity === 'nina').length;
    const layerStatus: LayerResponse['status'] = autobahnOk || ninaOk ? 'live' : bemasOk ? 'cached' : 'error';
    return {
      layer: 'roadworks', updatedAtIso: nowIso, status: layerStatus,
      meta: [
        feedMeta('bemas-autobahn', 'BEMaS Baustellen + Autobahn A7/A8', autobahnOk ? 'live' : bemasOk ? 'cached' : 'offline', items.length - ninaCount, 'dl-de/by-2-0', nowIso),
        feedMeta('bbk-nina', 'BBK NINA Warnungen (Ulm & Neu-Ulm)', ninaOk ? 'live' : 'offline', ninaCount, 'BBK Open API', nowIso),
      ],
      roadworks: items,
    };
  }, true, (r) => r.status !== 'error');
}

export async function fetchIotLayer(): Promise<LayerResponse> {
  return withServerCache('layer-iot-v22', 90_000, async () => {
    const nowIso = new Date().toISOString();
    const [civic, bikes, events, paxRaw] = await Promise.all([
      readDataJson('civic-sensors.json', CivicFileSchema),
      readDataJson('bike-counters.json', BikeCountersSnapSchema),
      readDataJson('events.json', EventsSnapSchema),
      fetchJson<unknown>('https://datenhub.ulm.de/ckan/api/3/action/datastore_search?resource_id=2956b097-a4d2-4d30-a5c7-0756b5d8f03d&limit=1&sort=_id%20desc', 5000),
    ]);
    const nodes: IotItem[] = (civic?.iot_nodes ?? []).map((n) => ({
      id: n.id, label: n.label, category: n.category === 'road' || n.category === 'air' || n.category === 'climate' ? n.category : 'climate',
      lat: n.lat, lon: n.lon, value: n.value ?? null, unit: n.unit, secondary: n.secondary ?? null, timestamp: n.timestamp ?? null,
    }));
    const rec = parseLatestCkan(paxRaw);
    const pax = rec ? toNum(rec.wifi ?? rec.pax ?? rec.count) : null;
    const paxLive = pax !== null && pax >= 0;
    if (paxLive) {
      nodes.push({ id: 'weinhof-pax', label: 'Weinhof Passanten-Zähler', category: 'crowd', lat: 48.3974, lon: 9.9901, value: Math.round(pax), unit: 'Signale', secondary: 'LoRaPark Paxcounter', timestamp: String(rec?.timestamp ?? nowIso) });
    }
    for (const c of bikes?.counters ?? []) {
      if (c.status !== 'ok' || typeof c.lat !== 'number' || typeof c.lon !== 'number') continue;
      nodes.push({ id: `bike-${c.id}`, label: `Radzähler ${c.name}`, category: 'bike', lat: c.lat, lon: c.lon, value: c.todayCount ?? c.yesterdayCount ?? null, unit: 'Räder/Tag', secondary: c.city === 'neu-ulm' ? 'Neu-Ulm' : 'Ulm', timestamp: bikes?.updatedAt ?? nowIso });
    }
    for (const ev of (events?.events ?? []).slice(0, 15)) {
      if (typeof ev.lat !== 'number' || typeof ev.lon !== 'number') continue;
      nodes.push({ id: `ev-${ev.id}`, label: ev.title.slice(0, 48), category: 'event', lat: ev.lat, lon: ev.lon, value: null, unit: '', secondary: ev.venue ?? ev.startDate?.slice(0, 10) ?? null, timestamp: ev.startDate ?? null });
    }
    const energy = {
      spotPriceCtKwh: civic?.energy?.spot_price_ct_kwh ?? null, spotPriceEurMwh: civic?.energy?.spot_price_eur_mwh ?? null,
      renewableSharePct: civic?.energy?.renewable_share_pct ?? null, solarGw: civic?.energy?.solar_gw ?? null, windGw: civic?.energy?.wind_gw ?? null,
    };
    return {
      layer: 'iot', updatedAtIso: civic?.updated_at_iso ?? nowIso, status: paxLive ? 'live' : nodes.length ? 'cached' : 'error',
      meta: [
        feedMeta('datenhub-iot', 'Datenhub Ulm IoT (KLUGA & LoRaPark)', paxLive ? 'live' : nodes.length ? 'cached' : 'offline', nodes.length, 'CC-0 / Open Data Ulm', civic?.updated_at_iso ?? nowIso),
        feedMeta('energy-charts', 'Energy-Charts Strompreis & Ökostrom', energy.spotPriceCtKwh !== null ? 'cached' : 'offline', energy.spotPriceCtKwh !== null ? 1 : 0, 'Fraunhofer ISE (CC BY 4.0)', civic?.updated_at_iso ?? null),
      ],
      iot: { energy, nodes },
    };
  }, true, (r) => r.status !== 'error');
}

export async function fetchTrafficLayer(): Promise<LayerResponse> {
  return withServerCache('layer-traffic-v22', 20_000, async () => {
    const nowIso = new Date().toISOString();
    const [vehicles, rw] = await Promise.all([fetchLiveVehicles(), fetchRoadworksLayer()]);
    const busTraffic = buildBusTrafficCorridors(vehicles);
    const closureCorridors = (rw.roadworks ?? [])
      .filter((r) => r.severity === 'closure' && r.coords && r.coords.length >= 2)
      .map((r) => ({ id: `closure-${r.id}`, label: `${r.road}: ${r.title}`, severity: 'jam' as const, delaySec: 600, source: 'closure' as const, lat: r.lat, lon: r.lon, coords: r.coords! }));
    const corridors = [...busTraffic.corridors, ...closureCorridors];
    const status: LayerResponse['status'] = corridors.length ? 'live' : vehicles.source === 'transitous' ? 'cached' : 'error';
    return {
      layer: 'traffic', updatedAtIso: nowIso, status,
      meta: [feedMeta('traffic-bus-radar', 'Live-Stauradar (Bus-Korridore + Sperrungen)', busTraffic.corridors.length ? 'live' : 'offline', corridors.length, 'Open Data DELFI / BEMaS', nowIso)],
      traffic: { state: busTraffic.state, busAvgDelaySec: busTraffic.busAvgDelaySec, corridors },
    };
  }, true, (r) => r.status !== 'error');
}

export async function fetchBikesLayer(): Promise<LayerResponse> {
  return withServerCache('layer-bikes-v22', 90_000, async () => {
    const nowIso = new Date().toISOString();
    const [snap, swu2goStationsRaw, swu2goBikesRaw] = await Promise.all([
      readDataJson('bike-counters.json', BikeCountersSnapSchema),
      fetchJson<unknown>('https://api.mobidata-bw.de/sharing/gbfs/v2/swu2go/station_information', 4500),
      fetchJson<unknown>('https://api.mobidata-bw.de/sharing/gbfs/v2/swu2go/free_bike_status', 4500),
    ]);
    const items: BikeItem[] = (snap?.counters ?? [])
      .filter((c) => c.status === 'ok' && typeof c.lat === 'number' && typeof c.lon === 'number')
      .map((c) => {
        const days = c.last7Days ?? [];
        return {
          id: `bike-${c.id}`, name: c.name, city: c.city, kind: 'counter' as const, lat: c.lat!, lon: c.lon!,
          latestCount: c.todayCount ?? c.yesterdayCount ?? days[days.length - 1]?.count ?? null,
          latestDate: days[days.length - 1]?.date ?? null, last7Days: days.map((d) => d.count), batteryPct: null, rangeKm: null,
        };
      });
    const stationsParsed = Swu2goStationsSchema.safeParse(swu2goStationsRaw);
    const bikesParsed = Swu2goBikesSchema.safeParse(swu2goBikesRaw);
    const swu2goOk = stationsParsed.success && bikesParsed.success;
    const stCoords = new Map((stationsParsed.success ? (stationsParsed.data.data?.stations ?? []) : []).map((s) => [s.station_id, s]));
    const grouped = new Map<string, { count: number; maxBat: number | null; maxRange: number | null }>();
    for (const b of bikesParsed.success ? (bikesParsed.data.data?.bikes ?? []) : []) {
      if (!b.station_id || b.is_disabled || b.is_reserved) continue;
      const prev = grouped.get(b.station_id) ?? { count: 0, maxBat: null, maxRange: null };
      prev.count += 1;
      if (typeof b.current_fuel_percent === 'number') prev.maxBat = Math.max(prev.maxBat ?? 0, Math.round(b.current_fuel_percent * 100));
      if (typeof b.current_range_meters === 'number') prev.maxRange = Math.max(prev.maxRange ?? 0, Math.round(b.current_range_meters / 1000));
      grouped.set(b.station_id, prev);
    }
    for (const [sid, agg] of grouped) {
      const st = stCoords.get(sid);
      if (!st) continue;
      items.push({ id: `swu2go-${sid}`, name: `swu2go ${st.name}`, city: st.lon > 9.998 && st.lat < 48.397 ? 'neu-ulm' : 'ulm', kind: 'swu2go', lat: st.lat, lon: st.lon, latestCount: agg.count, latestDate: nowIso.slice(0, 10), last7Days: [], batteryPct: agg.maxBat, rangeKm: agg.maxRange });
    }
    const cCount = items.filter((i) => i.kind === 'counter').length;
    const sCount = items.length - cCount;
    const status: LayerResponse['status'] = swu2goOk && sCount > 0 ? 'live' : cCount > 0 ? 'cached' : 'error';
    return {
      layer: 'bikes', updatedAtIso: snap?.updatedAt ?? nowIso, status,
      meta: [
        feedMeta('eco-counter-both', 'Radzähler Ulm (Lupferbrücke) & Neu-Ulm (Kasernstr.)', cCount ? 'cached' : 'offline', cCount, 'MobiData BW / Eco-Counter', snap?.updatedAt ?? null),
        feedMeta('swu2go-live', 'swu2go Live E-Sharing (Akku & Reichweite)', swu2goOk && sCount ? 'live' : 'offline', sCount, 'MobiData BW GBFS v2', nowIso),
      ],
      bikes: items,
    };
  }, true, (r) => r.status !== 'error');
}
