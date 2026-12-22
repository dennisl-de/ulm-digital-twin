'use client';

import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { GeoJSONSource, Map as MLMap } from 'maplibre-gl';
import {
  cleanLineLabel,
  getTripCorridorCoords,
  interpolateVehicles,
  prepareSegments,
  shortStopName,
  type PrecomputedSegment,
} from '@/lib/transit/interpolate';
import { buildVehicle3DFeatures, registerAllSprites, resolveDynamicSprite } from '@/components/map-sprites';
import type {
  FuelKind, FullTripDetail, InterpolatedVehicle, LayerId,
  LayerResponse, LiveVehiclesResponse, SelectedEntity, TransitStopItem,
} from '@/lib/types';

type SourceCacheEntry = readonly unknown[];

const ULM_CENTER: [number, number] = [9.9916, 48.3975];
const MAX_BOUNDS: [[number, number], [number, number]] = [[9.55, 48.12], [10.45, 48.68]];
const STYLES = {
  light2d: 'https://tiles.openfreemap.org/styles/positron',
  dark2d: 'https://tiles.openfreemap.org/styles/dark',
  liberty3d: 'https://tiles.openfreemap.org/styles/liberty',
} as const;
const DOP20_BY = 'https://geoservices.bayern.de/od/wms/dop/v1/dop20?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&FORMAT=image/jpeg&TRANSPARENT=false&LAYERS=by_dop20c&CRS=EPSG:3857&STYLES=&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-3857}';
const DOP20_BW = 'https://owsproxy.lgl-bw.de/owsproxy/ows/WMS_LGL-BW_ATKIS_DOP_20_C?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&FORMAT=image/png&TRANSPARENT=true&LAYERS=IMAGES_DOP_20_RGB&CRS=EPSG:3857&STYLES=&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-3857}';
const RAINVIEWER_HOST = 'https://tilecache.rainviewer.com';
const RADAR_PATH_RE = /^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const BASEMAP_NAME_RE = /(?:["{])(?:name|name:latin|name:en|name_en)(?:["}])/;
const EMPTY_FC: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

const LAYER_CAMERA_FOCUS: Partial<Record<LayerId | 'all', { center: [number, number]; zoom: number }>> = {
  all: { center: [9.9916, 48.398], zoom: 13.3 },
  transit: { center: [9.9916, 48.3975], zoom: 13.5 },
  traffic: { center: [9.9916, 48.3975], zoom: 13.1 },
  parking: { center: [9.9922, 48.3985], zoom: 14.2 },
  fuel: { center: [9.9916, 48.3975], zoom: 12.6 },
  charging: { center: [9.9916, 48.3975], zoom: 13.0 },
  bikes: { center: [9.982, 48.398], zoom: 13.2 },
  weather: { center: [9.9916, 48.3975], zoom: 11.2 },
  water: { center: [9.993, 48.382], zoom: 12.1 },
  air: { center: [9.985, 48.395], zoom: 11.5 },
  airspace: { center: [9.9916, 48.3975], zoom: 10.4 },
  roadworks: { center: [9.9916, 48.404], zoom: 12.3 },
  iot: { center: [9.991, 48.399], zoom: 13.6 },
};

const INTERACTIVE_LAYERS = [
  'vehicles-model', 'vehicles-arrow', 'vehicles-3d-layer',
  'trip-stop-pts', 'transit-stops-pts',
  'parking-pts', 'fuel-pts', 'charging-pts', 'bikes-pts',
  'water-pts', 'air-pts', 'airspace-pts', 'rw-pts-layer', 'rw-lines-layer', 'traffic-lines-layer', 'iot-pts',
];
const HOVER_LAYERS = [...INTERACTIVE_LAYERS, 'charging-clusters'];
const CUSTOM_SOURCE_IDS = new Set([
  'dop20-by', 'dop20-bw', 'rain-radar',
  'traffic-lines', 'rw-lines', 'rw-pts',
  'trip-corridor', 'selected-halo-src', 'transit-stops-src', 'trip-stops-src',
  'charging-src', 'parking-src', 'fuel-src',
  'bikes-src', 'water-src', 'air-src', 'iot-src',
  'vehicles-3d-src', 'vehicles-src', 'airspace-src',
]);

function localizeBasemapLabels(map: MLMap) {
  const layers = map.getStyle().layers ?? [];
  for (const l of layers) {
    if (l.type !== 'symbol') continue;
    if (CUSTOM_SOURCE_IDS.has(l.source)) continue;
    if (/shield/i.test(l.id)) continue;
    const tf = l.layout?.['text-field'];
    if (tf == null) continue;
    const tfStr = JSON.stringify(tf);
    if (tfStr.includes('name:de') || tfStr.includes('name_de') || /\bref\b/.test(tfStr)) continue;
    if (!BASEMAP_NAME_RE.test(tfStr)) continue;
    try {
      map.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:de'], ['get', 'name']]);
    } catch {
      // Ignore basemap layers whose text-field cannot be overridden.
    }
  }
}

interface MapStageProps {
  dark: boolean; is3D: boolean; aerial: boolean; fuelKind: FuelKind;
  activeLayer: LayerId | null; visibleLayers: Set<LayerId>;
  vehiclesData: LiveVehiclesResponse | null;
  activeStops: TransitStopItem[];
  layerData: Partial<Record<LayerId, LayerResponse>>;
  selected: SelectedEntity | null;
  selectedTrip: FullTripDetail | null;
  radarFramePath: string | null;
  userPos: { lon: number; lat: number } | null;
  flyToUserSeq: number; focusSeq: number;
  panTarget: { lon: number; lat: number; zoom?: number; seq: number } | null;
  onSelect: (entity: SelectedEntity | null) => void;
  onActiveVehicleCount: (count: number) => void;
}

