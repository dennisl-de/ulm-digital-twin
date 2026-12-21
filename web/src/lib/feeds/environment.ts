import { z } from 'zod';
import { readDataJson, withServerCache } from '@/lib/cache';
import { buildBusTrafficCorridors, fetchLiveVehicles } from '@/lib/feeds/vehicles';
import type {
  AircraftItem,
  AirStationItem,
  BikeItem,
  IotItem,
  LayerResponse,
  RoadworkItem,
  WaterGaugeItem,
  WeatherHourPoint,
  WeatherLayerPayload,
} from '@/lib/types';

interface CivicFile {
  updated_at_iso?: string;
  radiation?: Array<{ id: string; name: string; lat: number; lon: number; value_usv_h: number; timestamp?: string | null }>;
  energy?: { spot_price_eur_mwh?: number | null; spot_price_ct_kwh?: number | null; renewable_share_pct?: number | null; solar_gw?: number | null; wind_gw?: number | null };
  sense_boxes?: Array<{ id: string; name: string; lat: number; lon: number; temp_c?: number | null; humidity_pct?: number | null; pm25?: number | null; pm10?: number | null; updated_at?: string | null }>;
  iot_nodes?: Array<{ id: string; label: string; category: string; lat: number; lon: number; value?: number | null; unit: string; secondary?: string | null; timestamp?: string | null }>;
}

async function fetchJson<T>(url: string, timeoutMs = 5500, headers?: Record<string, string>): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: 'no-store', headers, signal: AbortSignal.timeout(timeoutMs) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

const HND_COORDS: Record<string, [number, number]> = {
  'neu-ulm': [10.0022, 48.3991],
  wiblingen: [9.9854, 48.3614],
  unterkirchberg: [9.9973, 48.3321],
  blaubeuren: [9.7867, 48.4126],
};

