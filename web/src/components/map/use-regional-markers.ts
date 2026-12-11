import { useEffect, type RefObject } from 'react';
import { Marker, type Map, type MapLayerMouseEvent, type GeoJSONSource } from 'maplibre-gl';
import type { MapLayerVisibility } from '@/lib/types';
import { pointLayers, type MapPoint } from '@/lib/map/focus';
import { mapIconSvg } from './map-icons';

const CHARGER_SOURCE = 'regional-ev-chargers';
const CLUSTERS = 'regional-ev-clusters';
const COUNTS = 'regional-ev-counts';
const markerStyle = {
  sharing: { icon: 'sharing', color: '#6d28d9', label: 'Sharing' },
  bike: { icon: 'bike', color: '#047857', label: 'Fahrradzähler' },
  event: { icon: 'event', color: '#9d174d', label: 'Veranstaltungen' },
  gauge: { icon: 'gauge', color: '#0369a1', label: 'Pegel' },
  transit: { icon: 'swu', color: '#1d4ed8', label: 'Haltestelle' },
} as const;

export function useRegionalMarkers({
  mapRef, ready, points, layers, pickModeRef, selectPoint,
}: {
  mapRef: RefObject<Map | null>;
  ready: boolean;
  points: MapPoint[];
  layers: MapLayerVisibility;
  pickModeRef: RefObject<'origin' | 'destination' | null>;
  selectPoint: (id: string) => void;
}) {
  const { sharing, bikeCounters, events, water, transit, evChargers } = layers;

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const visible = { sharing, bikeCounters, events, water, transit };
    const markers: Marker[] = [];

    for (const point of points) {
      if (point.kind === 'charger') continue;
      const key = pointLayers[point.kind] as keyof typeof visible;
      if (!visible[key]) continue;
      const style = markerStyle[point.kind];
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'grid size-8 cursor-pointer place-items-center rounded-full border-2 border-white text-white shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 [&>svg]:size-4';
      button.style.backgroundColor = style.color;
      button.innerHTML = mapIconSvg(style.icon);
      button.title = point.title;
      button.setAttribute('aria-label', `${style.label}: ${point.title}`);
      button.addEventListener('click', (event) => {
        if (pickModeRef.current) return;
        event.stopPropagation();
        selectPoint(point.id);
      });
      markers.push(new Marker({ element: button }).setLngLat([point.lon, point.lat]).addTo(map));
    }

    return () => { markers.forEach((marker) => marker.remove()); };
  }, [mapRef, ready, points, sharing, bikeCounters, events, water, transit, pickModeRef, selectPoint]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !evChargers) return;
    map.addSource(CHARGER_SOURCE, {
      type: 'geojson',
      cluster: true,
      clusterRadius: 38,
      clusterMaxZoom: 15,
      data: {
        type: 'FeatureCollection',
        features: points.filter((point) => point.kind === 'charger').map(({ id, lon, lat, state }) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [lon, lat] },
          properties: { id, state: state ?? 'unknown' },
        })),
      },
    });
    map.addLayer({
      id: CLUSTERS, type: 'circle', source: CHARGER_SOURCE, filter: ['has', 'point_count'],
      paint: {
        'circle-radius': ['step', ['get', 'point_count'], 13, 30, 16, 100, 20],
        'circle-color': '#0f6258', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2,
      },
    });
    map.addLayer({
      id: COUNTS, type: 'symbol', source: CHARGER_SOURCE, filter: ['has', 'point_count'],
      layout: { 'text-field': '{point_count_abbreviated}', 'text-size': 12, 'text-allow-overlap': true },
      paint: { 'text-color': '#fff' },
    });
    map.addLayer({
      id: CHARGER_SOURCE, type: 'circle', source: CHARGER_SOURCE, filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-radius': 7,
        'circle-color': ['match', ['get', 'state'], 'available', '#0f766e', 'occupied', '#b45309', '#64748b'],
        'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5,
      },
    });

    const clickCharger = (event: MapLayerMouseEvent) => {
      if (pickModeRef.current) return;
      const id = event.features?.[0]?.properties?.id;
      if (typeof id === 'string') selectPoint(id);
    };
    const clickCluster = (event: MapLayerMouseEvent) => {
      if (pickModeRef.current) return;
      const feature = event.features?.[0];
      if (!feature || feature.geometry.type !== 'Point') return;
      const { coordinates } = feature.geometry;
      const source = map.getSource<GeoJSONSource>(CHARGER_SOURCE);
      if (!source) return;
      void source.getClusterExpansionZoom(feature.properties.cluster_id).then((zoom) => {
        if (map.getSource(CHARGER_SOURCE) === source) {
          map.easeTo({ center: [coordinates[0], coordinates[1]], zoom });
        }
      }).catch(() => undefined);
    };
    const enter = () => { if (!pickModeRef.current) map.getCanvas().style.cursor = 'pointer'; };
    const leave = () => { map.getCanvas().style.cursor = pickModeRef.current ? 'crosshair' : ''; };

    map.on('click', CHARGER_SOURCE, clickCharger);
    map.on('click', CLUSTERS, clickCluster);
    for (const layer of [CHARGER_SOURCE, CLUSTERS]) {
      map.on('mouseenter', layer, enter);
      map.on('mouseleave', layer, leave);
    }
    return () => {
      map.off('click', CHARGER_SOURCE, clickCharger);
      map.off('click', CLUSTERS, clickCluster);
      for (const layer of [CHARGER_SOURCE, COUNTS, CLUSTERS]) {
        map.off('mouseenter', layer, enter);
        map.off('mouseleave', layer, leave);
        if (map.getLayer(layer)) map.removeLayer(layer);
      }
      if (map.getSource(CHARGER_SOURCE)) map.removeSource(CHARGER_SOURCE);
      leave();
    };
  }, [mapRef, ready, evChargers, points, pickModeRef, selectPoint]);
}
