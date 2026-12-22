import { NextResponse } from 'next/server';
import { withServerCache } from '@/lib/cache';
import { buildBusTrafficCorridors, computeCityStressScore, fetchLiveVehicles, fetchSwuPulse } from '@/lib/feeds/vehicles';
import { fetchFuelLayer, fetchParkingLayer } from '@/lib/feeds/mobility';
import { fetchRoadworksLayer, fetchWaterLayer, fetchWeatherLayer } from '@/lib/feeds/environment';
import type { CityPulseResponse, FeedMeta } from '@/lib/types';

export const dynamic = 'force-dynamic';

function buildBriefing(input: {
  vacant: number;
  total: number;
  trafficState: 'frei' | 'zaeh' | 'stau';
  punctualPct: number | null;
  tempC: number | null;
  rainProbNext2h: number | null;
  cheapestE10: number | null;
  bestHour: number | null;
  fuelAction: 'now' | 'soon' | 'wait' | null;
}): string {
  const parts: string[] = [];
  if (input.total > 0) parts.push(`${input.vacant.toLocaleString('de-DE')} freie Parkplätze`);
  const tLabel = input.trafficState === 'stau' ? 'Stau' : input.trafficState === 'zaeh' ? 'zäh' : 'frei';
  parts.push(input.punctualPct !== null ? `Verkehr ${tLabel} (ÖPNV ${input.punctualPct} % pünktlich)` : `Verkehr ${tLabel}`);
  if (input.tempC !== null) {
    const rain = input.rainProbNext2h !== null && input.rainProbNext2h >= 30 ? ` (${input.rainProbNext2h} % Regen)` : '';
    parts.push(`${input.tempC.toFixed(1).replace('.', ',')} °C${rain}`);
  }
  if (input.cheapestE10 !== null) {
    const raw = input.cheapestE10.toFixed(3).replace('.', ',');
    const supMap: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
    const price = `${raw.slice(0, 4)}${supMap[raw[4]] ?? raw[4]}`;
    const hh = input.bestHour !== null ? `${String(input.bestHour).padStart(2, '0')}:00` : null;
    const timing =
      input.fuelAction === 'now'
        ? ' (jetzt günstig)'
        : input.fuelAction === 'wait' && hh
          ? ` (Tief ca. ${hh} Uhr)`
          : input.fuelAction === 'soon' && hh
            ? ` (bald ca. ${hh} Uhr)`
            : '';
    parts.push(`E10 ab ${price} €${timing}`);
  }
  if (parts.length === 0) return 'Aktuelle Stadtdaten werden geladen.';
  if (parts.length === 1) return `${parts[0]}.`;
  return `${parts.slice(0, -1).join(', ')} und ${parts[parts.length - 1]}.`;
}

const hasCriticalLive = (p: CityPulseResponse): boolean =>
  p.parking.liveGarages > 0 ||
  p.transit.activeVehicles > 0 ||
  p.transit.punctualPct !== null ||
  p.weather.tempC !== null;

export async function GET() {
  const pulse = await withServerCache<CityPulseResponse>('city-pulse-v22', 45_000, async () => {
    const [vehicles, swu, parking, fuelLayer, weather, roadworks, water] = await Promise.all([
      fetchLiveVehicles(),
      fetchSwuPulse(),
      fetchParkingLayer(),
      fetchFuelLayer(),
      fetchWeatherLayer(),
      fetchRoadworksLayer(),
      fetchWaterLayer(),
    ]);

    const liveGarages = (parking.parking ?? []).filter((g) => g.isLive && g.vacant !== null);
    const vacant = liveGarages.reduce((acc, g) => acc + (g.vacant ?? 0), 0);
    const total = liveGarages.reduce((acc, g) => acc + g.total, 0);
    const occupancyPct = total > 0 ? Math.round(((total - vacant) / total) * 100) : 0;

    const activeVehicles =
      vehicles.counts.tram + vehicles.counts.bus + vehicles.counts.regional_rail +
      vehicles.counts.highspeed_rail + vehicles.counts.coach;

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

    const e10Advice = fuelLayer.fuel?.advice?.e10 ?? null;
    const fuelSummary = fuelLayer.fuel
      ? {
          cheapestE10: fuelLayer.fuel.cheapestE10,
          medianE10: fuelLayer.fuel.medianE10,
          bestHour: e10Advice?.bestHour ?? null,
          savingsCt: e10Advice?.potentialSavingsCt ?? 0,
          action: e10Advice?.action ?? null,
        }
      : null;

    const nowIso = new Date().toISOString();
    const feeds: FeedMeta[] = [
      {
        id: 'transitous-live', label: 'Transitous Live-ÖPNV & Bahn (DELFI/MobiData BW)',
        status: vehicles.segments.length > 0 ? 'live' : 'offline',
        count: activeVehicles, license: 'Open Data / CC BY-SA 4.0', updatedAtIso: vehicles.updatedAtIso,
      },
      {
        id: 'swu-api', label: 'SWU Live-Abfahrten & Bus-Stauradar',
        status: swu.sampleCount > 0 ? 'live' : 'offline',
        count: swu.sampleCount, license: 'CC-0 (SWU)', updatedAtIso: nowIso,
      },
      ...parking.meta,
      ...fuelLayer.meta,
      ...weather.meta,
      ...roadworks.meta,
      ...water.meta,
    ];

    return {
      updatedAtIso: nowIso,
      briefing: buildBriefing({
        vacant, total, trafficState: trafficInfo.state, punctualPct: swu.punctualPct,
        tempC: weather.weather?.tempC ?? null, rainProbNext2h: weather.weather?.rainProbNext2h ?? null,
        cheapestE10: fuelSummary?.cheapestE10 ?? null, bestHour: fuelSummary?.bestHour ?? null,
        fuelAction: fuelSummary?.action ?? null,
      }),
      stressScore: stress.score,
      stressLabel: stress.label,
      stressDrivers: stress.drivers,
      parking: { vacant, total, occupancyPct, liveGarages: liveGarages.length },
      transit: { punctualPct: swu.punctualPct, avgDelaySec: swu.avgDelaySec, activeVehicles },
      traffic: { state: trafficInfo.state, busAvgDelaySec: trafficInfo.busAvgDelaySec, roadworksCount, autobahnCount },
      weather: {
        tempC: weather.weather?.tempC ?? null, windKmh: weather.weather?.windKmh ?? null,
        condition: weather.weather?.condition ?? 'klar', icon: weather.weather?.icon ?? 'partly-cloudy-day',
        aqiEu: weather.weather?.aqiEu ?? null, rainProbNext2h: weather.weather?.rainProbNext2h ?? null,
      },
      fuel: fuelSummary,
      alerts: { ninaCount, maxFloodClass },
      feeds,
    };
  }, true, hasCriticalLive);

  return NextResponse.json(pulse, {
    headers: {
      'Cache-Control': hasCriticalLive(pulse) ? 'public, s-maxage=45, stale-while-revalidate=60' : 'no-store',
    },
  });
}