export async function fetchWaterLayer(): Promise<LayerResponse> {
  return withServerCache('layer-water-v22', 90_000, async () => {
    const nowIso = new Date().toISOString();
    const [hnd, lhp, blauRaw] = await Promise.all([
      readDataJson<{
        updatedAt?: string;
        gauges?: Array<{ id: string; name: string; water: string; measuredAtText?: string; waterLevelCm?: number | null; dischargeM3s?: number | null }>;
      }>('gauges-hnd.json'),
      fetchJson<{
        features?: Array<{
          geometry?: { coordinates?: number[] };
          properties?: { name?: string; water?: string; lhpClass?: number; stateClassName?: string; timestamp?: string };
        }>;
      }>('https://api.hochwasserzentralen.de/public/v1/data/stations', 7000, { Accept: '*/*' }),
      fetchJson<{ result?: { records?: Array<Record<string, unknown>> } }>(
        'https://datenhub.ulm.de/ckan/api/3/action/datastore_search?resource_id=b2c32136-1bf8-4015-bf79-5a1f80e347a7&limit=1&sort=_id%20desc',
        5000
      ),
    ]);

    const hndByName = new Map(
      (hnd?.gauges ?? []).map((g) => [
        g.name.toLowerCase(),
        {
          level: typeof g.waterLevelCm === 'number' ? g.waterLevelCm : null,
          discharge: typeof g.dischargeM3s === 'number' ? g.dischargeM3s : null,
          text: g.measuredAtText ?? null,
        },
      ])
    );

    const gauges: WaterGaugeItem[] = [];
    const seen = new Set<string>();
    for (const f of lhp?.features ?? []) {
      const [lon, lat] = f.geometry?.coordinates ?? [];
      if (lat == null || lon == null || lat < 48.28 || lat > 48.5 || lon < 9.75 || lon > 10.22) continue;
      const name = f.properties?.name ?? 'Pegel';
      const key = name.toLowerCase();
      const m = hndByName.get(key);
      seen.add(key);
      gauges.push({
        id: `lhp-${key.replace(/[^a-z0-9]+/g, '-')}`,
        name,
        water: f.properties?.water ?? 'Gewässer',
        lat,
        lon,
        levelCm: m?.level ?? null,
        dischargeM3s: m?.discharge ?? null,
        floodClass: f.properties?.lhpClass ?? 0,
        stageLabel: f.properties?.stateClassName ?? 'Normal',
        waterTempC: null,
        updatedAt: f.properties?.timestamp ?? m?.text ?? null,
        isLive: true,
      });
    }

    for (const g of hnd?.gauges ?? []) {
      const key = g.name.toLowerCase();
      if (seen.has(key)) continue;
      const [lon, lat] = HND_COORDS[key] ?? [9.995, 48.392];
      gauges.push({
        id: `hnd-${g.id}`,
        name: g.name,
        water: g.water,
        lat,
        lon,
        levelCm: typeof g.waterLevelCm === 'number' ? g.waterLevelCm : null,
        dischargeM3s: typeof g.dischargeM3s === 'number' ? g.dischargeM3s : null,
        floodClass: 0,
        stageLabel: 'HND Bayern',
        waterTempC: null,
        updatedAt: g.measuredAtText ?? hnd?.updatedAt ?? null,
        isLive: true,
      });
    }

    const rec = blauRaw?.result?.records?.[0];
    const temp = Number(rec?.temperature ?? rec?.temp_c ?? rec?.value);
    if (Number.isFinite(temp) && temp > -2 && temp < 35) {
      gauges.push({
        id: 'ulm-blau-temp',
        name: 'Blau Fischerviertel',
        water: 'Blau (IoT)',
        lat: 48.3958,
        lon: 9.9888,
        levelCm: null,
        dischargeM3s: null,
        floodClass: 0,
        stageLabel: 'Wassertemperatur',
        waterTempC: Math.round(temp * 10) / 10,
        updatedAt: String(rec?.timestamp ?? nowIso),
        isLive: true,
      });
    }

    return {
      layer: 'water',
      updatedAtIso: nowIso,
      status: gauges.length ? 'live' : 'error',
      meta: [
        {
          id: 'lhp-hnd',
          label: 'LHP + HND Bayern Pegel (Donau & Iller)',
          status: gauges.length ? 'live' : 'offline',
          count: gauges.length,
          license: 'Open Data LHP / HND Bayern',
          updatedAtIso: nowIso,
        },
      ],
      water: gauges,
    };
  });
}

const SensorCommunitySchema = z.array(
  z.object({
    timestamp: z.string().optional(),
    location: z.object({ id: z.union([z.number(), z.string()]), latitude: z.coerce.number(), longitude: z.coerce.number() }),
    sensordatavalues: z.array(z.object({ value_type: z.string(), value: z.coerce.number() })).default([]),
  })
);

