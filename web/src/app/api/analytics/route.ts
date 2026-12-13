import { NextResponse } from 'next/server';
import { readDataJson } from '@/lib/cache';
import type { AnalyticsPayload } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  const analytics = await readDataJson<AnalyticsPayload>('analytics.json');
  if (!analytics) {
    return NextResponse.json({ error: 'Analytics archive unavailable' }, { status: 503 });
  }
  return NextResponse.json(analytics, {
    headers: { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=300' },
  });
}
