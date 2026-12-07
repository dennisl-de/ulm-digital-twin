import { NextRequest, NextResponse } from 'next/server';
import { getLiveTwinSnapshot } from '@/lib/twin-service';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const forceRefresh = request.nextUrl.searchParams.get('refresh') === '1';
  try {
    const snapshot = await getLiveTwinSnapshot({ forceRefresh });
    return NextResponse.json(snapshot, {
      status: 200,
      headers: {
        'Cache-Control': 'public, s-maxage=45, stale-while-revalidate=60',
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: 'Live-Daten konnten nicht geladen werden',
        detail: err instanceof Error ? err.message : 'Unbekannter Fehler',
      },
      { status: 500 }
    );
  }
}
