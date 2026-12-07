import { haversineMeters } from '@/lib/data/ulm-catalog';
import type {
  RoadworkFeature,
  RouteProfile,
  StreetRouteResult,
} from '@/lib/types';

export type { RouteProfile };
export type RouteResult = StreetRouteResult;

const ORS_PROFILES: Record<RouteProfile, string> = {
  driving: 'driving-car',
  cycling: 'cycling-regular',
  walking: 'foot-walking',
};

const OSRM_PROFILES: Record<RouteProfile, string> = {
  driving: 'driving',
  cycling: 'bike',
  walking: 'foot',
};

export async function fetchStreetRoute(params: {
  fromLat: number;
  fromLon: number;
  toLat: number;
  toLon: number;
  viaLat?: number | null;
  viaLon?: number | null;
  profile: RouteProfile;
  orsApiKey?: string;
}): Promise<RouteResult> {
  const { fromLat, fromLon, toLat, toLon, viaLat, viaLon, profile } = params;
  const orsKey = (params.orsApiKey ?? process.env.ORS_API_KEY ?? '').trim();

  const waypoints: [number, number][] = [[fromLon, fromLat]];
  if (typeof viaLat === 'number' && typeof viaLon === 'number') {
    waypoints.push([viaLon, viaLat]);
  }
  waypoints.push([toLon, toLat]);

  // 1. Primary: OpenRouteService (2,000 free requests/day, Uni Heidelberg)
  if (orsKey.length > 8) {
    try {
      const orsProfile = ORS_PROFILES[profile];
      const res = await fetch(
        `https://api.heigit.org/openrouteservice/v2/directions/${orsProfile}/geojson`,
        {
          method: 'POST',
          headers: {
            Authorization: orsKey,
            'Content-Type': 'application/json',
            Accept: 'application/json, application/geo+json',
          },
          body: JSON.stringify({ coordinates: waypoints }),
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        }
      );

      if (res.ok) {
        const data = (await res.json()) as {
          features?: Array<{
            properties?: { summary?: { distance?: number; duration?: number } };
            geometry?: { coordinates?: [number, number][] };
          }>;
        };
        const feat = data.features?.[0];
        const coords = feat?.geometry?.coordinates;
        const summary = feat?.properties?.summary;
        if (Array.isArray(coords) && coords.length >= 2 && summary) {
          return {
            profile,
            provider: 'openrouteservice',
            distanceMeters: Math.round(summary.distance ?? 0),
            durationSeconds: Math.round(summary.duration ?? 0),
            coordinates: coords,
          };
        }
      }
    } catch {
      // Fall through cleanly to OSRM fallback
    }
  }

  // 2. Fallback: OSRM public router (zero-key local/fallback)
  const osrmCoords = waypoints.map(([lon, lat]) => `${lon.toFixed(5)},${lat.toFixed(5)}`).join(';');
  const osrmProfile = OSRM_PROFILES[profile];
  const res = await fetch(
    `https://router.project-osrm.org/route/v1/${osrmProfile}/${osrmCoords}?overview=full&geometries=geojson`,
    {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    }
  );
  if (!res.ok) {
    throw new Error(`Routing HTTP ${res.status}`);
  }
  const json = (await res.json()) as {
    routes?: Array<{
      distance?: number;
      duration?: number;
      geometry?: { coordinates?: [number, number][] };
    }>;
  };
  const route = json.routes?.[0];
  if (!route?.geometry?.coordinates || route.geometry.coordinates.length < 2) {
    throw new Error('Keine Straßenroute gefunden');
  }

  return {
    profile,
    provider: 'osrm-fallback',
    distanceMeters: Math.round(route.distance ?? 0),
    durationSeconds: Math.round(route.duration ?? 0),
    coordinates: route.geometry.coordinates,
  };
}

/**
 * Finds active roadworks whose display point or polyline vertices fall within
 * `maxMeters` of any sampled point along a street route.
 */
export function findRoadworksNearRoute(
  routeCoordinates: [number, number][],
  roadworks: RoadworkFeature[],
  maxMeters = 140
): RoadworkFeature[] {
  if (routeCoordinates.length === 0 || roadworks.length === 0) return [];

  // Sample route vertices so long routes stay O(N) fast
  const step = Math.max(1, Math.floor(routeCoordinates.length / 80));
  const sampled: [number, number][] = [];
  for (let i = 0; i < routeCoordinates.length; i += step) {
    sampled.push(routeCoordinates[i]);
  }
  const last = routeCoordinates[routeCoordinates.length - 1];
  if (sampled[sampled.length - 1] !== last) sampled.push(last);

  const hits: RoadworkFeature[] = [];
  for (const rw of roadworks) {
    const rwPoints: [number, number][] =
      rw.geometry.type === 'LineString'
        ? [
            rw.geometry.coordinates[0],
            rw.geometry.coordinates[Math.floor(rw.geometry.coordinates.length / 2)],
            rw.geometry.coordinates[rw.geometry.coordinates.length - 1],
          ]
        : [[rw.lon, rw.lat]];

    let isNear = false;
    for (const [rwLon, rwLat] of rwPoints) {
      for (const [rLon, rLat] of sampled) {
        if (Math.abs(rwLat - rLat) > 0.004 || Math.abs(rwLon - rLon) > 0.005) continue;
        if (haversineMeters(rwLat, rwLon, rLat, rLon) <= maxMeters) {
          isNear = true;
          break;
        }
      }
      if (isNear) break;
    }

    if (isNear) hits.push(rw);
  }

  return hits;
}