export async function fetchAirLayer(): Promise<LayerResponse> {
  return withServerCache('layer-air-v22', 90_000, async () => {
    const nowIso = new Date().toISOString();
    const [scRes, aqiRes, civic] = await Promise.all([
      fetchJson<unknown>('https://data.sensor.community/airrohr/v1/filter/area=48.4011,9.9876,8', 7000),
      fetchJson<{ current?: { european_aqi?: number } }>(
        'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=48.4011&longitude=9.9876&current=european_aqi,pm2_5,pm10',
        6000
      ),
      readDataJson<CivicFile>('civic-sensors.json'),
    ]);

    const byLoc = new Map<string, AirStationItem>();
    const parsedSc = SensorCommunitySchema.safeParse(scRes);
    if (parsedSc.success) {
      for (const row of parsedSc.data) {
        const key = `sc-${row.location.id}`;
        const cur = byLoc.get(key) ?? {
          id: key,
          name: `Luftsensor #${row.location.id}`,
          kind: 'pm' as const,
          lat: row.location.latitude,
          lon: row.location.longitude,
          pm25: null,
          pm10: null,
          radiationUsv: null,
          tempC: null,
          humidityPct: null,
          updatedAt: row.timestamp ?? null,
        };
        for (const v of row.sensordatavalues) {
          if (v.value_type === 'P2' && v.value >= 0 && v.value < 500) cur.pm25 = Math.round(v.value * 10) / 10;
          if (v.value_type === 'P1' && v.value >= 0 && v.value < 500) cur.pm10 = Math.round(v.value * 10) / 10;
          if (v.value_type === 'temperature' && v.value > -35 && v.value < 55) cur.tempC = Math.round(v.value * 10) / 10;
          if (v.value_type === 'humidity' && v.value >= 0 && v.value <= 100) cur.humidityPct = Math.round(v.value);
        }
        if (cur.pm25 !== null || cur.pm10 !== null) byLoc.set(key, cur);
      }
    }

    const stations: AirStationItem[] = [
      ...byLoc.values(),
      ...(civic?.radiation ?? []).map((r) => ({
        id: `odl-${r.id}`,
        name: `BfS ODL ${r.name}`,
        kind: 'radiation' as const,
        lat: r.lat,
        lon: r.lon,
        pm25: null,
        pm10: null,
        radiationUsv: r.value_usv_h,
        tempC: null,
        humidityPct: null,
        updatedAt: r.timestamp ?? civic?.updated_at_iso ?? null,
      })),
      ...(civic?.sense_boxes ?? []).map((sb) => ({
        id: `sb-${sb.id}`,
        name: sb.name,
        kind: 'sensebox' as const,
        lat: sb.lat,
        lon: sb.lon,
        pm25: sb.pm25 ?? null,
        pm10: sb.pm10 ?? null,
        radiationUsv: null,
        tempC: sb.temp_c ?? null,
        humidityPct: sb.humidity_pct ?? null,
        updatedAt: sb.updated_at ?? null,
      })),
    ];

    const pm25Vals = [...byLoc.values()].map((s) => s.pm25).filter((v): v is number => v !== null);
    const odlVals = (civic?.radiation ?? []).map((r) => r.value_usv_h);
    const aqiEu = typeof aqiRes?.current?.european_aqi === 'number' ? Math.round(aqiRes.current.european_aqi) : null;

    return {
      layer: 'air',
      updatedAtIso: nowIso,
      status: stations.length ? 'live' : 'cached',
      meta: [
        { id: 'sensor-community', label: 'Sensor.Community Feinstaub', status: byLoc.size ? 'live' : 'offline', count: byLoc.size, license: 'ODbL 1.0', updatedAtIso: nowIso },
        { id: 'bfs-odl', label: 'BfS ODL Gamma-Strahlung', status: odlVals.length ? 'live' : 'offline', count: odlVals.length, license: 'dl-de/by-2-0 (BfS)', updatedAtIso: civic?.updated_at_iso ?? null },
      ],
      air: {
        aqiEu,
        pm25Mean: pm25Vals.length ? Math.round((pm25Vals.reduce((a, b) => a + b, 0) / pm25Vals.length) * 10) / 10 : null,
        odlMeanUsv: odlVals.length ? Math.round((odlVals.reduce((a, b) => a + b, 0) / odlVals.length) * 1000) / 1000 : null,
        stations,
      },
    };
  });
}

