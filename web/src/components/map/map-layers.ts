import type { Map, StyleSpecification } from 'maplibre-gl';
import type { MapTheme, RoadworkFeature, RouteProfile } from '@/lib/types';
import {
  AWS_TERRARIUM_TILES,
  DOP20_BW_WMS_TILES,
  DOP20_BY_WMS_TILES,
  DOP20_MAX_ZOOM,
  DOP20_MIN_ZOOM,
  ESRI_IMAGERY_TILES,
  MAPILLARY_TOKEN,
  PROFILE_COLORS,
} from './map-config';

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
    'dop20-bayern': {
      type: 'raster',
      tiles: [DOP20_BY_WMS_TILES],
      tileSize: 256,
      minzoom: DOP20_MIN_ZOOM,
      maxzoom: DOP20_MAX_ZOOM,
      attribution: '© Bayerische Vermessungsverwaltung, CC BY 4.0',
    },
    'dop20-bw': {
      type: 'raster',
      tiles: [DOP20_BW_WMS_TILES],
      tileSize: 256,
      minzoom: DOP20_MIN_ZOOM,
      maxzoom: DOP20_MAX_ZOOM,
      attribution: '© LGL-BW, dl-de/by-2-0',
    },
  };

  const esriWorldLayer: StyleSpecification['layers'][number] = {
    id: 'esri-world-imagery',
    type: 'raster',
    source: 'esri-imagery',
    paint: {
      'raster-opacity': 1,
      'raster-saturation': 0.08,
      'raster-contrast': 0.06,
    },
  };
  const dop20BayernLayer: StyleSpecification['layers'][number] = {
    id: 'dop20-bayern-imagery',
    type: 'raster',
    source: 'dop20-bayern',
    minzoom: DOP20_MIN_ZOOM,
    paint: { 'raster-opacity': 1 },
  };
  const dop20BwLayer: StyleSpecification['layers'][number] = {
    id: 'dop20-bw-imagery',
    type: 'raster',
    source: 'dop20-bw',
    minzoom: DOP20_MIN_ZOOM,
    paint: { 'raster-opacity': 1 },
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
      keptLayers.push(esriWorldLayer, dop20BayernLayer, dop20BwLayer);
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
    keptLayers.unshift(dop20BwLayer);
    keptLayers.unshift(dop20BayernLayer);
    keptLayers.unshift(esriWorldLayer);
  }

  cloned.layers = keptLayers;
  return cloned;
}

export function buildStyleForTheme(
  base: StyleSpecification,
  theme: MapTheme
): StyleSpecification {
  if (theme === 'satellite') return createSatellite3DStyle(base);
  if (theme === 'daylight') return createDaylight3DStyle(base);
  return createDarkOpsStyle(base);
}

export function emptyFeatureCollection() {
  return { type: 'FeatureCollection' as const, features: [] };
}

export function buildRoadworksGeoJson(roadworks: RoadworkFeature[]) {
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

export function attachOverlayLayers(map: Map, routeProfile: RouteProfile, streetViewOn: boolean) {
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
        visibility: streetViewOn ? 'visible' : 'none',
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
        visibility: streetViewOn ? 'visible' : 'none',
      },
      paint: {
        'circle-radius': 4,
        'circle-color': '#34d399',
        'circle-stroke-width': 1.2,
        'circle-stroke-color': '#022c22',
      },
    });
  }
}
