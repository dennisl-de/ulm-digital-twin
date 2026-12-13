import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fetchChargingLayer, fetchFuelLayer, fetchParkingLayer } from '@/lib/feeds/mobility';
import {
  fetchAirLayer,
  fetchAirspaceLayer,
  fetchBikesLayer,
  fetchIotLayer,
  fetchRoadworksLayer,
  fetchTrafficLayer,
  fetchWaterLayer,
  fetchWeatherLayer,
} from '@/lib/feeds/environment';

export const dynamic = 'force-dynamic';

const LayerParamSchema = z.enum([
  'traffic',
  'parking',
  'fuel',
  'charging',
  'bikes',
  'water',
  'air',
  'weather',
  'airspace',
  'roadworks',
  'iot',
]);

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const parsed = LayerParamSchema.safeParse(id);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Unknown layer' }, { status: 400 });
  }

  const loaders = {
    traffic: fetchTrafficLayer,
    parking: fetchParkingLayer,
    fuel: fetchFuelLayer,
    charging: fetchChargingLayer,
    bikes: fetchBikesLayer,
    water: fetchWaterLayer,
    air: fetchAirLayer,
    weather: fetchWeatherLayer,
    airspace: fetchAirspaceLayer,
    roadworks: fetchRoadworksLayer,
    iot: fetchIotLayer,
  } as const;

  const data = await loaders[parsed.data]();
  const maxAge = parsed.data === 'airspace' || parsed.data === 'traffic' ? 20 : 45;
  return NextResponse.json(data, {
    headers: { 'Cache-Control': `public, s-maxage=${maxAge}, stale-while-revalidate=60` },
  });
}