export function MapStage(props: MapStageProps) {
  const { dark, is3D, aerial, fuelKind, activeLayer, visibleLayers, vehiclesData, activeStops, layerData, selected, selectedTrip, radarFramePath, userPos, flyToUserSeq, focusSeq, panTarget } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const readyRef = useRef(false);
  const preparedRef = useRef<PrecomputedSegment[]>([]);
  const latestVehiclesRef = useRef<Map<string, InterpolatedVehicle>>(new Map());
  const stateRef = useRef({ ...props });
  stateRef.current = { ...props };
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const styleHandlerRef = useRef<(() => void) | null>(null);
  const currentRadarTileRef = useRef<string | null>(null);
  const lastDataRef = useRef<Map<string, SourceCacheEntry>>(new Map());
  const lastHaloKeyRef = useRef('');
  const had3DDataRef = useRef(false);
  const lastCountRef = useRef(-1);

  useEffect(() => {
    preparedRef.current = vehiclesData ? prepareSegments(vehiclesData.segments) : [];
  }, [vehiclesData]);

  const setupSourcesAndLayers = (map: MLMap) => {
    const { dark: isDark, is3D: in3D } = stateRef.current;
    registerAllSprites(map);
    localizeBasemapLabels(map);
    const firstSymbol = map.getStyle().layers?.find((l) => l.type === 'symbol')?.id;
    const halo = isDark ? '#0b1117' : '#ffffff';
    const ink = isDark ? '#f1f5f9' : '#0f172a';

    // 1. Optional DOP20 Aerial
    for (const [src, lid, url] of [['dop20-by', 'dop20-by-layer', DOP20_BY], ['dop20-bw', 'dop20-bw-layer', DOP20_BW]] as const) {
      if (!map.getSource(src)) {
        map.addSource(src, { type: 'raster', tiles: [url], tileSize: 256, maxzoom: 19 });
        map.addLayer({ id: lid, type: 'raster', source: src, layout: { visibility: 'none' } }, firstSymbol);
      }
    }

    // 2. Traffic & Roadworks
    if (!map.getSource('traffic-lines')) {
      map.addSource('traffic-lines', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'traffic-lines-layer', type: 'line', source: 'traffic-lines',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['match', ['get', 'severity'], 'jam', '#e11d48', 'slow', '#f59e0b', '#10b981'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.8, 15, 6.5],
          'line-opacity': ['match', ['get', 'severity'], 'free', 0.45, 0.88],
        },
      });
    }
    if (!map.getSource('rw-lines')) {
      map.addSource('rw-lines', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'rw-lines-layer', type: 'line', source: 'rw-lines',
        layout: { 'line-cap': 'round' },
        paint: {
          'line-color': ['match', ['get', 'severity'], 'closure', '#e11d48', '#d97706'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3.5, 15, 7], 'line-opacity': 0.85,
        },
      });
    }
    if (!map.getSource('rw-pts')) {
      map.addSource('rw-pts', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'rw-pts-layer', type: 'symbol', source: 'rw-pts',
        layout: {
          'icon-image': ['match', ['get', 'severity'], 'closure', 'pin-closure', 'nina', 'pin-closure', 'pin-roadwork'],
          'icon-size': 0.72, 'icon-allow-overlap': false, 'icon-padding': 4, 'symbol-sort-key': ['get', 'sortKey'],
        },
      });
    }

    // 3. Selected Vehicle Full Route (BEFORE stop dots & labels so lines never slice across text)
    if (!map.getSource('trip-corridor')) {
      map.addSource('trip-corridor', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'trip-corridor-casing', type: 'line', source: 'trip-corridor',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': halo, 'line-width': 8, 'line-opacity': 0.92 },
      });
      map.addLayer({
        id: 'trip-corridor-line', type: 'line', source: 'trip-corridor',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': 4.2, 'line-opacity': 0.96 },
      });
    }

    // 4. Selection Halo (below both transit-stops-pts and vehicles-3d-layer)
    if (!map.getSource('selected-halo-src')) {
      map.addSource('selected-halo-src', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'selected-halo-layer', type: 'circle', source: 'selected-halo-src',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 14, 14, 20, 17, 26],
          'circle-color': ['get', 'color'],
          'circle-opacity': isDark ? 0.28 : 0.2,
          'circle-stroke-width': 2.5,
          'circle-stroke-color': ['get', 'color'],
          'circle-stroke-opacity': 0.9,
        },
      });
    }

    // 5. Ambient Bus & Tram Stops (hub hierarchy + variable-anchor collision avoidance)
    if (!map.getSource('transit-stops-src')) {
      map.addSource('transit-stops-src', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'transit-stops-pts', type: 'circle', source: 'transit-stops-src', minzoom: 13.8,
        paint: {
          'circle-radius': [
            'interpolate', ['linear'], ['zoom'],
            13.8, ['case', ['get', 'isHub'], 5, 3.2],
            16, ['case', ['get', 'isHub'], 8, 5.2],
          ],
          'circle-color': isDark ? '#0f1722' : '#ffffff',
          'circle-stroke-width': ['case', ['get', 'isHub'], 2.8, 1.8],
          'circle-stroke-color': '#059669',
        },
      });
      map.addLayer({
        id: 'transit-stops-lbl', type: 'symbol', source: 'transit-stops-src', minzoom: 14.5,
        layout: {
          'text-field': ['get', 'shortName'],
          'text-size': ['case', ['get', 'isHub'], 11, 10],
          'text-font': ['Noto Sans Bold'],
          'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
          'text-radial-offset': 0.9,
          'text-allow-overlap': false,
          'text-padding': 4,
          'symbol-sort-key': ['get', 'sortKey'],
        },
        paint: { 'text-color': ink, 'text-halo-color': halo, 'text-halo-width': 1.8 },
      });
    }

    // 6. Selected Trip Station Nodes & Labels
    if (!map.getSource('trip-stops-src')) {
      map.addSource('trip-stops-src', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'trip-stop-pts', type: 'circle', source: 'trip-stops-src',
        paint: {
          'circle-radius': ['case', ['get', 'isNext'], 7.5, ['get', 'isTerminal'], 7, ['get', 'passed'], 3.8, 5.2],
          'circle-color': ['case', ['get', 'isTerminal'], ['get', 'color'], ['get', 'passed'], '#94a3b8', isDark ? '#0f1722' : '#ffffff'],
          'circle-stroke-width': ['case', ['get', 'isNext'], 3.5, ['get', 'isTerminal'], 2.5, ['get', 'passed'], 1.2, 2.4],
          'circle-stroke-color': ['case', ['get', 'isTerminal'], '#ffffff', ['get', 'passed'], halo, ['get', 'color']],
          'circle-opacity': ['case', ['get', 'passed'], 0.65, 1],
        },
      });
      map.addLayer({
        id: 'trip-stop-lbl', type: 'symbol', source: 'trip-stops-src',
        layout: {
          'text-field': ['get', 'shortName'], 'text-size': ['case', ['get', 'isNext'], 11.5, ['get', 'isTerminal'], 11.5, 10],
          'text-font': ['Noto Sans Bold'], 'text-radial-offset': 0.9, 'text-variable-anchor': ['right', 'left', 'top', 'bottom'],
          'text-allow-overlap': false, 'symbol-sort-key': ['get', 'sortKey'],
        },
        paint: { 'text-color': ['case', ['get', 'passed'], '#64748b', ink], 'text-halo-color': halo, 'text-halo-width': 2 },
      });
    }

    // 7. EV Charging & Sharing (clean compact clusters)
    if (!map.getSource('charging-src')) {
      map.addSource('charging-src', { type: 'geojson', data: EMPTY_FC, cluster: true, clusterMaxZoom: 14, clusterRadius: 46 });
      map.addLayer({
        id: 'charging-clusters', type: 'circle', source: 'charging-src', filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#059669',
          'circle-radius': ['step', ['get', 'point_count'], 13, 15, 16, 50, 20],
          'circle-stroke-width': 2.2, 'circle-stroke-color': '#ffffff',
        },
      });
      map.addLayer({
        id: 'charging-cluster-count', type: 'symbol', source: 'charging-src', filter: ['has', 'point_count'],
        layout: { 'text-field': '{point_count_abbreviated}', 'text-size': 11, 'text-font': ['Noto Sans Bold'], 'text-allow-overlap': true },
        paint: { 'text-color': '#ffffff' },
      });
      map.addLayer({
        id: 'charging-pts', type: 'symbol', source: 'charging-src', filter: ['!', ['has', 'point_count']],
        layout: { 'icon-image': ['match', ['get', 'kind'], 'sharing', 'pin-sharing', 'pin-ev'], 'icon-size': 0.72, 'icon-allow-overlap': false },
      });
    }

    // 8. Dynamic Retina Pills (Parking & Fuel)
    for (const [srcId, lid, allowOverlap] of [['parking-src', 'parking-pts', true], ['fuel-src', 'fuel-pts', false]] as const) {
      if (map.getSource(srcId)) continue;
      map.addSource(srcId, { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: lid, type: 'symbol', source: srcId,
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 10.5, 0.72, 13.5, 0.88, 15.5, 1.0],
          'icon-allow-overlap': allowOverlap, 'icon-padding': 2, 'symbol-sort-key': ['get', 'sortKey'],
        },
      });
    }

    // 9. Standard POI layers (collision-managed for crisp Alle view)
    for (const [srcId, lid] of [['bikes-src', 'bikes-pts'], ['water-src', 'water-pts'], ['air-src', 'air-pts'], ['iot-src', 'iot-pts']] as const) {
      if (map.getSource(srcId)) continue;
      map.addSource(srcId, { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: lid, type: 'symbol', source: srcId,
        layout: {
          'icon-image': ['get', 'icon'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 10.5, 0.64, 14, 0.82],
          'icon-allow-overlap': false, 'icon-padding': 3,
          'text-field': ['get', 'label'], 'text-size': 10.5, 'text-font': ['Noto Sans Bold'],
          'text-offset': [0, 1.45], 'text-anchor': 'top', 'text-allow-overlap': false,
        },
        paint: { 'text-color': ink, 'text-halo-color': halo, 'text-halo-width': 1.8 },
      });
    }

    // 10. Live 3D & 2D Vehicles (tight halo ONLY when delaySec > 300 -> zero Pünktlich contradiction!)
    if (!map.getSource('vehicles-3d-src')) {
      map.addSource('vehicles-3d-src', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'vehicles-3d-layer', type: 'fill-extrusion', source: 'vehicles-3d-src',
        layout: { visibility: in3D ? 'visible' : 'none' },
        paint: { 'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-opacity': 0.96 },
      });
    }
    if (!map.getSource('vehicles-src')) {
      map.addSource('vehicles-src', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'vehicles-delay', type: 'circle', source: 'vehicles-src',
        filter: ['>', ['get', 'delaySec'], 300],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 9, 15, 13],
          'circle-color': 'rgba(225,29,72,0.12)', 'circle-stroke-width': 1.8, 'circle-stroke-color': '#e11d48', 'circle-stroke-opacity': 0.72,
        },
      });
      map.addLayer({
        id: 'vehicles-arrow', type: 'symbol', source: 'vehicles-src', maxzoom: 13.6,
        layout: {
          'icon-image': 'veh-arrow',
          'icon-size': ['match', ['get', 'mode'], 'highspeed_rail', 0.92, 'regional_rail', 0.84, 'tram', 0.8, 0.7],
          'icon-rotate': ['get', 'bearing'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true,
        },
        paint: { 'icon-color': ['get', 'color'] },
      });
      map.addLayer({
        id: 'vehicles-model', type: 'symbol', source: 'vehicles-src', minzoom: 13.6,
        layout: {
          visibility: in3D ? 'none' : 'visible',
          'icon-image': [
            'case',
            ['!=', ['get', 'colorHex'], ''],
            ['concat', 'model:', ['get', 'mode'], ':', ['get', 'colorHex']],
            ['match', ['get', 'mode'], 'tram', 'model-tram', 'highspeed_rail', 'model-ice', 'regional_rail', 'model-regio', 'coach', 'model-coach', 'model-bus'],
          ],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 13.6, 0.52, 16, 0.8, 18, 1.05],
          'icon-rotate': ['get', 'bearing'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true,
        },
      });
      map.addLayer({
        id: 'vehicles-lbl', type: 'symbol', source: 'vehicles-src', minzoom: 11.4,
        layout: {
          'text-field': ['get', 'line'], 'text-size': 10, 'text-font': ['Noto Sans Bold'],
          'text-offset': ['interpolate', ['linear'], ['zoom'], 11.4, ['literal', [0, 1.55]], 15.5, ['literal', [0, 2.0]], 18, ['literal', [0, 2.4]]],
          'text-allow-overlap': false, 'text-padding': 2,
        },
        paint: { 'text-color': ['get', 'color'], 'text-halo-color': halo, 'text-halo-width': 1.8 },
      });
    }

    // 11. Airspace
    if (!map.getSource('airspace-src')) {
      map.addSource('airspace-src', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'airspace-pts', type: 'symbol', source: 'airspace-src',
        layout: { 'icon-image': ['case', ['get', 'isRescue'], 'heli-icon', 'plane-icon'], 'icon-size': ['case', ['get', 'isRescue'], 0.9, 0.82], 'icon-rotate': ['get', 'heading'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true },
        paint: { 'icon-color': ['case', ['get', 'isRescue'], '#dc2626', ink] },
      });
    }

    readyRef.current = true;
  };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current, style: dark ? STYLES.dark2d : STYLES.light2d,
      center: ULM_CENTER, zoom: 13.5, pitch: 0, bearing: 0, minZoom: 9.5, maxZoom: 18.5,
      maxBounds: MAX_BOUNDS, attributionControl: { compact: true },
    });
    mapRef.current = map;

    const collapseAttributionOnMobile = () => {
      if (typeof window === 'undefined' || window.innerWidth >= 640) return;
      const attrib = map.getContainer().querySelector('.maplibregl-ctrl-attrib');
      if (attrib?.classList.contains('maplibregl-compact')) {
        attrib.classList.remove('maplibregl-compact-show');
        attrib.setAttribute('open', '');
      }
    };
    collapseAttributionOnMobile();

    map.on('styleimagemissing', (e) => resolveDynamicSprite(map, e.id));

    let hoverRafId = 0;
    let pendingHoverPoint: maplibregl.Point | null = null;
    map.on('mousemove', (e) => {
      if (!readyRef.current) return;
      pendingHoverPoint = e.point;
      if (hoverRafId) return;
      hoverRafId = requestAnimationFrame(() => {
        hoverRafId = 0;
        if (!readyRef.current || !pendingHoverPoint || mapRef.current !== map) return;
        const pt = pendingHoverPoint;
        pendingHoverPoint = null;
        const activeIds = HOVER_LAYERS.filter((l) => Boolean(map.getLayer(l)));
        map.getCanvas().style.cursor = activeIds.length && map.queryRenderedFeatures(pt, { layers: activeIds }).length ? 'pointer' : '';
      });
    });

    map.on('click', async (e) => {
      if (!readyRef.current) return;
      const clusters = map.getLayer('charging-clusters') ? map.queryRenderedFeatures(e.point, { layers: ['charging-clusters'] }) : [];
      if (clusters.length) {
        const cid = clusters[0].properties?.cluster_id;
        const src = map.getSource('charging-src') as GeoJSONSource | undefined;
        if (cid != null && src) {
          try {
            const zoom = await src.getClusterExpansionZoom(Number(cid));
            if (!readyRef.current || mapRef.current !== map) return;
            map.easeTo({ center: (clusters[0].geometry as GeoJSON.Point).coordinates as [number, number], zoom, duration: 400 });
          } catch {
            // Ignore stale cluster expansion requests during style switches or unmount.
          }
          return;
        }
      }
      const hits = map.queryRenderedFeatures(e.point, { layers: INTERACTIVE_LAYERS.filter((l) => Boolean(map.getLayer(l))) });
      const { layerData: data, activeStops: stops, onSelect: pick } = stateRef.current;
      if (!hits.length) return pick(null);

      const lid = hits[0].layer.id;
      const id = String(hits[0].properties?.id ?? '');
      if (lid === 'vehicles-model' || lid === 'vehicles-arrow' || lid === 'vehicles-3d-layer') {
        const v = latestVehiclesRef.current.get(id); if (v) pick({ kind: 'vehicle', data: v });
      } else if (lid === 'transit-stops-pts' || lid === 'trip-stop-pts') {
        const name = String(hits[0].properties?.name ?? '');
        const st = stops.find((x) => x.id === id || x.name.toLowerCase() === name.toLowerCase());
        if (st) pick({ kind: 'stop', data: st });
        else if (name) {
          const [lon, lat] = (hits[0].geometry as GeoJSON.Point).coordinates;
          pick({ kind: 'stop', data: { id: id || name, name, shortName: shortStopName(name), lat, lon, lines: [], isHub: Boolean(hits[0].properties?.isHub), departures: [], nextEtaSec: null, nextLine: null, nextColor: null, nextDest: null } });
        }
      } else if (lid === 'traffic-lines-layer') {
        const c = data.traffic?.traffic?.corridors.find((x) => x.id === id); if (c) pick({ kind: 'traffic', data: c });
      } else if (lid === 'parking-pts') {
        const g = data.parking?.parking?.find((x) => x.id === id); if (g) pick({ kind: 'parking', data: g });
      } else if (lid === 'fuel-pts') {
        const f = data.fuel?.fuel; const s = f?.stations.find((x) => x.id === id);
        if (s && f) pick({ kind: 'fuel', data: s, medianE10: f.medianE10, medianE5: f.medianE5, medianDiesel: f.medianDiesel, advice: f.advice });
      } else if (lid === 'charging-pts') {
        const c = data.charging?.charging?.find((x) => x.id === id); if (c) pick({ kind: 'charging', data: c });
      } else if (lid === 'bikes-pts') {
        const b = data.bikes?.bikes?.find((x) => x.id === id); if (b) pick({ kind: 'bike', data: b });
      } else if (lid === 'water-pts') {
        const w = data.water?.water?.find((x) => x.id === id); if (w) pick({ kind: 'water', data: w });
      } else if (lid === 'air-pts') {
        const a = data.air?.air?.stations.find((x) => x.id === id); if (a) pick({ kind: 'air', data: a });
      } else if (lid === 'airspace-pts') {
        const ac = data.airspace?.airspace?.find((x) => x.hex === id); if (ac) pick({ kind: 'aircraft', data: ac });
      } else if (lid === 'rw-pts-layer' || lid === 'rw-lines-layer') {
        const r = data.roadworks?.roadworks?.find((x) => x.id === id); if (r) pick({ kind: 'roadwork', data: r });
      } else if (lid === 'iot-pts') {
        const n = data.iot?.iot?.nodes.find((x) => x.id === id); if (n) pick({ kind: 'iot', data: n });
      }
    });

    map.on('load', () => {
      if (mapRef.current !== map) return;
      collapseAttributionOnMobile();
      setupSourcesAndLayers(map);
      const s = stateRef.current;
      syncAllLayers(map, s.activeLayer, s.visibleLayers, s.layerData, s.activeStops, s.aerial, s.dark, s.fuelKind, s.radarFramePath, currentRadarTileRef, lastDataRef);
      syncSelectedHalo(map, s.selected, s.visibleLayers, latestVehiclesRef.current, lastHaloKeyRef);
      syncSelectedTrip(map, s.selected, s.selectedTrip, s.vehiclesData, lastDataRef);
    });

    let rafId = 0, lastTick = 0;
    const tick = (ts: number) => {
      rafId = requestAnimationFrame(tick);
      if (document.hidden || !readyRef.current) return;
      if (ts - lastTick < (map.getZoom() >= 13.5 ? 55 : 130)) return;
      lastTick = ts;
      const src = map.getSource('vehicles-src') as GeoJSONSource | undefined;
      if (!src) return;
      const src3d = map.getSource('vehicles-3d-src') as GeoJSONSource | undefined;
      if (!stateRef.current.visibleLayers.has('transit') || preparedRef.current.length === 0) {
        if (latestVehiclesRef.current.size > 0) { latestVehiclesRef.current.clear(); src.setData(EMPTY_FC); }
        if (had3DDataRef.current && src3d) { src3d.setData(EMPTY_FC); had3DDataRef.current = false; }
        if (stateRef.current.selected?.kind === 'vehicle' && !stateRef.current.visibleLayers.has('transit')) {
          syncSelectedHalo(map, stateRef.current.selected, stateRef.current.visibleLayers, latestVehiclesRef.current, lastHaloKeyRef);
        }
        return;
      }
      const active = interpolateVehicles(preparedRef.current, Date.now());
      const nextMap = new Map<string, InterpolatedVehicle>();
      const features: GeoJSON.Feature<GeoJSON.Point>[] = new Array(active.length);
      for (let i = 0; i < active.length; i++) {
        const v = active[i]; nextMap.set(v.id, v);
        const colorHex = HEX_COLOR_RE.test(v.color) ? v.color.slice(1).toLowerCase() : '';
        features[i] = {
          type: 'Feature', geometry: { type: 'Point', coordinates: [v.lon, v.lat] },
          properties: { id: v.id, mode: v.mode, line: cleanLineLabel(v.line), color: v.color, colorHex, bearing: v.bearing, delaySec: v.delaySec },
        };
      }
      latestVehiclesRef.current = nextMap;
      src.setData({ type: 'FeatureCollection', features });
      if (stateRef.current.selected?.kind === 'vehicle') {
        syncSelectedHalo(map, stateRef.current.selected, stateRef.current.visibleLayers, nextMap, lastHaloKeyRef);
      }
      if (stateRef.current.is3D && src3d) {
        src3d.setData({ type: 'FeatureCollection', features: buildVehicle3DFeatures(active) }); had3DDataRef.current = true;
      } else if (had3DDataRef.current && src3d) {
        src3d.setData(EMPTY_FC); had3DDataRef.current = false;
      }
      if (active.length !== lastCountRef.current) {
        lastCountRef.current = active.length; stateRef.current.onActiveVehicleCount(active.length);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (hoverRafId) { cancelAnimationFrame(hoverRafId); hoverRafId = 0; }
      if (styleHandlerRef.current) { map.off('style.load', styleHandlerRef.current); styleHandlerRef.current = null; }
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      currentRadarTileRef.current = null;
      had3DDataRef.current = false;
      lastCountRef.current = -1;
      lastDataRef.current.clear();
      lastHaloKeyRef.current = '';
      prevStyleRef.current = stateRef.current.dark ? STYLES.dark2d : STYLES.light2d;
      readyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const prevStyleRef = useRef<string>(dark ? STYLES.dark2d : STYLES.light2d);
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    const nextStyle = is3D ? STYLES.liberty3d : dark ? STYLES.dark2d : STYLES.light2d;
    if (nextStyle !== prevStyleRef.current) {
      if (styleHandlerRef.current) {
        map.off('style.load', styleHandlerRef.current);
        styleHandlerRef.current = null;
      }
      prevStyleRef.current = nextStyle;
      readyRef.current = false;
      currentRadarTileRef.current = null;
      had3DDataRef.current = false;
      lastDataRef.current.clear();
      lastHaloKeyRef.current = '';

      const onStyleLoad = () => {
        if (styleHandlerRef.current === onStyleLoad) styleHandlerRef.current = null;
        if (mapRef.current !== map) return;
        setupSourcesAndLayers(map);
        const s = stateRef.current;
        syncAllLayers(map, s.activeLayer, s.visibleLayers, s.layerData, s.activeStops, s.aerial, s.dark, s.fuelKind, s.radarFramePath, currentRadarTileRef, lastDataRef);
        syncSelectedHalo(map, s.selected, s.visibleLayers, latestVehiclesRef.current, lastHaloKeyRef);
        syncSelectedTrip(map, s.selected, s.selectedTrip, s.vehiclesData, lastDataRef);
      };
      styleHandlerRef.current = onStyleLoad;
      map.once('style.load', onStyleLoad);
      map.setStyle(nextStyle);
    } else if (readyRef.current) {
      if (map.getLayer('vehicles-3d-layer')) map.setLayoutProperty('vehicles-3d-layer', 'visibility', is3D ? 'visible' : 'none');
      if (map.getLayer('vehicles-model')) map.setLayoutProperty('vehicles-model', 'visibility', is3D ? 'none' : 'visible');
    }
    map.easeTo({ pitch: is3D ? 54 : 0, duration: 500 });
  }, [dark, is3D]);

  useEffect(() => {
    const map = mapRef.current; if (!map || !readyRef.current) return;
    syncAllLayers(map, activeLayer, visibleLayers, layerData, activeStops, aerial, dark, fuelKind, radarFramePath, currentRadarTileRef, lastDataRef);
  }, [activeLayer, visibleLayers, layerData, activeStops, aerial, dark, fuelKind, radarFramePath]);

  useEffect(() => {
    const map = mapRef.current; if (!map || focusSeq === 0) return;
    const preset = LAYER_CAMERA_FOCUS[activeLayer ?? 'all'];
    if (preset) map.easeTo({ center: preset.center, zoom: preset.zoom, duration: 600 });
  }, [focusSeq, activeLayer]);

  useEffect(() => {
    const map = mapRef.current; if (!map || !panTarget || panTarget.seq === 0) return;
    map.easeTo({ center: [panTarget.lon, panTarget.lat], zoom: panTarget.zoom ?? Math.max(map.getZoom(), 15), duration: 500 });
  }, [panTarget]);

  // Full selected vehicle route + crisp station circles & labels
  useEffect(() => {
    const map = mapRef.current; if (!map || !readyRef.current) return;
    syncSelectedTrip(map, selected, selectedTrip, vehiclesData, lastDataRef);
  }, [selected, selectedTrip, vehiclesData]);

  // Selection halo for active stop or live interpolated vehicle
  useEffect(() => {
    const map = mapRef.current; if (!map || !readyRef.current) return;
    syncSelectedHalo(map, selected, visibleLayers, latestVehiclesRef.current, lastHaloKeyRef);
  }, [selected, vehiclesData, visibleLayers]);

  useEffect(() => {
    const map = mapRef.current; if (!map || !userPos) return;
    if (!userMarkerRef.current) {
      const el = document.createElement('div');
      el.className = 'relative flex h-5 w-5 items-center justify-center';
      const ring = document.createElement('span'); ring.className = 'user-dot-ring absolute inset-0 rounded-full bg-sky-500/45';
      const dot = document.createElement('span'); dot.className = 'relative h-3.5 w-3.5 rounded-full border-2 border-white bg-sky-500 shadow-md';
      el.append(ring, dot);
      userMarkerRef.current = new maplibregl.Marker({ element: el }).setLngLat([userPos.lon, userPos.lat]).addTo(map);
    } else userMarkerRef.current.setLngLat([userPos.lon, userPos.lat]);
  }, [userPos]);

  useEffect(() => {
    const map = mapRef.current; if (!map || !userPos || flyToUserSeq === 0) return;
    if (userPos.lon >= MAX_BOUNDS[0][0] && userPos.lon <= MAX_BOUNDS[1][0] && userPos.lat >= MAX_BOUNDS[0][1] && userPos.lat <= MAX_BOUNDS[1][1]) {
      map.easeTo({ center: [userPos.lon, userPos.lat], zoom: 15.2, duration: 700 });
    }
  }, [flyToUserSeq, userPos]);

  return <div ref={containerRef} className="h-full w-full" aria-label="Interaktive Karte Ulm & Neu-Ulm" />;
}

