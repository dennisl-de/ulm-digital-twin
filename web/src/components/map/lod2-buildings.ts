import type { CustomLayerInterface, Map } from 'maplibre-gl';
import type { MapTheme } from '@/lib/types';

import {
  BASEMAP_DE_3D_SCRIPT_URL,
  BASEMAP_DE_LOD2_URL,
  LOD2_COLORS,
  LOD2_LAYER_ID,
  LOD2_MIN_ZOOM,
} from './map-config';

interface Mapbox3DTilesLayerParams {
  id: string;
  url: string;
  colorWall?: string;
  colorRoof?: string;
  colorBridge?: string;
}

interface Mapbox3DTilesLayer extends CustomLayerInterface {
  readonly id: string;
}

declare global {
  interface Window {
    Mapbox3DTiles?: {
      Mapbox3DTilesLayer: new (params: Mapbox3DTilesLayerParams) => Mapbox3DTilesLayer;
    };
  }
}

export type BuildingMode = 'lod2' | 'osm';

export function resolveBuildingMode({
  lod2Ready,
  is3D,
  zoom,
}: {
  lod2Ready: boolean;
  is3D: boolean;
  zoom: number;
}): BuildingMode {
  return lod2Ready && is3D && zoom >= LOD2_MIN_ZOOM ? 'lod2' : 'osm';
}

let scriptPromise: Promise<boolean> | null = null;

export function loadMaplibre3DTilesScript(timeoutMs = 6000): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Mapbox3DTiles?.Mapbox3DTilesLayer) return Promise.resolve(true);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<boolean>((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(ok);
    };

    timer = setTimeout(() => finish(false), timeoutMs);

    const script = document.createElement('script');
    script.src = BASEMAP_DE_3D_SCRIPT_URL;
    script.async = true;
    script.onload = () => finish(true);
    script.onerror = () => finish(false);
    document.head.appendChild(script);
  });

  return scriptPromise;
}

let lod2ProbePromise: Promise<boolean> | null = null;

export function probeLod2Endpoint(timeoutMs = 5000): Promise<boolean> {
  if (!lod2ProbePromise) {
    lod2ProbePromise = fetch(BASEMAP_DE_LOD2_URL, {
      method: 'HEAD',
      signal: AbortSignal.timeout(timeoutMs),
    })
      .then((res) => res.ok)
      .catch(() => false);
  }
  return lod2ProbePromise;
}

export function syncBuildingLayerVisibility(
  map: Map,
  opts: { lod2Ready: boolean; is3D: boolean; zoom: number }
): BuildingMode {
  const mode = resolveBuildingMode(opts);

  try {
    if (map.getLayer(LOD2_LAYER_ID)) {
      map.setLayoutProperty(LOD2_LAYER_ID, 'visibility', mode === 'lod2' ? 'visible' : 'none');
    }

    for (const layer of map.getStyle()?.layers ?? []) {
      if (layer.type === 'fill-extrusion') {
        map.setLayoutProperty(layer.id, 'visibility', mode === 'lod2' ? 'none' : 'visible');
      }
    }
  } catch {
    // Ignore style transitions; the next style load re-syncs visibility.
  }

  return mode;
}

export function createLod2Layer(theme: MapTheme): Mapbox3DTilesLayer | null {
  if (typeof window === 'undefined' || !window.Mapbox3DTiles?.Mapbox3DTilesLayer) {
    return null;
  }

  const colors = LOD2_COLORS[theme];
  return new window.Mapbox3DTiles.Mapbox3DTilesLayer({
    id: LOD2_LAYER_ID,
    url: BASEMAP_DE_LOD2_URL,
    colorWall: colors.wall,
    colorRoof: colors.roof,
    colorBridge: colors.bridge,
  });
}
