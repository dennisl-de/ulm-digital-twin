import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchNinaAlerts, parseNinaDashboard } from './nina';

const now = new Date('2026-12-10T12:00:00Z');
const warning = {
  sent: '2026-12-10T11:00:00+01:00',
  onset: null,
  expires: null,
  payload: {
    id: 'mow.DE-test',
    data: { headline: 'Amtliche Testmeldung', severity: 'Severe', msgType: 'Alert' },
  },
};

afterEach(() => vi.unstubAllGlobals());

describe('NINA regional dashboards', () => {
  it('accepts a successful empty dashboard', () => {
    expect(parseNinaDashboard([], 'Stadtkreis Ulm', now)).toEqual([]);
  });

  it('normalizes active alerts and excludes cancelled, future and expired alerts', () => {
    const cancelled = {
      ...warning,
      payload: { ...warning.payload, data: { ...warning.payload.data, msgType: 'Cancel' } },
    };
    expect(parseNinaDashboard([
      warning, cancelled,
      { ...warning, onset: '2026-12-10T13:00:00Z' },
      { ...warning, expires: '2026-12-10T11:59:59Z' },
    ], 'Stadtkreis Ulm', now)).toEqual([{
      id: 'mow.DE-test',
      severity: 'Severe',
      headline: 'Amtliche Testmeldung',
      area: 'Stadtkreis Ulm',
      sentAt: warning.sent,
      sourceUrl: 'https://warnung.bund.de/meldungen/mow.DE-test',
    }]);
  });

  it('queries both regions with a two-minute cache and combines duplicate warnings', async () => {
    const fetch = vi.fn(async () => Response.json([warning]));
    vi.stubGlobal('fetch', fetch);

    const result = await fetchNinaAlerts(now);
    expect(fetch).toHaveBeenCalledWith(
      'https://warnung.bund.de/api31/dashboard/084210000000.json',
      expect.objectContaining({ next: { revalidate: 120 } })
    );
    expect(fetch).toHaveBeenCalledWith(
      'https://warnung.bund.de/api31/dashboard/097750000000.json',
      expect.objectContaining({ next: { revalidate: 120 } })
    );
    expect(result.feed.status).toBe('live');
    expect(result.alerts.map(({ area }) => area)).toEqual(['Stadtkreis Ulm · Landkreis Neu-Ulm']);
  });

  it('keeps a valid regional warning when the other response is malformed', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json([{ payload: 'invalid' }]))
      .mockResolvedValueOnce(Response.json([warning])));
    const result = await fetchNinaAlerts(now);
    expect(result.feed.status).toBe('degraded');
    expect(result.alerts.map(({ area }) => area)).toEqual(['Landkreis Neu-Ulm']);
  });
});