export async function fetchWeatherLayer(): Promise<LayerResponse> {
  return withServerCache('layer-weather-v22', 60_000, async () => {
    const now = new Date();
    const nowIso = now.toISOString();
    const dateStart = nowIso.slice(0, 10);
    const tomorrowIso = new Date(now.getTime() + 36 * 3600_000).toISOString().slice(0, 10);

    const [bs, bsHourly, om, rv] = await Promise.all([
      fetchJson<{ weather?: Record<string, unknown> }>('https://api.brightsky.dev/current_weather?lat=48.4011&lon=9.9876', 4500),
      fetchJson<{ weather?: Array<Record<string, unknown>> }>(`https://api.brightsky.dev/weather?lat=48.4011&lon=9.9876&date=${dateStart}&last_date=${tomorrowIso}`, 4500),
      fetchJson<{ current?: { european_aqi?: number; uv_index?: number } }>('https://air-quality-api.open-meteo.com/v1/air-quality?latitude=48.4011&longitude=9.9876&current=european_aqi,uv_index', 4500),
      fetchJson<{ host?: string; radar?: { past?: Array<{ time: number; path: string }> } }>('https://api.rainviewer.com/public/weather-maps.json', 4500),
    ]);

    const w = bs?.weather ?? {};
    const radarFrames = (rv?.radar?.past ?? []).slice(-6).map((f) => ({ timeIso: new Date(f.time * 1000).toISOString(), path: f.path }));
    const latestFrame = radarFrames[radarFrames.length - 1] ?? null;

    const nowMs = now.getTime() - 30 * 60_000;
    const hourly: WeatherHourPoint[] = [];
    for (const h of bsHourly?.weather ?? []) {
      const ts = String(h.timestamp ?? '');
      const ms = Date.parse(ts);
      if (!Number.isFinite(ms) || ms < nowMs || typeof h.temperature !== 'number') continue;
      hourly.push({
        timeIso: ts,
        hourLabel: new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).slice(0, 2) + 'h',
        tempC: Math.round(h.temperature * 10) / 10,
        rainProbPct: typeof h.precipitation_probability === 'number' ? Math.round(h.precipitation_probability) : 0,
        rainMm: typeof h.precipitation === 'number' ? Math.round(h.precipitation * 10) / 10 : 0,
        windKmh: typeof h.wind_speed === 'number' ? Math.round(h.wind_speed) : 0,
        icon: String(h.icon ?? 'cloudy'),
      });
      if (hourly.length >= 12) break;
    }

    const weather: WeatherLayerPayload = {
      updatedAtIso: nowIso,
      tempC: typeof w.temperature === 'number' ? Math.round(w.temperature * 10) / 10 : (hourly[0]?.tempC ?? null),
      feelsLikeC: typeof w.dew_point === 'number' ? Math.round(w.dew_point * 10) / 10 : null,
      humidityPct: typeof w.relative_humidity === 'number' ? Math.round(w.relative_humidity) : null,
      windKmh: typeof w.wind_speed_10 === 'number' ? Math.round(w.wind_speed_10) : (hourly[0]?.windKmh ?? null),
      precipitationMm: typeof w.precipitation_60 === 'number' ? Math.round(w.precipitation_60 * 10) / 10 : null,
      condition: String(w.condition ?? w.icon ?? 'klar'),
      icon: String(w.icon ?? hourly[0]?.icon ?? 'partly-cloudy-day'),
      aqiEu: typeof om?.current?.european_aqi === 'number' ? Math.round(om.current.european_aqi) : null,
      uvIndex: typeof om?.current?.uv_index === 'number' ? Math.round(om.current.uv_index * 10) / 10 : null,
      rainProbNext2h: hourly.length ? Math.max(...hourly.slice(0, 3).map((h) => h.rainProbPct)) : null,
      radarHost: rv?.host ?? null,
      radarPath: latestFrame?.path ?? null,
      radarTimeIso: latestFrame?.timeIso ?? null,
      radarFrames,
      hourly,
    };

    return {
      layer: 'weather',
      updatedAtIso: nowIso,
      status: weather.tempC !== null || weather.radarPath !== null ? 'live' : 'error',
      meta: [
        { id: 'brightsky-dwd', label: 'Bright Sky / DWD Ulm-Mähringen (12h Prognose)', status: weather.tempC !== null ? 'live' : 'offline', count: hourly.length || 1, license: 'DWD Open Data (CC BY 4.0)', updatedAtIso: nowIso },
        { id: 'rainviewer', label: 'RainViewer Live-Regenradar', status: weather.radarPath ? 'live' : 'offline', count: radarFrames.length, license: 'RainViewer Public API', updatedAtIso: weather.radarTimeIso },
      ],
      weather,
    };
  });
}

