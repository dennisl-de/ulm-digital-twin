import { describe, expect, it } from 'vitest';
import {
  buildBusTrafficCorridors,
  classifyDelay,
  cleanLineLabel,
  computeCityStressScore,
  extractActiveStops,
  parseTransitousTrips,
  shortStopName,
} from '@/lib/feeds/vehicles';
import type { VehicleSegment } from '@/lib/types';

describe('parseTransitousTrips', () => {
  it('filters unsupported modes, parses delays, normalizes route colors, cleans labels, and counts trips', () => {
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
      {
        mode: 'REGIONAL_RAIL',
        realTime: true,
        departure: '2026-12-13T13:12:00Z',
        arrival: '2026-12-13T13:20:00Z',
        from: { name: 'Ulm Hbf', lat: 48.399, lon: 9.982 },
        to: { name: 'Neu-Ulm', lat: 48.395, lon: 10.002 },
        trips: [{ tripId: 'rs3-1', routeShortName: 'RS3 (26607)' }],
      },
    ];

    const res = parseTransitousTrips(raw, nowMs);
    expect(res.segments).toHaveLength(3);
    expect(res.counts.tram).toBe(1);
    expect(res.counts.highspeed_rail).toBe(1);
    expect(res.counts.regional_rail).toBe(1);
    expect(res.realTimeRatio).toBe(100);

    const tram = res.segments.find((s) => s.mode === 'tram')!;
    expect(tram.color).toBe('#3fad56');
    expect(tram.delaySec).toBe(180);
    expect(tram.coords).toHaveLength(2);
    expect(res.segments.find((s) => s.mode === 'regional_rail')!.line).toBe('RS3');
  });

  it('derives urban traffic corridors from live bus delays and computes City Stress Score with drivers', () => {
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
    expect(stress.drivers.map((d) => [d.id, d.label, d.maxPoints])).toEqual([
      ['parking', 'Parken', 40],
      ['traffic', 'Bus-Verkehr', 38],
      ['roadworks', 'Baustellen', 10],
      ['alerts', 'Warnungen', 12],
    ]);
    expect(stress.drivers.reduce((sum, d) => sum + d.maxPoints, 0)).toBe(100);
    expect(stress.drivers.reduce((sum, d) => sum + d.points, 0)).toBe(stress.score);
    expect(stress.drivers[0].points).toBe(32);
    expect(stress.drivers[3].points).toBe(4);

    const maxStress = computeCityStressScore({
      parkingOccupancyPct: 100,
      busAvgDelaySec: 400,
      roadworksCount: 100,
      ninaCount: 2,
      rainProbPct: 90,
    });
    expect(maxStress.score).toBe(100);
    expect(maxStress.label).toBe('Stau');
    expect(maxStress.drivers.reduce((sum, d) => sum + d.points, 0)).toBe(100);
  });

  it('builds oriented 3D extrusion polygons for moving buses and ICEs', async () => {
    const { buildVehicle3DFeatures } = await import('@/components/map-sprites');
    const polys = buildVehicle3DFeatures([
      {
        id: 'bus-1', tripId: 't1', mode: 'bus', line: '5', color: '#2563eb',
        fromName: 'A', toName: 'B', lon: 9.99, lat: 48.4, bearing: 45,
        progress: 0.5, etaSec: 30, delaySec: 0, realTime: true,
      },
    ]);
    expect(polys).toHaveLength(2);
    expect(polys[0].geometry.coordinates[0]).toHaveLength(5);
    expect(polys[1].properties?.height).toBeGreaterThan(polys[0].properties?.height as number);
  });
});

