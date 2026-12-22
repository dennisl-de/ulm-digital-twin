import type { DelayLevel, InterpolatedVehicle, TransitStopItem, VehicleSegment } from '@/lib/types';
import { computeBearing } from '@/lib/transit/polyline';

export interface PrecomputedSegment {
  seg: VehicleSegment;
  cumDist: number[];
  totalDist: number;
}

/** Strip parenthetical numeric trip numbers (e.g. "RS3 (26607)" -> "RS3") and trim whitespace. */
export const cleanLineLabel = (raw: string): string =>
  raw.replace(/\s*\(\d+\)\s*/g, ' ').replace(/\s+/g, ' ').trim();

/** Strip leading "Ulm, ", "Ulm ", "Neu-Ulm, ", or "Neu-Ulm " city prefixes from stop names. */
export function shortStopName(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.replace(/^(?:Neu-Ulm|Ulm)(?:,\s*|\s+)/i, '').trim() || trimmed;
}

/** Unified transit delay classification for map markers and German UI badges. */
export function classifyDelay(sec: number): {
  level: DelayLevel; label: string; color: string; toneClass: string;
} {
  if (sec <= 90) {
    return { level: 'on_time', label: 'Pünktlich', color: '#059669', toneClass: 'text-emerald-700 bg-emerald-500/15 dark:text-emerald-300' };
  }
  if (sec <= 300) {
    return { level: 'minor', label: `+${Math.max(1, Math.round(sec / 60))} min`, color: '#d97706', toneClass: 'text-amber-700 bg-amber-500/15 dark:text-amber-300' };
  }
  return { level: 'major', label: `+${Math.round(sec / 60)} min`, color: '#e11d48', toneClass: 'text-rose-700 bg-rose-500/15 dark:text-rose-300' };
}

