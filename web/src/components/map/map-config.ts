import type { MapOptions } from 'maplibre-gl';
import type { MapTheme, RouteProfile } from '@/lib/types';

export const OPENFREEMAP_LIBERTY_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const AWS_TERRARIUM_TILES =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const ESRI_IMAGERY_TILES =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const MAPILLARY_TOKEN = (process.env.NEXT_PUBLIC_MAPILLARY_TOKEN ?? '').trim();

// Official basemap.de 3D LoD2 buildings (BKG, dl-de/by-2-0) — free, no key.
export const BASEMAP_DE_3D_SCRIPT_URL =
  'https://sgx.geodatenzentrum.de/gdz_basemapde_3d_gebaeude/Maplibre3DTiles.js';
export const BASEMAP_DE_LOD2_URL =
  'https://sgx.geodatenzentrum.de/gdz_basemapde_3d_gebaeude/lod2_3857_null.json';
export const LOD2_LAYER_ID = 'basemap-de-lod2-buildings';
export const LOD2_MIN_ZOOM = 15.0;
export const LOD2_COLORS: Record<MapTheme, { wall: string; roof: string; bridge: string }> = {
  daylight: { wall: '#e6e0d4', roof: '#b85a47', bridge: '#64748b' },
  satellite: { wall: '#e8e2d8', roof: '#a85542', bridge: '#64748b' },
  dark: { wall: '#334866', roof: '#7c4a47', bridge: '#475569' },
};

// Official 20-cm aerial orthophotos (DOP20) — free, no key.
export const DOP20_BW_WMS_TILES =
  'https://owsproxy.lgl-bw.de/owsproxy/ows/WMS_LGL-BW_ATKIS_DOP_20_C?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=IMAGES_DOP_20_RGB&STYLES=&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=TRUE';
export const DOP20_BY_WMS_TILES =
  'https://geoservices.bayern.de/od/wms/dop/v1/dop20?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=by_dop20c&STYLES=&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=TRUE';
export const DOP20_MIN_ZOOM = 12;
export const DOP20_MAX_ZOOM = 19;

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
  attributionControl: {
    compact: true,
    customAttribution: [
      '© SWU, CC-0',
      '3D-Gebäude © GeoBasis-DE / BKG (basemap.de 3D), dl-de/by-2-0',
    ],
  },
} satisfies Omit<MapOptions, 'container' | 'style'>;
