'use client';

import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap } from 'maplibre-gl';
import {
  getTripCorridorCoords,
  interpolateVehicles,
  prepareSegments,
  type PrecomputedSegment,
} from '@/lib/transit/interpolate';
import { buildVehicle3DFeatures, registerAllSprites } from '@/components/map-sprites';
import type {
  FullTripDetail,
  InterpolatedVehicle,
  LayerId,
  LayerResponse,
  LiveVehiclesResponse,
  SelectedEntity,
} from '@/lib/types';

const ULM_CENTER: [number, number] = [9.9916, 48.3975];
const MAX_BOUNDS: [[number, number], [number, number]] = [
  [9.55, 48.12],
  [10.45, 48.68],
];

const STYLES = {
  light2d: 'https://tiles.openfreemap.org/styles/positron',
  dark2d: 'https://tiles.openfreemap.org/styles/dark',
  liberty3d: 'https://tiles.openfreemap.org/styles/liberty',
} as const;

const DOP20_BY =
  'https://geoservices.bayern.de/od/wms/dop/v1/dop20?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&FORMAT=image/jpeg&TRANSPARENT=false&LAYERS=by_dop20c&CRS=EPSG:3857&STYLES=&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-3857}';
const DOP20_BW =
  'https://owsproxy.lgl-bw.de/owsproxy/ows/WMS_LGL-BW_ATKIS_DOP_20_C?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&FORMAT=image/png&TRANSPARENT=true&LAYERS=IMAGES_DOP_20_RGB&CRS=EPSG:3857&STYLES=&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-3857}';

const EMPTY_FC: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

const LAYER_CAMERA_FOCUS: Partial<Record<LayerId, { center: [number, number]; zoom: number }>> = {
  transit: { center: [9.9916, 48.3975], zoom: 13.4 },
  traffic: { center: [9.9916, 48.3975], zoom: 13.1 },
  parking: { center: [9.9925, 48.3978], zoom: 14.1 },
  fuel: { center: [9.9916, 48.3975], zoom: 12.6 },
  charging: { center: [9.9916, 48.3975], zoom: 13.0 },
  bikes: { center: [9.982, 48.398], zoom: 13.2 },
  weather: { center: [9.9916, 48.3975], zoom: 10.6 },
  water: { center: [9.993, 48.382], zoom: 12.1 },
  air: { center: [9.985, 48.395], zoom: 11.4 },
  airspace: { center: [9.9916, 48.3975], zoom: 10.4 },
  roadworks: { center: [9.9916, 48.404], zoom: 12.2 },
  iot: { center: [9.991, 48.399], zoom: 13.6 },
};

/** Generate tiny perpendicular stop tick-marks along a trip polyline in exact route color. */
function buildStopTickFeatures(trip: FullTripDetail): GeoJSON.Feature[] {
  const features: GeoJSON.Feature[] = [];
  const coords = trip.coords;
  const tickHalfLen = 0.00042; // ~35m crisp dash across route line

  for (let i = 0; i < trip.stops.length; i++) {
    const s = trip.stops[i];
    // Estimate local route tangent from nearest polyline segment or neighbor stop
    let dx = 1;
    let dy = 0;
    if (i < trip.stops.length - 1) {
      dx = trip.stops[i + 1].lon - s.lon;
      dy = trip.stops[i + 1].lat - s.lat;
    } else if (i > 0) {
      dx = s.lon - trip.stops[i - 1].lon;
      dy = s.lat - trip.stops[i - 1].lat;
    } else if (coords.length >= 2) {
      dx = coords[1][0] - coords[0][0];
      dy = coords[1][1] - coords[0][1];
    }
    const len = Math.hypot(dx * 0.664, dy) || 1;
    const nx = (-dy / len) * (tickHalfLen / 0.664);
    const ny = ((dx * 0.664) / len) * tickHalfLen;

    features.push({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: [
          [s.lon - nx, s.lat - ny],
          [s.lon + nx, s.lat + ny],
        ],
      },
      properties: {
        color: trip.color,
        name: s.name,
        passed: s.passed,
        isTerminal: i === 0 || i === trip.stops.length - 1,
      },
    });
  }
  return features;
}

