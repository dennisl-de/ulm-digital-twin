import { useEffect } from 'react';
import maplibregl from 'maplibre-gl';
import type { MapLayerVisibility } from '@/lib/types';
import type { RefObject } from 'react';

import {
  TERRAIN_DISABLE_ZOOM,
  TERRAIN_ENABLE_ZOOM,
  TERRAIN_EXAGGERATION,
} from './map-config';

export function useMapTerrain({
  mapRef,
  styleLoaded,
  is3D,
  layers,
  terrainActiveRef,
}: {
  mapRef: RefObject<maplibregl.Map | null>;
  styleLoaded: boolean;
  is3D: boolean;
  layers: MapLayerVisibility;
  terrainActiveRef: RefObject<boolean>;
}) {
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;

    const applyTerrainForZoom = () => {
      try {
        const wantsTerrain =
          is3D && layers.terrain3d && Boolean(map.getSource('terrarium-dem'));
        if (!wantsTerrain) {
          if (terrainActiveRef.current || map.getTerrain()) {
            map.setTerrain(null);
            terrainActiveRef.current = false;
          }
          return;
        }

        const z = map.getZoom();
        if (terrainActiveRef.current && z >= TERRAIN_DISABLE_ZOOM) {
          map.setTerrain(null);
          terrainActiveRef.current = false;
        } else if (!terrainActiveRef.current && z <= TERRAIN_ENABLE_ZOOM) {
          map.setTerrain({
            source: 'terrarium-dem',
            exaggeration: TERRAIN_EXAGGERATION,
          });
          terrainActiveRef.current = true;
        }
      } catch {
        // Ignore WebGL terrain transition edge cases
      }
    };

    // Initial sync when user toggles terrain3d or style reloads: allow up to disable threshold
    try {
      const wantsTerrain =
        is3D && layers.terrain3d && Boolean(map.getSource('terrarium-dem'));
      if (wantsTerrain && map.getZoom() < TERRAIN_DISABLE_ZOOM) {
        if (!terrainActiveRef.current) {
          map.setTerrain({
            source: 'terrarium-dem',
            exaggeration: TERRAIN_EXAGGERATION,
          });
          terrainActiveRef.current = true;
        }
      } else if (terrainActiveRef.current || map.getTerrain()) {
        map.setTerrain(null);
        terrainActiveRef.current = false;
      }
    } catch {
      // Ignore WebGL terrain transition edge cases
    }

    map.on('zoom', applyTerrainForZoom);
    return () => {
      map.off('zoom', applyTerrainForZoom);
    };
  }, [styleLoaded, is3D, layers.terrain3d]);
}
