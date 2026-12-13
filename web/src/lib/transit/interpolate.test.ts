import { describe, expect, it } from 'vitest';
import { computeBearing, decodePolyline, simplifyCoords } from '@/lib/transit/polyline';
import { getTripCorridorCoords, interpolateVehicles, prepareSegments } from '@/lib/transit/interpolate';
import type { VehicleSegment } from '@/lib/types';

describe('polyline decoder & bearing', () => {
  it('decodes standard precision-5 polylines into [lon, lat] pairs', () => {
    // Classic Google polyline example: (38.5, -120.2), (40.7, -120.95), (43.252, -126.453)
    const pts = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@', 5);
    expect(pts).toHaveLength(3);
    expect(pts[0][0]).toBeCloseTo(-120.2, 4);
    expect(pts[0][1]).toBeCloseTo(38.5, 4);
    expect(pts[2][0]).toBeCloseTo(-126.453, 3);
    expect(pts[2][1]).toBeCloseTo(43.252, 3);
  });

  it('simplifies long coordinate arrays while preserving start and end', () => {
    const line: [number, number][] = Array.from({ length: 120 }, (_, i) => [9.9 + i * 0.001, 48.4]);
    const simple = simplifyCoords(line, 20);
    expect(simple).toHaveLength(20);
    expect(simple[0]).toEqual(line[0]);
    expect(simple[simple.length - 1]).toEqual(line[line.length - 1]);
  });

  it('computes cardinal bearings accurately', () => {
    expect(computeBearing([9.99, 48.39], [9.99, 48.41])).toBeCloseTo(0, 1);
    expect(computeBearing([9.98, 48.4], [10.01, 48.4])).toBeCloseTo(90, 1);
  });
});

describe('60-FPS vehicle interpolation engine', () => {
  const seg1: VehicleSegment = {
    id: 'trip1:1000',
    tripId: 'trip1',
    mode: 'tram',
    line: '2',
    color: '#3fad56',
    fromName: 'Ulm Hbf',
    toName: 'Theater',
    depMs: 1_000_000,
    arrMs: 1_060_000,
    delaySec: 120,
    realTime: true,
    coords: [
      [9.982, 48.399],
      [9.987, 48.399],
      [9.992, 48.399],
    ],
  };

  it('interpolates midpoint position, bearing, progress and ETA at exact timestamp', () => {
    const prepared = prepareSegments([seg1]);
    const active = interpolateVehicles(prepared, 1_030_000);
    expect(active).toHaveLength(1);
    expect(active[0].lon).toBeCloseTo(9.987, 4);
    expect(active[0].lat).toBeCloseTo(48.399, 4);
    expect(active[0].progress).toBeCloseTo(0.5, 2);
    expect(active[0].etaSec).toBe(30);
    expect(active[0].bearing).toBeCloseTo(90, 1);
  });

  it('excludes vehicles outside their active time window', () => {
    const prepared = prepareSegments([seg1]);
    expect(interpolateVehicles(prepared, 999_000)).toHaveLength(0);
    expect(interpolateVehicles(prepared, 1_061_000)).toHaveLength(0);
  });

  it('extracts ordered corridor coordinates for a tripId', () => {
    const seg2: VehicleSegment = {
      ...seg1,
      id: 'trip1:2000',
      depMs: 1_060_000,
      arrMs: 1_120_000,
      coords: [
        [9.992, 48.399],
        [9.996, 48.401],
      ],
    };
    const corridor = getTripCorridorCoords([seg2, seg1], 'trip1');
    expect(corridor).toHaveLength(2);
    expect(corridor[0][0]).toEqual([9.982, 48.399]);
    expect(corridor[1][1]).toEqual([9.996, 48.401]);
  });
});