describe('transit label, delay, and stop helpers', () => {
  it('cleans parenthetical trip numbers and strips Ulm/Neu-Ulm prefixes', () => {
    expect(cleanLineLabel('RS3 (26607)')).toBe('RS3');
    expect(cleanLineLabel(' RE9 (57018) ')).toBe('RE9');
    expect(cleanLineLabel('RS71 (57456)')).toBe('RS71');
    expect(cleanLineLabel('ICE 596')).toBe('ICE 596');

    expect(shortStopName('Ulm, Hbf')).toBe('Hbf');
    expect(shortStopName('Ulm Theater')).toBe('Theater');
    expect(shortStopName('Neu-Ulm, Rathaus')).toBe('Rathaus');
    expect(shortStopName('Neu-Ulm ZUP')).toBe('ZUP');
    expect(shortStopName('Ulm-Wiblingen')).toBe('Ulm-Wiblingen');
    expect(shortStopName('Ulm')).toBe('Ulm');
  });

  it('classifies delays consistently at 90s and 300s thresholds', () => {
    expect(classifyDelay(0)).toMatchObject({ level: 'on_time', label: 'Pünktlich', color: '#059669' });
    expect(classifyDelay(90)).toMatchObject({ level: 'on_time', label: 'Pünktlich', color: '#059669' });
    expect(classifyDelay(180)).toMatchObject({ level: 'minor', label: '+3 min', color: '#d97706' });
    expect(classifyDelay(300)).toMatchObject({ level: 'minor', label: '+5 min', color: '#d97706' });
    expect(classifyDelay(301)).toMatchObject({ level: 'major', label: '+5 min', color: '#e11d48' });
    expect(classifyDelay(420)).toMatchObject({ level: 'major', label: '+7 min', color: '#e11d48' });
  });

  it('extracts deduplicated stops with exact coords, capped sorted lines, and soonest upcoming ETA', () => {
    const nowMs = 1_000_000;
    const mkSeg = (overrides: Partial<VehicleSegment>): VehicleSegment => ({
      id: 's', tripId: 't1', mode: 'bus', line: '5', color: '#2563eb',
      fromName: 'Ulm Hbf', toName: 'Ulm Theater', depMs: nowMs - 30_000, arrMs: nowMs + 120_000,
      delaySec: 0, realTime: true, coords: [[9.982, 48.399], [9.986, 48.401]],
      ...overrides,
    });

    const segments: VehicleSegment[] = [
      mkSeg({ id: '1', tripId: 't1', line: 'RS3 (26607)', color: '#dc2626', arrMs: nowMs + 90_000 }),
      mkSeg({ id: '2', tripId: 't1', fromName: 'Ulm Theater', toName: 'Böfingen', depMs: nowMs + 90_000, arrMs: nowMs + 300_000, coords: [[9.986, 48.401], [10.02, 48.42]] }),
      mkSeg({ id: '3', tripId: 'past', line: '99', fromName: 'Ulm hbf', toName: 'Ulm Theater', arrMs: nowMs - 10_000 }),
      ...['1', '2', '4', '6', '7', '10', '11', '12', '13'].map((line, i) =>
        mkSeg({ id: `l-${i}`, tripId: `tl-${i}`, line, arrMs: nowMs + 200_000 + i * 1000 })
      ),
    ];

    const stops = extractActiveStops(segments, nowMs);
    expect(stops).toHaveLength(3);

    const theater = stops.find((s) => s.shortName === 'Theater')!;
    expect(theater.lat).toBe(48.401);
    expect(theater.lon).toBe(9.986);
    expect(theater.lines).toHaveLength(8);
    expect(theater.lines[0]).toBe('1');
    expect(theater.nextEtaSec).toBe(90);
    expect(theater.nextLine).toBe('RS3');
    expect(theater.nextColor).toBe('#dc2626');
    expect(theater.nextDest).toBe('Böfingen');

    const hbf = stops.find((s) => s.name === 'Ulm Hbf')!;
    expect(hbf.nextEtaSec).toBeNull();
    expect(hbf.lat).toBe(48.399);
    expect(hbf.lon).toBe(9.982);
  });
});