export async function fetchAirspaceLayer(): Promise<LayerResponse> {
  return withServerCache('layer-airspace-v22', 15_000, async () => {
    const nowIso = new Date().toISOString();
    const js = await fetchJson<{ ac?: Array<Record<string, unknown>> }>('https://api.adsb.lol/v2/point/48.4011/9.9876/30', 6000);
    const aircraft: AircraftItem[] = [];
    for (const a of js?.ac ?? []) {
      if (typeof a.lat !== 'number' || typeof a.lon !== 'number') continue;
      const callsign = String(a.flight ?? a.r ?? a.hex ?? '').trim();
      const type = a.t ? String(a.t) : null;
      aircraft.push({
        hex: String(a.hex ?? ''),
        callsign: callsign || 'Unbekannt',
        lat: a.lat,
        lon: a.lon,
        altitudeFt: typeof a.alt_baro === 'number' ? Math.round(a.alt_baro) : null,
        speedKt: typeof a.gs === 'number' ? Math.round(a.gs) : null,
        heading: typeof a.track === 'number' ? Math.round(a.track) : 0,
        aircraftType: type,
        isRescue:
          /CHX|CHRISTOPH|DRF|ADAC|SAR|POL/i.test(callsign) ||
          a.category === 'A7' ||
          (type !== null && /EC35|EC45|H135|H145|BK17/i.test(type)),
      });
    }
    return {
      layer: 'airspace',
      updatedAtIso: nowIso,
      status: 'live',
      meta: [{ id: 'adsb-lol', label: 'adsb.lol Live-Luftraum (30 nm)', status: 'live', count: aircraft.length, license: 'ODbL (Community ADS-B)', updatedAtIso: nowIso }],
      airspace: aircraft,
    };
  });
}

