import { afterEach, describe, expect, it, vi } from 'vitest';
import { evChargerSchema, mergeHndGauges, readDetailSnapshot, snapshotSources } from './regional-snapshots';
import type { FloodGauge } from '@/lib/types';

const snapshot = {
  source: 'mobidata-bw-ocpdb',
  updatedAt: '2026-12-11T09:00:00Z',
  totalLocations: 1,
  totalEvses: 1,
  availableEvses: 1,
  occupiedEvses: 0,
  locations: [{ id: 'charger', lat: 48.4, lon: 10, totalEvses: 1, availableCount: 1 }],
};
const base = 'https://raw.githubusercontent.com/dennisl-de/ulm-digital-twin';
const preview = {
  VERCEL_ENV: 'preview',
  VERCEL_GIT_COMMIT_REF: 'feat/open-data-feeds-v2',
  ULMMINING_DATA_BASE_URL: `${base}/main/data/`,
};

afterEach(() => vi.unstubAllGlobals());

describe('regional detail snapshots', () => {
  it('restores omitted zero counts and rejects inconsistent totals or coordinates', () => {
    const parsed = evChargerSchema.parse(snapshot);
    expect(parsed.locations[0]).toMatchObject({ unknownCount: 0, occupiedCount: 0, operator: null });
    expect(evChargerSchema.safeParse({ ...snapshot, totalEvses: 2 }).success).toBe(false);
    expect(evChargerSchema.safeParse({
      ...snapshot, locations: [{ ...snapshot.locations[0], lat: 49 }],
    }).success).toBe(false);
  });

  it('puts the preview branch first, the bundled snapshot second and main last', () => {
    expect(snapshotSources('ev-chargers.json', preview)).toEqual([
      { url: `${base}/feat/open-data-feeds-v2/data/ev-chargers.json` },
      { file: expect.stringMatching(/[/\\]data[/\\]ev-chargers\.json$/) },
      { url: `${base}/main/data/ev-chargers.json` },
    ]);
    expect(snapshotSources('ev-chargers.json', { ...preview, VERCEL_ENV: 'production' })[0])
      .toEqual({ url: `${base}/main/data/ev-chargers.json` });
  });

  it('loads a valid preview snapshot and skips invalid source payloads', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json(snapshot));
    vi.stubGlobal('fetch', fetch);
    await expect(readDetailSnapshot('ev-chargers.json', evChargerSchema, preview))
      .resolves.toMatchObject({ totalLocations: 1 });
    expect(fetch).toHaveBeenCalledTimes(1);

    fetch.mockResolvedValueOnce(Response.json({ source: 'incorrect' }))
      .mockResolvedValueOnce(Response.json(snapshot));
    await expect(readDetailSnapshot('fixture-absent.json', evChargerSchema, preview))
      .resolves.toMatchObject({ totalLocations: 1 });
    expect(fetch.mock.calls.slice(1).map(([url]) => url)).toEqual([
      `${base}/feat/open-data-feeds-v2/data/fixture-absent.json`,
      `${base}/main/data/fixture-absent.json`,
    ]);
    await expect(readDetailSnapshot('fixture-absent.json', evChargerSchema, {})).resolves.toBeNull();
  });
});

it('matches HND readings by station and water without changing the existing warning level', () => {
  const flood: FloodGauge = {
    id: 'lhp', name: 'Neu-Ulm', water: 'Donau', stateId: 'BY', lat: 48.4, lon: 10,
    lhpClass: 2, stateClassName: 'Meldestufe 2', timestamp: '2026-12-11', stationLink: null,
  };
  const unmatched = { ...flood, id: 'other', name: 'Wiblingen' };
  const reading = {
    id: 'hnd', name: 'Neu-Ulm', water: 'Donau', measuredAtText: '11.12. 11:00',
    waterLevelCm: 227, dischargeM3s: null, stationUrl: 'https://www.hnd.bayern.de/',
  };
  expect(mergeHndGauges([flood, unmatched], [
    { ...reading, name: 'Neu-Ulm Q', waterLevelCm: 999 }, reading,
  ])).toEqual([
    { ...flood, waterLevelCm: 227, dischargeM3s: null, measuredAtText: '11.12. 11:00' },
    unmatched,
  ]);
});
