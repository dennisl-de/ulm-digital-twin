'use client';

import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap } from 'maplibre-gl';
import { getTripCorridorCoords, interpolateVehicles, prepareSegments, type PrecomputedSegment } from '@/lib/transit/interpolate';
import { occupancyColor } from '@/components/KpiPrimitives';
import type {
  InterpolatedVehicle,
  LayerId,
  LayerResponse,
  LiveVehiclesResponse,
  SelectedEntity,
} from '@/lib/types';

const ULM_CENTER: [number, number] = [9.9916, 48.3975];
const MAX_BOUNDS: [[number, number], [number, number]] = [
  [9.62, 48.18],
  [10.38, 48.62],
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

function makeArrowImage(size = 48): ImageData {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const mid = size / 2;
  ctx.clearRect(0, 0, size, size);
  ctx.beginPath();
  ctx.moveTo(mid, 4);
  ctx.lineTo(size - 9, size - 10);
  ctx.lineTo(mid, size - 17);
  ctx.lineTo(9, size - 10);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(15,23,42,0.45)';
  ctx.stroke();
  return ctx.getImageData(0, 0, size, size);
}

function makePlaneImage(size = 48): ImageData {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const m = size / 2;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(15,23,42,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(m, 4);
  ctx.lineTo(m + 4, 17);
  ctx.lineTo(size - 5, 24);
  ctx.lineTo(size - 5, 29);
  ctx.lineTo(m + 4, 26);
  ctx.lineTo(m + 3, 38);
  ctx.lineTo(m + 10, 42);
  ctx.lineTo(m + 10, 45);
  ctx.lineTo(m, 42);
  ctx.lineTo(m - 10, 45);
  ctx.lineTo(m - 10, 42);
  ctx.lineTo(m - 3, 38);
  ctx.lineTo(m - 4, 26);
  ctx.lineTo(5, 29);
  ctx.lineTo(5, 24);
  ctx.lineTo(m - 4, 17);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  return ctx.getImageData(0, 0, size, size);
}

interface MapStageProps {
  dark: boolean;
  is3D: boolean;
  aerial: boolean;
  activeLayers: Set<LayerId>;
  vehiclesData: LiveVehiclesResponse | null;
  layerData: Partial<Record<LayerId, LayerResponse>>;
  selected: SelectedEntity | null;
  userPos: { lon: number; lat: number } | null;
  flyToUserSeq: number;
  onSelect: (entity: SelectedEntity | null) => void;
  onActiveVehicleCount: (count: number) => void;
}

export function MapStage({
  dark,
  is3D,
  aerial,
  activeLayers,
  vehiclesData,
  layerData,
  selected,
  userPos,
  flyToUserSeq,
  onSelect,
  onActiveVehicleCount,
}: MapStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const readyRef = useRef(false);
  const preparedRef = useRef<PrecomputedSegment[]>([]);
  const latestVehiclesRef = useRef<Map<string, InterpolatedVehicle>>(new Map());
  const activeLayersRef = useRef(activeLayers);
  const layerDataRef = useRef(layerData);
  const onSelectRef = useRef(onSelect);
  const onCountRef = useRef(onActiveVehicleCount);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);

  activeLayersRef.current = activeLayers;
  layerDataRef.current = layerData;
  onSelectRef.current = onSelect;
  onCountRef.current = onActiveVehicleCount;

  useEffect(() => {
    preparedRef.current = vehiclesData ? prepareSegments(vehiclesData.segments) : [];
  }, [vehiclesData]);

  // Helper to ensure all custom GPU sources & layers exist after any style load
  const setupSourcesAndLayers = (map: MLMap) => {
    if (!map.hasImage('veh-arrow')) {
      map.addImage('veh-arrow', makeArrowImage(48), { sdf: true });
    }
    if (!map.hasImage('plane-icon')) {
      map.addImage('plane-icon', makePlaneImage(48), { sdf: true });
    }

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

    // 2. Roadworks polylines & points
    if (!map.getSource('rw-lines')) {
      map.addSource('rw-lines', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'rw-lines-layer',
        type: 'line',
        source: 'rw-lines',
        paint: {
          'line-color': ['match', ['get', 'severity'], 'closure', '#e11d48', '#d97706'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3, 15, 6],
          'line-opacity': 0.85,
        },
      });
    }
    if (!map.getSource('rw-pts')) {
      map.addSource('rw-pts', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'rw-pts-layer',
        type: 'circle',
        source: 'rw-pts',
        paint: {
          'circle-radius': 8,
          'circle-color': ['match', ['get', 'severity'], 'nina', '#dc2626', 'closure', '#e11d48', '#d97706'],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });
    }

    // 3. Selected vehicle corridor highlight
    if (!map.getSource('trip-corridor')) {
      map.addSource('trip-corridor', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'trip-corridor-glow',
        type: 'line',
        source: 'trip-corridor',
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 9,
          'line-opacity': 0.25,
        },
      });
      map.addLayer({
        id: 'trip-corridor-line',
        type: 'line',
        source: 'trip-corridor',
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 3.5,
          'line-opacity': 0.92,
        },
      });
    }

    // 4. Charging (clustered for 60 FPS with 600+ locations)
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
          'circle-color': '#16a34a',
          'circle-radius': ['step', ['get', 'point_count'], 14, 15, 18, 50, 22],
          'circle-stroke-width': 2,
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
        type: 'circle',
        source: 'charging-src',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-radius': 6.5,
          'circle-color': ['match', ['get', 'kind'], 'sharing', '#0d9488', '#16a34a'],
          'circle-stroke-width': 1.8,
          'circle-stroke-color': '#ffffff',
        },
      });
    }

    // 5. Generic Point Layers (Parking, Fuel, Water, Air, IoT)
    const addPointLayer = (
      srcId: string,
      circleId: string,
      labelId: string,
      radius: number,
      labelField: string
    ) => {
      if (map.getSource(srcId)) return;
      map.addSource(srcId, { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: circleId,
        type: 'circle',
        source: srcId,
        paint: {
          'circle-radius': radius,
          'circle-color': ['get', 'color'],
          'circle-stroke-width': 2.2,
          'circle-stroke-color': '#ffffff',
        },
      });
      map.addLayer({
        id: labelId,
        type: 'symbol',
        source: srcId,
        layout: {
          'text-field': ['get', labelField],
          'text-size': 10.5,
          'text-font': ['Noto Sans Bold'],
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': 'rgba(15,23,42,0.55)',
          'text-halo-width': 0.8,
        },
      });
    };

    addPointLayer('parking-src', 'parking-pts', 'parking-lbl', 14, 'label');
    addPointLayer('fuel-src', 'fuel-pts', 'fuel-lbl', 15, 'label');
    addPointLayer('water-src', 'water-pts', 'water-lbl', 14, 'label');
    addPointLayer('air-src', 'air-pts', 'air-lbl', 11, 'label');
    addPointLayer('iot-src', 'iot-pts', 'iot-lbl', 11, 'label');

    // 6. Live 60-FPS Vehicles (delay ring + colored capsule + directional arrow + line pill)
    if (!map.getSource('vehicles-src')) {
      map.addSource('vehicles-src', { type: 'geojson', data: EMPTY_FC });
      // Subtle amber/rose halo when delayed >= 3 min
      map.addLayer({
        id: 'vehicles-delay',
        type: 'circle',
        source: 'vehicles-src',
        filter: ['>=', ['get', 'delaySec'], 180],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 9, 14, 15],
          'circle-color': 'transparent',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': ['case', ['>=', ['get', 'delaySec'], 360], '#e11d48', '#f59e0b'],
          'circle-stroke-opacity': 0.85,
        },
      });
      // Main sleek 2D vehicle directional marker
      map.addLayer({
        id: 'vehicles-dir',
        type: 'symbol',
        source: 'vehicles-src',
        layout: {
          'icon-image': 'veh-arrow',
          'icon-size': [
            'match',
            ['get', 'mode'],
            'highspeed_rail', 0.72,
            'regional_rail', 0.64,
            'tram', 0.6,
            0.52,
          ],
          'icon-rotate': ['get', 'bearing'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: {
          'icon-color': ['get', 'color'],
        },
      });
      // Crisp line number label
      map.addLayer({
        id: 'vehicles-lbl',
        type: 'symbol',
        source: 'vehicles-src',
        minzoom: 11.2,
        layout: {
          'text-field': ['get', 'line'],
          'text-size': 10,
          'text-font': ['Noto Sans Bold'],
          'text-offset': [0, 1.35],
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': ['get', 'color'],
          'text-halo-color': dark ? '#0b1116' : '#ffffff',
          'text-halo-width': 1.8,
        },
      });
    }

    // 7. Live Airspace (planes + Christoph 22 rescue heli)
    if (!map.getSource('airspace-src')) {
      map.addSource('airspace-src', { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'airspace-pts',
        type: 'symbol',
        source: 'airspace-src',
        layout: {
          'icon-image': 'plane-icon',
          'icon-size': ['case', ['get', 'isRescue'], 0.72, 0.56],
          'icon-rotate': ['get', 'heading'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
        },
        paint: {
          'icon-color': ['case', ['get', 'isRescue'], '#dc2626', '#0f172a'],
        },
      });
    }

    // Wire click handlers
    const interactiveLayers = [
      'vehicles-dir',
      'parking-pts',
      'fuel-pts',
      'charging-pts',
      'water-pts',
      'air-pts',
      'airspace-pts',
      'rw-pts-layer',
      'rw-lines-layer',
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

      if (lid === 'vehicles-dir') {
        const v = latestVehiclesRef.current.get(id);
        if (v) onSelectRef.current({ kind: 'vehicle', data: v });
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

    // Expand EV clusters on click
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

  // Mount MapLibre once in pure 2D!
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: STYLES.light2d,
      center: ULM_CENTER,
      zoom: 13.2,
      pitch: 0,
      bearing: 0,
      minZoom: 10,
      maxZoom: 18.5,
      maxBounds: MAX_BOUNDS,
      attributionControl: { compact: true },
    });
    mapRef.current = map;

    map.on('load', () => {
      setupSourcesAndLayers(map);
    });

    // Smooth GPU animation loop for moving vehicles (~25 fps updates = silky smooth + ultra low CPU)
    let rafId = 0;
    let lastTick = 0;
    const tick = (ts: number) => {
      rafId = requestAnimationFrame(tick);
      if (!readyRef.current || ts - lastTick < 40) return;
      lastTick = ts;

      const src = map.getSource('vehicles-src') as GeoJSONSource | undefined;
      if (!src) return;
      if (!activeLayersRef.current.has('transit')) {
        if (latestVehiclesRef.current.size > 0) {
          latestVehiclesRef.current.clear();
          src.setData(EMPTY_FC);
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

  // Switch basemap style cleanly when dark or 3D changes
  const prevStyleRef = useRef<string>(STYLES.light2d);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const nextStyle = is3D ? STYLES.liberty3d : dark ? STYLES.dark2d : STYLES.light2d;
    if (nextStyle !== prevStyleRef.current) {
      prevStyleRef.current = nextStyle;
      readyRef.current = false;
      map.setStyle(nextStyle);
      map.once('style.load', () => {
        setupSourcesAndLayers(map);
        syncAllLayers(map, activeLayersRef.current, layerDataRef.current, aerial);
      });
    }
    map.easeTo({ pitch: is3D ? 52 : 0, duration: 500 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark, is3D]);

  // Sync aerial & all lazy data layers whenever activeLayers or layerData updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    syncAllLayers(map, activeLayers, layerData, aerial);
  }, [activeLayers, layerData, aerial]);

  // Highlight selected vehicle corridor
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const src = map.getSource('trip-corridor') as GeoJSONSource | undefined;
    if (!src) return;
    if (selected?.kind === 'vehicle' && vehiclesData) {
      const lines = getTripCorridorCoords(vehiclesData.segments, selected.data.tripId);
      src.setData({
        type: 'FeatureCollection',
        features: lines.map((coords) => ({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: coords },
          properties: { color: selected.data.color },
        })),
      });
    } else {
      src.setData(EMPTY_FC);
    }
  }, [selected, vehiclesData]);

  // Render pulsing blue user location marker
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
      map.easeTo({ center: [userPos.lon, userPos.lat], zoom: 14.5, duration: 700 });
    }
  }, [flyToUserSeq, userPos]);

  return <div ref={containerRef} className="h-full w-full" aria-label="Interaktive 2D-Karte Ulm & Neu-Ulm" />;
}

