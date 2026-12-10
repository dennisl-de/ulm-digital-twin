import Link from 'next/link';
import { MiningLensPanel } from '@/components/LensPanels';
import { getLiveTwinSnapshot } from '@/lib/twin-service';

export const dynamic = 'force-dynamic';

export default async function ZahlenPage() {
  const snapshot = await getLiveTwinSnapshot();

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 text-[#142024]">
      <Link href="/" className="text-sm font-semibold text-[#0f6258] hover:underline">
        Zur 3D-Stadt
      </Link>
      <h1 className="mt-4 mb-5 text-2xl font-bold">Ulm in Zahlen</h1>
      <MiningLensPanel snapshot={snapshot} theme="daylight" />
    </main>
  );
}