const parkingTone = (isLive: boolean, pct: number | null) =>
  !isLive || pct === null ? 'slate' : pct >= 88 ? 'rose' : pct >= 68 ? 'amber' : 'green';

const sameDeps = (a: SourceCacheEntry | undefined, b: SourceCacheEntry): boolean =>
  Boolean(a && a.length === b.length && a.every((v, i) => Object.is(v, b[i])));

function updateSourceData(
  map: MLMap,
  cacheRef: React.MutableRefObject<Map<string, SourceCacheEntry>>,
  srcId: string,
  deps: SourceCacheEntry,
  build: () => GeoJSON.Feature[],
) {
  if (sameDeps(cacheRef.current.get(srcId), deps)) return;
  const src = map.getSource(srcId) as GeoJSONSource | undefined;
  if (!src) return;
  cacheRef.current.set(srcId, deps);
  src.setData({ type: 'FeatureCollection', features: build() });
}

function setAmbientStopExclusion(map: MLMap, shortNames: string[]) {
  const filter = shortNames.length > 0 ? (['!', ['in', ['get', 'shortName'], ['literal', shortNames]]] as never) : null;
  for (const lid of ['transit-stops-pts', 'transit-stops-lbl']) {
    if (map.getLayer(lid)) map.setFilter(lid, filter);
  }
}