function syncAllLayers(
  map: MLMap,
  activeLayers: Set<LayerId>,
  layerData: Partial<Record<LayerId, LayerResponse>>,
  aerial: boolean
) {
  // Aerial DOP20 visibility
  for (const lid of ['dop20-by-layer', 'dop20-bw-layer']) {
    if (map.getLayer(lid)) {
      map.setLayoutProperty(lid, 'visibility', aerial ? 'visible' : 'none');
    }
  }

  // Live RainViewer Radar raster
  const weather = layerData.weather?.weather;
  const showRadar = activeLayers.has('weather') && Boolean(weather?.radarHost && weather?.radarPath);
  if (showRadar && weather?.radarHost && weather?.radarPath) {
    const tileUrl = `${weather.radarHost}${weather.radarPath}/256/{z}/{x}/{y}/2/1_1.png`;
    if (!map.getSource('rain-radar')) {
      map.addSource('rain-radar', { type: 'raster', tiles: [tileUrl], tileSize: 256, maxzoom: 12 });
      map.addLayer(
        { id: 'rain-radar-layer', type: 'raster', source: 'rain-radar', paint: { 'raster-opacity': 0.55 } },
        map.getLayer('vehicles-dir') ? 'vehicles-dir' : undefined
      );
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

  // Parking
  setFc(
    'parking-src',
    activeLayers.has('parking')
      ? (layerData.parking?.parking ?? []).map((g) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [g.lon, g.lat] },
          properties: {
            id: g.id,
            label: g.isLive && g.vacant !== null ? String(g.vacant) : 'P',
            color: g.isLive ? occupancyColor(g.occupancyPct) : '#64748b',
          },
        }))
      : []
  );

  // Fuel
  setFc(
    'fuel-src',
    activeLayers.has('fuel')
      ? (layerData.fuel?.fuel?.stations ?? []).map((s) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
          properties: {
            id: s.id,
            label: s.e10 !== null ? s.e10.toFixed(2).replace('.', ',') : '⛽',
            color: s.isOpen ? '#ea580c' : '#64748b',
          },
        }))
      : []
  );

  // Charging & Sharing
  setFc(
    'charging-src',
    activeLayers.has('charging')
      ? (layerData.charging?.charging ?? []).map((c) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [c.lon, c.lat] },
          properties: { id: c.id, kind: c.kind },
        }))
      : []
  );

  // Water
  setFc(
    'water-src',
    activeLayers.has('water')
      ? (layerData.water?.water ?? []).map((w) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [w.lon, w.lat] },
          properties: {
            id: w.id,
            label: w.levelCm !== null ? `${w.levelCm}` : w.waterTempC !== null ? `${w.waterTempC}°` : 'W',
            color: w.floodClass >= 2 ? '#e11d48' : w.floodClass === 1 ? '#d97706' : '#0891b2',
          },
        }))
      : []
  );

  // Air & BfS ODL Radiation
  setFc(
    'air-src',
    activeLayers.has('air')
      ? (layerData.air?.air?.stations ?? []).map((a) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [a.lon, a.lat] },
          properties: {
            id: a.id,
            label:
              a.radiationUsv !== null
                ? a.radiationUsv.toFixed(2)
                : a.pm25 !== null
                  ? String(Math.round(a.pm25))
                  : '·',
            color: a.kind === 'radiation' ? '#4f46e5' : (a.pm25 ?? 0) > 25 ? '#d97706' : '#10b981',
          },
        }))
      : []
  );

  // Airspace
  setFc(
    'airspace-src',
    activeLayers.has('airspace')
      ? (layerData.airspace?.airspace ?? []).map((ac) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [ac.lon, ac.lat] },
          properties: { id: ac.hex, heading: ac.heading, isRescue: ac.isRescue },
        }))
      : []
  );

  // Roadworks & NINA
  const rw = activeLayers.has('roadworks') ? (layerData.roadworks?.roadworks ?? []) : [];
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

  // IoT & City
  setFc(
    'iot-src',
    activeLayers.has('iot')
      ? (layerData.iot?.iot?.nodes ?? []).map((n) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [n.lon, n.lat] },
          properties: {
            id: n.id,
            label: n.value !== null ? String(Math.round(n.value)) : '★',
            color:
              n.category === 'event'
                ? '#d97706'
                : n.category === 'crowd'
                  ? '#0284c7'
                  : '#0f766e',
          },
        }))
      : []
  );
}
