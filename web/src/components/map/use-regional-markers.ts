import { useEffect, type RefObject } from 'react';
import { Marker, type Map } from 'maplibre-gl';
import type { AutobahnWebcam, RegionalSnapshots } from '@/lib/feeds/regional';
import { mapIconSvg } from './map-icons';

export function useRegionalMarkers(
  mapRef: RefObject<Map | null>,
  ready: boolean,
  regional: RegionalSnapshots | undefined,
  showTraffic: boolean,
  showMobility: boolean,
  pickMode: 'origin' | 'destination' | null,
  onSelectCamera: (camera: AutobahnWebcam) => void
) {
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !regional) return;
    const markers: Marker[] = [];
    if (showTraffic) {
      for (const camera of regional.traffic?.items ?? []) {
        if (camera.kind !== 'webcam') continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'rounded-full border border-white bg-sky-800 p-2 text-white shadow';
        button.innerHTML = mapIconSvg('webcam');
        button.setAttribute('aria-label', `Webcam öffnen: ${camera.title}`);
        button.addEventListener('click', (event) => {
          if (pickMode) return;
          event.stopPropagation();
          onSelectCamera(camera);
        });
        markers.push(new Marker({ element: button }).setLngLat([camera.lon, camera.lat]).addTo(map));
      }
    }

    if (showMobility) {
      for (const { properties: site } of regional.mobility?.features ?? []) {
        const marker = document.createElement('span');
        marker.className = 'pointer-events-none rounded-full border border-white bg-teal-900 px-2 py-1 text-[10px] font-bold text-white shadow';
        marker.textContent = site.kind === 'charging' ? '⚡' : '⇄';
        marker.title = site.name;
        markers.push(new Marker({ element: marker }).setLngLat([site.lon, site.lat]).addTo(map));
      }
    }

    return () => { markers.forEach((marker) => marker.remove()); };
  }, [mapRef, ready, regional, showTraffic, showMobility, pickMode, onSelectCamera]);
}
