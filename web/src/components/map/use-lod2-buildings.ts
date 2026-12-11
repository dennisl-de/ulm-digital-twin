import { useEffect, useRef } from 'react';
import type { IControl, Map as MapLibreMap } from 'maplibre-gl';
import type { RefObject } from 'react';
import type { MapTheme } from '@/lib/types';

import { BASEMAP_DE_LOD2_URL, LOD2_LAYER_ID } from './map-config';
import { probeLod2Endpoint, syncBuildingLayerVisibility } from './lod2-buildings';

interface DeckOverlayControl extends IControl {
  setProps(props: { layers: unknown[] }): void;
  finalize(): void;
}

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
  const overlayRef = useRef<DeckOverlayControl | null>(null);
  const buildLayerRef = useRef<(() => unknown) | null>(null);
  const lod2ReadyRef = useRef(false);
  const lastModeRef = useRef<'lod2' | 'osm' | null>(null);

  useEffect(() => {
    is3DRef.current = is3D;
    const map = mapRef.current;
    const overlay = overlayRef.current;
    if (!map || !styleLoaded) return;

    const mode = syncBuildingLayerVisibility(map, {
      lod2Ready: lod2ReadyRef.current,
      is3D,
      zoom: map.getZoom(),
    });
    if (overlay && buildLayerRef.current && mode !== lastModeRef.current) {
      lastModeRef.current = mode;
      overlay.setProps({ layers: mode === 'lod2' ? [buildLayerRef.current()] : [] });
    }
  }, [is3D, styleLoaded, mapRef]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;

    let cancelled = false;
    lod2ReadyRef.current = false;
    lastModeRef.current = null;

    const syncNow = () => {
      const overlay = overlayRef.current;
      const mode = syncBuildingLayerVisibility(map, {
        lod2Ready: lod2ReadyRef.current,
        is3D: is3DRef.current,
        zoom: map.getZoom(),
      });
      if (overlay && buildLayerRef.current && mode !== lastModeRef.current) {
        lastModeRef.current = mode;
        overlay.setProps({ layers: mode === 'lod2' ? [buildLayerRef.current()] : [] });
      }
    };

    const run = async () => {
      const endpointOk = await probeLod2Endpoint();
      if (cancelled || !endpointOk) {
        syncNow();
        return;
      }

      try {
        const [{ MapLibreOverlay }, { Tile3DLayer }, { Tiles3DLoader }] = await Promise.all([
          import('@deck.gl/maplibre'),
          import('@deck.gl/geo-layers'),
          import('@loaders.gl/3d-tiles'),
        ]);

        if (cancelled) return;

        const beforeId = map.getLayer('baustellen-line-glow')
          ? 'baustellen-line-glow'
          : undefined;

        const createTileLayer = () =>
          new Tile3DLayer({
            id: LOD2_LAYER_ID,
            data: BASEMAP_DE_LOD2_URL,
            loader: Tiles3DLoader,
            pickable: false,
            opacity: theme === 'satellite' ? 0.84 : theme === 'dark' ? 0.88 : 0.96,
            loadOptions: {
              tileset: {
                maximumScreenSpaceError: 16,
                maximumMemoryUsage: 128,
              },
            },
            onTilesetError: () => {
              lod2ReadyRef.current = false;
              syncNow();
            },
            ...(beforeId ? { beforeId } : {}),
          } as ConstructorParameters<typeof Tile3DLayer>[0]);

        const overlay = new MapLibreOverlay({
          interleaved: true,
          layers: [],
        }) as unknown as DeckOverlayControl;

        map.addControl(overlay);
        overlayRef.current = overlay;
        buildLayerRef.current = createTileLayer;
        lod2ReadyRef.current = true;

        syncNow();
        map.on('zoom', syncNow);
      } catch {
        lod2ReadyRef.current = false;
        syncNow();
      }
    };

    void run();

    return () => {
      cancelled = true;
      lod2ReadyRef.current = false;
      map.off('zoom', syncNow);
      const overlay = overlayRef.current;
      overlayRef.current = null;
      buildLayerRef.current = null;
      if (overlay) {
        try {
          overlay.setProps({ layers: [] });
          map.removeControl(overlay);
          overlay.finalize();
        } catch {
          // Ignore teardown errors during map unmount or style switch.
        }
      }
    };
  }, [mapRef, styleLoaded, theme]);
}
