'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import maplibregl, {
  type GeoJSONSource,
  type Marker,
  type StyleSpecification,
} from 'maplibre-gl';
import type { StreetViewCameraState } from '@/components/MapillaryViewer';
import {
  buildGoogleMapsDirectionsUrl,
  CAMERA_PRESETS,
} from '@/lib/data/ulm-catalog';
import type {
  AircraftTrack,
  AirSensorNode,
  AutobahnIncident,
  CameraPresetId,
  FloodGauge,
  MapLayerVisibility,
  MapTheme,
  OriginPoint,
  ParkingFacility,
  RankedParking,
  RoadworkFeature,
  RouteDestination,
  RouteProfile,
  StreetRouteResult,
  TwinLens,
  TwinSnapshot,
} from '@/lib/types';
import {
  AlertTriangle,
  Bike,
  Box,
  Car,
  ChevronDown,
  ChevronRight,
  Clock,
  Cloud,
  CloudRain,
  CloudSun,
  Construction,
  Crosshair,
  ExternalLink,
  Eye,
  Footprints,
  Layers,
  Leaf,
  Loader2,
  MapPin,
  Mountain,
  Plane,
  Route,
  Sun,
  X,
} from 'lucide-react';

const OPENFREEMAP_LIBERTY_URL = 'https://tiles.openfreemap.org/styles/liberty';
const AWS_TERRARIUM_TILES =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const ESRI_IMAGERY_TILES =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const MAPILLARY_TOKEN = (process.env.NEXT_PUBLIC_MAPILLARY_TOKEN ?? '').trim();

const DynamicMapillaryViewer = dynamic(
  () => import('@/components/MapillaryViewer').then((m) => m.MapillaryViewer),
  { ssr: false }
);

const ROUTE_ANIMATION_MS = 750;
// MapLibre GL 5.x RTT terrain drops foreground tiles & breaks raycasting at high zoom
// when overscaled past DEM maxzoom. Auto-suspend DEM terrain in street-level close-ups.
const TERRAIN_DISABLE_ZOOM = 14.6;
const TERRAIN_ENABLE_ZOOM = 14.1;
const TERRAIN_EXAGGERATION = 1.15;

const PROFILE_COLORS: Record<RouteProfile, { core: string; glow: string }> = {
  driving: { core: '#0f6258', glow: '#2dd4bf' },
  cycling: { core: '#169c6b', glow: '#34d399' },
  walking: { core: '#4f46e5', glow: '#818cf8' },
};

function createDarkOpsStyle(base: StyleSpecification): StyleSpecification {
  const cloned: StyleSpecification = JSON.parse(JSON.stringify(base));
  cloned.layers = cloned.layers.map((layer) => {
    const id = layer.id.toLowerCase();
    const next = { ...layer, paint: { ...(layer.paint ?? {}) } } as typeof layer & {
      paint: Record<string, unknown>;
    };

    if (layer.type === 'background') {
      next.paint['background-color'] = '#070d18';
    } else if (layer.type === 'fill') {
      if (id.includes('water')) {
        next.paint['fill-color'] = '#0b354d';
      } else if (
        id.includes('park') ||
        id.includes('wood') ||
        id.includes('forest') ||
        id.includes('grass')
      ) {
        next.paint['fill-color'] = '#0b1e23';
      } else if (id.includes('building')) {
        next.paint['fill-color'] = '#132036';
        next.paint['fill-outline-color'] = '#1e3252';
      } else {
        next.paint['fill-color'] = '#0b1322';
      }
    } else if (layer.type === 'fill-extrusion') {
      next.paint['fill-extrusion-color'] = '#1b2e4b';
      next.paint['fill-extrusion-opacity'] = 0.88;
      next.paint['fill-extrusion-vertical-gradient'] = true;
    } else if (layer.type === 'line') {
      if (id.includes('water') || id.includes('river')) {
        next.paint['line-color'] = '#0ea5e9';
        next.paint['line-opacity'] = 0.55;
      } else if (id.includes('motorway') || id.includes('trunk')) {
        next.paint['line-color'] = '#33527a';
      } else if (id.includes('primary') || id.includes('secondary')) {
        next.paint['line-color'] = '#253b59';
      } else if (id.includes('rail') || id.includes('transit')) {
        next.paint['line-color'] = '#0f766e';
      } else if (id.includes('boundary') || id.includes('border')) {
        next.paint['line-color'] = '#38bdf8';
        next.paint['line-opacity'] = 0.35;
      } else {
        next.paint['line-color'] = '#17253a';
      }
    } else if (layer.type === 'symbol') {
      next.paint['text-color'] = '#94a3b8';
      next.paint['text-halo-color'] = '#070d18';
      next.paint['text-halo-width'] = 1.4;
    }

    return next;
  });
  return cloned;
}

function createDaylight3DStyle(base: StyleSpecification): StyleSpecification {
  const cloned: StyleSpecification = JSON.parse(JSON.stringify(base));
  cloned.layers = cloned.layers.map((layer) => {
    if (layer.type === 'fill-extrusion') {
      return {
        ...layer,
        paint: {
          ...(layer.paint ?? {}),
          'fill-extrusion-color': '#dfdcd5',
          'fill-extrusion-opacity': 0.9,
          'fill-extrusion-vertical-gradient': true,
        },
      };
    }
    return layer;
  });
  return cloned;
}

function createSatellite3DStyle(base: StyleSpecification): StyleSpecification {
  const cloned: StyleSpecification = JSON.parse(JSON.stringify(base));
  cloned.sources = {
    ...cloned.sources,
    'esri-imagery': {
      type: 'raster',
      tiles: [ESRI_IMAGERY_TILES],
      tileSize: 256,
      maxzoom: 18,
      attribution: 'Imagery © Esri — Maxar, Earthstar Geographics',
    },
  };

  const keptLayers: StyleSpecification['layers'] = [];
  let insertedSatellite = false;

  for (const layer of cloned.layers) {
    const id = layer.id.toLowerCase();
    if (layer.type === 'background') {
      keptLayers.push({
        ...layer,
        paint: { ...(layer.paint ?? {}), 'background-color': '#070d18' },
      });
      keptLayers.push({
        id: 'esri-world-imagery',
        type: 'raster',
        source: 'esri-imagery',
        paint: {
          'raster-opacity': 1,
          'raster-saturation': 0.08,
          'raster-contrast': 0.06,
        },
      });
      insertedSatellite = true;
      continue;
    }

    // Hide opaque land/water/park polygon fills so real aerial imagery shines through
    if (layer.type === 'fill') continue;

    if (layer.type === 'fill-extrusion') {
      keptLayers.push({
        ...layer,
        paint: {
          ...(layer.paint ?? {}),
          'fill-extrusion-color': '#e2e8f0',
          'fill-extrusion-opacity': 0.42,
          'fill-extrusion-vertical-gradient': true,
        },
      });
      continue;
    }

    if (layer.type === 'line') {
      if (
        id.includes('motorway') ||
        id.includes('trunk') ||
        id.includes('primary') ||
        id.includes('boundary')
      ) {
        keptLayers.push({
          ...layer,
          paint: {
            ...(layer.paint ?? {}),
            'line-color': id.includes('boundary') ? '#38bdf8' : '#f8fafc',
            'line-opacity': id.includes('boundary') ? 0.55 : 0.28,
          },
        });
      }
      continue;
    }

    if (layer.type === 'symbol') {
      keptLayers.push({
        ...layer,
        paint: {
          ...(layer.paint ?? {}),
          'text-color': '#f8fafc',
          'text-halo-color': '#020617',
          'text-halo-width': 1.7,
        },
      });
    }
  }

  if (!insertedSatellite) {
    keptLayers.unshift({
      id: 'esri-world-imagery',
      type: 'raster',
      source: 'esri-imagery',
    });
  }

  cloned.layers = keptLayers;
  return cloned;
}

function buildStyleForTheme(
  base: StyleSpecification,
  theme: MapTheme
): StyleSpecification {
  if (theme === 'satellite') return createSatellite3DStyle(base);
  if (theme === 'daylight') return createDaylight3DStyle(base);
  return createDarkOpsStyle(base);
}

function emptyFeatureCollection() {
  return { type: 'FeatureCollection' as const, features: [] };
}

function buildLineGeoJson(coords: [number, number][]) {
  if (coords.length < 2) return emptyFeatureCollection();
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'LineString' as const, coordinates: coords },
      },
    ],
  };
}

function buildPointGeoJson(coord: [number, number] | null) {
  if (!coord) return emptyFeatureCollection();
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'Point' as const, coordinates: coord },
      },
    ],
  };
}

function buildRoadworksGeoJson(roadworks: RoadworkFeature[]) {
  return {
    type: 'FeatureCollection' as const,
    features: roadworks
      .filter((rw) => rw.geometry.type === 'LineString')
      .map((rw) => ({
        type: 'Feature' as const,
        properties: {
          id: rw.id,
          severity: rw.severity,
          road: rw.road,
          title: rw.title,
        },
        geometry: rw.geometry,
      })),
  };
}

