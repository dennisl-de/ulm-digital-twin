import type { Map } from 'maplibre-gl';

import {
  BASEMAP_DE_LOD2_URL,
  LOD2_MIN_ZOOM,
} from './map-config';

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

let lod2ProbePromise: Promise<boolean> | null = null;

export function probeLod2Endpoint(timeoutMs = 5000): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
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