export async function fetchRoadworksLayer(): Promise<LayerResponse> {
  return withServerCache('layer-roadworks-v22', 60_000, async () => {
    const nowIso = new Date().toISOString();
    const [geojson, ninaUlm, ninaNu, a8, a7] = await Promise.all([
      readDataJson<{ features?: Array<{ id?: string; geometry?: { type?: string; coordinates?: unknown }; properties?: Record<string, unknown> }> }>('baustellen.geojson'),
      fetchJson<Array<Record<string, unknown>>>('https://warnung.bund.de/api31/dashboard/084210000000.json', 5000),
      fetchJson<Array<Record<string, unknown>>>('https://warnung.bund.de/api31/dashboard/097750000000.json', 5000),
      fetchJson<{ warning?: Array<Record<string, unknown>> }>('https://verkehr.autobahn.de/o/autobahn/A8/services/warning', 5000),
      fetchJson<{ warning?: Array<Record<string, unknown>> }>('https://verkehr.autobahn.de/o/autobahn/A7/services/warning', 5000),
    ]);

    const items: RoadworkItem[] = [];
    for (const f of geojson?.features ?? []) {
      const p = f.properties ?? {};
      let coords: [number, number][] | undefined;
      let [lon, lat] = [9.9916, 48.3984];
      if (f.geometry?.type === 'LineString' && Array.isArray(f.geometry.coordinates)) {
        coords = (f.geometry.coordinates as [number, number][]).filter((c) => c.length >= 2);
        if (coords.length) [lon, lat] = coords[Math.floor(coords.length / 2)];
      } else if (f.geometry?.type === 'Point' && Array.isArray(f.geometry.coordinates)) {
        [lon, lat] = f.geometry.coordinates as [number, number];
      }
      const isClosure = Boolean(p.isFullClosure || p.severity === 'closure' || String(p.title ?? '').toLowerCase().includes('voll'));
      items.push({
        id: `rw-${f.id ?? items.length}`,
        title: String(p.title ?? p.road ?? 'Baustelle'),
        road: String(p.road ?? 'Stadtgebiet'),
        severity: isClosure ? 'closure' : 'restriction',
        lat,
        lon,
        startIso: p.start ? String(p.start) : null,
        endIso: p.end ? String(p.end) : null,
        description: String(p.description ?? p.subtitle ?? '').slice(0, 140),
        coords,
      });
    }

    for (const [road, raw] of [['A8', a8], ['A7', a7]] as const) {
      for (const w of raw?.warning ?? []) {
        const c = w.coordinate as { lat?: string; long?: string } | undefined;
        const [lat, lon] = [Number(c?.lat), Number(c?.long)];
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 48.18 || lat > 48.62 || lon < 9.65 || lon > 10.35) continue;
        items.push({
          id: `ab-${w.identifier ?? items.length}`,
          title: String(w.title ?? `${road} Warnung`),
          road,
          severity: 'autobahn',
          lat,
          lon,
          startIso: w.startTimestamp ? String(w.startTimestamp) : null,
          endIso: null,
          description: String(w.subtitle ?? '').slice(0, 140),
        });
      }
    }

    const ninaSeen = new Set<string>();
    for (const [city, arr, lat, lon] of [['Ulm', ninaUlm, 48.3984, 9.9916], ['Neu-Ulm', ninaNu, 48.3945, 10.002]] as const) {
      for (const item of Array.isArray(arr) ? arr : []) {
        const id = String(item.id ?? '');
        if (!id || ninaSeen.has(id)) continue;
        ninaSeen.add(id);
        items.push({
          id: `nina-${id}`,
          title: (item.i18nTitle as { de?: string } | undefined)?.de ?? String(item.title ?? `NINA Warnung ${city}`),
          road: `NINA ${city}`,
          severity: 'nina',
          lat,
          lon,
          startIso: item.sent ? String(item.sent) : null,
          endIso: null,
          description: String(item.severity ?? 'Amtliche Meldung'),
        });
      }
    }

    return {
      layer: 'roadworks',
      updatedAtIso: nowIso,
      status: 'live',
      meta: [
        { id: 'bemas-autobahn', label: 'BEMaS Baustellen + Autobahn A7/A8', status: 'live', count: items.filter((i) => i.severity !== 'nina').length, license: 'dl-de/by-2-0', updatedAtIso: nowIso },
        { id: 'bbk-nina', label: 'BBK NINA Warnungen (Ulm & Neu-Ulm)', status: 'live', count: items.filter((i) => i.severity === 'nina').length, license: 'BBK Open API', updatedAtIso: nowIso },
      ],
      roadworks: items,
    };
  });
}

