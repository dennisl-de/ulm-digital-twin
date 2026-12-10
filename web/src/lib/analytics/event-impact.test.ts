import { describe, expect, it } from 'vitest';
import { applyEventImpact, getTrafficEvents } from './stress-index';
import type { RegionalEvent } from '@/lib/feeds/regional';
import type { StressIndexResult } from '@/lib/types';

const event: RegionalEvent = {
  id: 'test', title: 'Heimspiel', start_iso: '2027-01-03T18:00:00Z',
  end_iso: '2027-01-03T20:00:00Z', venue_id: 'arena', venue_name: 'Arena',
  city: 'neu-ulm', expected_impact: 'high', source_url: 'https://example.test/event',
};

describe('event traffic impact', () => {
  it('only considers high-impact events from two hours before to one hour after', () => {
    const events = [event, { ...event, id: 'small', expected_impact: 'medium' as const }];
    expect(getTrafficEvents(events, new Date('2027-01-03T15:59:59Z'))).toEqual([]);
    expect(getTrafficEvents(events, new Date('2027-01-03T16:00:00Z'))).toEqual([event]);
    expect(getTrafficEvents(events, new Date('2027-01-03T21:00:00Z'))).toEqual([event]);
    expect(getTrafficEvents(events, new Date('2027-01-03T21:00:01Z'))).toEqual([]);
  });

  it('keeps unavailable metrics unknown and caps the score adjustment', () => {
    const index: StressIndexResult = {
      score: 97, level: 'peak', label: 'Hochlast', summary: 'Hohe Last',
      confidence: 'high', components: [],
    };
    expect(applyEventImpact(index, [event, event, event]).score).toBe(100);
    expect(applyEventImpact({ ...index, confidence: 'unavailable' }, [event]).score).toBe(97);
  });
});
