import type { MapOptions } from 'maplibre-gl';
import type { RouteProfile } from '@/lib/types';

export const OPENFREEMAP_LIBERTY_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const AWS_TERRARIUM_TILES =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const ESRI_IMAGERY_TILES =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const MAPILLARY_TOKEN = (process.env.NEXT_PUBLIC_MAPILLARY_TOKEN ?? '').trim();

export const ROUTE_ANIMATION_MS = 750;
// MapLibre GL 5.x RTT terrain drops foreground tiles & breaks raycasting at high zoom
// when overscaled past DEM maxzoom. Auto-suspend DEM terrain in street-level close-ups.
export const TERRAIN_DISABLE_ZOOM = 14.6;
export const TERRAIN_ENABLE_ZOOM = 14.1;
export const TERRAIN_EXAGGERATION = 1.15;

export const PROFILE_COLORS: Record<RouteProfile, { core: string; glow: string }> = {
  driving: { core: '#0f6258', glow: '#2dd4bf' },
  cycling: { core: '#169c6b', glow: '#34d399' },
  walking: { core: '#4f46e5', glow: '#818cf8' },
};

export const MAP_CAMERA = {
  center: [9.991, 48.398],
  zoom: 14.3,
  pitch: 54,
  bearing: -18,
  minZoom: 11,
  maxZoom: 18.5,
  maxBounds: [[9.80, 48.28], [10.18, 48.50]],
  maxPitch: 68,
  attributionControl: { compact: true },
} satisfies Omit<MapOptions, 'container' | 'style'>;