export async function fetchIotLayer(): Promise<LayerResponse> {
  return withServerCache('layer-iot-v22', 90_000, async () => {
    const nowIso = new Date().toISOString();
    const [civic, bikes, events, paxRaw] = await Promise.all([
      readDataJson<CivicFile>('civic-sensors.json'),
      readDataJson<{ counters?: Array<{ id: string; name: string; city: string; lat: number | null; lon: number | null; status: string; todayCount?: number | null; yesterdayCount?: number | null }> }>('bike-counters.json'),
      readDataJson<{ events?: Array<{ id: string; title: string; startDate?: string; venue?: string; lat?: number | null; lon?: number | null }> }>('events.json'),
      fetchJson<{ result?: { records?: Array<Record<string, unknown>> } }>(
        'https://datenhub.ulm.de/ckan/api/3/action/datastore_search?resource_id=2956b097-a4d2-4d30-a5c7-0756b5d8f03d&limit=1&sort=_id%20desc',
        5000
      ),
    ]);

    const nodes: IotItem[] = (civic?.iot_nodes ?? []).map((n) => ({
      id: n.id,
      label: n.label,
      category: n.category === 'road' || n.category === 'air' || n.category === 'climate' ? n.category : 'climate',
      lat: n.lat,
      lon: n.lon,
      value: n.value ?? null,
      unit: n.unit,
      secondary: n.secondary ?? null,
      timestamp: n.timestamp ?? null,
    }));

    const rec = paxRaw?.result?.records?.[0];
    const pax = Number(rec?.wifi ?? rec?.pax ?? rec?.count);
    if (Number.isFinite(pax) && pax >= 0) {
      nodes.push({
        id: 'weinhof-pax',
        label: 'Weinhof Passanten-Zähler',
        category: 'crowd',
        lat: 48.3974,
        lon: 9.9901,
        value: Math.round(pax),
        unit: 'Signale',
        secondary: 'LoRaPark Paxcounter',
        timestamp: String(rec?.timestamp ?? nowIso),
      });
    }

    for (const c of bikes?.counters ?? []) {
      if (c.status !== 'ok' || typeof c.lat !== 'number' || typeof c.lon !== 'number') continue;
      nodes.push({
        id: `bike-${c.id}`,
        label: `Radzähler ${c.name}`,
        category: 'bike',
        lat: c.lat,
        lon: c.lon,
        value: c.todayCount ?? c.yesterdayCount ?? null,
        unit: 'Räder/Tag',
        secondary: c.city === 'neu-ulm' ? 'Neu-Ulm' : 'Ulm',
        timestamp: nowIso,
      });
    }

    for (const ev of (events?.events ?? []).slice(0, 15)) {
      if (typeof ev.lat !== 'number' || typeof ev.lon !== 'number') continue;
      nodes.push({
        id: `ev-${ev.id}`,
        label: ev.title.slice(0, 48),
        category: 'event',
        lat: ev.lat,
        lon: ev.lon,
        value: null,
        unit: '',
        secondary: ev.venue ?? ev.startDate?.slice(0, 10) ?? null,
        timestamp: ev.startDate ?? null,
      });
    }

    const energy = {
      spotPriceCtKwh: civic?.energy?.spot_price_ct_kwh ?? null,
      spotPriceEurMwh: civic?.energy?.spot_price_eur_mwh ?? null,
      renewableSharePct: civic?.energy?.renewable_share_pct ?? null,
      solarGw: civic?.energy?.solar_gw ?? null,
      windGw: civic?.energy?.wind_gw ?? null,
    };

    return {
      layer: 'iot',
      updatedAtIso: civic?.updated_at_iso ?? nowIso,
      status: nodes.length ? 'live' : 'cached',
      meta: [
        { id: 'datenhub-iot', label: 'Datenhub Ulm IoT (KLUGA & LoRaPark)', status: nodes.length ? 'live' : 'offline', count: nodes.length, license: 'CC-0 / Open Data Ulm', updatedAtIso: civic?.updated_at_iso ?? nowIso },
        { id: 'energy-charts', label: 'Energy-Charts Strompreis & Ökostrom', status: energy.spotPriceCtKwh !== null ? 'live' : 'offline', count: energy.spotPriceCtKwh !== null ? 1 : 0, license: 'Fraunhofer ISE (CC BY 4.0)', updatedAtIso: civic?.updated_at_iso ?? null },
      ],
      iot: { energy, nodes },
    };
  });
}

export async function fetchTrafficLayer(): Promise<LayerResponse> {
  return withServerCache('layer-traffic-v22', 20_000, async () => {
    const nowIso = new Date().toISOString();
    const [vehicles, rw] = await Promise.all([fetchLiveVehicles(), fetchRoadworksLayer()]);
    const busTraffic = buildBusTrafficCorridors(vehicles);
    const closureCorridors = (rw.roadworks ?? [])
      .filter((r) => r.severity === 'closure' && r.coords && r.coords.length >= 2)
      .map((r) => ({
        id: `closure-${r.id}`,
        label: `${r.road}: ${r.title}`,
        severity: 'jam' as const,
        delaySec: 600,
        source: 'closure' as const,
        lat: r.lat,
        lon: r.lon,
        coords: r.coords!,
      }));

    const corridors = [...busTraffic.corridors, ...closureCorridors];
    return {
      layer: 'traffic',
      updatedAtIso: nowIso,
      status: corridors.length ? 'live' : 'cached',
      meta: [{ id: 'traffic-bus-radar', label: 'Live-Stauradar (Bus-Korridore + Sperrungen)', status: busTraffic.corridors.length ? 'live' : 'offline', count: corridors.length, license: 'Open Data DELFI / BEMaS', updatedAtIso: nowIso }],
      traffic: { state: busTraffic.state, busAvgDelaySec: busTraffic.busAvgDelaySec, corridors },
    };
  });
}

