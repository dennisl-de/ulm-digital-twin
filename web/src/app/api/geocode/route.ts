import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { OriginPoint } from '@/lib/types';

export const dynamic = 'force-dynamic';

const QuerySchema = z.object({
  q: z.string().trim().min(2).max(100),
});

const NominatimItemSchema = z.object({
  place_id: z.number(),
  display_name: z.string(),
  lat: z.string(),
  lon: z.string(),
  name: z.string().optional(),
});

export async function GET(request: NextRequest) {
  const parsed = QuerySchema.safeParse({
    q: request.nextUrl.searchParams.get('q') ?? '',
  });
  if (!parsed.success) {
    return NextResponse.json({ results: [] }, { status: 200 });
  }

  const params = new URLSearchParams({
    format: 'jsonv2',
    limit: '5',
    countrycodes: 'de',
    viewbox: '9.70,48.56,10.30,48.22',
    bounded: '1',
    q: parsed.data.q,
  });

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?${params.toString()}`,
      {
        headers: {
          'User-Agent': 'ulm-digital-twin/0.1 (public open-data platform)',
          'Accept-Language': 'de',
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);

    const items = z.array(NominatimItemSchema).parse(await res.json());
    const results: OriginPoint[] = items.map((item) => {
      const parts = item.display_name.split(',').map((s) => s.trim());
      return {
        id: `nom-${item.place_id}`,
        label: item.name || parts[0] || item.display_name,
        subtitle: parts.slice(1, 3).join(', ') || 'Region Ulm / Neu-Ulm',
        lat: Number(item.lat),
        lon: Number(item.lon),
        kind: 'search',
      };
    });

    return NextResponse.json({ results }, { status: 200 });
  } catch {
    return NextResponse.json({ results: [] }, { status: 200 });
  }
}
