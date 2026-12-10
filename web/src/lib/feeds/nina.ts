import { z } from 'zod';
import type { FeedHealth, NinaAlert } from '@/lib/types';

const NINA_BASE = 'https://warnung.bund.de';
const REGIONS = [
  { code: '084210000000', name: 'Stadtkreis Ulm' },
  { code: '097750000000', name: 'Landkreis Neu-Ulm' },
] as const;

const timestamp = z.string().datetime({ offset: true });
const severity = z.enum(['Extreme', 'Severe', 'Moderate', 'Minor', 'Unknown']);
const dashboardEntry = z.object({
  sent: timestamp,
  onset: timestamp.nullish(),
  effective: timestamp.nullish(),
  expires: timestamp.nullish(),
  payload: z.object({
    id: z.string().trim().min(1),
    data: z.object({
      headline: z.string().trim().min(1),
      severity,
      msgType: z.enum(['Alert', 'Update', 'Cancel', 'Ack', 'Error']),
    }),
  }),
});

const severityRank: Record<NinaAlert['severity'], number> = {
  Extreme: 0,
  Severe: 1,
  Moderate: 2,
  Minor: 3,
  Unknown: 4,
};

export function parseNinaDashboard(input: unknown, area: string, now: Date): NinaAlert[] {
  return z.array(dashboardEntry).parse(input).flatMap(({ payload, sent, onset, effective, expires }) => {
    const { headline, severity: level, msgType } = payload.data;
    const time = now.getTime();
    if (msgType !== 'Alert' && msgType !== 'Update') return [];
    if (Date.parse(effective ?? sent) > time || (onset && Date.parse(onset) > time)) return [];
    if (expires && Date.parse(expires) <= time) return [];

    return [{
      id: payload.id,
      headline,
      severity: level,
      area,
      sentAt: sent,
      sourceUrl: `${NINA_BASE}/meldungen/${encodeURIComponent(payload.id)}`,
    }];
  });
}

export async function fetchNinaAlerts(now: Date): Promise<{ alerts: NinaAlert[]; feed: FeedHealth }> {
  const started = Date.now();
  const results = await Promise.allSettled(REGIONS.map(async ({ code, name }) => {
    const response = await fetch(`${NINA_BASE}/api31/dashboard/${code}.json`, {
      headers: { Accept: 'application/json' },
      next: { revalidate: 120 },
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error(`NINA dashboard HTTP ${response.status}`);
    return parseNinaDashboard(await response.json(), name, now);
  }));

  const unique = new Map<string, NinaAlert>();
  let reachable = 0;
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    reachable++;
    for (const alert of result.value) {
      const previous = unique.get(alert.id);
      if (!previous) unique.set(alert.id, alert);
      else if (!previous.area.split(' · ').includes(alert.area)) {
        unique.set(alert.id, { ...previous, area: `${previous.area} · ${alert.area}` });
      }
    }
  }

  const alerts = [...unique.values()].sort((a, b) =>
    severityRank[a.severity] - severityRank[b.severity] || Date.parse(b.sentAt) - Date.parse(a.sentAt)
  );

  return {
    alerts,
    feed: {
      id: 'nina',
      label: 'Amtliche Warnungen (NINA)',
      license: 'BBK / zuständige Warnbehörden',
      status: reachable === REGIONS.length ? 'live' : reachable > 0 ? 'degraded' : 'offline',
      latencyMs: Date.now() - started,
      itemCount: alerts.length,
      updatedAtIso: reachable > 0 ? now.toISOString() : null,
      note: reachable === REGIONS.length ? undefined : `${reachable}/${REGIONS.length} Warngebiete erreichbar`,
    },
  };
}