export async function fetchBikesLayer(): Promise<LayerResponse> {
  return withServerCache('layer-bikes-v22', 90_000, async () => {
    const nowIso = new Date().toISOString();
    const [snap, swu2goStations, swu2goBikes] = await Promise.all([
      readDataJson<{
        updatedAt?: string;
        counters?: Array<{ id: string; name: string; city: 'ulm' | 'neu-ulm'; lat: number | null; lon: number | null; status: string; todayCount?: number | null; yesterdayCount?: number | null; last7Days?: Array<{ date: string; count: number }> }>;
      }>('bike-counters.json'),
      fetchJson<{ data?: { stations?: Array<{ station_id: string; name: string; lat: number; lon: number }> } }>('https://api.mobidata-bw.de/sharing/gbfs/v2/swu2go/station_information', 4500),
      fetchJson<{ data?: { bikes?: Array<{ station_id?: string; current_fuel_percent?: number; current_range_meters?: number; is_disabled?: boolean; is_reserved?: boolean }> } }>('https://api.mobidata-bw.de/sharing/gbfs/v2/swu2go/free_bike_status', 4500),
    ]);

    const items: BikeItem[] = [];
    for (const c of snap?.counters ?? []) {
      if (c.status !== 'ok' || typeof c.lat !== 'number' || typeof c.lon !== 'number') continue;
      const days = c.last7Days ?? [];
      const latest = days[days.length - 1] ?? null;
      items.push({
        id: `bike-${c.id}`,
        name: c.name,
        city: c.city,
        kind: 'counter',
        lat: c.lat,
        lon: c.lon,
        latestCount: c.todayCount ?? c.yesterdayCount ?? latest?.count ?? null,
        latestDate: latest?.date ?? null,
        last7Days: days.map((d) => d.count),
        batteryPct: null,
        rangeKm: null,
      });
    }

    const stCoords = new Map((swu2goStations?.data?.stations ?? []).map((s) => [s.station_id, s]));
    const grouped = new Map<string, { count: number; maxBat: number | null; maxRange: number | null }>();
    for (const b of swu2goBikes?.data?.bikes ?? []) {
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
      items.push({
        id: `swu2go-${sid}`,
        name: `swu2go ${st.name}`,
        city: st.lon > 9.998 && st.lat < 48.397 ? 'neu-ulm' : 'ulm',
        kind: 'swu2go',
        lat: st.lat,
        lon: st.lon,
        latestCount: agg.count,
        latestDate: nowIso.slice(0, 10),
        last7Days: [],
        batteryPct: agg.maxBat,
        rangeKm: agg.maxRange,
      });
    }

    return {
      layer: 'bikes',
      updatedAtIso: snap?.updatedAt ?? nowIso,
      status: items.length ? 'live' : 'cached',
      meta: [
        { id: 'eco-counter-both', label: 'Radzähler Ulm (Lupferbrücke) & Neu-Ulm (Kasernstr.)', status: items.some((i) => i.kind === 'counter') ? 'live' : 'offline', count: items.filter((i) => i.kind === 'counter').length, license: 'MobiData BW / Eco-Counter', updatedAtIso: snap?.updatedAt ?? null },
        { id: 'swu2go-live', label: 'swu2go Live E-Sharing (Akku & Reichweite)', status: items.some((i) => i.kind === 'swu2go') ? 'live' : 'offline', count: items.filter((i) => i.kind === 'swu2go').length, license: 'MobiData BW GBFS v2', updatedAtIso: nowIso },
      ],
      bikes: items,
    };
  });
}
