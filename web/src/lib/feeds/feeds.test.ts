import { describe, expect, it } from 'vitest';
import { parseTransitousTrips } from '@/lib/feeds/vehicles';

describe('parseTransitousTrips', () => {
  it('filters unsupported modes, parses delays, normalizes route colors, and counts trips', () => {
    const nowMs = Date.parse('2026-12-13T13:15:00Z');
    const raw = [
      {
        mode: 'AIRPLANE',
        realTime: false,
        departure: '2026-12-13T13:10:00Z',
        arrival: '2026-12-13T14:00:00Z',
        from: { name: 'A', lat: 48.4, lon: 9.9 },
        to: { name: 'B', lat: 48.5, lon: 10.0 },
        trips: [{ tripId: 'air1', routeShortName: 'LH1' }],
      },
      {
        mode: 'TRAM',
        realTime: true,
        departure: '2026-12-13T13:14:00Z',
        scheduledDeparture: '2026-12-13T13:11:00Z',
        arrival: '2026-12-13T13:16:00Z',
        routeColor: '3fad56',
        from: { name: 'Ulm Hbf', lat: 48.399, lon: 9.982 },
        to: { name: 'Ehinger Tor', lat: 48.395, lon: 9.986 },
        trips: [{ tripId: 'tram-2', routeShortName: '2' }],
      },
      {
        mode: 'HIGHSPEED_RAIL',
        realTime: true,
        departure: '2026-12-13T13:10:00Z',
        scheduledDeparture: '2026-12-13T13:10:00Z',
        arrival: '2026-12-13T13:40:00Z',
        routeColor: null,
        from: { name: 'Ulm Hbf', lat: 48.399, lon: 9.982 },
        to: { name: 'Stuttgart Hbf', lat: 48.784, lon: 9.181 },
        trips: [{ tripId: 'ice-596', routeShortName: 'ICE 596' }],
      },
    ];

    const res = parseTransitousTrips(raw, nowMs);
    expect(res.segments).toHaveLength(2);
    expect(res.counts.tram).toBe(1);
    expect(res.counts.highspeed_rail).toBe(1);
    expect(res.realTimeRatio).toBe(100);

    const tram = res.segments.find((s) => s.mode === 'tram')!;
    expect(tram.color).toBe('#3fad56');
    expect(tram.delaySec).toBe(180);
    expect(tram.coords).toHaveLength(2);
  });
});
