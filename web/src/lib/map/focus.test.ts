import { describe, expect, it } from 'vitest';
import { buildMapPoints, layersForFocus, pointLayers } from './focus';
import type { TwinSnapshot } from '@/lib/types';

describe('map focus', () => {
  it('switches from the overview to exclusive topic layers', () => {
    const active = (focus: Parameters<typeof layersForFocus>[0]) =>
      Object.entries(layersForFocus(focus)).filter(([, visible]) => visible).map(([layer]) => layer);
    expect(active('overview')).toEqual(['parking', 'baustellen', 'autobahn']);
    expect(active('water')).toEqual(['water']);
    expect(active('electric')).toEqual(['evChargers', 'sharing']);
    expect(active('bikes')).toEqual(['bikeCounters']);
    expect(active('events')).toEqual(['events']);
    expect(layersForFocus('water', true).terrain3d).toBe(true);
  });

  it('pins known venues and gauges and keeps entries without coordinates off the map', () => {
    const event = {
      id: 'one', title: 'Markt', startDate: '2026-12-11', venue: 'Münsterplatz Ulm',
      sourceUrl: 'https://veranstaltungen.ulm.de/', isMajorTrafficEvent: true, trafficHint: null,
    };
    const gauge = {
      id: '11526000', name: 'Ulm', water: 'Blau', measuredAtText: '11.12. 11:00',
      dischargeM3s: 3, waterLevelCm: null, stationUrl: 'https://www.hnd.bayern.de/',
    };
    const snapshot = {
      transit: { hubs: [] },
      cityEvents: [event, { ...event, id: 'two', venue: 'Unbekannter Ort' }],
      hndGauges: [gauge],
      floodGauges: [],
      bikeCounters: [{ id: 'ulm', lat: null, lon: null }],
    } as unknown as TwinSnapshot;
    const points = buildMapPoints(snapshot);
    expect(points.map((point) => pointLayers[point.kind])).toEqual(['events', 'water']);
    expect(points[0].events).toEqual([event]);
    expect(points[1].rows).toContainEqual({ label: 'Abfluss', value: '3 m³/s' });
  });
});
