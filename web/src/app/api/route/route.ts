import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { fetchStreetRoute } from '@/lib/routing/route-service';

export const dynamic = 'force-dynamic';

const RouteQuerySchema = z.object({
  fromLat: z.coerce.number().min(47.8).max(49.0),
  fromLon: z.coerce.number().min(9.0).max(11.0),
  toLat: z.coerce.number().min(47.8).max(49.0),
  toLon: z.coerce.number().min(9.0).max(11.0),
  viaLat: z.preprocess(
    (v) => (v === null || v === '' ? undefined : v),
    z.coerce.number().min(47.8).max(49.0).optional()
  ),
  viaLon: z.preprocess(
    (v) => (v === null || v === '' ? undefined : v),
    z.coerce.number().min(9.0).max(11.0).optional()
  ),
  profile: z.enum(['driving', 'cycling', 'walking']).default('driving'),
});

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const parsed = RouteQuerySchema.safeParse({
    fromLat: sp.get('fromLat'),
    fromLon: sp.get('fromLon'),
    toLat: sp.get('toLat'),
    toLon: sp.get('toLon'),
    viaLat: sp.get('viaLat'),
    viaLon: sp.get('viaLon'),
    profile: sp.get('profile') ?? 'driving',
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Ungültige Start-/Zielkoordinaten für das Routing.' },
      { status: 400 }
    );
  }

  try {
    const route = await fetchStreetRoute(parsed.data);
    return NextResponse.json(route, {
      status: 200,
      headers: {
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: 'Straßenroute konnte nicht berechnet werden',
        detail: err instanceof Error ? err.message : 'Unbekannter Fehler',
      },
      { status: 502 }
    );
  }
}
