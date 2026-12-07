import { z } from 'zod';
import { ULM_CENTER } from '@/lib/data/ulm-catalog';
import type { FeedHealth, WeatherSnapshot } from '@/lib/types';

const BRIGHTSKY_URL = `https://api.brightsky.dev/current_weather?lat=${ULM_CENTER.lat}&lon=${ULM_CENTER.lon}`;
const OPEN_METEO_URL = `https://api.open-meteo.com/v1/forecast?latitude=${ULM_CENTER.lat}&longitude=${ULM_CENTER.lon}&current=temperature_2m,apparent_temperature,precipitation,rain,snowfall,weather_code,wind_speed_10m,relative_humidity_2m,cloud_cover&timezone=Europe/Berlin`;

const BrightSkySchema = z.object({
  weather: z.object({
    timestamp: z.string(),
    temperature: z.number(),
    condition: z.string().nullable().optional(),
    icon: z.string().nullable().optional(),
    precipitation_60: z.number().nullable().optional(),
    precipitation_10: z.number().nullable().optional(),
    wind_speed_10: z.number().nullable().optional(),
    wind_speed_30: z.number().nullable().optional(),
    visibility: z.number().nullable().optional(),
    relative_humidity: z.number().nullable().optional(),
    cloud_cover: z.number().nullable().optional(),
  }),
  sources: z.array(z.object({ station_name: z.string().optional() })).optional(),
});

const OpenMeteoSchema = z.object({
  current: z.object({
    time: z.string(),
    temperature_2m: z.number(),
    apparent_temperature: z.number().nullable().optional(),
    precipitation: z.number().default(0),
    weather_code: z.number().default(0),
    wind_speed_10m: z.number().default(0),
    relative_humidity_2m: z.number().nullable().optional(),
    cloud_cover: z.number().nullable().optional(),
  }),
});

const CONDITION_LABELS_DE: Record<string, string> = {
  dry: 'Trocken',
  fog: 'Nebel',
  rain: 'Regen',
  sleet: 'Schneeregen',
  snow: 'Schnee',
  hail: 'Hagel',
  thunderstorm: 'Gewitter',
  cloudy: 'Bewölkt',
  clear: 'Klar',
};

function mapWmoCode(code: number): { condition: string; label: string; icon: string } {
  if (code === 0) return { condition: 'clear', label: 'Klar', icon: 'clear-day' };
  if (code <= 3) return { condition: 'cloudy', label: 'Bewölkt', icon: 'cloudy' };
  if (code === 45 || code === 48) return { condition: 'fog', label: 'Nebel', icon: 'fog' };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return { condition: 'rain', label: 'Regen', icon: 'rain' };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { condition: 'snow', label: 'Schnee', icon: 'snow' };
  }
  if (code >= 95) return { condition: 'thunderstorm', label: 'Gewitter', icon: 'thunderstorm' };
  return { condition: 'dry', label: 'Wechselhaft', icon: 'partly-cloudy-day' };
}

export interface WeatherFeedResult {
  weather: WeatherSnapshot | null;
  feed: FeedHealth;
}

export async function fetchWeatherFeed(now: Date = new Date()): Promise<WeatherFeedResult> {
  const start = Date.now();

  try {
    const res = await fetch(BRIGHTSKY_URL, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) throw new Error(`BrightSky HTTP ${res.status}`);

    const parsed = BrightSkySchema.parse(await res.json());
    const w = parsed.weather;
    const condition = (w.condition || 'dry').toLowerCase();
    const observedAtIso = new Date(w.timestamp).toISOString();
    const ageMinutes = Math.max(
      0,
      Math.round((now.getTime() - new Date(observedAtIso).getTime()) / 60000)
    );
    const stationName = parsed.sources?.[0]?.station_name || 'DWD Ulm';

    const weather: WeatherSnapshot = {
      temperatureC: Number(w.temperature.toFixed(1)),
      apparentTempC: null,
      condition,
      conditionLabelDe: CONDITION_LABELS_DE[condition] || condition,
      icon: w.icon || condition,
      precipitationMm: Number((w.precipitation_60 ?? w.precipitation_10 ?? 0).toFixed(1)),
      windSpeedKmh: Number((w.wind_speed_10 ?? w.wind_speed_30 ?? 0).toFixed(1)),
      visibilityM: w.visibility ?? null,
      humidityPct: w.relative_humidity ?? null,
      cloudCoverPct: w.cloud_cover ?? null,
      stationName,
      source: 'dwd-brightsky',
      observedAtIso,
      ageMinutes,
      isStale: ageMinutes > 90,
    };

    return {
      weather,
      feed: {
        id: 'weather',
        label: `Wetter DWD (${stationName})`,
        license: 'DWD Open Data / Bright Sky',
        status: weather.isStale ? 'degraded' : 'live',
        latencyMs: Date.now() - start,
        itemCount: 1,
        updatedAtIso: observedAtIso,
        note: `${weather.temperatureC} °C · ${weather.conditionLabelDe}`,
      },
    };
  } catch {
    // Fallback to Open-Meteo
  }

  try {
    const res = await fetch(OPEN_METEO_URL, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);

    const parsed = OpenMeteoSchema.parse(await res.json());
    const c = parsed.current;
    const mapped = mapWmoCode(c.weather_code);
    const observedAtIso = now.toISOString();

    const weather: WeatherSnapshot = {
      temperatureC: Number(c.temperature_2m.toFixed(1)),
      apparentTempC:
        typeof c.apparent_temperature === 'number'
          ? Number(c.apparent_temperature.toFixed(1))
          : null,
      condition: mapped.condition,
      conditionLabelDe: mapped.label,
      icon: mapped.icon,
      precipitationMm: Number(c.precipitation.toFixed(1)),
      windSpeedKmh: Number(c.wind_speed_10m.toFixed(1)),
      visibilityM: null,
      humidityPct: c.relative_humidity_2m ?? null,
      cloudCoverPct: c.cloud_cover ?? null,
      stationName: 'Open-Meteo Ulm',
      source: 'open-meteo',
      observedAtIso,
      ageMinutes: 0,
      isStale: false,
    };

    return {
      weather,
      feed: {
        id: 'weather',
        label: 'Wetter (Open-Meteo Fallback)',
        license: 'CC-BY 4.0',
        status: 'degraded',
        latencyMs: Date.now() - start,
        itemCount: 1,
        updatedAtIso: observedAtIso,
        note: 'DWD-Fallback aktiv',
      },
    };
  } catch (err) {
    return {
      weather: null,
      feed: {
        id: 'weather',
        label: 'Wetter (DWD / Open-Meteo)',
        license: 'DWD Open Data',
        status: 'offline',
        latencyMs: Date.now() - start,
        itemCount: 0,
        updatedAtIso: null,
        note: err instanceof Error ? err.message : 'Wetter nicht erreichbar',
      },
    };
  }
}
