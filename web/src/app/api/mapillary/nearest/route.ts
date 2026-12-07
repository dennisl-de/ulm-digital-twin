import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { haversineMeters } from '@/lib/data/ulm-catalog';

export const dynamic = 'force-dynamic';

const QuerySchema = z.object({
  lat: z.coerce.number().min(47.8).max(49.0),
  lon: z.coerce.number().min(9.0).max(11.0),
});

interface MapillaryImageRaw {
  id?: string;
  captured_at?: number;
  compass_angle?: number;
  is_pano?: boolean;
  geometry?: {
    type?: string;
    coordinates?: [number, number];
  };
}

async function queryBbox(
  token: string,
  lat: number,
  lon: number,
  deltaDeg: number
): Promise<MapillaryImageRaw[]> {
  const minLon = (lon - deltaDeg * 1.45).toFixed(5);
  const minLat = (lat - deltaDeg).toFixed(5);
  const maxLon = (lon + deltaDeg * 1.45).toFixed(5);
  const maxLat = (lat + deltaDeg).toFixed(5);

  const url = `https://graph.mapillary.com/images?fields=id,captured_at,compass_angle,geometry,is_pano&bbox=${minLon},${minLat},${maxLon},${maxLat}&limit=30`;
  const res = await fetch(url, {
    headers: {
      Authorization: `OAuth ${token}`,
      Accept: 'application/json',
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) return [];
  const json = (await res.json()) as { data?: MapillaryImageRaw[] };
  return Array.isArray(json.data) ? json.data : [];
}

export async function GET(request: NextRequest) {
  const token = (process.env.NEXT_PUBLIC_MAPILLARY_TOKEN ?? '').trim();
  if (!token) {
    return NextResponse.json(
      { error: 'Mapillary Token nicht konfiguriert' },
      { status: 503 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const parsed = QuerySchema.safeParse({
    lat: sp.get('lat'),
    lon: sp.get('lon'),
  });
  if (!parsed.success) {
    return NextResponse.json({ error: 'Ungültige Koordinaten' }, { status: 400 });
  }

  const { lat, lon } = parsed.data;
  try {
    let items = await queryBbox(token, lat, lon, 0.001);
    if (items.length === 0) {
      items = await queryBbox(token, lat, lon, 0.0028);
    }

    let best: {
      id: string;
      lat: number;
      lon: number;
      compassAngle: number;
      capturedAt: number | null;
      isPano: boolean;
      distanceMeters: number;
      score: number;
    } | null = null;

    for (const item of items) {
      const coords = item.geometry?.coordinates;
      if (!item.id || !Array.isArray(coords) || coords.length < 2) continue;
      const [imgLon, imgLat] = coords;
      const dist = haversineMeters(lat, lon, imgLat, imgLon);
      // Slight preference for 360 panoramas when nearly equidistant
      const score = dist - (item.is_pano ? 18 : 0);
      if (!best || score < best.score) {
        best = {
          id: String(item.id),
          lat: imgLat,
          lon: imgLon,
          compassAngle:
            typeof item.compass_angle === 'number' ? item.compass_angle : 0,
          capturedAt:
            typeof item.captured_at === 'number' ? item.captured_at : null,
          isPano: Boolean(item.is_pano),
          distanceMeters: dist,
          score,
        };
      }
    }

    if (!best) {
      return NextResponse.json({ image: null }, { status: 200 });
    }

    return NextResponse.json(
      {
        image: {
          id: best.id,
          lat: best.lat,
          lon: best.lon,
          compassAngle: best.compassAngle,
          capturedAt: best.capturedAt,
          isPano: best.isPano,
          distanceMeters: best.distanceMeters,
        },
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: 'Mapillary-Abfrage fehlgeschlagen',
        detail: err instanceof Error ? err.message : 'Unbekannter Fehler',
      },
      { status: 502 }
    );
  }
}
