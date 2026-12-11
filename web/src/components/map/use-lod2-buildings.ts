import { useEffect, useRef } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { RefObject } from 'react';
import type { MapTheme } from '@/lib/types';

import { LOD2_LAYER_ID } from './map-config';
import {
  createLod2Layer,
  loadMaplibre3DTilesScript,
  probeLod2Endpoint,
  syncBuildingLayerVisibility,
} from './lod2-buildings';

export function useLod2Buildings({
  mapRef,
  styleLoaded,
  is3D,
  theme,
}: {
  mapRef: RefObject<MapLibreMap | null>;
  styleLoaded: boolean;
  is3D: boolean;
  theme: MapTheme;
}) {
  const is3DRef = useRef(is3D);

  useEffect(() => {
    is3DRef.current = is3D;
  }, [is3D]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;

    let cancelled = false;

    const onZoom = () => {
      syncBuildingLayerVisibility(map, {
        lod2Ready: true,
        is3D: is3DRef.current,
        zoom: map.getZoom(),
      });
    };

    const run = async () => {
      const [endpointOk, scriptOk] = await Promise.all([
        probeLod2Endpoint(),
        loadMaplibre3DTilesScript(),
      ]);

      if (cancelled) return;

      if (!endpointOk || !scriptOk) {
        syncBuildingLayerVisibility(map, {
          lod2Ready: false,
          is3D: is3DRef.current,
          zoom: map.getZoom(),
        });
        return;
      }

      if (!map.getLayer(LOD2_LAYER_ID)) {
        const layer = createLod2Layer(theme);
        if (!layer) {
          syncBuildingLayerVisibility(map, {
            lod2Ready: false,
            is3D: is3DRef.current,
            zoom: map.getZoom(),
          });
          return;
        }

        const beforeId = map.getLayer('baustellen-line-glow')
          ? 'baustellen-line-glow'
          : undefined;

        try {
          map.addLayer(layer, beforeId);
        } catch {
          // Style replaced mid-flight; fall back to OSM buildings.
          syncBuildingLayerVisibility(map, {
            lod2Ready: false,
            is3D: is3DRef.current,
            zoom: map.getZoom(),
          });
          return;
        }
      }

      syncBuildingLayerVisibility(map, {
        lod2Ready: true,
        is3D: is3DRef.current,
        zoom: map.getZoom(),
      });
      map.on('zoom', onZoom);
    };

    void run();

    return () => {
      cancelled = true;
      map.off('zoom', onZoom);
      try {
        if (map.getLayer(LOD2_LAYER_ID)) map.removeLayer(LOD2_LAYER_ID);
      } catch {
        // Ignore removal during style teardown.
      }
    };
  }, [mapRef, styleLoaded, theme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;

    syncBuildingLayerVisibility(map, {
      lod2Ready: Boolean(map.getLayer(LOD2_LAYER_ID)),
      is3D,
      zoom: map.getZoom(),
    });
  }, [is3D, styleLoaded, mapRef]);
}
