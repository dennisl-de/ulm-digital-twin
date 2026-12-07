import { TwinDashboard } from '@/components/TwinDashboard';
import { getLiveTwinSnapshot } from '@/lib/twin-service';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const initialSnapshot = await getLiveTwinSnapshot();
  return <TwinDashboard initialSnapshot={initialSnapshot} />;
}
