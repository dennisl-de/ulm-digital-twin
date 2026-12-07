import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  fetchStreetRoute,
  findRoadworksNearRoute,
} from '@/lib/routing/route-service';
import type { RoadworkFeature } from '@/lib/types';

afterEach(() => {
  vi.restoreAllMocks();
});

const SAMPLE_ROADWORKS: RoadworkFeature[] = [
  {
    id: 'rw-b10',
    source: 'mobidata-bw-bemas',
    road: 'B10',
    title: 'B10 Ulm Blaubeurer Tor',
    description: 'Fahrbahnverengung Baustelle',
    severity: 'restriction',
    startDate: '2026-11-01',
    endDate: '2027-03-01',
    lat: 48.3992,
    lon: 9.9742,
    geometry: {
      type: 'LineString',
      coordinates: [
        [9.972, 48.399],
        [9.9742, 48.3992],
        [9.9765, 48.3995],
      ],
    },
  },
  {
    id: 'rw-far',
    source: 'mobidata-bw-bemas',
    road: 'L1236',
    title: 'Laichingen - Blaustein',
    description: 'Vollsperrung Ortsdurchfahrt',
    severity: 'closure',
    startDate: '2026-10-01',
    endDate: '2027-01-31',
    lat: 48.46,
    lon: 9.82,
    geometry: {
      type: 'Point',
      coordinates: [9.82, 48.46],
    },
  },
];

describe('findRoadworksNearRoute', () => {
  it('detects roadworks intersecting a route polyline within threshold', () => {
    const route: [number, number][] = [
      [9.965, 48.398],
      [9.9741, 48.3991],
      [9.991, 48.3984],
    ];
    const hits = findRoadworksNearRoute(route, SAMPLE_ROADWORKS, 150);
    expect(hits).toHaveLength(1);
    expect(hits[0].id).toBe('rw-b10');
  });

  it('returns empty array when route stays away from roadworks', () => {
    const route: [number, number][] = [
      [10.004, 48.393],
      [10.008, 48.395],
      [10.015, 48.398],
    ];
    const hits = findRoadworksNearRoute(route, SAMPLE_ROADWORKS, 140);
    expect(hits).toHaveLength(0);
  });
});

describe('fetchStreetRoute', () => {
  it('uses OpenRouteService when ORS key is provided and valid', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          features: [
            {
              properties: { summary: { distance: 2340.4, duration: 312.6 } },
              geometry: {
                coordinates: [
                  [10.004, 48.393],
                  [9.998, 48.396],
                  [9.992, 48.3984],
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await fetchStreetRoute({
      fromLat: 48.393,
      fromLon: 10.004,
      toLat: 48.3984,
      toLon: 9.992,
      profile: 'driving',
      orsApiKey: 'test-ors-key-123456',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res.provider).toBe('openrouteservice');
    expect(res.distanceMeters).toBe(2340);
    expect(res.durationSeconds).toBe(313);
    expect(res.coordinates).toHaveLength(3);
  });

  it('falls back cleanly to OSRM when ORS key is absent or fails', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('Unauthorized', { status: 403 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            routes: [
              {
                distance: 1850,
                duration: 245,
                geometry: {
                  coordinates: [
                    [10.004, 48.393],
                    [9.992, 48.3984],
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    const res = await fetchStreetRoute({
      fromLat: 48.393,
      fromLon: 10.004,
      toLat: 48.3984,
      toLon: 9.992,
      profile: 'cycling',
      orsApiKey: 'bad-key-123456',
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res.provider).toBe('osrm-fallback');
    expect(res.distanceMeters).toBe(1850);
    expect(res.durationSeconds).toBe(245);
  });
});