interface MapStageProps {
  dark: boolean;
  is3D: boolean;
  aerial: boolean;
  activeLayer: LayerId | null;
  visibleLayers: Set<LayerId>;
  vehiclesData: LiveVehiclesResponse | null;
  layerData: Partial<Record<LayerId, LayerResponse>>;
  selected: SelectedEntity | null;
  selectedTrip: FullTripDetail | null;
  radarFramePath: string | null;
  userPos: { lon: number; lat: number } | null;
  flyToUserSeq: number;
  focusSeq: number;
  onSelect: (entity: SelectedEntity | null) => void;
  onActiveVehicleCount: (count: number) => void;
}

export function MapStage({
  dark,
  is3D,
  aerial,
  activeLayer,
  visibleLayers,
  vehiclesData,
  layerData,
  selected,
  selectedTrip,
  radarFramePath,
  userPos,
  flyToUserSeq,
  focusSeq,
  onSelect,
  onActiveVehicleCount,
}: MapStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const readyRef = useRef(false);
  const preparedRef = useRef<PrecomputedSegment[]>([]);
  const latestVehiclesRef = useRef<Map<string, InterpolatedVehicle>>(new Map());
  const visibleLayersRef = useRef(visibleLayers);
  const layerDataRef = useRef(layerData);
  const is3DRef = useRef(is3D);
  const onSelectRef = useRef(onSelect);
  const onCountRef = useRef(onActiveVehicleCount);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const currentRadarTileRef = useRef<string | null>(null);

  visibleLayersRef.current = visibleLayers;
  layerDataRef.current = layerData;
  is3DRef.current = is3D;
  onSelectRef.current = onSelect;
  onCountRef.current = onActiveVehicleCount;

  useEffect(() => {
    preparedRef.current = vehiclesData ? prepareSegments(vehiclesData.segments) : [];
  }, [vehiclesData]);

  const setupSourcesAndLayers = (map: MLMap) => {
    registerAllSprites(map);
    const firstSymbol = map.getStyle().layers?.find((l) => l.type === 'symbol')?.id;

    // 1. Optional DOP20 Aerial (BY + BW)
    if (!map.getSource('dop20-by')) {
      map.addSource('dop20-by', { type: 'raster', tiles: [DOP20_BY], tileSize: 256, maxzoom: 19 });
      map.addLayer(
        { id: 'dop20-by-layer', type: 'raster', source: 'dop20-by', layout: { visibility: 'none' } },
        firstSymbol
      );
    }
    if (!map.getSource('dop20-bw')) {
      map.addSource('dop20-bw', { type: 'raster', tiles: [DOP20_BW], tileSize: 256, maxzoom: 19 });
      map.addLayer(
        { id: 'dop20-bw-layer', type: 'raster', source: 'dop20-bw', layout: { visibility: 'none' } },
        firstSymbol
      );
    }

    // 2. Live Traffic / Stau street corridors
    if (!map.getSource('traffic-lines')) {
      map.addSource('traffic-lines', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'traffic-lines-layer',
        type: 'line',
        source: 'traffic-lines',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['match', ['get', 'severity'], 'jam', '#e11d48', 'slow', '#f59e0b', '#10b981'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3, 15, 7],
          'line-opacity': ['match', ['get', 'severity'], 'free', 0.55, 0.88],
        },
      });
    }

    // 3. Roadworks polylines & modern warning badges
    if (!map.getSource('rw-lines')) {
      map.addSource('rw-lines', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'rw-lines-layer',
        type: 'line',
        source: 'rw-lines',
        layout: { 'line-cap': 'round' },
        paint: {
          'line-color': ['match', ['get', 'severity'], 'closure', '#e11d48', '#d97706'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3.5, 15, 7],
          'line-opacity': 0.88,
        },
      });
    }
    if (!map.getSource('rw-pts')) {
      map.addSource('rw-pts', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'rw-pts-layer',
        type: 'symbol',
        source: 'rw-pts',
        layout: {
          'icon-image': ['match', ['get', 'severity'], 'closure', 'pin-closure', 'nina', 'pin-closure', 'pin-roadwork'],
          'icon-size': 0.72,
          'icon-allow-overlap': true,
        },
      });
    }

    // 4. Full Selected Vehicle Route + Perpendicular Stop Ticks in exact line color
    if (!map.getSource('trip-corridor')) {
      map.addSource('trip-corridor', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'trip-corridor-glow',
        type: 'line',
        source: 'trip-corridor',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 11,
          'line-opacity': 0.22,
        },
      });
      map.addLayer({
        id: 'trip-corridor-line',
        type: 'line',
        source: 'trip-corridor',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 4,
          'line-opacity': 0.95,
        },
      });
    }
    if (!map.getSource('trip-stop-ticks')) {
      map.addSource('trip-stop-ticks', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'trip-stop-ticks-halo',
        type: 'line',
        source: 'trip-stop-ticks',
        layout: { 'line-cap': 'round' },
        paint: {
          'line-color': '#ffffff',
          'line-width': ['case', ['get', 'isTerminal'], 7.5, 5.5],
          'line-opacity': 0.9,
        },
      });
      map.addLayer({
        id: 'trip-stop-ticks-line',
        type: 'line',
        source: 'trip-stop-ticks',
        layout: { 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['case', ['get', 'isTerminal'], 4.5, 3],
          'line-opacity': ['case', ['get', 'passed'], 0.45, 1],
        },
      });
    }

    // 5. EV Charging & Sharing (clustered + crisp electric bolt badge)
    if (!map.getSource('charging-src')) {
      map.addSource('charging-src', {
        type: 'geojson',
        data: EMPTY_FC,
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 42,
      });
      map.addLayer({
        id: 'charging-clusters',
        type: 'circle',
        source: 'charging-src',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#059669',
          'circle-radius': ['step', ['get', 'point_count'], 15, 15, 19, 50, 23],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff',
        },
      });
      map.addLayer({
        id: 'charging-cluster-count',
        type: 'symbol',
        source: 'charging-src',
        filter: ['has', 'point_count'],
        layout: { 'text-field': '{point_count_abbreviated}', 'text-size': 11, 'text-font': ['Noto Sans Bold'] },
        paint: { 'text-color': '#ffffff' },
      });
      map.addLayer({
        id: 'charging-pts',
        type: 'symbol',
        source: 'charging-src',
        filter: ['!', ['has', 'point_count']],
        layout: {
          'icon-image': ['match', ['get', 'kind'], 'sharing', 'pin-sharing', 'pin-ev'],
          'icon-size': 0.72,
          'icon-allow-overlap': true,
        },
      });
    }

    // 6. Modern Parking Capsule Pills (sleek P-pill + bold count)
    if (!map.getSource('parking-src')) {
      map.addSource('parking-src', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'parking-pts',
        type: 'symbol',
        source: 'parking-src',
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.75, 14, 0.95],
          'icon-allow-overlap': true,
          'text-field': ['get', 'label'],
          'text-size': 11,
          'text-font': ['Noto Sans Bold'],
          'text-offset': [0.85, 0],
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#0f172a',
        },
      });
    }

    // 7. Crisp Sprite Layers for Fuel, Bikes, Water, Air/ODL, IoT
    const addSpriteLayer = (srcId: string, layerId: string, textColor = '#0f172a') => {
      if (map.getSource(srcId)) return;
      map.addSource(srcId, { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: layerId,
        type: 'symbol',
        source: srcId,
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 10.5, 0.66, 14, 0.84],
          'icon-allow-overlap': true,
          'text-field': ['get', 'label'],
          'text-size': 10.5,
          'text-font': ['Noto Sans Bold'],
          'text-offset': [0, 1.55],
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': dark ? '#f8fafc' : textColor,
          'text-halo-color': dark ? '#0b1116' : '#ffffff',
          'text-halo-width': 1.8,
        },
      });
    };

    addSpriteLayer('fuel-src', 'fuel-pts');
    addSpriteLayer('bikes-src', 'bikes-pts');
    addSpriteLayer('water-src', 'water-pts');
    addSpriteLayer('air-src', 'air-pts');
    addSpriteLayer('iot-src', 'iot-pts');

    // 8. TRUE 3D GPU-Extruded Moving Vehicles (visible ONLY in 3D mode!)
    if (!map.getSource('vehicles-3d-src')) {
      map.addSource('vehicles-3d-src', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'vehicles-3d-layer',
        type: 'fill-extrusion',
        source: 'vehicles-3d-src',
        layout: { visibility: is3DRef.current ? 'visible' : 'none' },
        paint: {
          'fill-extrusion-color': ['get', 'color'],
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-opacity': 0.96,
        },
      });
    }

    // 9. Zoom-Adaptive 2D Vehicles: Arrow far out (<13.6) -> Detailed Top-Down Bus/Tram/ICE/RE Models zoomed in (>=13.6)!
    if (!map.getSource('vehicles-src')) {
      map.addSource('vehicles-src', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'vehicles-delay',
        type: 'circle',
        source: 'vehicles-src',
        filter: ['>=', ['get', 'delaySec'], 180],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 9, 15, 18],
          'circle-color': 'transparent',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': ['case', ['>=', ['get', 'delaySec'], 360], '#e11d48', '#f59e0b'],
          'circle-stroke-opacity': 0.85,
        },
      });

      // Far-out sleek directional arrow (zoom < 13.6)
      map.addLayer({
        id: 'vehicles-arrow',
        type: 'symbol',
        source: 'vehicles-src',
        maxzoom: 13.6,
        layout: {
          'icon-image': 'veh-arrow',
          'icon-size': [
            'match',
            ['get', 'mode'],
            'highspeed_rail', 0.95,
            'regional_rail', 0.86,
            'tram', 0.82,
            0.72,
          ],
          'icon-rotate': ['get', 'bearing'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: { 'icon-color': ['get', 'color'] },
      });

      // Zoomed-in crisp top-down 2D vehicle models (SWU Elektrobus, Tram, ICE, RE, FlixBus — zoom >= 13.6)
      map.addLayer({
        id: 'vehicles-model',
        type: 'symbol',
        source: 'vehicles-src',
        minzoom: 13.6,
        layout: {
          'icon-image': [
            'match',
            ['get', 'mode'],
            'tram', 'model-tram',
            'highspeed_rail', 'model-ice',
            'regional_rail', 'model-regio',
            'coach', 'model-coach',
            'model-bus',
          ],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 13.6, 0.5, 16, 0.78, 18, 1.05],
          'icon-rotate': ['get', 'bearing'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      });

      // Crisp line number badge
      map.addLayer({
        id: 'vehicles-lbl',
        type: 'symbol',
        source: 'vehicles-src',
        minzoom: 11.4,
        layout: {
          'text-field': ['get', 'line'],
          'text-size': 10,
          'text-font': ['Noto Sans Bold'],
          'text-offset': [0, 1.45],
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': ['get', 'color'],
          'text-halo-color': dark ? '#0b1116' : '#ffffff',
          'text-halo-width': 1.8,
        },
      });
    }

    // 10. Live Airspace (planes + red Christoph 22 heli)
    if (!map.getSource('airspace-src')) {
      map.addSource('airspace-src', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'airspace-pts',
        type: 'symbol',
        source: 'airspace-src',
        layout: {
          'icon-image': ['case', ['get', 'isRescue'], 'heli-icon', 'plane-icon'],
          'icon-size': ['case', ['get', 'isRescue'], 0.92, 0.85],
          'icon-rotate': ['get', 'heading'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
        },
        paint: {
          'icon-color': ['case', ['get', 'isRescue'], '#dc2626', dark ? '#f8fafc' : '#0f172a'],
        },
      });
    }

    const interactiveLayers = [
      'vehicles-model',
      'vehicles-arrow',
      'vehicles-3d-layer',
      'parking-pts',
      'fuel-pts',
      'charging-pts',
      'bikes-pts',
      'water-pts',
      'air-pts',
      'airspace-pts',
      'rw-pts-layer',
      'rw-lines-layer',
      'traffic-lines-layer',
      'iot-pts',
    ];

    for (const lid of interactiveLayers) {
      map.on('mouseenter', lid, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', lid, () => {
        map.getCanvas().style.cursor = '';
      });
    }

    map.on('click', (e) => {
      const hits = map.queryRenderedFeatures(e.point, {
        layers: interactiveLayers.filter((l) => Boolean(map.getLayer(l))),
      });
      if (!hits.length) {
        onSelectRef.current(null);
        return;
      }
      const f = hits[0];
      const lid = f.layer.id;
      const id = String(f.properties?.id ?? '');

      if (lid === 'vehicles-model' || lid === 'vehicles-arrow' || lid === 'vehicles-3d-layer') {
        const v = latestVehiclesRef.current.get(id);
        if (v) onSelectRef.current({ kind: 'vehicle', data: v });
      } else if (lid === 'traffic-lines-layer') {
        const c = layerDataRef.current.traffic?.traffic?.corridors.find((x) => x.id === id);
        if (c) onSelectRef.current({ kind: 'traffic', data: c });
      } else if (lid === 'parking-pts') {
        const g = layerDataRef.current.parking?.parking?.find((x) => x.id === id);
        if (g) onSelectRef.current({ kind: 'parking', data: g });
      } else if (lid === 'fuel-pts') {
        const fuel = layerDataRef.current.fuel?.fuel;
        const s = fuel?.stations.find((x) => x.id === id);
        if (s) {
          onSelectRef.current({
            kind: 'fuel',
            data: s,
            medianE10: fuel?.medianE10 ?? null,
            medianDiesel: fuel?.medianDiesel ?? null,
          });
        }
      } else if (lid === 'charging-pts') {
        const c = layerDataRef.current.charging?.charging?.find((x) => x.id === id);
        if (c) onSelectRef.current({ kind: 'charging', data: c });
      } else if (lid === 'bikes-pts') {
        const b = layerDataRef.current.bikes?.bikes?.find((x) => x.id === id);
        if (b) onSelectRef.current({ kind: 'bike', data: b });
      } else if (lid === 'water-pts') {
        const w = layerDataRef.current.water?.water?.find((x) => x.id === id);
        if (w) onSelectRef.current({ kind: 'water', data: w });
      } else if (lid === 'air-pts') {
        const a = layerDataRef.current.air?.air?.stations.find((x) => x.id === id);
        if (a) onSelectRef.current({ kind: 'air', data: a });
      } else if (lid === 'airspace-pts') {
        const ac = layerDataRef.current.airspace?.airspace?.find((x) => x.hex === id);
        if (ac) onSelectRef.current({ kind: 'aircraft', data: ac });
      } else if (lid === 'rw-pts-layer' || lid === 'rw-lines-layer') {
        const r = layerDataRef.current.roadworks?.roadworks?.find((x) => x.id === id);
        if (r) onSelectRef.current({ kind: 'roadwork', data: r });
      } else if (lid === 'iot-pts') {
        const n = layerDataRef.current.iot?.iot?.nodes.find((x) => x.id === id);
        if (n) onSelectRef.current({ kind: 'iot', data: n });
      }
    });

    map.on('click', 'charging-clusters', async (e) => {
      const features = map.queryRenderedFeatures(e.point, { layers: ['charging-clusters'] });
      const cid = features[0]?.properties?.cluster_id;
      const src = map.getSource('charging-src') as GeoJSONSource | undefined;
      if (cid == null || !src) return;
      const zoom = await src.getClusterExpansionZoom(Number(cid));
      const coords = (features[0].geometry as GeoJSON.Point).coordinates as [number, number];
      map.easeTo({ center: coords, zoom, duration: 400 });
    });

    readyRef.current = true;
  };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: STYLES.light2d,
      center: ULM_CENTER,
      zoom: 13.4,
      pitch: 0,
      bearing: 0,
      minZoom: 9.5,
      maxZoom: 18.5,
      maxBounds: MAX_BOUNDS,
      attributionControl: { compact: true },
    });
    mapRef.current = map;

    map.on('load', () => {
      setupSourcesAndLayers(map);
      syncAllLayers(map, visibleLayersRef.current, layerDataRef.current, aerial, radarFramePath, currentRadarTileRef);
    });

    let rafId = 0;
    let lastTick = 0;
    const tick = (ts: number) => {
      rafId = requestAnimationFrame(tick);
      if (!readyRef.current || ts - lastTick < 40) return;
      lastTick = ts;

      const src = map.getSource('vehicles-src') as GeoJSONSource | undefined;
      const src3d = map.getSource('vehicles-3d-src') as GeoJSONSource | undefined;
      if (!src) return;

      if (!visibleLayersRef.current.has('transit')) {
        if (latestVehiclesRef.current.size > 0) {
          latestVehiclesRef.current.clear();
          src.setData(EMPTY_FC);
          src3d?.setData(EMPTY_FC);
        }
        return;
      }

      const active = interpolateVehicles(preparedRef.current, Date.now());
      const nextMap = new Map<string, InterpolatedVehicle>();
      const features: GeoJSON.Feature<GeoJSON.Point>[] = new Array(active.length);
      for (let i = 0; i < active.length; i++) {
        const v = active[i];
        nextMap.set(v.id, v);
        features[i] = {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [v.lon, v.lat] },
          properties: {
            id: v.id,
            mode: v.mode,
            line: v.line,
            color: v.color,
            bearing: v.bearing,
            delaySec: v.delaySec,
          },
        };
      }
      latestVehiclesRef.current = nextMap;
      src.setData({ type: 'FeatureCollection', features });
      if (src3d) {
        src3d.setData(
          is3DRef.current
            ? { type: 'FeatureCollection', features: buildVehicle3DFeatures(active) }
            : EMPTY_FC
        );
      }
      onCountRef.current(active.length);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      readyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch basemap & toggle native 3D building + 3D vehicle layers
  const prevStyleRef = useRef<string>(STYLES.light2d);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const nextStyle = is3D ? STYLES.liberty3d : dark ? STYLES.dark2d : STYLES.light2d;
    if (nextStyle !== prevStyleRef.current) {
      prevStyleRef.current = nextStyle;
      readyRef.current = false;
      currentRadarTileRef.current = null;
      map.setStyle(nextStyle);
      map.once('style.load', () => {
        setupSourcesAndLayers(map);
        syncAllLayers(map, visibleLayersRef.current, layerDataRef.current, aerial, radarFramePath, currentRadarTileRef);
      });
    } else if (readyRef.current) {
      if (map.getLayer('vehicles-3d-layer')) {
        map.setLayoutProperty('vehicles-3d-layer', 'visibility', is3D ? 'visible' : 'none');
      }
      if (map.getLayer('vehicles-model')) {
        map.setLayoutProperty('vehicles-model', 'visibility', is3D ? 'none' : 'visible');
      }
    }
    map.easeTo({ pitch: is3D ? 54 : 0, duration: 500 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark, is3D]);

  // Sync aerial, fixed RainViewer radar (maxzoom: 7!), and all data layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    syncAllLayers(map, visibleLayers, layerData, aerial, radarFramePath, currentRadarTileRef);
  }, [visibleLayers, layerData, aerial, radarFramePath]);

  // Smooth smart camera framing when user picks a focused topic
  useEffect(() => {
    const map = mapRef.current;
    if (!map || focusSeq === 0 || !activeLayer) return;
    const preset = LAYER_CAMERA_FOCUS[activeLayer];
    if (preset) {
      map.easeTo({ center: preset.center, zoom: preset.zoom, duration: 650 });
    }
  }, [focusSeq, activeLayer]);

  // Render FULL vehicle route + perpendicular stop ticks in exact line color
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const routeSrc = map.getSource('trip-corridor') as GeoJSONSource | undefined;
    const tickSrc = map.getSource('trip-stop-ticks') as GeoJSONSource | undefined;
    if (!routeSrc || !tickSrc) return;

    if (selected?.kind === 'vehicle') {
      if (selectedTrip && selectedTrip.tripId === selected.data.tripId && selectedTrip.coords.length >= 2) {
        routeSrc.setData({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'LineString', coordinates: selectedTrip.coords },
              properties: { color: selectedTrip.color },
            },
          ],
        });
        tickSrc.setData({
          type: 'FeatureCollection',
          features: buildStopTickFeatures(selectedTrip),
        });
      } else if (vehiclesData) {
        // Immediate fallback polyline while full trip loads (<120ms)
        const lines = getTripCorridorCoords(vehiclesData.segments, selected.data.tripId);
        routeSrc.setData({
          type: 'FeatureCollection',
          features: lines.map((coords) => ({
            type: 'Feature',
            geometry: { type: 'LineString', coordinates: coords },
            properties: { color: selected.data.color },
          })),
        });
        tickSrc.setData(EMPTY_FC);
      }
    } else {
      routeSrc.setData(EMPTY_FC);
      tickSrc.setData(EMPTY_FC);
    }
  }, [selected, selectedTrip, vehiclesData]);

  // User GPS dot
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !userPos) return;
    if (!userMarkerRef.current) {
      const el = document.createElement('div');
      el.className = 'relative flex h-5 w-5 items-center justify-center';
      el.innerHTML =
        '<span class="user-dot-ring absolute inset-0 rounded-full bg-sky-500/45"></span>' +
        '<span class="relative h-3.5 w-3.5 rounded-full border-2 border-white bg-sky-500 shadow-md"></span>';
      userMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([userPos.lon, userPos.lat])
        .addTo(map);
    } else {
      userMarkerRef.current.setLngLat([userPos.lon, userPos.lat]);
    }
  }, [userPos]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !userPos || flyToUserSeq === 0) return;
    if (
      userPos.lon >= MAX_BOUNDS[0][0] &&
      userPos.lon <= MAX_BOUNDS[1][0] &&
      userPos.lat >= MAX_BOUNDS[0][1] &&
      userPos.lat <= MAX_BOUNDS[1][1]
    ) {
      map.easeTo({ center: [userPos.lon, userPos.lat], zoom: 15.2, duration: 700 });
    }
  }, [flyToUserSeq, userPos]);

  return <div ref={containerRef} className="h-full w-full" aria-label="Interaktive Karte Ulm & Neu-Ulm" />;
}

