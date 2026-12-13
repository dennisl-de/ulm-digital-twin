import { readDataJson } from '@/lib/cache';
import { ZahlenDashboard } from '@/components/ZahlenDashboard';
import type { AnalyticsPayload } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function ZahlenPage() {
  const analytics = await readDataJson<AnalyticsPayload>('analytics.json');
  return <ZahlenDashboard data={analytics} />;
}