function syncSelectedTrip(
  map: MLMap,
  selected: SelectedEntity | null,
  selectedTrip: FullTripDetail | null,
  vehiclesData: LiveVehiclesResponse | null,
  dataCache: React.MutableRefObject<Map<string, SourceCacheEntry>>,
) {
  if (selected?.kind !== 'vehicle') {
    updateSourceData(map, dataCache, 'trip-corridor', ['none'], () => []);
    updateSourceData(map, dataCache, 'trip-stops-src', ['none'], () => []);
    setAmbientStopExclusion(map, []);
    return;
  }

  const tripMatch = selectedTrip && selectedTrip.tripId === selected.data.tripId && selectedTrip.coords.length >= 2;
  if (tripMatch) {
    updateSourceData(map, dataCache, 'trip-corridor', ['detail', selectedTrip], () => [
      { type: 'Feature', geometry: { type: 'LineString', coordinates: selectedTrip.coords }, properties: { color: selectedTrip.color } },
    ]);
    updateSourceData(map, dataCache, 'trip-stops-src', ['detail', selectedTrip], () =>
      selectedTrip.stops.map((s, i) => {
        const isTerminal = i === 0 || i === selectedTrip.stops.length - 1;
        const isNext = Boolean(s.isNext);
        return {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
          properties: {
            id: `stop-${s.name}`, name: s.name, shortName: shortStopName(s.name),
            color: selectedTrip.color, passed: s.passed, isNext, isTerminal,
            sortKey: isNext ? 0 : isTerminal ? 1 : s.passed ? 3 : 2,
          },
        };
      }),
    );
    setAmbientStopExclusion(map, [...new Set(selectedTrip.stops.map((s) => shortStopName(s.name)))]);
  } else if (vehiclesData) {
    const tripId = selected.data.tripId;
    const color = selected.data.color;
    updateSourceData(map, dataCache, 'trip-corridor', ['segments', tripId, color, vehiclesData], () =>
      getTripCorridorCoords(vehiclesData.segments, tripId).map((coords) => ({
        type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: { color },
      })),
    );
    updateSourceData(map, dataCache, 'trip-stops-src', ['none'], () => []);
    setAmbientStopExclusion(map, []);
  }
}