describe('timezone, cache poisoning guard, and weather payload safety', () => {
  it('parseBerlinTimestampMs handles CET winter, CEST summer, DST transition, explicit ISO Z, and invalid inputs', async () => {
    const { parseBerlinTimestampMs } = await import('@/lib/feeds/mobility');
    expect(new Date(parseBerlinTimestampMs('2026-01-15 10:30:00')).toISOString()).toBe('2026-01-15T09:30:00.000Z');
    expect(new Date(parseBerlinTimestampMs('2026-07-15 10:30:00')).toISOString()).toBe('2026-07-15T08:30:00.000Z');
    expect(new Date(parseBerlinTimestampMs('2026-03-29 01:30:00')).toISOString()).toBe('2026-03-29T00:30:00.000Z');
    expect(new Date(parseBerlinTimestampMs('2026-03-29 03:30:00')).toISOString()).toBe('2026-03-29T01:30:00.000Z');
    expect(new Date(parseBerlinTimestampMs('2026-12-22T09:15:00Z')).toISOString()).toBe('2026-12-22T09:15:00.000Z');
    expect(new Date(parseBerlinTimestampMs('2026-07-15T10:30:00+02:00')).toISOString()).toBe('2026-07-15T08:30:00.000Z');
    expect(Number.isNaN(parseBerlinTimestampMs(''))).toBe(true);
    expect(Number.isNaN(parseBerlinTimestampMs('2026-02-31 12:00:00'))).toBe(true);
    expect(Number.isNaN(parseBerlinTimestampMs('not-a-timestamp'))).toBe(true);
  });

  it('withServerCache skips caching when shouldCache returns false and caches healthy results', async () => {
    const { withServerCache } = await import('@/lib/cache');
    const key = `test-should-cache-${Date.now()}-${Math.random()}`;
    let calls = 0;
    const loader = async () => {
      calls += 1;
      return calls === 1 ? { status: 'error' as const, value: 'bad' } : { status: 'live' as const, value: 'ok' };
    };
    const r1 = await withServerCache(key, 60_000, loader, true, (v) => v.status !== 'error');
    const r2 = await withServerCache(key, 60_000, loader, true, (v) => v.status !== 'error');
    const r3 = await withServerCache(key, 60_000, loader, true, (v) => v.status !== 'error');
    expect(r1).toEqual({ status: 'error', value: 'bad' });
    expect(r2).toEqual({ status: 'live', value: 'ok' });
    expect(r3).toEqual({ status: 'live', value: 'ok' });
    expect(calls).toBe(2);
  });

  it('buildWeatherPayload never maps dew_point to feelsLikeC and allowlists radarHost', async () => {
    const { buildWeatherPayload } = await import('@/lib/feeds/environment');
    const now = new Date('2026-12-22T09:00:00Z');
    const untrusted = buildWeatherPayload({
      now,
      currentRaw: {
        weather: { temperature: 4.2, dew_point: 1.5, relative_humidity: 82, wind_speed_10: 14, condition: 'cloudy', icon: 'cloudy' },
      },
      hourlyRaw: { weather: [] },
      openMeteoCurrent: { european_aqi: 28, uv_index: 0.4 },
      rainViewerRaw: {
        host: 'https://evil.example.com',
        radar: { past: [{ time: 1766393400, path: '/v2/radar/1234' }] },
      },
    });
    expect(untrusted.tempC).toBe(4.2);
    expect(untrusted.feelsLikeC).toBeNull();
    expect(untrusted.radarHost).toBeNull();
    expect(untrusted.radarPath).toBeNull();
    expect(untrusted.aqiEu).toBe(28);
    expect(untrusted.uvIndex).toBe(0.4);

    const trusted = buildWeatherPayload({
      now,
      currentRaw: { weather: { temperature: 4.2, dew_point: 1.5 } },
      hourlyRaw: { weather: [] },
      openMeteoCurrent: null,
      rainViewerRaw: {
        host: 'https://tilecache.rainviewer.com/',
        radar: { past: [{ time: 1766393400, path: '/v2/radar/1234' }] },
      },
    });
    expect(trusted.feelsLikeC).toBeNull();
    expect(trusted.radarHost).toBe('https://tilecache.rainviewer.com');
    expect(trusted.radarPath).toBe('/v2/radar/1234');
  });
});
