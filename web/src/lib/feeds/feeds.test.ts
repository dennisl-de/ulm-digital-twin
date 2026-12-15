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

  it('derives urban traffic corridors from live bus delays and computes City Stress Score', async () => {
    const { buildBusTrafficCorridors, computeCityStressScore } = await import('@/lib/feeds/vehicles');
    const nowMs = Date.parse('2026-12-13T14:00:00Z');
    const parsed = parseTransitousTrips(
      [
        {
          mode: 'BUS',
          realTime: true,
          departure: '2026-12-13T14:04:00Z',
          scheduledDeparture: '2026-12-13T14:00:00Z',
          arrival: '2026-12-13T14:07:00Z',
          from: { name: 'Ehinger Tor', lat: 48.395, lon: 9.986 },
          to: { name: 'Ulm Hbf', lat: 48.399, lon: 9.982 },
          trips: [{ tripId: 'bus-5', routeShortName: '5' }],
        },
      ],
      nowMs
    );
    const traffic = buildBusTrafficCorridors(parsed);
    expect(traffic.state).toBe('stau');
    expect(traffic.busAvgDelaySec).toBe(240);
    expect(traffic.corridors[0].severity).toBe('jam');

    const stress = computeCityStressScore({
      parkingOccupancyPct: 80,
      busAvgDelaySec: 200,
      roadworksCount: 15,
      ninaCount: 0,
      rainProbPct: 70,
    });
    expect(stress.score).toBeGreaterThanOrEqual(70);
    expect(['Voll', 'Stau']).toContain(stress.label);
  });

  it('builds realistic multi-part 3D extrusion polygons for SWU eCitaro G buses, delays, and ICEs', async () => {
    const { buildVehicle3DFeatures } = await import('@/components/map-sprites');
    const onTimeBus = buildVehicle3DFeatures([
      {
        id: 'bus-1',
        tripId: 't1',
        mode: 'bus',
        line: '5',
        color: '#2563eb',
        fromName: 'A',
        toName: 'B',
        lon: 9.99,
        lat: 48.4,
        bearing: 45,
        progress: 0.5,
        etaSec: 30,
        delaySec: 0,
        realTime: true,
      },
    ]);
    // Articulated eCitaro G: front (7 parts) + bellows (1) + rear (6) = 14 parts
    expect(onTimeBus.length).toBeGreaterThanOrEqual(10);
    expect(onTimeBus.every((p) => p.geometry.coordinates[0].length === 5)).toBe(true);
    const heights = onTimeBus.map((p) => Number(p.properties?.height ?? 0));
    expect(Math.max(...heights)).toBeGreaterThan(3.2);
    expect(onTimeBus.some((p) => p.properties?.color === '#1d7ed6')).toBe(true);

    // Delayed bus adds a direct red outline rim (no giant circle)
    const lateBus = buildVehicle3DFeatures([
      {
        id: 'bus-2',
        tripId: 't2',
        mode: 'bus',
        line: '5',
        color: '#2563eb',
        fromName: 'A',
        toName: 'B',
        lon: 9.99,
        lat: 48.4,
        bearing: 45,
        progress: 0.5,
        etaSec: 30,
        delaySec: 420,
        realTime: true,
      },
    ]);
    expect(lateBus.length).toBe(onTimeBus.length + 1);
    expect(lateBus[0].properties?.color).toBe('#e11d48');
  });
});
