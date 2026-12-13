import type { InterpolatedVehicle, VehicleSegment } from '@/lib/types';
import { computeBearing } from '@/lib/transit/polyline';

export interface PrecomputedSegment {
  seg: VehicleSegment;
  cumDist: number[];
  totalDist: number;
}

/** Precompute planar-scaled cumulative lengths once per fetch so 60-FPS RAF does zero allocations. */
export function prepareSegments(segments: VehicleSegment[]): PrecomputedSegment[] {
  // cos(48.4 deg) ≈ 0.6639 scales lon degrees to match lat degrees in Ulm
  const COS_ULM = 0.6639;
  const prepared: PrecomputedSegment[] = [];

  for (const seg of segments) {
    if (seg.coords.length < 2 || seg.arrMs <= seg.depMs) continue;
    const cumDist = new Array<number>(seg.coords.length);
    cumDist[0] = 0;
    let total = 0;
    for (let i = 1; i < seg.coords.length; i++) {
      const dx = (seg.coords[i][0] - seg.coords[i - 1][0]) * COS_ULM;
      const dy = seg.coords[i][1] - seg.coords[i - 1][1];
      total += Math.hypot(dx, dy);
      cumDist[i] = total;
    }
    if (total > 0) {
      prepared.push({ seg, cumDist, totalDist: total });
    }
  }
  return prepared;
}

/** Interpolate every active vehicle at `nowMs` (deduplicated by tripId) in O(N) time. */
export function interpolateVehicles(
  prepared: PrecomputedSegment[],
  nowMs: number
): InterpolatedVehicle[] {
  const activeByTrip = new Map<string, InterpolatedVehicle>();

  for (let i = 0; i < prepared.length; i++) {
    const { seg, cumDist, totalDist } = prepared[i];
    if (nowMs < seg.depMs || nowMs > seg.arrMs) continue;

    const span = seg.arrMs - seg.depMs;
    const progress = Math.max(0, Math.min(1, (nowMs - seg.depMs) / span));
    const targetDist = progress * totalDist;

    // Binary search along cumulative distances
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
    const localT = segLen > 0 ? (targetDist - cumDist[lo]) / segLen : 0;
    const lon = a[0] + (b[0] - a[0]) * localT;
    const lat = a[1] + (b[1] - a[1]) * localT;

    activeByTrip.set(seg.tripId, {
      id: seg.id,
      tripId: seg.tripId,
      mode: seg.mode,
      line: seg.line,
      color: seg.color,
      fromName: seg.fromName,
      toName: seg.toName,
      lon,
      lat,
      bearing: computeBearing(a, b),
      progress,
      etaSec: Math.max(0, Math.round((seg.arrMs - nowMs) / 1000)),
      delaySec: seg.delaySec,
      realTime: seg.realTime,
    });
  }

  return Array.from(activeByTrip.values());
}

/** Collect all polyline coordinates for a clicked tripId so its active corridor highlights cleanly. */
export function getTripCorridorCoords(
  segments: VehicleSegment[],
  tripId: string
): [number, number][][] {
  return segments
    .filter((s) => s.tripId === tripId && s.coords.length >= 2)
    .sort((a, b) => a.depMs - b.depMs)
    .map((s) => s.coords);
}
