import { NextResponse } from 'next/server';
import { withServerCache } from '@/lib/cache';
import {
  buildBusTrafficCorridors,
  computeCityStressScore,
  fetchLiveVehicles,
  fetchSwuPulse,
} from '@/lib/feeds/vehicles';
import { fetchParkingLayer } from '@/lib/feeds/mobility';
import { fetchRoadworksLayer, fetchWaterLayer, fetchWeatherLayer } from '@/lib/feeds/environment';
import type { CityPulseResponse, FeedMeta } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  const pulse = await withServerCache<CityPulseResponse>('city-pulse-v21', 45_000, async () => {
    // Lean parallel core fetch only (no slow extra lookups) for instant City-Pulse response
    const [vehicles, swu, parking, weather, roadworks, water] = await Promise.all([
      fetchLiveVehicles(),
      fetchSwuPulse(),
      fetchParkingLayer(),
      fetchWeatherLayer(),
      fetchRoadworksLayer(),
      fetchWaterLayer(),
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

    const trafficInfo = buildBusTrafficCorridors(vehicles);
    const rwList = roadworks.roadworks ?? [];
    const ninaCount = rwList.filter((r) => r.severity === 'nina').length;
    const autobahnCount = rwList.filter((r) => r.severity === 'autobahn').length;
    const roadworksCount = rwList.length - ninaCount;
    const maxFloodClass = (water.water ?? []).reduce((m, g) => Math.max(m, g.floodClass), 0);

    const stress = computeCityStressScore({
      parkingOccupancyPct: occupancyPct,
      busAvgDelaySec: trafficInfo.busAvgDelaySec || (swu.avgDelaySec ?? 0),
      roadworksCount,
      ninaCount,
      rainProbPct: weather.weather?.rainProbNext2h ?? null,
    });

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
        label: 'SWU Live-Abfahrten & Bus-Stauradar',
        status: swu.sampleCount > 0 ? 'live' : 'offline',
        count: swu.sampleCount,
        license: 'CC-0 (SWU)',
        updatedAtIso: new Date().toISOString(),
      },
      ...parking.meta,
      ...weather.meta,
      ...roadworks.meta,
      ...water.meta,
    ];

    return {
      updatedAtIso: new Date().toISOString(),
      stressScore: stress.score,
      stressLabel: stress.label,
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
      traffic: {
        state: trafficInfo.state,
        busAvgDelaySec: trafficInfo.busAvgDelaySec,
        roadworksCount,
        autobahnCount,
      },
      weather: {
        tempC: weather.weather?.tempC ?? null,
        windKmh: weather.weather?.windKmh ?? null,
        condition: weather.weather?.condition ?? 'klar',
        icon: weather.weather?.icon ?? 'partly-cloudy-day',
        aqiEu: weather.weather?.aqiEu ?? null,
        rainProbNext2h: weather.weather?.rainProbNext2h ?? null,
      },
      alerts: {
        ninaCount,
        maxFloodClass,
      },
      feeds,
    };
  });

  return NextResponse.json(pulse, {
    headers: { 'Cache-Control': 'public, s-maxage=45, stale-while-revalidate=60' },
  });
}
