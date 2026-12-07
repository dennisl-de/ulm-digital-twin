import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { findNearestSwuStopWithDepartures } from '@/lib/feeds/swu';

export const dynamic = 'force-dynamic';

const QuerySchema = z.object({
  lat: z.coerce.number().min(48.0).max(48.8),
  lon: z.coerce.number().min(9.5).max(10.5),
});

export async function GET(request: NextRequest) {
  const parsed = QuerySchema.safeParse({
    lat: request.nextUrl.searchParams.get('lat'),
    lon: request.nextUrl.searchParams.get('lon'),
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Koordinaten liegen außerhalb der Region Ulm / Neu-Ulm.' },
      { status: 400 }
    );
  }

  try {
    const nearest = await findNearestSwuStopWithDepartures(
      parsed.data.lat,
      parsed.data.lon
    );
    return NextResponse.json(
      { nearest },
      {
        status: 200,
        headers: { 'Cache-Control': 'public, s-maxage=20, stale-while-revalidate=30' },
      }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: 'SWU-Haltestelle konnte nicht geladen werden',
        detail: err instanceof Error ? err.message : 'Unbekannter Fehler',
      },
      { status: 500 }
    );
  }
}
