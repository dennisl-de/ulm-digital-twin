import { useEffect, type RefObject } from 'react';
import { Marker, type Map } from 'maplibre-gl';
import type { TwinSnapshot } from '@/lib/types';

const CHARGER_SOURCE = 'regional-ev-chargers';

export function useRegionalMarkers(
  mapRef: RefObject<Map | null>,
  ready: boolean,
  mobility: NonNullable<TwinSnapshot['regional']>['mobility'],
  showMobility: boolean,
  chargers: TwinSnapshot['evChargers'],
  showChargers: boolean,
) {
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !mobility || !showMobility) return;
    const markers: Marker[] = [];
    for (const { properties: site } of mobility.features) {
      if (site.kind !== 'sharing') continue;
      const marker = document.createElement('span');
      marker.className = 'pointer-events-none rounded-full border border-white bg-teal-900 px-2 py-1 text-[10px] font-bold text-white shadow';
      marker.textContent = '⇄';
      marker.title = site.name;
      markers.push(new Marker({ element: marker }).setLngLat([site.lon, site.lat]).addTo(map));
    }
    return () => { markers.forEach((marker) => marker.remove()); };
  }, [mapRef, ready, mobility, showMobility]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !showChargers || !chargers?.locations.length) return;
    map.addSource(CHARGER_SOURCE, {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: chargers.locations.map(({ lon, lat, availableCount, occupiedCount }) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [lon, lat] },
          properties: { available: availableCount > 0, known: occupiedCount > 0 },
        })),
      },
    });
    map.addLayer({
      id: CHARGER_SOURCE,
      type: 'circle',
      source: CHARGER_SOURCE,
      minzoom: 11,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 3, 17, 7],
        'circle-color': ['case', ['get', 'available'], '#0f766e', ['get', 'known'], '#d97706', '#64748b'],
        'circle-stroke-color': '#fff',
        'circle-stroke-width': 1,
      },
    });
    return () => {
      if (map.getLayer(CHARGER_SOURCE)) map.removeLayer(CHARGER_SOURCE);
      if (map.getSource(CHARGER_SOURCE)) map.removeSource(CHARGER_SOURCE);
    };
  }, [mapRef, ready, chargers, showChargers]);
}