function syncSelectedHalo(
  map: MLMap,
  selected: SelectedEntity | null,
  visibleLayers: Set<LayerId>,
  liveVehicles: Map<string, InterpolatedVehicle>,
  haloKeyRef: React.MutableRefObject<string>,
) {
  const src = map.getSource('selected-halo-src') as GeoJSONSource | undefined;
  if (!src) return;

  let key = 'empty';
  let feature: GeoJSON.Feature<GeoJSON.Point> | null = null;
  if (selected?.kind === 'stop') {
    const { id, lon, lat, nextColor } = selected.data;
    const color = nextColor && HEX_COLOR_RE.test(nextColor) ? nextColor : '#059669';
    key = `stop:${id}:${lon.toFixed(6)}:${lat.toFixed(6)}:${color}`;
    feature = { type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { color } };
  } else if (selected?.kind === 'vehicle' && visibleLayers.has('transit')) {
    const v = liveVehicles.get(selected.data.id) ?? selected.data;
    const color = HEX_COLOR_RE.test(v.color) ? v.color : '#059669';
    key = `veh:${v.id}:${v.lon.toFixed(6)}:${v.lat.toFixed(6)}:${color}`;
    feature = { type: 'Feature', geometry: { type: 'Point', coordinates: [v.lon, v.lat] }, properties: { color } };
  }

  if (haloKeyRef.current === key) return;
  haloKeyRef.current = key;
  src.setData(feature ? { type: 'FeatureCollection', features: [feature] } : EMPTY_FC);
}

