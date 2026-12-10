import { useEffect } from 'react';
import maplibregl from 'maplibre-gl';
import type { StreetViewCameraState } from '@/components/MapillaryViewer';
import type { MapLayerVisibility } from '@/lib/types';
import type { RefObject } from 'react';

import { MAPILLARY_TOKEN } from './map-config';

export function useStreetViewLayers({
  mapRef,
  styleLoaded,
  layers,
  streetViewCamera,
  streetViewMarkerRef,
}: {
  mapRef: RefObject<maplibregl.Map | null>;
  styleLoaded: boolean;
  layers: MapLayerVisibility;
  streetViewCamera: StreetViewCameraState | null;
  streetViewMarkerRef: RefObject<maplibregl.Marker | null>;
}) {
  // Toggle Mapillary Street View coverage tile layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded || !MAPILLARY_TOKEN) return;
    const vis = layers.streetView ? 'visible' : 'none';
    if (map.getLayer('mapillary-sequences')) {
      map.setLayoutProperty('mapillary-sequences', 'visibility', vis);
    }
    if (map.getLayer('mapillary-images')) {
      map.setLayoutProperty('mapillary-images', 'visibility', vis);
    }
  }, [styleLoaded, layers.streetView]);

  // Dedicated 60fps directional camera cone marker synced with MapillaryViewer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded || !streetViewCamera) {
      streetViewMarkerRef.current?.remove();
      streetViewMarkerRef.current = null;
      return;
    }

    const { lat, lon, bearing } = streetViewCamera;
    if (!streetViewMarkerRef.current) {
      const el = document.createElement('div');
      el.className = 'pointer-events-none select-none';
      el.style.cssText = 'width:56px;height:56px;display:flex;align-items:center;justify-content:center;';
      el.innerHTML = `
        <svg viewBox="0 0 64 64" width="56" height="56" style="overflow:visible;filter:drop-shadow(0 2px 6px rgba(16,185,129,0.6));">
          <g data-cone="1" transform="rotate(${Math.round(bearing)} 32 32)">
            <path d="M32 32 L14 6 A30 30 0 0 1 50 6 Z" fill="rgba(16,185,129,0.42)" stroke="#34d399" stroke-width="1.5"/>
          </g>
          <circle cx="32" cy="32" r="7" fill="#10b981" stroke="#ffffff" stroke-width="2.5"/>
        </svg>
      `;
      streetViewMarkerRef.current = new maplibregl.Marker({
        element: el,
        anchor: 'center',
      })
        .setLngLat([lon, lat])
        .addTo(map);
    } else {
      streetViewMarkerRef.current.setLngLat([lon, lat]);
      const cone = streetViewMarkerRef.current
        .getElement()
        .querySelector('[data-cone="1"]');
      if (cone) {
        cone.setAttribute('transform', `rotate(${Math.round(bearing)} 32 32)`);
      }
    }
  }, [styleLoaded, streetViewCamera]);
}
