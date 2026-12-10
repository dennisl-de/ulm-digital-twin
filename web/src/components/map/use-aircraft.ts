import { useEffect, useState } from 'react';
import type { AircraftTrack } from '@/lib/types';

export function useAircraft(enabled: boolean) {
  const [aircraft, setAircraft] = useState<AircraftTrack[]>([]);
  // Optional ADS-B live aircraft polling (only when toggled ON)
  useEffect(() => {
    if (!enabled) {
      setAircraft([]);
      return;
    }
    let active = true;
    const load = async () => {
      try {
        const res = await fetch('/api/aircraft', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { aircraft?: AircraftTrack[] };
        if (active) setAircraft(data.aircraft ?? []);
      } catch {
        // ignore
      }
    };
    void load();
    const timer = setInterval(load, 15_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [enabled]);

  return aircraft;
}
