import { useEffect } from 'react';
import maplibregl,{ type GeoJSONSource } from 'maplibre-gl';
import type {
  MapLayerVisibility,
  OriginPoint,
  RouteProfile,
  StreetRouteResult,
  TwinSnapshot,
} from '@/lib/types';
import type { RefObject } from 'react';

import { PROFILE_COLORS, ROUTE_ANIMATION_MS } from './map-config';
import { buildRoadworksGeoJson, emptyFeatureCollection } from './map-layers';

function buildLineGeoJson(coords: [number, number][]) {
  if (coords.length < 2) return emptyFeatureCollection();
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'LineString' as const, coordinates: coords },
      },
    ],
  };
}

function buildPointGeoJson(coord: [number, number] | null) {
  if (!coord) return emptyFeatureCollection();
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'Point' as const, coordinates: coord },
      },
    ],
  };
}

function computeCumulativeDistances(coords: [number, number][]): number[] {
  const cum: number[] = [0];
  for (let i = 1; i < coords.length; i += 1) {
    const dx = coords[i][0] - coords[i - 1][0];
    const dy = coords[i][1] - coords[i - 1][1];
    cum.push(cum[i - 1] + Math.hypot(dx, dy));
  }
  return cum;
}

function sliceCoordsByDistance(
  coords: [number, number][],
  cumDist: number[],
  targetDist: number
): { sliced: [number, number][]; tip: [number, number] } {
  if (coords.length === 0) return { sliced: [], tip: [9.9916, 48.3984] };
  if (coords.length === 1 || targetDist <= 0) {
    return { sliced: [coords[0]], tip: coords[0] };
  }
  const total = cumDist[cumDist.length - 1];
  if (targetDist >= total) {
    return { sliced: coords, tip: coords[coords.length - 1] };
  }

  const sliced: [number, number][] = [coords[0]];
  for (let i = 1; i < coords.length; i += 1) {
    if (cumDist[i] < targetDist) {
      sliced.push(coords[i]);
    } else {
      const segLen = cumDist[i] - cumDist[i - 1];
      const frac = segLen > 0 ? (targetDist - cumDist[i - 1]) / segLen : 0;
      const tip: [number, number] = [
        coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * frac,
        coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * frac,
      ];
      sliced.push(tip);
      return { sliced, tip };
    }
  }
  return { sliced: coords, tip: coords[coords.length - 1] };
}

export function useMapRoute({
  mapRef,
  styleLoaded,
  layers,
  snapshot,
  animFrameRef,
  activeRoute,
  routeProfile,
  origin,
}: {
  mapRef: RefObject<maplibregl.Map | null>;
  styleLoaded: boolean;
  layers: MapLayerVisibility;
  snapshot: TwinSnapshot;
  animFrameRef: RefObject<number | null>;
  activeRoute: StreetRouteResult | null;
  routeProfile: RouteProfile;
  origin: OriginPoint | null;
}) {
  // Update Baustellen WebGL polylines
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;
    const src = map.getSource('baustellen-lines') as GeoJSONSource | undefined;
    if (!src) return;
    src.setData(
      layers.baustellen
        ? buildRoadworksGeoJson(snapshot.roadworks)
        : emptyFeatureCollection()
    );
  }, [styleLoaded, layers.baustellen, snapshot.roadworks]);

  // Fast (~750 ms) modern ease-out animated street route draw + camera framing
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;

    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }

    const routeSrc = map.getSource('origin-route') as GeoJSONSource | undefined;
    const headSrc = map.getSource('origin-route-head') as GeoJSONSource | undefined;
    if (!routeSrc || !headSrc) return;

    const colors = PROFILE_COLORS[activeRoute?.profile ?? routeProfile];
    if (map.getLayer('origin-route-core')) {
      map.setPaintProperty('origin-route-core', 'line-color', colors.core);
    }
    if (map.getLayer('origin-route-glow')) {
      map.setPaintProperty('origin-route-glow', 'line-color', colors.glow);
    }
    if (map.getLayer('origin-route-head-dot')) {
      map.setPaintProperty(
        'origin-route-head-dot',
        'circle-stroke-color',
        colors.core
      );
    }

    if (!origin || !activeRoute || activeRoute.coordinates.length < 2) {
      routeSrc.setData(emptyFeatureCollection());
      headSrc.setData(emptyFeatureCollection());
      return;
    }

    const coords = activeRoute.coordinates;

    // Fit full route nicely into view
    let minLon = coords[0][0];
    let maxLon = coords[0][0];
    let minLat = coords[0][1];
    let maxLat = coords[0][1];
    for (const [lon, lat] of coords) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
    map.fitBounds(
      [
        [minLon, minLat],
        [maxLon, maxLat],
      ],
      {
        padding: { top: 96, bottom: 120, left: 64, right: 64 },
        maxZoom: 15.2,
        duration: 550,
      }
    );

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      routeSrc.setData(buildLineGeoJson(coords));
      headSrc.setData(emptyFeatureCollection());
      return;
    }

    const cumDist = computeCumulativeDistances(coords);
    const totalDist = cumDist[cumDist.length - 1];
    const startTs = performance.now();

    const tick = (nowTs: number) => {
      const linearT = Math.min(1, (nowTs - startTs) / ROUTE_ANIMATION_MS);
      const easedT = 1 - Math.pow(1 - linearT, 3);
      const { sliced, tip } = sliceCoordsByDistance(
        coords,
        cumDist,
        easedT * totalDist
      );

      routeSrc.setData(buildLineGeoJson(sliced));
      if (linearT < 1) {
        headSrc.setData(buildPointGeoJson(tip));
        animFrameRef.current = requestAnimationFrame(tick);
      } else {
        routeSrc.setData(buildLineGeoJson(coords));
        headSrc.setData(emptyFeatureCollection());
        animFrameRef.current = null;
      }
    };

    animFrameRef.current = requestAnimationFrame(tick);

    return () => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [styleLoaded, origin, activeRoute, routeProfile]);
}
