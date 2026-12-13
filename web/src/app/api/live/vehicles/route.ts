import { NextResponse } from 'next/server';
import { fetchLiveVehicles } from '@/lib/feeds/vehicles';

export const dynamic = 'force-dynamic';

export async function GET() {
  const payload = await fetchLiveVehicles();
  return NextResponse.json(payload, {
    headers: { 'Cache-Control': 'public, s-maxage=20, stale-while-revalidate=30' },
  });
}
