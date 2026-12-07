import { describe, expect, it } from 'vitest';
import {
  buildMobilityRecommendation,
  computeStressIndex,
  rankParkingForDestination,
} from '@/lib/analytics/stress-index';
import {
  classifyParkingStatus,
  parseParkenInUlmTimestamp,
} from '@/lib/feeds/parking';
import { classifyBusTrafficState } from '@/lib/feeds/swu';
import type {
  NearestStopResult,
  OriginPoint,
  ParkingFacility,
  TransitSummary,
  WeatherSnapshot,
} from '@/lib/types';

function makeGarage(overrides: Partial<ParkingFacility> = {}): ParkingFacility {
  const hasRealtime = overrides.hasRealtime ?? true;
  const total = overrides.total ?? 500;
  const vacant = hasRealtime ? (overrides.vacant ?? 300) : null;
  const occupied = hasRealtime && vacant !== null ? total - vacant : null;
  const occupancyPct =
    hasRealtime && occupied !== null ? Math.round((occupied / total) * 100) : null;

  return {
    id: overrides.id ?? 'ulm-1',
    externalId: overrides.externalId ?? '1',
    name: overrides.name ?? 'Am Rathaus',
    address: 'Neue Straße, 89073 Ulm',
    city: 'ulm',
    zone: 'zentrum',
    type: 'underground',
    lat: 48.39725,
    lon: 9.99093,
    hasRealtime,
    vacant,
    total,
    occupied,
    occupancyPct,
    status: hasRealtime
      ? classifyParkingStatus(vacant ?? 0, total)
      : 'static_only',
    lastUpdateIso: hasRealtime ? '2026-12-07T09:00:00.000Z' : null,
    ageMinutes: hasRealtime ? 1 : null,
    isStale: false,
    source: hasRealtime ? 'parken-in-ulm' : 'neu-ulm-static',
    deltaSpaces: null,
    nearestStopNumber: 1002,
    nearestStopName: 'Rathaus Ulm',
    ...overrides,
  };
}

function makeTransit(overrides: Partial<TransitSummary> = {}): TransitSummary {
  return {
    hubs: [],
    totalDepartures: 40,
    tramDepartures: 16,
    busDepartures: 24,
    avgDelaySec: 18,
    busAvgDelaySec: 22,
    maxDelaySec: 95,
    punctualPct: 92,
    delayedCount: 1,
    delayBuckets: { onTime: 37, minor: 2, moderate: 1, severe: 0 },
    ...overrides,
  };
}

function makeWeather(overrides: Partial<WeatherSnapshot> = {}): WeatherSnapshot {
  return {
    temperatureC: 14.5,
    apparentTempC: 14.0,
    condition: 'dry',
    conditionLabelDe: 'Trocken',
    icon: 'clear-day',
    precipitationMm: 0,
    windSpeedKmh: 8,
    visibilityM: 12000,
    humidityPct: 60,
    cloudCoverPct: 20,
    stationName: 'Ulm-Maehringen',
    source: 'dwd-brightsky',
    observedAtIso: '2026-12-07T09:00:00.000Z',
    ageMinutes: 5,
    isStale: false,
    ...overrides,
  };
}

describe('SWU Bus Delay Radar classification', () => {
  it('classifies frei, zaeh, and stau thresholds cleanly', () => {
    expect(classifyBusTrafficState(null)).toBe('frei');
    expect(classifyBusTrafficState(40)).toBe('frei');
    expect(classifyBusTrafficState(120)).toBe('zaeh');
    expect(classifyBusTrafficState(210)).toBe('stau');
  });
});

describe('parseParkenInUlmTimestamp', () => {
  it('parses Ulm UTC datetime strings without timezone suffix as UTC ISO', () => {
    const iso = parseParkenInUlmTimestamp(
      '2026-12-07 09:02:00',
      new Date('2026-12-07T09:03:00Z')
    );
    expect(iso).toBe('2026-12-07T09:02:00.000Z');
  });
});

