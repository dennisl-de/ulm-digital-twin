import { NextResponse } from 'next/server';
import { withServerCache } from '@/lib/cache';
import { fetchLiveVehicles, fetchSwuPulse } from '@/lib/feeds/vehicles';
import { fetchParkingLayer } from '@/lib/feeds/mobility';
import {
  fetchAirLayer,
  fetchIotLayer,
  fetchRoadworksLayer,
  fetchWaterLayer,
  fetchWeatherLayer,
} from '@/lib/feeds/environment';
import type { CityPulseResponse, FeedMeta } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  const pulse = await withServerCache<CityPulseResponse>('city-pulse-v2', 45_000, async () => {
    const [vehicles, swu, parking, weather, water, air, iot, roadworks] = await Promise.all([
      fetchLiveVehicles(),
      fetchSwuPulse(),
      fetchParkingLayer(),
      fetchWeatherLayer(),
      fetchWaterLayer(),
      fetchAirLayer(),
      fetchIotLayer(),
      fetchRoadworksLayer(),
    ]);

    const liveGarages = (parking.parking ?? []).filter((g) => g.isLive && g.vacant !== null);
    const vacant = liveGarages.reduce((acc, g) => acc + (g.vacant ?? 0), 0);
    const total = liveGarages.reduce((acc, g) => acc + g.total, 0);
    const occupancyPct = total > 0 ? Math.round(((total - vacant) / total) * 100) : 0;

    const activeVehicles =
      vehicles.counts.tram +
      vehicles.counts.bus +
      vehicles.counts.regional_rail +
      vehicles.counts.highspeed_rail +
      vehicles.counts.coach;

    const waterList = water.water ?? [];
    const donau = waterList.find((g) => g.water.toLowerCase().includes('donau') && g.levelCm !== null);
    const waterTemp = waterList.find((g) => g.waterTempC !== null)?.waterTempC ?? null;
    const maxFloodClass = waterList.reduce((m, g) => Math.max(m, g.floodClass), 0);

    const rwList = roadworks.roadworks ?? [];
    const ninaCount = rwList.filter((r) => r.severity === 'nina').length;

    const feeds: FeedMeta[] = [
      {
        id: 'transitous-live',
        label: 'Transitous Live-ÖPNV & Bahn (DELFI/MobiData BW)',
        status: vehicles.segments.length > 0 ? 'live' : 'offline',
        count: activeVehicles,
        license: 'Open Data / CC BY-SA 4.0',
        updatedAtIso: vehicles.updatedAtIso,
      },
      {
        id: 'swu-api',
        label: 'SWU Live-Abfahrten & Pünktlichkeit',
        status: swu.sampleCount > 0 ? 'live' : 'offline',
        count: swu.sampleCount,
        license: 'CC-0 (SWU)',
        updatedAtIso: new Date().toISOString(),
      },
      ...parking.meta,
      ...weather.meta,
      ...water.meta,
      ...air.meta,
      ...iot.meta,
      ...roadworks.meta,
    ];

    return {
      updatedAtIso: new Date().toISOString(),
      parking: {
        vacant,
        total,
        occupancyPct,
        liveGarages: liveGarages.length,
      },
      transit: {
        punctualPct: swu.punctualPct,
        avgDelaySec: swu.avgDelaySec,
        activeVehicles,
      },
      weather: {
        tempC: weather.weather?.tempC ?? null,
        windKmh: weather.weather?.windKmh ?? null,
        condition: weather.weather?.condition ?? 'klar',
        aqiEu: weather.weather?.aqiEu ?? air.air?.aqiEu ?? null,
      },
      water: {
        donauLevelCm: donau?.levelCm ?? null,
        maxFloodClass,
        waterTempC: waterTemp,
      },
      energy: {
        spotPriceCtKwh: iot.iot?.energy.spotPriceCtKwh ?? null,
        renewableSharePct: iot.iot?.energy.renewableSharePct ?? null,
      },
      alerts: {
        ninaCount,
        roadworksCount: rwList.length - ninaCount,
      },
      radiation: {
        meanUsv: air.air?.odlMeanUsv ?? null,
      },
      feeds,
    };
  });

  return NextResponse.json(pulse, {
    headers: { 'Cache-Control': 'public, s-maxage=45, stale-while-revalidate=60' },
  });
}
