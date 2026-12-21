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
import { buildVehicle3DFeatures, registerAllSprites, resolveDynamicSprite } from '@/components/map-sprites';
import type {
  FuelKind,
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
  parking: { center: [9.9922, 48.3985], zoom: 14.2 },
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

const INTERACTIVE_LAYERS = [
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

function buildStopTickFeatures(trip: FullTripDetail): GeoJSON.Feature[] {
  const tickHalfLen = 0.00042;
  return trip.stops.map((s, i) => {
    const next = trip.stops[i + 1];
    const prev = trip.stops[i - 1];
    const dx = next ? next.lon - s.lon : prev ? s.lon - prev.lon : (trip.coords[1]?.[0] ?? 1) - (trip.coords[0]?.[0] ?? 0);
    const dy = next ? next.lat - s.lat : prev ? s.lat - prev.lat : (trip.coords[1]?.[1] ?? 0) - (trip.coords[0]?.[1] ?? 0);
    const len = Math.hypot(dx * 0.664, dy) || 1;
    const nx = (-dy / len) * (tickHalfLen / 0.664);
    const ny = ((dx * 0.664) / len) * tickHalfLen;
    return {
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [[s.lon - nx, s.lat - ny], [s.lon + nx, s.lat + ny]] },
      properties: { color: trip.color, name: s.name, passed: s.passed, isTerminal: i === 0 || i === trip.stops.length - 1 },
    };
  });
}

interface MapStageProps {
  dark: boolean;
  is3D: boolean;
  aerial: boolean;
  fuelKind: FuelKind;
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
  fuelKind,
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
  const stateRef = useRef({ dark, is3D, aerial, fuelKind, visibleLayers, layerData, radarFramePath, onSelect, onActiveVehicleCount });
  stateRef.current = { dark, is3D, aerial, fuelKind, visibleLayers, layerData, radarFramePath, onSelect, onActiveVehicleCount };
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const currentRadarTileRef = useRef<string | null>(null);
  const had3DDataRef = useRef(false);
  const lastCountRef = useRef(-1);

  useEffect(() => {
    preparedRef.current = vehiclesData ? prepareSegments(vehiclesData.segments) : [];
  }, [vehiclesData]);

  const setupSourcesAndLayers = (map: MLMap) => {
    const { dark: isDark, is3D: in3D } = stateRef.current;
    registerAllSprites(map);
    const firstSymbol = map.getStyle().layers?.find((l) => l.type === 'symbol')?.id;

    // 1. Optional DOP20 Aerial (BY + BW)
    for (const [src, lid, url] of [
      ['dop20-by', 'dop20-by-layer', DOP20_BY],
      ['dop20-bw', 'dop20-bw-layer', DOP20_BW],
    ] as const) {
      if (!map.getSource(src)) {
        map.addSource(src, { type: 'raster', tiles: [url], tileSize: 256, maxzoom: 19 });
        map.addLayer({ id: lid, type: 'raster', source: src, layout: { visibility: 'none' } }, firstSymbol);
      }
    }

    // 2. Traffic & Roadworks lines + badges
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

    // 3. Selected Vehicle Route + Stop Ticks
    if (!map.getSource('trip-corridor')) {
      map.addSource('trip-corridor', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({ id: 'trip-corridor-glow', type: 'line', source: 'trip-corridor', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 11, 'line-opacity': 0.22 } });
      map.addLayer({ id: 'trip-corridor-line', type: 'line', source: 'trip-corridor', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-opacity': 0.95 } });
    }
    if (!map.getSource('trip-stop-ticks')) {
      map.addSource('trip-stop-ticks', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({ id: 'trip-stop-ticks-halo', type: 'line', source: 'trip-stop-ticks', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['case', ['get', 'isTerminal'], 7.5, 5.5], 'line-opacity': 0.9 } });
      map.addLayer({ id: 'trip-stop-ticks-line', type: 'line', source: 'trip-stop-ticks', layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'isTerminal'], 4.5, 3], 'line-opacity': ['case', ['get', 'passed'], 0.45, 1] } });
    }

    // 4. EV Charging & Sharing (clustered)
    if (!map.getSource('charging-src')) {
      map.addSource('charging-src', { type: 'geojson', data: EMPTY_FC, cluster: true, clusterMaxZoom: 14, clusterRadius: 42 });
      map.addLayer({
        id: 'charging-clusters',
        type: 'circle',
        source: 'charging-src',
        filter: ['has', 'point_count'],
        paint: { 'circle-color': '#059669', 'circle-radius': ['step', ['get', 'point_count'], 15, 15, 19, 50, 23], 'circle-stroke-width': 2.5, 'circle-stroke-color': '#ffffff' },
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
        layout: { 'icon-image': ['match', ['get', 'kind'], 'sharing', 'pin-sharing', 'pin-ev'], 'icon-size': 0.72, 'icon-allow-overlap': true },
      });
    }

    // 5. Dynamic Retina Pill Layers (Parking & Fuel — icon IS the complete auto-sized pill!)
    for (const [srcId, lid, allowOverlap] of [
      ['parking-src', 'parking-pts', true],
      ['fuel-src', 'fuel-pts', false],
    ] as const) {
      if (map.getSource(srcId)) continue;
      map.addSource(srcId, { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: lid,
        type: 'symbol',
        source: srcId,
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 10.5, 0.72, 13.5, 0.88, 15.5, 1.0],
          'icon-allow-overlap': allowOverlap,
          'icon-padding': 2,
          'symbol-sort-key': ['get', 'sortKey'],
        },
      });
    }

    // 6. Standard Badge + Label Layers (Bikes, Water, Air, IoT)
    for (const [srcId, lid] of [
      ['bikes-src', 'bikes-pts'],
      ['water-src', 'water-pts'],
      ['air-src', 'air-pts'],
      ['iot-src', 'iot-pts'],
    ] as const) {
      if (map.getSource(srcId)) continue;
      map.addSource(srcId, { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: lid,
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
          'text-color': isDark ? '#f8fafc' : '#0f172a',
          'text-halo-color': isDark ? '#0b1116' : '#ffffff',
          'text-halo-width': 1.8,
        },
      });
    }

    // 7. 3D GPU-Extruded Moving Vehicles + Zoom-Adaptive 2D Vehicles
    if (!map.getSource('vehicles-3d-src')) {
      map.addSource('vehicles-3d-src', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'vehicles-3d-layer',
        type: 'fill-extrusion',
        source: 'vehicles-3d-src',
        layout: { visibility: in3D ? 'visible' : 'none' },
        paint: { 'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-opacity': 0.96 },
      });
    }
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
      map.addLayer({
        id: 'vehicles-arrow',
        type: 'symbol',
        source: 'vehicles-src',
        maxzoom: 13.6,
        layout: {
          'icon-image': 'veh-arrow',
          'icon-size': ['match', ['get', 'mode'], 'highspeed_rail', 0.95, 'regional_rail', 0.86, 'tram', 0.82, 0.72],
          'icon-rotate': ['get', 'bearing'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: { 'icon-color': ['get', 'color'] },
      });
      map.addLayer({
        id: 'vehicles-model',
        type: 'symbol',
        source: 'vehicles-src',
        minzoom: 13.6,
        layout: {
          visibility: in3D ? 'none' : 'visible',
          'icon-image': ['match', ['get', 'mode'], 'tram', 'model-tram', 'highspeed_rail', 'model-ice', 'regional_rail', 'model-regio', 'coach', 'model-coach', 'model-bus'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 13.6, 0.52, 16, 0.8, 18, 1.05],
          'icon-rotate': ['get', 'bearing'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      });
      map.addLayer({
        id: 'vehicles-lbl',
        type: 'symbol',
        source: 'vehicles-src',
        minzoom: 11.4,
        layout: { 'text-field': ['get', 'line'], 'text-size': 10, 'text-font': ['Noto Sans Bold'], 'text-offset': [0, 1.45], 'text-allow-overlap': false },
        paint: { 'text-color': ['get', 'color'], 'text-halo-color': isDark ? '#0b1116' : '#ffffff', 'text-halo-width': 1.8 },
      });
    }

    // 8. Live Airspace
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
        paint: { 'icon-color': ['case', ['get', 'isRescue'], '#dc2626', isDark ? '#f8fafc' : '#0f172a'] },
      });
    }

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

    // Bind dynamic sprite generator & map events ONCE (zero listener leak across Dark/3D switches!)
    map.on('styleimagemissing', (e) => {
      resolveDynamicSprite(map, e.id);
    });

    map.on('mousemove', (e) => {
      if (!readyRef.current) return;
      const activeIds = [...INTERACTIVE_LAYERS, 'charging-clusters'].filter((l) => Boolean(map.getLayer(l)));
      const hit = map.queryRenderedFeatures(e.point, { layers: activeIds });
      map.getCanvas().style.cursor = hit.length ? 'pointer' : '';
    });

    map.on('click', async (e) => {
      if (!readyRef.current) return;
      const clusterHits = map.getLayer('charging-clusters')
        ? map.queryRenderedFeatures(e.point, { layers: ['charging-clusters'] })
        : [];
      if (clusterHits.length) {
        const cid = clusterHits[0].properties?.cluster_id;
        const src = map.getSource('charging-src') as GeoJSONSource | undefined;
        if (cid != null && src) {
          const zoom = await src.getClusterExpansionZoom(Number(cid));
          map.easeTo({ center: (clusterHits[0].geometry as GeoJSON.Point).coordinates as [number, number], zoom, duration: 400 });
          return;
        }
      }

      const hits = map.queryRenderedFeatures(e.point, {
        layers: INTERACTIVE_LAYERS.filter((l) => Boolean(map.getLayer(l))),
      });
      const { layerData: data, onSelect: pick } = stateRef.current;
      if (!hits.length) return pick(null);

      const lid = hits[0].layer.id;
      const id = String(hits[0].properties?.id ?? '');
      if (lid === 'vehicles-model' || lid === 'vehicles-arrow' || lid === 'vehicles-3d-layer') {
        const v = latestVehiclesRef.current.get(id);
        if (v) pick({ kind: 'vehicle', data: v });
      } else if (lid === 'traffic-lines-layer') {
        const c = data.traffic?.traffic?.corridors.find((x) => x.id === id);
        if (c) pick({ kind: 'traffic', data: c });
      } else if (lid === 'parking-pts') {
        const g = data.parking?.parking?.find((x) => x.id === id);
        if (g) pick({ kind: 'parking', data: g });
      } else if (lid === 'fuel-pts') {
        const fuel = data.fuel?.fuel;
        const s = fuel?.stations.find((x) => x.id === id);
        if (s && fuel) {
          pick({
            kind: 'fuel',
            data: s,
            medianE10: fuel.medianE10,
            medianE5: fuel.medianE5,
            medianDiesel: fuel.medianDiesel,
            advice: fuel.advice,
          });
        }
      } else if (lid === 'charging-pts') {
        const c = data.charging?.charging?.find((x) => x.id === id);
        if (c) pick({ kind: 'charging', data: c });
      } else if (lid === 'bikes-pts') {
        const b = data.bikes?.bikes?.find((x) => x.id === id);
        if (b) pick({ kind: 'bike', data: b });
      } else if (lid === 'water-pts') {
        const w = data.water?.water?.find((x) => x.id === id);
        if (w) pick({ kind: 'water', data: w });
      } else if (lid === 'air-pts') {
        const a = data.air?.air?.stations.find((x) => x.id === id);
        if (a) pick({ kind: 'air', data: a });
      } else if (lid === 'airspace-pts') {
        const ac = data.airspace?.airspace?.find((x) => x.hex === id);
        if (ac) pick({ kind: 'aircraft', data: ac });
      } else if (lid === 'rw-pts-layer' || lid === 'rw-lines-layer') {
        const r = data.roadworks?.roadworks?.find((x) => x.id === id);
        if (r) pick({ kind: 'roadwork', data: r });
      } else if (lid === 'iot-pts') {
        const n = data.iot?.iot?.nodes.find((x) => x.id === id);
        if (n) pick({ kind: 'iot', data: n });
      }
    });

    map.on('load', () => {
      setupSourcesAndLayers(map);
      const s = stateRef.current;
      syncAllLayers(map, s.visibleLayers, s.layerData, s.aerial, s.dark, s.fuelKind, s.radarFramePath, currentRadarTileRef);
    });

    // Adaptive, tab-visibility-aware vehicle motion loop (zero wasted CPU when idle or hidden)
    let rafId = 0;
    let lastTick = 0;
    const tick = (ts: number) => {
      rafId = requestAnimationFrame(tick);
      if (document.hidden || !readyRef.current) return;
      const minInterval = map.getZoom() >= 13.5 ? 55 : 130;
      if (ts - lastTick < minInterval) return;
      lastTick = ts;

      const src = map.getSource('vehicles-src') as GeoJSONSource | undefined;
      if (!src) return;
      const src3d = map.getSource('vehicles-3d-src') as GeoJSONSource | undefined;

      if (!stateRef.current.visibleLayers.has('transit') || preparedRef.current.length === 0) {
        if (latestVehiclesRef.current.size > 0) {
          latestVehiclesRef.current.clear();
          src.setData(EMPTY_FC);
        }
        if (had3DDataRef.current && src3d) {
          src3d.setData(EMPTY_FC);
          had3DDataRef.current = false;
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
          properties: { id: v.id, mode: v.mode, line: v.line, color: v.color, bearing: v.bearing, delaySec: v.delaySec },
        };
      }
      latestVehiclesRef.current = nextMap;
      src.setData({ type: 'FeatureCollection', features });

      if (stateRef.current.is3D && src3d) {
        src3d.setData({ type: 'FeatureCollection', features: buildVehicle3DFeatures(active) });
        had3DDataRef.current = true;
      } else if (had3DDataRef.current && src3d) {
        src3d.setData(EMPTY_FC);
        had3DDataRef.current = false;
      }

      if (active.length !== lastCountRef.current) {
        lastCountRef.current = active.length;
        stateRef.current.onActiveVehicleCount(active.length);
      }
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
        const s = stateRef.current;
        syncAllLayers(map, s.visibleLayers, s.layerData, s.aerial, s.dark, s.fuelKind, s.radarFramePath, currentRadarTileRef);
      });
    } else if (readyRef.current) {
      if (map.getLayer('vehicles-3d-layer')) map.setLayoutProperty('vehicles-3d-layer', 'visibility', is3D ? 'visible' : 'none');
      if (map.getLayer('vehicles-model')) map.setLayoutProperty('vehicles-model', 'visibility', is3D ? 'none' : 'visible');
    }
    map.easeTo({ pitch: is3D ? 54 : 0, duration: 500 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark, is3D]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    syncAllLayers(map, visibleLayers, layerData, aerial, dark, fuelKind, radarFramePath, currentRadarTileRef);
  }, [visibleLayers, layerData, aerial, dark, fuelKind, radarFramePath]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || focusSeq === 0 || !activeLayer) return;
    const preset = LAYER_CAMERA_FOCUS[activeLayer];
    if (preset) map.easeTo({ center: preset.center, zoom: preset.zoom, duration: 600 });
  }, [focusSeq, activeLayer]);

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
          features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: selectedTrip.coords }, properties: { color: selectedTrip.color } }],
        });
        tickSrc.setData({ type: 'FeatureCollection', features: buildStopTickFeatures(selectedTrip) });
      } else if (vehiclesData) {
        routeSrc.setData({
          type: 'FeatureCollection',
          features: getTripCorridorCoords(vehiclesData.segments, selected.data.tripId).map((coords) => ({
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

  // GPS marker built with pure DOM nodes (no innerHTML)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !userPos) return;
    if (!userMarkerRef.current) {
      const el = document.createElement('div');
      el.className = 'relative flex h-5 w-5 items-center justify-center';
      const ring = document.createElement('span');
      ring.className = 'user-dot-ring absolute inset-0 rounded-full bg-sky-500/45';
      const dot = document.createElement('span');
      dot.className = 'relative h-3.5 w-3.5 rounded-full border-2 border-white bg-sky-500 shadow-md';
      el.append(ring, dot);
      userMarkerRef.current = new maplibregl.Marker({ element: el }).setLngLat([userPos.lon, userPos.lat]).addTo(map);
    } else {
      userMarkerRef.current.setLngLat([userPos.lon, userPos.lat]);
    }
  }, [userPos]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !userPos || flyToUserSeq === 0) return;
    if (
      userPos.lon >= MAX_BOUNDS[0][0] && userPos.lon <= MAX_BOUNDS[1][0] &&
      userPos.lat >= MAX_BOUNDS[0][1] && userPos.lat <= MAX_BOUNDS[1][1]
    ) {
      map.easeTo({ center: [userPos.lon, userPos.lat], zoom: 15.2, duration: 700 });
    }
  }, [flyToUserSeq, userPos]);

  return <div ref={containerRef} className="h-full w-full" aria-label="Interaktive Karte Ulm & Neu-Ulm" />;
}

function parkingTone(isLive: boolean, pct: number | null): string {
  if (!isLive || pct === null) return 'slate';
  if (pct >= 88) return 'rose';
  if (pct >= 68) return 'amber';
  return 'green';
}

function syncAllLayers(
  map: MLMap,
  visibleLayers: Set<LayerId>,
  layerData: Partial<Record<LayerId, LayerResponse>>,
  aerial: boolean,
  dark: boolean,
  fuelKind: FuelKind,
  radarFramePath: string | null,
  currentRadarTileRef: React.MutableRefObject<string | null>
) {
  const theme = dark ? 'dark' : 'light';
  for (const lid of ['dop20-by-layer', 'dop20-bw-layer']) {
    if (map.getLayer(lid)) map.setLayoutProperty(lid, 'visibility', aerial ? 'visible' : 'none');
  }

  // RainViewer radar (strictly maxzoom 7 free tier)
  const weather = layerData.weather?.weather;
  const activePath = radarFramePath ?? weather?.radarPath ?? null;
  if (visibleLayers.has('weather') && weather?.radarHost && activePath) {
    const tileUrl = `${weather.radarHost}${activePath}/256/{z}/{x}/{y}/2/1_1.png`;
    if (currentRadarTileRef.current !== tileUrl) {
      if (map.getLayer('rain-radar-layer')) map.removeLayer('rain-radar-layer');
      if (map.getSource('rain-radar')) map.removeSource('rain-radar');
      map.addSource('rain-radar', { type: 'raster', tiles: [tileUrl], tileSize: 256, minzoom: 2, maxzoom: 7 });
      map.addLayer(
        { id: 'rain-radar-layer', type: 'raster', source: 'rain-radar', paint: { 'raster-opacity': 0.58, 'raster-fade-duration': 150 } },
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

  // Parking: dynamic Retina auto-sized pill (`park:<tone>:<theme>:<count>`)
  setFc(
    'parking-src',
    visibleLayers.has('parking')
      ? (layerData.parking?.parking ?? []).map((g) => {
          const text = g.isLive && g.vacant !== null ? String(g.vacant) : '—';
          return {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [g.lon, g.lat] },
            properties: {
              id: g.id,
              icon: `park:${parkingTone(g.isLive, g.occupancyPct)}:${theme}:${text}`,
              sortKey: g.isLive ? -(g.vacant ?? 0) : 1000,
            },
          };
        })
      : []
  );

  // Fuel: color-coded dynamic Retina price pills for selected fuelKind (e10/e5/diesel)
  const fuel = layerData.fuel?.fuel;
  const cheapest =
    fuelKind === 'diesel' ? fuel?.cheapestDiesel : fuelKind === 'e5' ? fuel?.cheapestE5 : fuel?.cheapestE10;
  setFc(
    'fuel-src',
    visibleLayers.has('fuel')
      ? (fuel?.stations ?? []).map((s) => {
          const price = fuelKind === 'diesel' ? s.diesel : fuelKind === 'e5' ? s.e5 : s.e10;
          const label = !s.isOpen ? 'Zu' : price !== null ? price.toFixed(3).replace('.', ',') : '—';
          const diffCt = s.isOpen && price !== null && cheapest != null ? Math.round((price - cheapest) * 100) : null;
          const tier = !s.isOpen ? 'closed' : diffCt !== null && diffCt <= 1 ? 'best' : diffCt !== null && diffCt >= 5 ? 'high' : 'mid';
          return {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
            properties: {
              id: s.id,
              icon: `fuel:${tier}:${theme}:${label}`,
              sortKey: !s.isOpen ? 999 : price !== null ? Math.round(price * 1000) : 998,
            },
          };
        })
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
            label: b.kind === 'counter' && b.latestCount !== null ? `${b.latestCount}` : b.batteryPct !== null ? `${b.batteryPct}%` : '',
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
            label: w.levelCm !== null ? `${w.levelCm} cm` : w.waterTempC !== null ? `${String(w.waterTempC).replace('.', ',')} °C` : w.name,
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
            label: a.radiationUsv !== null ? `${a.radiationUsv.toFixed(2).replace('.', ',')} µSv` : a.pm25 !== null ? `PM ${Math.round(a.pm25)}` : '',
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
    rw.filter((r) => r.coords && r.coords.length >= 2).map((r) => ({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: r.coords! },
      properties: { id: r.id, severity: r.severity },
    }))
  );
  setFc(
    'rw-pts',
    rw.map((r) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [r.lon, r.lat] }, properties: { id: r.id, severity: r.severity } }))
  );

  setFc(
    'iot-src',
    visibleLayers.has('iot')
      ? (layerData.iot?.iot?.nodes ?? []).map((n) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [n.lon, n.lat] },
          properties: { id: n.id, icon: 'pin-iot', label: n.value !== null ? `${Math.round(n.value)} ${n.unit}`.trim() : '' },
        }))
      : []
  );
}