describe('computeStressIndex', () => {
  it('ignores static Neu-Ulm sites in live parking occupancy', () => {
    const garages = [
      makeGarage({ id: 'ulm-1', vacant: 404, total: 558 }),
      makeGarage({ id: 'ulm-9', vacant: 678, total: 770 }),
      makeGarage({
        id: 'nu-glacis',
        city: 'neu-ulm',
        zone: 'neu-ulm',
        hasRealtime: false,
        total: 1100,
      }),
    ];

    const result = computeStressIndex(garages, makeTransit(), makeWeather());
    expect(result.confidence).toBe('high');
    expect(result.level).toBe('entspannt');
    expect(result.score).toBeLessThan(25);
  });

  it('reaches peak on Weihnachtsmarkt surge + delays + snow', () => {
    const garages = [
      makeGarage({ id: 'ulm-1', vacant: 0, total: 558 }),
      makeGarage({ id: 'ulm-2', vacant: 4, total: 511 }),
      makeGarage({ id: 'ulm-9', vacant: 12, total: 770 }),
    ];
    const peakTransit = makeTransit({
      avgDelaySec: 215,
      busAvgDelaySec: 260,
      punctualPct: 35,
      delayedCount: 22,
    });
    const peakWeather = makeWeather({
      temperatureC: -2.5,
      condition: 'snow',
      conditionLabelDe: 'Schnee',
      precipitationMm: 2.1,
      visibilityM: 450,
    });

    const result = computeStressIndex(garages, peakTransit, peakWeather);
    expect(result.level).toBe('peak');
    expect(result.score).toBeGreaterThanOrEqual(85);
  });

  it('re-normalizes weights cleanly on partial feed outage and handles total outage', () => {
    const emptyTransit = makeTransit({ totalDepartures: 0, hubs: [] });
    const partial = computeStressIndex(
      [makeGarage({ vacant: 100, total: 500 })],
      emptyTransit,
      null
    );
    expect(partial.confidence).toBe('low');
    expect(partial.score).toBe(80);

    const totalOutage = computeStressIndex([], emptyTransit, null);
    expect(totalOutage.confidence).toBe('unavailable');
    expect(totalOutage.score).toBe(0);
  });
});

describe('rankParkingForDestination & origin recommendation', () => {
  it('computes car vs transit estimates when origin & nearest stop are given', () => {
    const origin: OriginPoint = {
      id: 'preset-nu-wiley',
      label: 'Neu-Ulm Wiley / HNU',
      lat: 48.37954,
      lon: 10.00894,
      kind: 'preset',
    };
    const garages = [
      makeGarage({ id: 'ulm-1', name: 'Am Rathaus', vacant: 350, total: 558 }),
      makeGarage({
        id: 'nu-glacis',
        name: 'Glacis-Galerie',
        city: 'neu-ulm',
        zone: 'neu-ulm',
        lat: 48.3935,
        lon: 10.0043,
        hasRealtime: false,
        total: 1100,
      }),
    ];
    const nearestStop: NearestStopResult = {
      stopNumber: 1743,
      stopCode: 'HONU',
      name: 'Hochschule Neu-Ulm',
      lat: 48.37954,
      lon: 10.00894,
      distanceMeters: 45,
      walkMinutes: 1,
      avgDelaySec: 15,
      punctualPct: 95,
      updatedAtIso: '2026-12-07T09:00:00+01:00',
      departures: [
        {
          routeName: '5',
          category: 'bus',
          direction: 'Wissenschaftsstadt',
          platform: 'A',
          countdownSec: 240,
          deviationSec: 15,
          scheduledIso: '2026-12-07T09:04:00+01:00',
          actualIso: '2026-12-07T09:04:15+01:00',
          vehicleNumber: 174,
        },
      ],
    };

    const ranked = rankParkingForDestination(garages, 'muenster', origin);
    expect(ranked[0].driveMinutes).not.toBeNull();
    const rec = buildMobilityRecommendation(
      'muenster',
      computeStressIndex(garages, makeTransit(), makeWeather()),
      ranked,
      makeTransit(),
      makeWeather(),
      origin,
      nearestStop
    );
    expect(rec.estimatedCarMinutes).not.toBeNull();
    expect(rec.estimatedTransitMinutes).not.toBeNull();
  });
});