function computeCumulativeDistances(coords: [number, number][]): number[] {
  const cum: number[] = [0];
  for (let i = 1; i < coords.length; i += 1) {
    const dx = coords[i][0] - coords[i - 1][0];
    const dy = coords[i][1] - coords[i - 1][1];
    cum.push(cum[i - 1] + Math.hypot(dx, dy));
  }
  return cum;
}

function sliceCoordsByDistance(
  coords: [number, number][],
  cumDist: number[],
  targetDist: number
): { sliced: [number, number][]; tip: [number, number] } {
  if (coords.length === 0) return { sliced: [], tip: [9.9916, 48.3984] };
  if (coords.length === 1 || targetDist <= 0) {
    return { sliced: [coords[0]], tip: coords[0] };
  }
  const total = cumDist[cumDist.length - 1];
  if (targetDist >= total) {
    return { sliced: coords, tip: coords[coords.length - 1] };
  }

  const sliced: [number, number][] = [coords[0]];
  for (let i = 1; i < coords.length; i += 1) {
    if (cumDist[i] < targetDist) {
      sliced.push(coords[i]);
    } else {
      const segLen = cumDist[i] - cumDist[i - 1];
      const frac = segLen > 0 ? (targetDist - cumDist[i - 1]) / segLen : 0;
      const tip: [number, number] = [
        coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * frac,
        coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * frac,
      ];
      sliced.push(tip);
      return { sliced, tip };
    }
  }
  return { sliced: coords, tip: coords[coords.length - 1] };
}

function formatGermanDate(iso: string | null): string | null {
  if (!iso) return null;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 10);
  return dt.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  });
}

function parkingColors(status: ParkingFacility['status']): {
  bg: string;
  border: string;
  dashed?: boolean;
} {
  switch (status) {
    case 'open':
      return { bg: '#1d6fd6', border: '#ffffff' };
    case 'low':
      return { bg: '#d97706', border: '#ffffff' };
    case 'critical':
      return { bg: '#dc2626', border: '#ffffff' };
    case 'static_only':
      return { bg: '#4f46e5', border: '#e0e7ff', dashed: true };
    default:
      return { bg: '#64748b', border: '#ffffff' };
  }
}

export interface MapFlyTarget {
  lat: number;
  lon: number;
  zoom?: number;
  pitch?: number;
  bearing?: number;
  roadworkId?: string;
  seq: number;
}

interface TwinMap3DProps {
  snapshot: TwinSnapshot;
  lens: TwinLens;
  theme: MapTheme;
  rankedParking: RankedParking[];
  destination: RouteDestination;
  origin: OriginPoint | null;
  activeRoute: StreetRouteResult | null;
  routeLoading: boolean;
  routeProfile: RouteProfile;
  routeViaGarage: boolean;
  routeRoadworks: RoadworkFeature[];
  pickMode: 'origin' | 'destination' | null;
  selectedGarageId: string | null;
  topGarageId: string | null;
  flyTarget: MapFlyTarget | null;
  onSelectGarage: (garageId: string | null) => void;
  onChangeRouteProfile: (profile: RouteProfile) => void;
  onToggleRouteViaGarage: () => void;
  onRouteToGarage: (facility: ParkingFacility) => void;
  onPickPointOnMap: (lat: number, lon: number) => void;
  onCancelPickMode: () => void;
  onOpenClimate?: () => void;
  onOpenParking?: () => void;
}