function syncAllLayers(
  map: MLMap, activeLayer: LayerId | null, visibleLayers: Set<LayerId>,
  layerData: Partial<Record<LayerId, LayerResponse>>, activeStops: TransitStopItem[],
  aerial: boolean, dark: boolean, fuelKind: FuelKind, radarFramePath: string | null,
  radarRef: React.MutableRefObject<string | null>,
  dataCache: React.MutableRefObject<Map<string, SourceCacheEntry>>,
) {
  const theme = dark ? 'dark' : 'light';
  const isAll = activeLayer === null;
  for (const lid of ['dop20-by-layer', 'dop20-bw-layer']) if (map.getLayer(lid)) map.setLayoutProperty(lid, 'visibility', aerial ? 'visible' : 'none');

  // RainViewer radar (maxzoom 7 free tier, strict host allowlist)
  const wx = layerData.weather?.weather;
  const activePath = radarFramePath ?? wx?.radarPath ?? null;
  if (visibleLayers.has('weather') && wx?.radarHost === RAINVIEWER_HOST && activePath && RADAR_PATH_RE.test(activePath)) {
    const url = `${RAINVIEWER_HOST}${activePath}/256/{z}/{x}/{y}/2/1_1.png`;
    if (radarRef.current !== url) {
      if (map.getLayer('rain-radar-layer')) map.removeLayer('rain-radar-layer');
      if (map.getSource('rain-radar')) map.removeSource('rain-radar');
      map.addSource('rain-radar', { type: 'raster', tiles: [url], tileSize: 256, minzoom: 2, maxzoom: 7 });
      map.addLayer({ id: 'rain-radar-layer', type: 'raster', source: 'rain-radar', paint: { 'raster-opacity': 0.58, 'raster-fade-duration': 150 } }, map.getLayer('vehicles-arrow') ? 'vehicles-arrow' : undefined);
      radarRef.current = url;
    } else if (map.getLayer('rain-radar-layer')) map.setLayoutProperty('rain-radar-layer', 'visibility', 'visible');
  } else if (map.getLayer('rain-radar-layer')) map.setLayoutProperty('rain-radar-layer', 'visibility', 'none');

  // In Alle mode hide secondary labels so downtown stays ultra-clean
  if (map.getLayer('parking-pts')) map.setLayoutProperty('parking-pts', 'icon-allow-overlap', !isAll);

  const showStops = activeLayer === 'transit';
  updateSourceData(map, dataCache, 'transit-stops-src', [showStops, activeStops], () =>
    showStops ? activeStops.map((s) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
      properties: { id: s.id, name: s.name, shortName: s.shortName, isHub: s.isHub, sortKey: (s.isHub ? -100 : 0) - s.lines.length },
    })) : [],
  );

  const showTraffic = visibleLayers.has('traffic');
  const corridors = layerData.traffic?.traffic?.corridors;
  updateSourceData(map, dataCache, 'traffic-lines', [showTraffic, corridors], () =>
    showTraffic ? (corridors ?? []).map((c) => ({
      type: 'Feature', geometry: { type: 'LineString', coordinates: c.coords }, properties: { id: c.id, severity: c.severity },
    })) : [],
  );

  const showParking = visibleLayers.has('parking');
  const garages = layerData.parking?.parking;
  updateSourceData(map, dataCache, 'parking-src', [showParking, garages, theme], () =>
    showParking ? (garages ?? []).map((g) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [g.lon, g.lat] },
      properties: { id: g.id, icon: `park:${parkingTone(g.isLive, g.occupancyPct)}:${theme}:${g.isLive && g.vacant !== null ? g.vacant : '—'}`, sortKey: g.isLive ? -(g.vacant ?? 0) : 1000 },
    })) : [],
  );

  const showFuel = visibleLayers.has('fuel');
  const fuel = layerData.fuel?.fuel;
  const best = fuelKind === 'diesel' ? fuel?.cheapestDiesel : fuelKind === 'e5' ? fuel?.cheapestE5 : fuel?.cheapestE10;
  updateSourceData(map, dataCache, 'fuel-src', [showFuel, fuel, fuelKind, theme], () =>
    showFuel ? (fuel?.stations ?? []).map((s) => {
      const p = fuelKind === 'diesel' ? s.diesel : fuelKind === 'e5' ? s.e5 : s.e10;
      const diff = s.isOpen && p !== null && best != null ? Math.round((p - best) * 100) : null;
      const tier = !s.isOpen ? 'closed' : diff !== null && diff <= 1 ? 'best' : diff !== null && diff >= 5 ? 'high' : 'mid';
      return {
        type: 'Feature', geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
        properties: { id: s.id, icon: `fuel:${tier}:${theme}:${!s.isOpen ? 'Zu' : p !== null ? p.toFixed(3).replace('.', ',') : '—'}`, sortKey: !s.isOpen ? 999 : p !== null ? Math.round(p * 1000) : 998 },
      };
    }) : [],
  );

  const showCharging = visibleLayers.has('charging');
  const charging = layerData.charging?.charging;
  updateSourceData(map, dataCache, 'charging-src', [showCharging, charging], () =>
    showCharging ? (charging ?? []).map((c) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [c.lon, c.lat] }, properties: { id: c.id, kind: c.kind },
    })) : [],
  );

  const showBikes = visibleLayers.has('bikes');
  const bikes = layerData.bikes?.bikes;
  updateSourceData(map, dataCache, 'bikes-src', [showBikes, bikes, isAll], () =>
    showBikes ? (bikes ?? []).map((b) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [b.lon, b.lat] },
      properties: { id: b.id, icon: b.kind === 'swu2go' ? 'pin-sharing' : 'pin-bike', label: isAll ? '' : b.kind === 'counter' && b.latestCount !== null ? `${b.latestCount}` : b.batteryPct !== null ? `${b.batteryPct}%` : '' },
    })) : [],
  );

  const showWater = visibleLayers.has('water');
  const water = layerData.water?.water;
  updateSourceData(map, dataCache, 'water-src', [showWater, water, isAll], () =>
    showWater ? (water ?? []).map((w) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [w.lon, w.lat] },
      properties: { id: w.id, icon: 'pin-water', label: isAll ? '' : w.levelCm !== null ? `${w.levelCm} cm` : w.waterTempC !== null ? `${String(w.waterTempC).replace('.', ',')} °C` : `Stufe ${w.floodClass}` },
    })) : [],
  );

  const showAir = visibleLayers.has('air');
  const airStations = layerData.air?.air?.stations;
  updateSourceData(map, dataCache, 'air-src', [showAir, airStations, isAll], () =>
    showAir ? (airStations ?? []).map((a) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [a.lon, a.lat] },
      properties: { id: a.id, icon: a.kind === 'radiation' ? 'pin-odl' : 'pin-air', label: isAll ? '' : a.radiationUsv !== null ? `${a.radiationUsv.toFixed(2).replace('.', ',')} µSv` : a.pm25 !== null ? `PM ${Math.round(a.pm25)}` : '' },
    })) : [],
  );

  const showAirspace = visibleLayers.has('airspace');
  const airspace = layerData.airspace?.airspace;
  updateSourceData(map, dataCache, 'airspace-src', [showAirspace, airspace], () =>
    showAirspace ? (airspace ?? []).map((ac) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [ac.lon, ac.lat] }, properties: { id: ac.hex, heading: ac.heading, isRescue: ac.isRescue },
    })) : [],
  );

  const showRw = visibleLayers.has('roadworks');
  const rw = layerData.roadworks?.roadworks;
  updateSourceData(map, dataCache, 'rw-lines', [showRw, rw], () =>
    showRw ? (rw ?? []).filter((r) => r.coords && r.coords.length >= 2).map((r) => ({
      type: 'Feature', geometry: { type: 'LineString', coordinates: r.coords! }, properties: { id: r.id, severity: r.severity },
    })) : [],
  );
  updateSourceData(map, dataCache, 'rw-pts', [showRw, rw], () =>
    showRw ? (rw ?? []).map((r) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [r.lon, r.lat] },
      properties: { id: r.id, severity: r.severity, sortKey: r.severity === 'closure' ? 0 : r.severity === 'nina' ? 1 : 2 },
    })) : [],
  );

  const showIot = visibleLayers.has('iot');
  const iotNodes = layerData.iot?.iot?.nodes;
  updateSourceData(map, dataCache, 'iot-src', [showIot, iotNodes, isAll], () =>
    showIot ? (iotNodes ?? []).map((n) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [n.lon, n.lat] },
      properties: { id: n.id, icon: 'pin-iot', label: isAll ? '' : n.value !== null ? `${Math.round(n.value)} ${n.unit}`.trim() : '' },
    })) : [],
  );
}
