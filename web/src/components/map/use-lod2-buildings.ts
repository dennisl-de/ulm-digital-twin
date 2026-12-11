import { useEffect } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { RefObject } from 'react';
import type { MapTheme } from '@/lib/types';

import { syncBuildingLayerVisibility } from './lod2-buildings';

export function useLod2Buildings({
  mapRef,
  styleLoaded,
  is3D,
}: {
  mapRef: RefObject<MapLibreMap | null>;
  styleLoaded: boolean;
  is3D: boolean;
  theme: MapTheme;
}) {
  // BKG's official Maplibre3DTiles.js targets MapLibre GL JS v4 (reads removed
  // map.transform.point inside its 'move' listener), which throws on every camera
  // move in MapLibre v5 and freezes pan/zoom on iOS & desktop. Keep native OSM 3D
  // extrusions active until a MapLibre v5-native 3D Tiles renderer is wired up.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;

    syncBuildingLayerVisibility(map, {
      lod2Ready: false,
      is3D,
      zoom: map.getZoom(),
    });
  }, [is3D, styleLoaded, mapRef]);
}