export function TwinMap3D({
  snapshot,
  lens,
  theme,
  rankedParking,
  destination,
  origin,
  activeRoute,
  routeLoading,
  routeProfile,
  routeViaGarage,
  routeRoadworks,
  pickMode,
  selectedGarageId,
  topGarageId,
  flyTarget,
  onSelectGarage,
  onChangeRouteProfile,
  onToggleRouteViaGarage,
  onRouteToGarage,
  onPickPointOnMap,
  onCancelPickMode,
  onOpenClimate,
  onOpenParking,
}: TwinMap3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const baseStyleRef = useRef<StyleSpecification | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const streetViewMarkerRef = useRef<Marker | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const pickModeRef = useRef(pickMode);
  const onPickRef = useRef(onPickPointOnMap);
  const roadworksRef = useRef(snapshot.roadworks);
  const streetViewOnRef = useRef(false);
  const lastFlySeqRef = useRef<number>(-1);
  const terrainActiveRef = useRef(false);

  const [styleLoaded, setStyleLoaded] = useState(false);
  const [is3D, setIs3D] = useState(true);
  const [layerDrawerOpen, setLayerDrawerOpen] = useState(false);
  const [layers, setLayers] = useState<MapLayerVisibility>({
    parking: true,
    baustellen: true,
    autobahn: true,
    water: false,
    climate: false,
    aircraft: false,
    terrain3d: false,
    streetView: false,
  });
  const [streetViewImageId, setStreetViewImageId] = useState<string | null>(null);
  const [streetViewCamera, setStreetViewCamera] =
    useState<StreetViewCameraState | null>(null);
  const [streetViewSearching, setStreetViewSearching] = useState(false);
  const [streetViewHint, setStreetViewHint] = useState<string | null>(null);
  const [aircraft, setAircraft] = useState<AircraftTrack[]>([]);
  const [inspectedRoadwork, setInspectedRoadwork] = useState<RoadworkFeature | null>(null);
  const [inspectedAutobahn, setInspectedAutobahn] = useState<AutobahnIncident | null>(null);
  const [inspectedGauge, setInspectedGauge] = useState<FloodGauge | null>(null);
  const [inspectedAir, setInspectedAir] = useState<AirSensorNode | null>(null);

  const dark = theme === 'dark';
  const selectedRanked =
    rankedParking.find((r) => r.facility.id === selectedGarageId) ?? null;

  useEffect(() => {
    roadworksRef.current = snapshot.roadworks;
  }, [snapshot.roadworks]);

  useEffect(() => {
    pickModeRef.current = pickMode;
    onPickRef.current = onPickPointOnMap;
    if (mapRef.current) {
      mapRef.current.getCanvas().style.cursor = pickMode ? 'crosshair' : '';
    }
  }, [pickMode, onPickPointOnMap]);

  useEffect(() => {
    streetViewOnRef.current = layers.streetView;
    if (!layers.streetView) {
      setStreetViewImageId(null);
      setStreetViewCamera(null);
      setStreetViewHint(null);
    }
    if (mapRef.current && !pickModeRef.current) {
      mapRef.current.getCanvas().style.cursor = layers.streetView ? 'pointer' : '';
    }
  }, [layers.streetView]);

  const openNearestStreetView = useCallback(async (lat: number, lon: number) => {
    if (!MAPILLARY_TOKEN) return;
    setStreetViewSearching(true);
    setStreetViewHint(null);
    try {
      const res = await fetch(
        `/api/mapillary/nearest?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) {
        setStreetViewHint('Straßenansicht gerade nicht erreichbar.');
        return;
      }
      const data = (await res.json()) as {
        image?: {
          id: string;
          lat: number;
          lon: number;
          compassAngle: number;
          capturedAt: number | null;
          isPano: boolean;
        } | null;
      };
      if (!data.image) {
        setStreetViewHint('Hier kein Street-View-Foto — klicke auf eine grüne Straße.');
        return;
      }
      setStreetViewImageId(data.image.id);
      setStreetViewCamera({
        imageId: data.image.id,
        lat: data.image.lat,
        lon: data.image.lon,
        bearing: data.image.compassAngle,
        capturedAt: data.image.capturedAt,
        isPano: data.image.isPano,
      });
    } catch {
      setStreetViewHint('Straßenansicht konnte nicht geladen werden.');
    } finally {
      setStreetViewSearching(false);
    }
  }, []);

  const handleStreetViewCameraChange = useCallback((state: StreetViewCameraState) => {
    setStreetViewCamera(state);
    setStreetViewImageId(state.imageId);
  }, []);

  // Keep lens-relevant layers naturally switched on when user changes lenses
  useEffect(() => {
    if (lens === 'water') {
      setLayers((prev) => ({ ...prev, water: true }));
    } else if (lens === 'climate') {
      setLayers((prev) => ({ ...prev, climate: true }));
    } else if (lens === 'mobility') {
      setLayers((prev) => ({ ...prev, parking: true, baustellen: true }));
    }
  }, [lens]);

  // Attach DEM terrain + Baustellen + animated Route overlay sources/layers after every style load
  const attachOverlayLayers = (map: maplibregl.Map) => {
    if (!map.getSource('terrarium-dem')) {
      map.addSource('terrarium-dem', {
        type: 'raster-dem',
        tiles: [AWS_TERRARIUM_TILES],
        encoding: 'terrarium',
        tileSize: 256,
        maxzoom: 15,
        attribution: 'Elevation © AWS Terrain Tiles',
      });
    }

    if (!map.getSource('baustellen-lines')) {
      map.addSource('baustellen-lines', {
        type: 'geojson',
        data: emptyFeatureCollection(),
      });
      map.addLayer({
        id: 'baustellen-line-glow',
        type: 'line',
        source: 'baustellen-lines',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': [
            'case',
            ['==', ['get', 'severity'], 'closure'],
            '#ef4444',
            '#f59e0b',
          ],
          'line-width': 10,
          'line-blur': 4,
          'line-opacity': 0.32,
        },
      });
      map.addLayer({
        id: 'baustellen-line-core',
        type: 'line',
        source: 'baustellen-lines',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': [
            'case',
            ['==', ['get', 'severity'], 'closure'],
            '#ef4444',
            '#f59e0b',
          ],
          'line-width': [
            'case',
            ['==', ['get', 'severity'], 'closure'],
            4.8,
            3.5,
          ],
          'line-opacity': 0.92,
        },
      });
    }

    if (!map.getSource('origin-route')) {
      map.addSource('origin-route', {
        type: 'geojson',
        data: emptyFeatureCollection(),
      });
      map.addLayer({
        id: 'origin-route-glow',
        type: 'line',
        source: 'origin-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': PROFILE_COLORS[routeProfile].glow,
          'line-width': 12,
          'line-blur': 6,
          'line-opacity': 0.42,
        },
      });
      map.addLayer({
        id: 'origin-route-core',
        type: 'line',
        source: 'origin-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': PROFILE_COLORS[routeProfile].core,
          'line-width': 4.4,
          'line-opacity': 0.98,
        },
      });
    }

    if (!map.getSource('origin-route-head')) {
      map.addSource('origin-route-head', {
        type: 'geojson',
        data: emptyFeatureCollection(),
      });
      map.addLayer({
        id: 'origin-route-head-dot',
        type: 'circle',
        source: 'origin-route-head',
        paint: {
          'circle-radius': 7,
          'circle-color': '#ffffff',
          'circle-stroke-width': 3.5,
          'circle-stroke-color': PROFILE_COLORS[routeProfile].core,
        },
      });
    }

    if (MAPILLARY_TOKEN && !map.getSource('mapillary-coverage')) {
      map.addSource('mapillary-coverage', {
        type: 'vector',
        tiles: [
          `https://tiles.mapillary.com/maps/vtp/mly1_public/2/{z}/{x}/{y}?access_token=${encodeURIComponent(
            MAPILLARY_TOKEN
          )}`,
        ],
        minzoom: 6,
        maxzoom: 14,
        attribution: 'Street imagery © Mapillary (CC BY-SA)',
      });
      map.addLayer({
        id: 'mapillary-sequences',
        type: 'line',
        source: 'mapillary-coverage',
        'source-layer': 'sequence',
        layout: {
          visibility: streetViewOnRef.current ? 'visible' : 'none',
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': '#10b981',
          'line-width': 2.6,
          'line-opacity': 0.78,
        },
      });
      map.addLayer({
        id: 'mapillary-images',
        type: 'circle',
        source: 'mapillary-coverage',
        'source-layer': 'image',
        minzoom: 14,
        layout: {
          visibility: streetViewOnRef.current ? 'visible' : 'none',
        },
        paint: {
          'circle-radius': 4,
          'circle-color': '#34d399',
          'circle-stroke-width': 1.2,
          'circle-stroke-color': '#022c22',
        },
      });
    }
  };

  // Initialize MapLibre 3D once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    let cancelled = false;

    const init = async () => {
      let styleToUse: string | StyleSpecification = OPENFREEMAP_LIBERTY_URL;
      try {
        const res = await fetch(OPENFREEMAP_LIBERTY_URL);
        if (res.ok) {
          const base = (await res.json()) as StyleSpecification;
          baseStyleRef.current = base;
          styleToUse = buildStyleForTheme(base, theme);
        }
      } catch {
        // fallback to URL directly
      }

      if (cancelled || !containerRef.current) return;

      const preset = CAMERA_PRESETS.muenster;
      const map = new maplibregl.Map({
        container: containerRef.current,
        style: styleToUse,
        center: [preset.lon, preset.lat],
        zoom: 14.3,
        pitch: 54,
        bearing: -18,
        minZoom: 10.2,
        maxZoom: 18,
        maxPitch: 68,
        attributionControl: { compact: true },
      });

      map.addControl(
        new maplibregl.NavigationControl({ visualizePitch: true }),
        'top-right'
      );

      map.on('click', (ev) => {
        if (pickModeRef.current) {
          onPickRef.current(ev.lngLat.lat, ev.lngLat.lng);
          return;
        }
        // If Street View mode is active, open photo directly from vector dot or nearest API lookup
        if (streetViewOnRef.current && MAPILLARY_TOKEN) {
          if (map.getLayer('mapillary-images')) {
            const mlyHits = map.queryRenderedFeatures(ev.point, {
              layers: ['mapillary-images'],
            });
            const mlyId = mlyHits[0]?.properties?.id;
            if (mlyId) {
              setStreetViewHint(null);
              setStreetViewImageId(String(mlyId));
              setStreetViewCamera({
                imageId: String(mlyId),
                lat: ev.lngLat.lat,
                lon: ev.lngLat.lng,
                bearing: Number(mlyHits[0]?.properties?.compass_angle ?? 0),
                capturedAt: null,
                isPano: Boolean(mlyHits[0]?.properties?.is_pano),
              });
              return;
            }
          }
          void openNearestStreetView(ev.lngLat.lat, ev.lngLat.lng);
          return;
        }
        // Check if user clicked a Baustellen polyline directly
        if (map.getLayer('baustellen-line-core')) {
          const hits = map.queryRenderedFeatures(ev.point, {
            layers: ['baustellen-line-core'],
          });
          const hitId = hits[0]?.properties?.id as string | undefined;
          if (hitId) {
            const found = roadworksRef.current.find((rw) => rw.id === hitId);
            if (found) {
              onSelectGarage(null);
              setInspectedAutobahn(null);
              setInspectedGauge(null);
              setInspectedAir(null);
              setInspectedRoadwork(found);
              return;
            }
          }
        }
        setInspectedRoadwork(null);
        setInspectedAutobahn(null);
        setInspectedGauge(null);
        setInspectedAir(null);
      });

      map.on('style.load', () => {
        terrainActiveRef.current = false;
        attachOverlayLayers(map);
        setStyleLoaded(true);
      });

      mapRef.current = map;
    };

    void init();

    return () => {
      cancelled = true;
      if (animFrameRef.current !== null) cancelAnimationFrame(animFrameRef.current);
      streetViewMarkerRef.current?.remove();
      streetViewMarkerRef.current = null;
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
      setStyleLoaded(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Theme switch (Dark 3D / Daylight / Satellit 3D)
  useEffect(() => {
    const map = mapRef.current;
    const base = baseStyleRef.current;
    if (!map || !base) return;
    setStyleLoaded(false);
    map.setStyle(buildStyleForTheme(base, theme));
  }, [theme]);

  // 3D <-> 2D pitch + AWS Terrarium DEM terrain toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({
      pitch: is3D ? 54 : 0,
      bearing: is3D ? -18 : 0,
      duration: 600,
    });
  }, [is3D]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;

    const applyTerrainForZoom = () => {
      try {
        const wantsTerrain =
          is3D && layers.terrain3d && Boolean(map.getSource('terrarium-dem'));
        if (!wantsTerrain) {
          if (terrainActiveRef.current || map.getTerrain()) {
            map.setTerrain(null);
            terrainActiveRef.current = false;
          }
          return;
        }

        const z = map.getZoom();
        if (terrainActiveRef.current && z >= TERRAIN_DISABLE_ZOOM) {
          map.setTerrain(null);
          terrainActiveRef.current = false;
        } else if (!terrainActiveRef.current && z <= TERRAIN_ENABLE_ZOOM) {
          map.setTerrain({
            source: 'terrarium-dem',
            exaggeration: TERRAIN_EXAGGERATION,
          });
          terrainActiveRef.current = true;
        }
      } catch {
        // Ignore WebGL terrain transition edge cases
      }
    };

    // Initial sync when user toggles terrain3d or style reloads: allow up to disable threshold
    try {
      const wantsTerrain =
        is3D && layers.terrain3d && Boolean(map.getSource('terrarium-dem'));
      if (wantsTerrain && map.getZoom() < TERRAIN_DISABLE_ZOOM) {
        if (!terrainActiveRef.current) {
          map.setTerrain({
            source: 'terrarium-dem',
            exaggeration: TERRAIN_EXAGGERATION,
          });
          terrainActiveRef.current = true;
        }
      } else if (terrainActiveRef.current || map.getTerrain()) {
        map.setTerrain(null);
        terrainActiveRef.current = false;
      }
    } catch {
      // Ignore WebGL terrain transition edge cases
    }

    map.on('zoom', applyTerrainForZoom);
    return () => {
      map.off('zoom', applyTerrainForZoom);
    };
  }, [styleLoaded, is3D, layers.terrain3d]);

  // External flyTarget triggers (from sidebar clicks)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyTarget || flyTarget.seq === lastFlySeqRef.current) return;
    lastFlySeqRef.current = flyTarget.seq;
    map.flyTo({
      center: [flyTarget.lon, flyTarget.lat],
      zoom: flyTarget.zoom ?? 14.8,
      pitch: flyTarget.pitch ?? (is3D ? 54 : 0),
      bearing: flyTarget.bearing ?? map.getBearing(),
      duration: 750,
    });
    if (flyTarget.roadworkId) {
      const rw = roadworksRef.current.find((item) => item.id === flyTarget.roadworkId);
      if (rw) {
        onSelectGarage(null);
        setInspectedAutobahn(null);
        setInspectedRoadwork(rw);
      }
    }
  }, [flyTarget, is3D, onSelectGarage]);

  // Lens change camera framing
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    setInspectedRoadwork(null);
    setInspectedAutobahn(null);
    setInspectedGauge(null);
    setInspectedAir(null);
    if (lens === 'water') {
      map.flyTo({
        center: [9.988, 48.384],
        zoom: 12.6,
        pitch: is3D ? 48 : 0,
        bearing: 16,
        duration: 750,
      });
    } else if (lens === 'climate') {
      map.flyTo({
        center: [9.992, 48.396],
        zoom: 12.4,
        pitch: is3D ? 45 : 0,
        bearing: -10,
        duration: 750,
      });
    }
  }, [lens, is3D]);

  // Fly to selected garage
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedGarageId) return;
    const found = rankedParking.find((r) => r.facility.id === selectedGarageId);
    if (!found) return;
    map.flyTo({
      center: [found.facility.lon, found.facility.lat],
      zoom: Math.max(map.getZoom(), 15.2),
      duration: 550,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGarageId]);

  // Optional ADS-B live aircraft polling (only when toggled ON)
  useEffect(() => {
    if (!layers.aircraft) {
      setAircraft([]);
      return;
    }
    let active = true;
    const load = async () => {
      try {
        const res = await fetch('/api/aircraft', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { aircraft?: AircraftTrack[] };
        if (active) setAircraft(data.aircraft ?? []);
      } catch {
        // ignore
      }
    };
    void load();
    const timer = setInterval(load, 15_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [layers.aircraft]);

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

  // Update Baustellen WebGL polylines
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;
    const src = map.getSource('baustellen-lines') as GeoJSONSource | undefined;
    if (!src) return;
    src.setData(
      layers.baustellen
        ? buildRoadworksGeoJson(snapshot.roadworks)
        : emptyFeatureCollection()
    );
  }, [styleLoaded, layers.baustellen, snapshot.roadworks]);

  // Fast (~750 ms) modern ease-out animated street route draw + camera framing
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;

    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }

    const routeSrc = map.getSource('origin-route') as GeoJSONSource | undefined;
    const headSrc = map.getSource('origin-route-head') as GeoJSONSource | undefined;
    if (!routeSrc || !headSrc) return;

    const colors = PROFILE_COLORS[activeRoute?.profile ?? routeProfile];
    if (map.getLayer('origin-route-core')) {
      map.setPaintProperty('origin-route-core', 'line-color', colors.core);
    }
    if (map.getLayer('origin-route-glow')) {
      map.setPaintProperty('origin-route-glow', 'line-color', colors.glow);
    }
    if (map.getLayer('origin-route-head-dot')) {
      map.setPaintProperty(
        'origin-route-head-dot',
        'circle-stroke-color',
        colors.core
      );
    }

    if (!origin || !activeRoute || activeRoute.coordinates.length < 2) {
      routeSrc.setData(emptyFeatureCollection());
      headSrc.setData(emptyFeatureCollection());
      return;
    }

    const coords = activeRoute.coordinates;

    // Fit full route nicely into view
    let minLon = coords[0][0];
    let maxLon = coords[0][0];
    let minLat = coords[0][1];
    let maxLat = coords[0][1];
    for (const [lon, lat] of coords) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
    map.fitBounds(
      [
        [minLon, minLat],
        [maxLon, maxLat],
      ],
      {
        padding: { top: 96, bottom: 120, left: 64, right: 64 },
        maxZoom: 15.2,
        duration: 550,
      }
    );

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      routeSrc.setData(buildLineGeoJson(coords));
      headSrc.setData(emptyFeatureCollection());
      return;
    }

    const cumDist = computeCumulativeDistances(coords);
    const totalDist = cumDist[cumDist.length - 1];
    const startTs = performance.now();

    const tick = (nowTs: number) => {
      const linearT = Math.min(1, (nowTs - startTs) / ROUTE_ANIMATION_MS);
      const easedT = 1 - Math.pow(1 - linearT, 3);
      const { sliced, tip } = sliceCoordsByDistance(
        coords,
        cumDist,
        easedT * totalDist
      );

      routeSrc.setData(buildLineGeoJson(sliced));
      if (linearT < 1) {
        headSrc.setData(buildPointGeoJson(tip));
        animFrameRef.current = requestAnimationFrame(tick);
      } else {
        routeSrc.setData(buildLineGeoJson(coords));
        headSrc.setData(emptyFeatureCollection());
        animFrameRef.current = null;
      }
    };

    animFrameRef.current = requestAnimationFrame(tick);

    return () => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [styleLoaded, origin, activeRoute, routeProfile]);

  // Render Layer-Driven Markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const addMarker = (
      el: HTMLElement,
      lon: number,
      lat: number,
      anchor?: 'bottom' | 'center'
    ) => {
      const m = new maplibregl.Marker({ element: el, anchor: anchor ?? 'center' })
        .setLngLat([lon, lat])
        .addTo(map);
      markersRef.current.push(m);
    };

    // Start & Ziel pins only show when user actively chose a Start point (or custom non-default Ziel)
    const showDestPin = Boolean(origin) || destination.kind !== 'preset';
    if (showDestPin) {
      const destEl = document.createElement('div');
      destEl.className = 'flex flex-col items-center pointer-events-none select-none';
      destEl.innerHTML = `
        <div style="background:#0f6258;color:#ffffff;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;box-shadow:0 4px 14px rgba(15,98,88,0.35);white-space:nowrap;border:1.5px solid #ffffff;">
          Ziel: ${destination.shortName.slice(0, 24)}
        </div>
        <div style="width:10px;height:10px;border-radius:999px;background:#0f6258;border:2px solid #fff;margin-top:3px;"></div>
      `;
      addMarker(destEl, destination.lon, destination.lat, 'bottom');
    }

    if (origin) {
      const origEl = document.createElement('div');
      origEl.className = 'flex flex-col items-center pointer-events-none select-none';
      origEl.innerHTML = `
        <div style="background:#169c6b;color:#ffffff;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;box-shadow:0 4px 14px rgba(22,156,107,0.35);white-space:nowrap;border:1.5px solid #ffffff;">
          Start: ${origin.label.slice(0, 22)}
        </div>
        <div style="width:10px;height:10px;border-radius:999px;background:#169c6b;border:2px solid #fff;margin-top:3px;"></div>
      `;
      addMarker(origEl, origin.lon, origin.lat, 'bottom');
    }

    // --- LAYER: PARKHÄUSER ---
    if (layers.parking) {
      for (const item of rankedParking) {
        const f = item.facility;
        const c = parkingColors(f.status);
        const isSelected = f.id === selectedGarageId;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.style.cssText = `
          display:inline-flex;align-items:center;gap:4px;
          padding:${isSelected ? '5px 9px' : '3.5px 7px'};
          border-radius:8px;
          background:${c.bg};
          color:#ffffff;
          border:${isSelected ? '2.5px solid #0f6258' : `1.5px ${c.dashed ? 'dashed' : 'solid'} ${c.border}`};
          box-shadow:${isSelected ? '0 0 0 4px rgba(15,98,88,0.28), 0 6px 16px rgba(15,23,42,0.35)' : '0 2px 8px rgba(15,23,42,0.25)'};
          font-family:var(--font-sans), system-ui, sans-serif;
          font-size:${isSelected ? '12px' : '11px'};
          font-weight:700;
          font-variant-numeric:tabular-nums;
          cursor:pointer;
          z-index:${isSelected ? '20' : '5'};
        `;
        if (f.hasRealtime && f.vacant !== null) {
          btn.innerHTML = `<span style="font-weight:800;">P</span><span style="opacity:0.92;">${f.vacant}</span>`;
        } else {
          btn.innerHTML = `<span style="font-weight:800;">P</span><span style="font-size:10px;opacity:0.9;">NU</span>`;
        }
        btn.addEventListener('click', (ev) => {
          if (pickModeRef.current) return;
          ev.stopPropagation();
          setInspectedRoadwork(null);
          setInspectedAutobahn(null);
          onSelectGarage(f.id);
        });
        addMarker(btn, f.lon, f.lat);
      }
    }

    // --- LAYER: BAUSTELLEN ULM & REGION (BEMaS BW) ---
    if (layers.baustellen) {
      for (const rw of snapshot.roadworks) {
        const isClosure = rw.severity === 'closure';
        const isOnRoute = routeRoadworks.some((r) => r.id === rw.id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.style.cssText = `
          display:inline-flex;align-items:center;gap:3px;
          padding:${isOnRoute ? '4px 8px' : '3px 7px'};
          border-radius:999px;
          background:${isClosure ? '#dc2626' : '#ea7626'};
          color:#ffffff;
          border:${isOnRoute ? '2px solid #fef08a' : '1.5px solid #ffffff'};
          box-shadow:${isOnRoute ? '0 0 0 4px rgba(250,204,21,0.38), 0 4px 12px rgba(15,23,42,0.35)' : '0 2px 8px rgba(15,23,42,0.25)'};
          font-family:var(--font-sans), system-ui, sans-serif;
          font-size:10px;
          font-weight:700;
          cursor:pointer;
          white-space:nowrap;
        `;
        btn.textContent = `${isClosure ? '⛔' : '⚠'} ${rw.road}`;
        btn.addEventListener('click', (ev) => {
          if (pickModeRef.current) return;
          ev.stopPropagation();
          onSelectGarage(null);
          setInspectedAutobahn(null);
          setInspectedGauge(null);
          setInspectedAir(null);
          setInspectedRoadwork(rw);
        });
        addMarker(btn, rw.lon, rw.lat);
      }
    }

    // --- LAYER: AUTOBAHN A7 / A8 ---
    if (layers.autobahn) {
      for (const inc of snapshot.autobahn) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.style.cssText = `
          display:inline-flex;align-items:center;gap:3px;
          padding:3px 7px;border-radius:8px;
          background:${inc.kind === 'warning' ? '#dc2626' : '#b45309'};
          color:#ffffff;border:1.5px solid #ffffff;
          box-shadow:0 3px 10px rgba(0,0,0,0.35);
          font-family:var(--font-mono), monospace;font-size:10px;font-weight:800;cursor:pointer;
        `;
        btn.textContent = `${inc.road} ${inc.kind === 'warning' ? '⚠' : '🚧'}`;
        btn.addEventListener('click', (ev) => {
          if (pickModeRef.current) return;
          ev.stopPropagation();
          onSelectGarage(null);
          setInspectedRoadwork(null);
          setInspectedAutobahn(inc);
        });
        addMarker(btn, inc.lon, inc.lat);
      }
    }

    // --- LAYER: DONAU & HOCHWASSER ---
    if (layers.water) {
      for (const g of snapshot.floodGauges) {
        const bg =
          g.lhpClass === 0 ? '#0284c7' : g.lhpClass <= 2 ? '#d97706' : '#dc2626';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.style.cssText = `
          display:inline-flex;align-items:center;gap:5px;
          padding:5px 10px;border-radius:999px;
          background:${bg};color:#ffffff;border:2px solid #e0f2fe;
          box-shadow:0 4px 16px rgba(2,132,199,0.45);
          font-size:11px;font-weight:800;cursor:pointer;white-space:nowrap;
        `;
        btn.innerHTML = `<span>💧 ${g.name}</span><span style="background:rgba(0,0,0,0.22);padding:1px 5px;border-radius:99px;font-family:monospace;">MS ${g.lhpClass}</span>`;
        btn.addEventListener('click', (ev) => {
          if (pickModeRef.current) return;
          ev.stopPropagation();
          setInspectedRoadwork(null);
          setInspectedGauge(g);
        });
        addMarker(btn, g.lon, g.lat);
      }

      if (snapshot.datenhub.floodUltrasonicMm !== null) {
        const el = document.createElement('div');
        el.style.cssText =
          'padding:4px 9px;border-radius:999px;background:#0f172a;color:#38bdf8;border:1.5px solid #38bdf8;font-family:monospace;font-size:11px;font-weight:800;box-shadow:0 4px 14px rgba(56,189,248,0.35);white-space:nowrap;';
        el.textContent = `Ultraschall ${(snapshot.datenhub.floodUltrasonicMm / 1000).toFixed(2)} m · Blau ${snapshot.datenhub.waterTempC ?? '–'}°C`;
        addMarker(el, 9.9912, 48.3965);
      }
    }

    // --- LAYER: KLIMA & LUFT ---
    if (layers.climate) {
      for (const s of snapshot.airQuality.sensors) {
        const pm = s.pm25 ?? s.pm10 ?? 0;
        const bg = pm <= 12 ? '#059669' : pm <= 25 ? '#d97706' : '#dc2626';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.style.cssText = `
          padding:4px 8px;border-radius:999px;
          background:${bg};color:#ffffff;border:1.5px solid #ffffff;
          box-shadow:0 3px 12px rgba(0,0,0,0.35);
          font-family:var(--font-mono), monospace;font-size:11px;font-weight:800;cursor:pointer;
        `;
        btn.textContent = s.pm25 !== null ? `PM2.5 ${s.pm25}` : `PM10 ${s.pm10}`;
        btn.addEventListener('click', (ev) => {
          if (pickModeRef.current) return;
          ev.stopPropagation();
          setInspectedRoadwork(null);
          setInspectedAir(s);
        });
        addMarker(btn, s.lon, s.lat);
      }

      if (snapshot.datenhub.roadSurfaceTempC !== null) {
        const iceEl = document.createElement('div');
        iceEl.style.cssText =
          'padding:4px 9px;border-radius:999px;background:#0369a1;color:#fff;border:1.5px solid #bae6fd;font-family:monospace;font-size:11px;font-weight:800;box-shadow:0 4px 14px rgba(14,165,233,0.45);white-space:nowrap;';
        iceEl.textContent = `❄ Fahrbahn ${snapshot.datenhub.roadSurfaceTempC.toFixed(1)} °C`;
        addMarker(iceEl, 9.986, 48.3995);
      }
    }

    // --- LAYER: LIVE AIRCRAFT (ADS-B) ---
    if (layers.aircraft) {
      for (const ac of aircraft) {
        const el = document.createElement('div');
        const rot = ac.trackDeg ?? 0;
        el.style.cssText =
          'display:inline-flex;align-items:center;gap:4px;padding:2px 6px;border-radius:6px;background:rgba(15,23,42,0.9);color:#38bdf8;border:1px solid #38bdf8;font-family:monospace;font-size:10px;font-weight:700;white-space:nowrap;';
        el.innerHTML = `<span style="display:inline-block;transform:rotate(${rot}deg);">✈</span><span>${ac.flight}</span><span style="opacity:0.7;">${ac.altitudeFt ? `${Math.round(ac.altitudeFt / 1000)}k ft` : ''}</span>`;
        addMarker(el, ac.lon, ac.lat);
      }
    }
  }, [
    styleLoaded,
    layers,
    snapshot,
    rankedParking,
    destination,
    origin,
    selectedGarageId,
    routeRoadworks,
    aircraft,
    onSelectGarage,
  ]);

  const handleCameraPreset = (id: CameraPresetId) => {
    const p = CAMERA_PRESETS[id];
    mapRef.current?.flyTo({
      center: [p.lon, p.lat],
      zoom: p.zoom,
      pitch: is3D ? p.pitch : 0,
      bearing: is3D ? p.bearing : 0,
      duration: 800,
    });
  };

  const activeLayerCount = Object.values(layers).filter(Boolean).length;
  const toggleLayer = (key: keyof MapLayerVisibility) =>
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));

  const hasBottomPopup = Boolean(
    selectedRanked ||
      inspectedRoadwork ||
      inspectedAutobahn ||
      inspectedGauge ||
      inspectedAir ||
      (origin && activeRoute) ||
      streetViewImageId
  );

  const weatherIcon = (() => {
    const cond = snapshot.weather?.condition.toLowerCase() ?? '';
    if (cond.includes('rain') || cond.includes('drizzle')) {
      return <CloudRain className="h-7 w-7 text-[#5b6f78]" strokeWidth={1.6} />;
    }
    if (cond.includes('clear') || cond.includes('sun')) {
      return <Sun className="h-7 w-7 text-amber-500" strokeWidth={1.6} />;
    }
    if (cond.includes('partly')) {
      return <CloudSun className="h-7 w-7 text-[#5b6f78]" strokeWidth={1.6} />;
    }
    return <Cloud className="h-7 w-7 text-[#6b7d85]" strokeWidth={1.6} />;
  })();

  const aqiVal = snapshot.airQuality.aqiEu;
  const aqiBadgeCls =
    aqiVal === null || aqiVal <= 40
      ? dark
        ? 'bg-emerald-500/20 text-emerald-300'
        : 'bg-[#e5f6ed] text-[#157347]'
      : aqiVal <= 60
        ? dark
          ? 'bg-amber-500/20 text-amber-300'
          : 'bg-[#fef3c7] text-[#92580c]'
        : dark
          ? 'bg-rose-500/20 text-rose-300'
          : 'bg-[#fee2e2] text-[#991b1b]';

  return (
    <div
      className={`relative h-full w-full overflow-hidden ${
        dark ? 'bg-[#070d18]' : 'bg-[#eef2f3]'
      }`}
    >
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-Left: Subtle Camera Presets + 3D & Street View Pills */}
      <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1.5 pr-36">
        <button
          type="button"
          onClick={() => setIs3D((v) => !v)}
          className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold shadow-[0_3px_12px_rgba(15,23,42,0.09)] backdrop-blur transition ${
            is3D
              ? dark
                ? 'border-teal-500/50 bg-slate-900/95 text-teal-300'
                : 'border-[#0f6258] bg-[#0f6258] text-white'
              : dark
                ? 'border-slate-700 bg-slate-900/90 text-slate-200'
                : 'border-[#dfe5e7] bg-white/95 text-[#27373e] hover:bg-white'
          }`}
          title="3D-Ansicht mit Gebäuden & Höhenmodell umschalten"
        >
          <Box className="h-3.5 w-3.5" />
          {is3D ? '3D' : '2D'}
        </button>

        {/* Street View (Mapillary) Toggle */}
        <button
          type="button"
          disabled={!MAPILLARY_TOKEN}
          onClick={() => toggleLayer('streetView')}
          className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-[0_3px_12px_rgba(15,23,42,0.09)] backdrop-blur transition disabled:cursor-not-allowed disabled:opacity-50 ${
            layers.streetView
              ? 'border-[#169c6b] bg-[#169c6b] text-white'
              : dark
                ? 'border-slate-700 bg-slate-900/90 text-slate-200 hover:border-teal-500/60'
                : 'border-[#dfe5e7] bg-white/95 text-[#27373e] hover:bg-white'
          }`}
          title={
            MAPILLARY_TOKEN
              ? 'Kostenlose Straßenansicht (Mapillary) aktivieren & grüne Straßen anklicken'
              : 'Mapillary Token (NEXT_PUBLIC_MAPILLARY_TOKEN) nicht gesetzt'
          }
        >
          <Eye className="h-3.5 w-3.5" />
          <span>Street View</span>
        </button>

        <div
          className={`pointer-events-auto hidden items-center gap-0.5 rounded-xl border p-1 shadow-[0_3px_12px_rgba(15,23,42,0.09)] backdrop-blur md:flex ${
            dark
              ? 'border-slate-700/80 bg-slate-900/90'
              : 'border-[#dfe5e7] bg-white/95'
          }`}
        >
          {(Object.keys(CAMERA_PRESETS) as CameraPresetId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => handleCameraPreset(id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                dark
                  ? 'text-slate-200 hover:bg-slate-800 hover:text-teal-300'
                  : 'text-[#3b4b52] hover:bg-[#ebf5f3] hover:text-[#0f6258]'
              }`}
            >
              {CAMERA_PRESETS[id].label}
            </button>
          ))}
        </div>
      </div>

      {/* Top-Right: Crisp White Layer Pill (just above MapLibre NavigationControl) */}
      <div className="pointer-events-auto absolute top-3 right-3 z-20">
        <button
          type="button"
          onClick={() => setLayerDrawerOpen((v) => !v)}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold shadow-[0_4px_16px_rgba(15,23,42,0.10)] backdrop-blur transition ${
            layerDrawerOpen
              ? 'border-[#0f6258] bg-[#0f6258] text-white'
              : dark
                ? 'border-slate-700 bg-slate-900/95 text-slate-100 hover:border-teal-500/60'
                : 'border-[#dfe5e7] bg-white/96 text-[#142024] hover:bg-white'
          }`}
        >
          <Layers className="h-4 w-4" />
          <span>Layer</span>
          <span
            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
              layerDrawerOpen
                ? 'bg-white/20 text-white'
                : dark
                  ? 'bg-slate-800 text-teal-300'
                  : 'bg-[#ebf5f3] text-[#0f6258]'
            }`}
          >
            {activeLayerCount}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 opacity-70 transition-transform ${
              layerDrawerOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {layerDrawerOpen && (
          <div
            className={`absolute top-full right-0 z-30 mt-2 w-64 rounded-2xl border p-3 shadow-2xl backdrop-blur-md ${
              dark
                ? 'border-slate-700 bg-slate-950/95 text-slate-100'
                : 'border-[#dfe5e7] bg-white/98 text-[#142024]'
            }`}
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-[#55646b]">
                Karten-Layer (Open Data)
              </span>
              <button
                type="button"
                onClick={() => setLayerDrawerOpen(false)}
                className={`rounded-md p-1 transition ${
                  dark
                    ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                    : 'text-[#75848c] hover:bg-[#f2f5f6] hover:text-[#142024]'
                }`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-1">
              {(
                [
                  {
                    key: 'parking',
                    label: 'Parkhäuser Ulm & NU',
                    badge: `${snapshot.parking.length}`,
                  },
                  {
                    key: 'baustellen',
                    label: 'Baustellen (BEMaS BW)',
                    badge: `${snapshot.roadworks.length}`,
                  },
                  {
                    key: 'autobahn',
                    label: 'Autobahn A7 / A8',
                    badge: `${snapshot.autobahn.length}`,
                  },
                  {
                    key: 'water',
                    label: 'Donau & Hochwasser',
                    badge: `${snapshot.floodGauges.length}`,
                  },
                  {
                    key: 'climate',
                    label: 'Feinstaub & Glatteis',
                    badge: `${snapshot.airQuality.sensors.length}`,
                  },
                  {
                    key: 'aircraft',
                    label: 'Live-Flüge (ADS-B)',
                    badge: layers.aircraft ? `${aircraft.length}` : 'aus',
                    icon: Plane,
                  },
                  {
                    key: 'terrain3d',
                    label: '3D-Gelände (Höhenmodell)',
                    badge: is3D ? 'DEM' : 'nur 3D',
                    icon: Mountain,
                  },
                  {
                    key: 'streetView',
                    label: 'Street View (Mapillary)',
                    badge: MAPILLARY_TOKEN ? '360°' : 'Token',
                  },
                ] as Array<{
                  key: keyof MapLayerVisibility;
                  label: string;
                  badge: string;
                }>
              ).map((item) => {
                const on = layers[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => toggleLayer(item.key)}
                    className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                      on
                        ? dark
                          ? 'bg-teal-500/15 text-teal-200'
                          : 'bg-[#ebf5f3] text-[#0f6258]'
                        : dark
                          ? 'text-slate-400 hover:bg-slate-800/80'
                          : 'text-[#4c5b63] hover:bg-[#f4f7f8]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 rounded-full border ${
                          on
                            ? 'border-[#0f6258] bg-[#0f6258]'
                            : 'border-[#b9c6cc] bg-transparent'
                        }`}
                      />
                      {item.label}
                    </span>
                    <span className="text-[11px] font-semibold opacity-75 tabular-nums">
                      {item.badge}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Floating Civic Summary Cards (Weather + AQI & Parking Total — matching friendly map UI) */}
      {!hasBottomPopup && (
        <div className="pointer-events-none absolute right-4 bottom-7 left-4 z-10 hidden items-stretch justify-between gap-3 lg:flex">
          {/* Weather + AQI Card */}
          <div
            className={`pointer-events-auto flex items-center rounded-2xl border px-4 py-2.5 shadow-[0_8px_28px_rgba(15,23,42,0.11)] backdrop-blur-md ${
              dark
                ? 'border-slate-700/80 bg-slate-900/95 text-slate-100'
                : 'border-[#e5eaeb] bg-white/96 text-[#142024]'
            }`}
          >
            <button
              type="button"
              onClick={onOpenClimate}
              className="flex items-center gap-3 pr-5 text-left transition hover:opacity-80"
              title="Klima- & Wetterdetails öffnen"
            >
              {weatherIcon}
              <div>
                <p
                  className={`text-[11px] font-semibold ${
                    dark ? 'text-slate-400' : 'text-[#64737b]'
                  }`}
                >
                  Wetter
                </p>
                <p className="mt-0.5 text-[14px] font-bold tabular-nums">
                  {snapshot.weather
                    ? `${snapshot.weather.conditionLabelDe} · ${snapshot.weather.temperatureC
                        .toFixed(1)
                        .replace('.', ',')} °C`
                    : 'Keine Wetterdaten'}
                </p>
              </div>
            </button>

            <div
              className={`h-9 w-px shrink-0 ${
                dark ? 'bg-slate-800' : 'bg-[#e6ecee]'
              }`}
            />

            <button
              type="button"
              onClick={onOpenClimate}
              className="flex items-center gap-3 pl-5 text-left transition hover:opacity-80"
              title="Luftqualität & Feinstaub öffnen"
            >
              <Leaf className="h-6 w-6 text-[#169c6b]" strokeWidth={1.8} />
              <div>
                <p
                  className={`text-[11px] font-semibold ${
                    dark ? 'text-slate-400' : 'text-[#64737b]'
                  }`}
                >
                  Luftqualität (AQI)
                </p>
                <div className="mt-0.5 flex items-center gap-1.5 text-[14px] font-bold tabular-nums">
                  <span>{snapshot.airQuality.aqiEu ?? '–'}</span>
                  <span className="text-[#94a3b8]">·</span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-semibold ${aqiBadgeCls}`}
                  >
                    {snapshot.airQuality.aqiLabelDe}
                  </span>
                </div>
              </div>
            </button>
          </div>

          {/* Parking Total Card */}
          <button
            type="button"
            onClick={onOpenParking}
            className={`pointer-events-auto flex items-center gap-3 rounded-2xl border px-4 py-2.5 text-left shadow-[0_8px_28px_rgba(15,23,42,0.11)] backdrop-blur-md transition ${
              dark
                ? 'border-slate-700/80 bg-slate-900/95 text-slate-100 hover:border-teal-500/50'
                : 'border-[#e5eaeb] bg-white/96 text-[#142024] hover:border-[#b6dbd5] hover:bg-white'
            }`}
            title="Alle Parkhäuser in Ulm & Neu-Ulm anzeigen"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1d6fd6] text-base font-extrabold text-white shadow-xs">
              P
            </span>
            <div className="min-w-0">
              <p
                className={`text-[12px] font-semibold ${
                  dark ? 'text-slate-300' : 'text-[#4c5b63]'
                }`}
              >
                Parken{' '}
                <span className="font-normal text-[#75848c]">(gesamt)</span>
              </p>
              <p className="mt-0.5 text-[15px] font-extrabold tabular-nums">
                {snapshot.parkingTotals.totalVacant.toLocaleString('de-DE')}{' '}
                <span className="font-normal text-[#55646b]">freie Plätze</span>
              </p>
            </div>
            <ChevronRight
              className={`ml-1 h-4 w-4 shrink-0 ${
                dark ? 'text-slate-400' : 'text-[#75848c]'
              }`}
            />
          </button>
        </div>
      )}

      {/* Street View Instruction / Status Banner */}
      {layers.streetView && !pickMode && (
        <div className="pointer-events-none absolute top-14 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#b6dbd5] bg-white/96 px-4 py-1.5 text-xs font-semibold text-[#0f6258] shadow-lg backdrop-blur">
          {streetViewSearching ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0f6258]" />
              <span>Suche nächstes Straßenfoto...</span>
            </>
          ) : streetViewHint ? (
            <span className="text-amber-700">{streetViewHint}</span>
          ) : (
            <>
              <Eye className="h-3.5 w-3.5 text-[#169c6b]" />
              <span>
                Klicke auf eine grün markierte Straße für Straßenansicht
              </span>
            </>
          )}
        </div>
      )}

      {/* Dockable Lazy-Loaded Mapillary Street View Panel */}
      {MAPILLARY_TOKEN && streetViewImageId && (
        <DynamicMapillaryViewer
          accessToken={MAPILLARY_TOKEN}
          imageId={streetViewImageId}
          dark={dark}
          onCameraChange={handleStreetViewCameraChange}
          onClose={() => {
            setStreetViewImageId(null);
            setStreetViewCamera(null);
          }}
        />
      )}

      {/* Map-Click Pick Banner (Origin or Destination) */}
      {pickMode && (
        <div
          className={`absolute top-14 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border bg-white/98 px-4 py-2 text-xs font-semibold text-[#142024] shadow-xl ${
            pickMode === 'origin' ? 'border-[#169c6b]' : 'border-[#0f6258]'
          }`}
        >
          <Crosshair
            className={`h-4 w-4 ${
              pickMode === 'origin' ? 'text-[#169c6b]' : 'text-[#0f6258]'
            }`}
          />
          <span>
            {pickMode === 'origin'
              ? 'Klicke auf die Karte, um deinen Startpunkt zu setzen'
              : 'Klicke auf die Karte, um dein Ziel zu setzen'}
          </span>
          <button
            type="button"
            onClick={onCancelPickMode}
            className="ml-1 rounded-full bg-[#edf1f2] px-2.5 py-0.5 text-[11px] font-semibold text-[#3b4b52] hover:bg-[#dfe5e7]"
          >
            Abbrechen
          </button>
        </div>
      )}

      {/* Floating Street Route HUD (active whenever Start is chosen) */}
      {origin &&
        !selectedRanked &&
        !inspectedRoadwork &&
        !inspectedAutobahn &&
        !inspectedGauge &&
        !inspectedAir && (
          <div
            className={`absolute bottom-24 left-4 z-10 flex max-w-[calc(100%-32px)] flex-wrap items-center gap-2 rounded-2xl border px-3.5 py-2.5 shadow-[0_8px_28px_rgba(15,23,42,0.14)] backdrop-blur-md lg:bottom-8 ${
              dark
                ? 'border-slate-700/90 bg-slate-950/95 text-slate-100'
                : 'border-[#e5eaeb] bg-white/98 text-[#142024]'
            }`}
          >
            {/* Mode Switcher */}
            <div
              className={`flex items-center gap-0.5 rounded-xl p-0.5 ${
                dark ? 'bg-slate-900' : 'bg-[#f2f5f6]'
              }`}
            >
              {(
                [
                  { id: 'driving', label: 'Auto', icon: Car },
                  { id: 'cycling', label: 'Rad', icon: Bike },
                  { id: 'walking', label: 'Fuß', icon: Footprints },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = routeProfile === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeRouteProfile(id)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      active
                        ? 'bg-[#0f6258] text-white'
                        : dark
                          ? 'text-slate-300 hover:bg-slate-800'
                          : 'text-[#4c5b63] hover:bg-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Distance & Duration */}
            <div className="flex items-center gap-2 text-xs tabular-nums">
              {routeLoading ? (
                <span className="inline-flex items-center gap-1.5 text-[#0f6258]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Berechne Straßenroute...
                </span>
              ) : activeRoute ? (
                <>
                  <span className="inline-flex items-center gap-1 font-bold">
                    <Route className="h-3.5 w-3.5 text-[#0f6258]" />
                    {(activeRoute.distanceMeters / 1000).toFixed(1).replace('.', ',')} km
                  </span>
                  <span className="font-bold text-[#146c43]">
                    {Math.max(1, Math.round(activeRoute.durationSeconds / 60))} Min
                  </span>
                  <span
                    className={`hidden rounded px-1.5 py-0.5 text-[10px] font-medium sm:inline ${
                      dark
                        ? 'bg-slate-800 text-slate-400'
                        : 'bg-[#f2f5f6] text-[#64737b]'
                    }`}
                  >
                    {activeRoute.provider === 'openrouteservice' ? 'ORS' : 'OSRM'}
                  </span>
                </>
              ) : (
                <span className="text-[#75848c]">Route nicht verfügbar</span>
              )}
            </div>

            {/* Optional Via Parkhaus toggle for driving */}
            {routeProfile === 'driving' && topGarageId && (
              <button
                type="button"
                onClick={onToggleRouteViaGarage}
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                  routeViaGarage
                    ? 'border-[#b6dbd5] bg-[#ebf5f3] text-[#0f6258]'
                    : dark
                      ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                      : 'border-[#dfe5e7] bg-[#f8fafa] text-[#4c5b63] hover:bg-white'
                }`}
                title="Route über das beste bzw. gewählte Parkhaus führen"
              >
                {routeViaGarage ? '✓ via Parkhaus' : '+ via Parkhaus'}
              </button>
            )}

            {/* Baustellen-on-Route Alert Chip */}
            {routeRoadworks.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const first = routeRoadworks[0];
                  setInspectedRoadwork(first);
                  mapRef.current?.flyTo({
                    center: [first.lon, first.lat],
                    zoom: 15.2,
                    duration: 600,
                  });
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#fdedd5] px-2.5 py-1 text-xs font-semibold text-[#9a5412] transition hover:bg-[#fbe1b9]"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                {routeRoadworks.length}{' '}
                {routeRoadworks.length === 1 ? 'Baustelle' : 'Baustellen'} auf Route
              </button>
            )}
          </div>
        )}

      {/* Inspector: Selected Garage */}
      {selectedRanked && (
        <div
          className={`absolute right-4 bottom-8 left-4 z-20 mx-auto max-w-md rounded-2xl border p-4 shadow-2xl backdrop-blur ${
            dark
              ? 'border-slate-700 bg-slate-900/95 text-slate-100'
              : 'border-[#e5eaeb] bg-white/98 text-[#142024]'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h4 className="truncate text-sm font-bold">
                  {selectedRanked.facility.name}
                </h4>
                {selectedRanked.facility.city === 'neu-ulm' && (
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                    Neu-Ulm
                  </span>
                )}
                {selectedRanked.facility.id === topGarageId && (
                  <span className="rounded-md bg-[#ebf5f3] px-2 py-0.5 text-[10px] font-bold text-[#0f6258]">
                    Empfehlung
                  </span>
                )}
              </div>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-[#64737b]">
                <MapPin className="h-3 w-3 shrink-0" />
                <span className="truncate">{selectedRanked.facility.address}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectGarage(null)}
              className={`rounded-lg p-1 transition ${
                dark
                  ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                  : 'text-[#75848c] hover:bg-[#f2f5f6] hover:text-[#142024]'
              }`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div
            className={`mt-3 grid grid-cols-3 gap-2 rounded-xl p-2.5 text-center tabular-nums ${
              dark ? 'bg-slate-800/80' : 'bg-[#f6f8f8]'
            }`}
          >
            <div>
              <p className="text-[11px] font-medium text-[#64737b]">
                {selectedRanked.facility.hasRealtime ? 'Frei' : 'Kapazität'}
              </p>
              <p className="text-lg font-bold">
                {selectedRanked.facility.hasRealtime &&
                selectedRanked.facility.vacant !== null
                  ? selectedRanked.facility.vacant
                  : selectedRanked.facility.total}
              </p>
              <p className="text-[10px] text-[#75848c]">
                {selectedRanked.facility.hasRealtime
                  ? `von ${selectedRanked.facility.total}`
                  : 'ohne Live-API'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#64737b]">
                {selectedRanked.driveMinutes !== null ? 'Anfahrt' : 'Auslastung'}
              </p>
              <p className="text-lg font-bold">
                {selectedRanked.driveMinutes !== null
                  ? `~${selectedRanked.driveMinutes}m`
                  : selectedRanked.facility.occupancyPct !== null
                    ? `${selectedRanked.facility.occupancyPct}%`
                    : 'k. A.'}
              </p>
              <p className="text-[10px] text-[#75848c]">
                {selectedRanked.driveDistanceMeters !== null
                  ? `${(selectedRanked.driveDistanceMeters / 1000).toFixed(1).replace('.', ',')} km`
                  : 'Live-Stand'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#64737b]">Fußweg</p>
              <p className="text-lg font-bold">~{selectedRanked.walkMinutes}m</p>
              <p className="text-[10px] text-[#75848c]">
                {selectedRanked.distanceMeters} m
              </p>
            </div>
          </div>

          <p className="mt-2 text-xs text-[#55646b]">{selectedRanked.reason}</p>
          {selectedRanked.facility.note && (
            <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-700">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {selectedRanked.facility.note}
            </p>
          )}

          <div
            className={`mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 ${
              dark ? 'border-slate-800' : 'border-[#edf1f2]'
            }`}
          >
            <span className="inline-flex items-center gap-1 text-[11px] text-[#75848c]">
              {selectedRanked.facility.hasRealtime ? (
                <>
                  <Clock className="h-3 w-3" /> vor{' '}
                  {selectedRanked.facility.ageMinutes} Min
                </>
              ) : (
                <>
                  <Car className="h-3 w-3" /> SWU:{' '}
                  {selectedRanked.facility.nearestStopName}
                </>
              )}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onRouteToGarage(selectedRanked.facility);
                  onSelectGarage(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0f6258] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0c5048]"
              >
                <Route className="h-3 w-3" />
                Als Ziel
              </button>
              <a
                href={buildGoogleMapsDirectionsUrl(
                  selectedRanked.facility.lat,
                  selectedRanked.facility.lon,
                  origin
                )}
                target="_blank"
                rel="noreferrer"
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                  dark
                    ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    : 'border-[#dfe5e7] bg-[#f8fafa] text-[#27373e] hover:bg-white'
                }`}
              >
                Maps
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Inspector: Regional Baustelle (BEMaS BW) */}
      {inspectedRoadwork && !selectedRanked && (
        <div
          className={`absolute right-4 bottom-8 left-4 z-20 mx-auto max-w-md rounded-2xl border p-4 shadow-2xl backdrop-blur ${
            dark
              ? 'border-slate-700 bg-slate-900/95 text-slate-100'
              : 'border-[#e5eaeb] bg-white/98 text-[#142024]'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                    inspectedRoadwork.severity === 'closure'
                      ? 'bg-[#fee2e2] text-[#991b1b]'
                      : 'bg-[#fdedd5] text-[#9a5412]'
                  }`}
                >
                  <Construction className="h-3 w-3" />
                  {inspectedRoadwork.severity === 'closure'
                    ? 'Vollsperrung'
                    : 'Baustelle'}
                </span>
                <span className="font-mono text-xs font-bold text-[#0f6258]">
                  {inspectedRoadwork.road}
                </span>
              </div>
              <h4 className="mt-1.5 text-sm font-bold">{inspectedRoadwork.title}</h4>
              {inspectedRoadwork.description && (
                <p className="mt-1 text-xs leading-relaxed text-[#55646b]">
                  {inspectedRoadwork.description}
                </p>
              )}
              {(inspectedRoadwork.startDate || inspectedRoadwork.endDate) && (
                <p className="mt-2 text-[11px] font-medium text-[#4c5b63] tabular-nums">
                  Zeitraum: {formatGermanDate(inspectedRoadwork.startDate) ?? 'aktiv'} –{' '}
                  {formatGermanDate(inspectedRoadwork.endDate) ?? 'offen'}
                </p>
              )}
              <p className="mt-1 text-[10px] text-[#75848c]">
                Quelle: MobiData BW / SVZ-BW BEMaS ({inspectedRoadwork.source})
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInspectedRoadwork(null)}
              className={`rounded-lg p-1 transition ${
                dark
                  ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                  : 'text-[#75848c] hover:bg-[#f2f5f6] hover:text-[#142024]'
              }`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Inspector: Autobahn / Flood Gauge / Air Sensor */}
      {(inspectedAutobahn || inspectedGauge || inspectedAir) &&
        !selectedRanked &&
        !inspectedRoadwork && (
          <div
            className={`absolute right-4 bottom-8 left-4 z-20 mx-auto max-w-sm rounded-2xl border p-3.5 shadow-2xl backdrop-blur ${
              dark
                ? 'border-slate-700 bg-slate-900/95 text-slate-100'
                : 'border-[#e5eaeb] bg-white/98 text-[#142024]'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 text-xs">
                {inspectedAutobahn && (
                  <>
                    <p className="font-bold text-[#9a5412]">
                      {inspectedAutobahn.road} ·{' '}
                      {inspectedAutobahn.kind === 'warning'
                        ? 'Verkehrswarnung'
                        : 'Baustelle'}
                    </p>
                    <p className="mt-1 font-semibold">{inspectedAutobahn.title}</p>
                    {inspectedAutobahn.subtitle && (
                      <p className="mt-0.5 text-[#64737b]">
                        {inspectedAutobahn.subtitle}
                      </p>
                    )}
                  </>
                )}
                {inspectedGauge && (
                  <>
                    <p className="font-bold text-[#0f6258]">
                      Pegel {inspectedGauge.name} ({inspectedGauge.water})
                    </p>
                    <p className="mt-1">
                      {inspectedGauge.stateClassName} (Meldestufe{' '}
                      {inspectedGauge.lhpClass})
                    </p>
                    <p className="mt-0.5 text-[#64737b]">
                      Stand: {inspectedGauge.timestamp}
                    </p>
                  </>
                )}
                {inspectedAir && (
                  <>
                    <p className="font-bold text-[#146c43]">
                      Sensor.Community #{inspectedAir.id}
                    </p>
                    <p className="mt-1 tabular-nums">
                      PM2.5: {inspectedAir.pm25 ?? '–'} µg/m³ · PM10:{' '}
                      {inspectedAir.pm10 ?? '–'} µg/m³
                    </p>
                    <p className="mt-0.5 text-[#64737b]">
                      Messzeit: {inspectedAir.timestamp} UTC
                    </p>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setInspectedAutobahn(null);
                  setInspectedGauge(null);
                  setInspectedAir(null);
                }}
                className={`rounded-lg p-1 transition ${
                  dark
                    ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                    : 'text-[#75848c] hover:bg-[#f2f5f6] hover:text-[#142024]'
                }`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
    </div>
  );
}
