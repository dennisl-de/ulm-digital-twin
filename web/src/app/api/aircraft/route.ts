import { NextResponse } from 'next/server';
import { fetchNearbyAircraft } from '@/lib/feeds/twin-sensors';

export const dynamic = 'force-dynamic';

export async function GET() {
  const aircraft = await fetchNearbyAircraft();
  return NextResponse.json(
    { aircraft, updatedAtIso: new Date().toISOString() },
    {
      status: 200,
      headers: { 'Cache-Control': 'public, s-maxage=10, stale-while-revalidate=15' },
    }
  );
}
