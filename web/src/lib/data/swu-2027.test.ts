import { describe, expect, it } from 'vitest';
import { isFreeSaturday2027 } from './ulm-catalog';
import { readSwuParkAndRideSites } from '@/lib/feeds/swu';

describe('SWU network 2027', () => {
  it('recognizes all nine fare-free Saturdays', () => {
    for (const day of [
      '01-02', '01-09', '01-16', '01-23', '01-30',
      '02-06', '02-13', '02-20', '02-27',
    ]) {
      expect(isFreeSaturday2027(new Date(`2027-${day}T12:00:00Z`))).toBe(true);
    }
    expect(isFreeSaturday2027(new Date('2027-03-06T12:00:00Z'))).toBe(false);
  });

  it('uses the Berlin calendar day around midnight', () => {
    expect(isFreeSaturday2027(new Date('2027-01-01T22:59:59Z'))).toBe(false);
    expect(isFreeSaturday2027(new Date('2027-01-01T23:00:00Z'))).toBe(true);
    expect(isFreeSaturday2027(new Date('2027-01-02T23:00:00Z'))).toBe(false);
  });

  it('accepts verified metadata without fabricating missing capacities', () => {
    expect(readSwuParkAndRideSites('{}')).toEqual([]);
    const sites = readSwuParkAndRideSites(JSON.stringify({
      'science-park-ii': {
        lat: 48.42, lon: 9.95, capacity: 100,
        sourceUrl: 'https://example.test/park-and-ride',
      },
    }));
    expect(sites).toHaveLength(1);
    expect(sites[0]).toMatchObject({ name: 'P+R Science Park II', line: '2', capacity: 100, stopNumber: 1249 });
  });
});
