import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fetchFullTripDetail } from '@/lib/feeds/vehicles';

export const dynamic = 'force-dynamic';

const QuerySchema = z.object({
  tripId: z
    .string()
    .min(3)
    .max(180)
    .regex(/^[A-Za-z0-9_.:|@+/-]+$/),
});

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const parsed = QuerySchema.safeParse({ tripId: searchParams.get('tripId') ?? '' });
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid tripId' }, { status: 400 });
  }
  const detail = await fetchFullTripDetail(parsed.data.tripId);
  if (!detail) {
    return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
  }
  return NextResponse.json(detail, {
    headers: { 'Cache-Control': 'public, s-maxage=45, stale-while-revalidate=60' },
  });
}