/** Extract deduplicated active stops with hub hierarchy and up to 5 upcoming departures. */
export function extractActiveStops(segments: VehicleSegment[], nowMs: number): TransitStopItem[] {
  const tripFinalDest = new Map<string, { arrMs: number; toName: string }>();
  for (const seg of segments) {
    const prev = tripFinalDest.get(seg.tripId);
    if (!prev || seg.arrMs > prev.arrMs) tripFinalDest.set(seg.tripId, { arrMs: seg.arrMs, toName: seg.toName });
  }

  type Acc = {
    id: string; name: string; lat: number; lon: number;
    lines: Set<string>; hasRailOrTram: boolean;
    deps: Map<string, { tripId: string; line: string; color: string; dest: string; etaSec: number; delaySec: number }>;
  };
  const byKey = new Map<string, Acc>();
  const ensure = (name: string, [lon, lat]: [number, number]): Acc | null => {
    const clean = name.trim();
    if (!clean || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const key = clean.toLowerCase().replace(/\s+/g, ' ');
    let acc = byKey.get(key);
    if (!acc) {
      const slug = key.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `${lat.toFixed(4)}-${lon.toFixed(4)}`;
      acc = { id: `stop-${slug}`, name: clean, lat, lon, lines: new Set(), hasRailOrTram: false, deps: new Map() };
      byKey.set(key, acc);
    }
    return acc;
  };

  for (const seg of segments) {
    if (seg.coords.length < 2) continue;
    const line = cleanLineLabel(seg.line) || seg.mode.toUpperCase();
    const isRailOrTram = seg.mode === 'tram' || seg.mode === 'regional_rail' || seg.mode === 'highspeed_rail';
    const fromStop = ensure(seg.fromName, seg.coords[0]);
    const toStop = ensure(seg.toName, seg.coords[seg.coords.length - 1]);
    if (fromStop) {
      fromStop.lines.add(line);
      if (isRailOrTram) fromStop.hasRailOrTram = true;
    }
    if (!toStop) continue;
    toStop.lines.add(line);
    if (isRailOrTram) toStop.hasRailOrTram = true;
    if (Number.isFinite(seg.arrMs) && seg.arrMs >= nowMs) {
      const etaSec = Math.max(0, Math.round((seg.arrMs - nowMs) / 1000));
      const dest = tripFinalDest.get(seg.tripId)?.toName;
      const prev = toStop.deps.get(seg.tripId);
      if (!prev || etaSec < prev.etaSec) {
        toStop.deps.set(seg.tripId, {
          tripId: seg.tripId, line, color: seg.color,
          dest: dest && dest !== seg.toName ? dest : seg.toName,
          etaSec, delaySec: seg.delaySec,
        });
      }
    }
  }

  return [...byKey.values()]
    .map((s) => {
      const lines = [...s.lines].sort((a, b) => a.localeCompare(b, 'de', { numeric: true })).slice(0, 8);
      const departures = [...s.deps.values()].sort((a, b) => a.etaSec - b.etaSec).slice(0, 5);
      const first = departures[0] ?? null;
      return {
        id: s.id, name: s.name, shortName: shortStopName(s.name), lat: s.lat, lon: s.lon,
        lines, isHub: s.hasRailOrTram || s.lines.size >= 3, departures,
        nextEtaSec: first?.etaSec ?? null, nextLine: first?.line ?? null,
        nextColor: first?.color ?? null, nextDest: first?.dest ?? null,
        _n: s.lines.size,
      };
    })
    .sort((a, b) => Number(b.isHub) - Number(a.isHub) || b._n - a._n || (a.nextEtaSec ?? 1e9) - (b.nextEtaSec ?? 1e9) || a.name.localeCompare(b.name, 'de'))
    .map(({ _n: _, ...item }) => item);
}

/** Precompute planar-scaled cumulative lengths once per fetch so 60-FPS RAF does zero allocations. */
export function prepareSegments(segments: VehicleSegment[]): PrecomputedSegment[] {
  const COS_ULM = 0.6639;
  const prepared: PrecomputedSegment[] = [];
  for (const seg of segments) {
    if (seg.coords.length < 2 || seg.arrMs <= seg.depMs) continue;
    const cumDist = new Array<number>(seg.coords.length);
    cumDist[0] = 0;
    let total = 0;
    for (let i = 1; i < seg.coords.length; i++) {
      total += Math.hypot((seg.coords[i][0] - seg.coords[i - 1][0]) * COS_ULM, seg.coords[i][1] - seg.coords[i - 1][1]);
      cumDist[i] = total;
    }
    if (total > 0) prepared.push({ seg, cumDist, totalDist: total });
  }
  return prepared;
}

/** Interpolate every active vehicle at `nowMs` (deduplicated by tripId) in O(N) time. */
export function interpolateVehicles(prepared: PrecomputedSegment[], nowMs: number): InterpolatedVehicle[] {
  const activeByTrip = new Map<string, InterpolatedVehicle>();
  for (let i = 0; i < prepared.length; i++) {
    const { seg, cumDist, totalDist } = prepared[i];
    if (nowMs < seg.depMs || nowMs > seg.arrMs) continue;
    const progress = Math.max(0, Math.min(1, (nowMs - seg.depMs) / (seg.arrMs - seg.depMs)));
    const targetDist = progress * totalDist;
    let lo = 0;
    let hi = cumDist.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cumDist[mid] <= targetDist) lo = mid;
      else hi = mid;
    }
    const a = seg.coords[lo];
    const b = seg.coords[hi];
    const segLen = cumDist[hi] - cumDist[lo];
    const t = segLen > 0 ? (targetDist - cumDist[lo]) / segLen : 0;
    activeByTrip.set(seg.tripId, {
      id: seg.id, tripId: seg.tripId, mode: seg.mode, line: seg.line, color: seg.color,
      fromName: seg.fromName, toName: seg.toName,
      lon: a[0] + (b[0] - a[0]) * t, lat: a[1] + (b[1] - a[1]) * t,
      bearing: computeBearing(a, b), progress,
      etaSec: Math.max(0, Math.round((seg.arrMs - nowMs) / 1000)),
      delaySec: seg.delaySec, realTime: seg.realTime,
    });
  }
  return Array.from(activeByTrip.values());
}

/** Collect all polyline coordinates for a clicked tripId so its active corridor highlights cleanly. */
export const getTripCorridorCoords = (segments: VehicleSegment[], tripId: string): [number, number][][] =>
  segments.filter((s) => s.tripId === tripId && s.coords.length >= 2).sort((a, b) => a.depMs - b.depMs).map((s) => s.coords);