function parkingIconKey(isLive: boolean, pct: number | null): string {
  if (!isLive || pct === null) return 'pin-park-slate';
  if (pct >= 88) return 'pin-park-rose';
  if (pct >= 68) return 'pin-park-amber';
  return 'pin-park-green';
}

function syncAllLayers(
  map: MLMap,
  visibleLayers: Set<LayerId>,
  layerData: Partial<Record<LayerId, LayerResponse>>,
  aerial: boolean,
  radarFramePath: string | null,
  currentRadarTileRef: React.MutableRefObject<string | null>
) {
  for (const lid of ['dop20-by-layer', 'dop20-bw-layer']) {
    if (map.getLayer(lid)) {
      map.setLayoutProperty(lid, 'visibility', aerial ? 'visible' : 'none');
    }
  }

  // FIXED RainViewer live radar: strictly maxzoom 7 (free tier cap!) -> clean GPU upscale at any zoom!
  const weather = layerData.weather?.weather;
  const activePath = radarFramePath ?? weather?.radarPath ?? null;
  const showRadar = visibleLayers.has('weather') && Boolean(weather?.radarHost && activePath);
  if (showRadar && weather?.radarHost && activePath) {
    const tileUrl = `${weather.radarHost}${activePath}/256/{z}/{x}/{y}/2/1_1.png`;
    if (currentRadarTileRef.current !== tileUrl) {
      if (map.getLayer('rain-radar-layer')) map.removeLayer('rain-radar-layer');
      if (map.getSource('rain-radar')) map.removeSource('rain-radar');
      map.addSource('rain-radar', {
        type: 'raster',
        tiles: [tileUrl],
        tileSize: 256,
        minzoom: 2,
        maxzoom: 7,
      });
      map.addLayer(
        {
          id: 'rain-radar-layer',
          type: 'raster',
          source: 'rain-radar',
          paint: { 'raster-opacity': 0.58, 'raster-fade-duration': 150 },
        },
        map.getLayer('vehicles-arrow') ? 'vehicles-arrow' : undefined
      );
      currentRadarTileRef.current = tileUrl;
    } else if (map.getLayer('rain-radar-layer')) {
      map.setLayoutProperty('rain-radar-layer', 'visibility', 'visible');
    }
  } else if (map.getLayer('rain-radar-layer')) {
    map.setLayoutProperty('rain-radar-layer', 'visibility', 'none');
  }

  const setFc = (srcId: string, features: GeoJSON.Feature[]) => {
    const src = map.getSource(srcId) as GeoJSONSource | undefined;
    if (src) src.setData({ type: 'FeatureCollection', features });
  };

  setFc(
    'traffic-lines',
    visibleLayers.has('traffic')
      ? (layerData.traffic?.traffic?.corridors ?? []).map((c) => ({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: c.coords },
          properties: { id: c.id, severity: c.severity },
        }))
      : []
  );

  setFc(
    'parking-src',
    visibleLayers.has('parking')
      ? (layerData.parking?.parking ?? []).map((g) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [g.lon, g.lat] },
          properties: {
            id: g.id,
            icon: parkingIconKey(g.isLive, g.occupancyPct),
            label: g.isLive && g.vacant !== null ? String(g.vacant) : '—',
          },
        }))
      : []
  );

  setFc(
    'fuel-src',
    visibleLayers.has('fuel')
      ? (layerData.fuel?.fuel?.stations ?? []).map((s) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
          properties: {
            id: s.id,
            icon: 'pin-fuel',
            label: s.e10 !== null ? `${s.e10.toFixed(2).replace('.', ',')}€` : '',
          },
        }))
      : []
  );

  setFc(
    'charging-src',
    visibleLayers.has('charging')
      ? (layerData.charging?.charging ?? []).map((c) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [c.lon, c.lat] },
          properties: { id: c.id, kind: c.kind },
        }))
      : []
  );

  setFc(
    'bikes-src',
    visibleLayers.has('bikes')
      ? (layerData.bikes?.bikes ?? []).map((b) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [b.lon, b.lat] },
          properties: {
            id: b.id,
            icon: b.kind === 'swu2go' ? 'pin-sharing' : 'pin-bike',
            label:
              b.kind === 'counter' && b.latestCount !== null
                ? `${b.latestCount}`
                : b.batteryPct !== null
                  ? `${b.batteryPct}%`
                  : '',
          },
        }))
      : []
  );

  setFc(
    'water-src',
    visibleLayers.has('water')
      ? (layerData.water?.water ?? []).map((w) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [w.lon, w.lat] },
          properties: {
            id: w.id,
            icon: 'pin-water',
            label:
              w.levelCm !== null
                ? `${w.levelCm} cm`
                : w.waterTempC !== null
                  ? `${w.waterTempC}°C`
                  : w.name,
          },
        }))
      : []
  );

  setFc(
    'air-src',
    visibleLayers.has('air')
      ? (layerData.air?.air?.stations ?? []).map((a) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [a.lon, a.lat] },
          properties: {
            id: a.id,
            icon: a.kind === 'radiation' ? 'pin-odl' : 'pin-air',
            label:
              a.radiationUsv !== null
                ? `${a.radiationUsv.toFixed(2)} µSv`
                : a.pm25 !== null
                  ? `PM ${Math.round(a.pm25)}`
                  : '',
          },
        }))
      : []
  );

  setFc(
    'airspace-src',
    visibleLayers.has('airspace')
      ? (layerData.airspace?.airspace ?? []).map((ac) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [ac.lon, ac.lat] },
          properties: { id: ac.hex, heading: ac.heading, isRescue: ac.isRescue },
        }))
      : []
  );

  const rw = visibleLayers.has('roadworks') ? (layerData.roadworks?.roadworks ?? []) : [];
  setFc(
    'rw-lines',
    rw
      .filter((r) => r.coords && r.coords.length >= 2)
      .map((r) => ({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: r.coords! },
        properties: { id: r.id, severity: r.severity },
      }))
  );
  setFc(
    'rw-pts',
    rw.map((r) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [r.lon, r.lat] },
      properties: { id: r.id, severity: r.severity },
    }))
  );

  setFc(
    'iot-src',
    visibleLayers.has('iot')
      ? (layerData.iot?.iot?.nodes ?? []).map((n) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [n.lon, n.lat] },
          properties: {
            id: n.id,
            icon: 'pin-iot',
            label: n.value !== null ? `${Math.round(n.value)} ${n.unit}`.trim() : '',
          },
        }))
      : []
  );
}
