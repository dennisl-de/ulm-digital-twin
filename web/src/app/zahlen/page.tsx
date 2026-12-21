import { readDataJson } from '@/lib/cache';
import { ZahlenDashboard } from '@/components/ZahlenDashboard';
import type { AnalyticsPayload } from '@/lib/types';

export const dynamic = 'force-dynamic';

const VALID_TABS = new Set(['overview', 'parking', 'transit', 'fuel', 'env'] as const);
type TabId = 'overview' | 'parking' | 'transit' | 'fuel' | 'env';

export default async function ZahlenPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [analytics, params] = await Promise.all([
    readDataJson<AnalyticsPayload>('analytics.json'),
    searchParams,
  ]);
  const initialTab: TabId =
    params.tab && VALID_TABS.has(params.tab as TabId) ? (params.tab as TabId) : 'overview';
  return <ZahlenDashboard data={analytics} initialTab={initialTab} />;
}
