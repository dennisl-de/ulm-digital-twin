import { describe, expect, it } from 'vitest';
import type { StyleSpecification } from 'maplibre-gl';

import { buildStyleForTheme } from './map-layers';
import { resolveBuildingMode } from './lod2-buildings';

const mockBase = {
  version: 8,
  sources: {},
  layers: [
    { id: 'background', type: 'background', paint: {} },
    { id: 'water', type: 'fill', source: 'openmaptiles' },
    { id: 'building-3d', type: 'fill-extrusion', source: 'openmaptiles' },
    { id: 'road-primary', type: 'line', source: 'openmaptiles' },
    { id: 'place-label', type: 'symbol', source: 'openmaptiles' },
  ],
} as unknown as StyleSpecification;

type RasterSource = {
  type?: string;
  tiles?: string[];
  minzoom?: number;
  maxzoom?: number;
  attribution?: string;
};

function source(style: StyleSpecification, id: string): RasterSource {
  expect(style.sources[id]).toBeDefined();
  return style.sources[id] as RasterSource;
}

describe('satellite style (DOP20 aerial)', () => {
  const style = buildStyleForTheme(mockBase, 'satellite');

  it('keeps Esri imagery as the free overview/fallback', () => {
    expect(style.sources['esri-imagery']).toBeDefined();
    expect(source(style, 'esri-imagery').maxzoom).toBe(18);
    expect(style.layers.map((layer) => layer.id)).toContain('esri-world-imagery');
  });

  it('adds official Bayern and BW DOP20 WMS sources with 20-cm attributions', () => {
    const bayern = source(style, 'dop20-bayern');
    expect(bayern.type).toBe('raster');
    expect(bayern.tiles?.[0]).toContain('geoservices.bayern.de');
    expect(bayern.tiles?.[0]).toContain('TRANSPARENT=TRUE');
    expect(bayern.minzoom).toBe(12);
    expect(bayern.maxzoom).toBe(19);
    expect(bayern.attribution).toBe('© Bayerische Vermessungsverwaltung, CC BY 4.0');

    const bw = source(style, 'dop20-bw');
    expect(bw.type).toBe('raster');
    expect(bw.tiles?.[0]).toContain('owsproxy.lgl-bw.de');
    expect(bw.tiles?.[0]).toContain('TRANSPARENT=TRUE');
    expect(bw.minzoom).toBe(12);
    expect(bw.maxzoom).toBe(19);
    expect(bw.attribution).toBe('© LGL-BW, dl-de/by-2-0');
  });

  it('stacks DOP20 layers above Esri in order', () => {
    const ids = style.layers.map((layer) => layer.id);
    const esri = ids.indexOf('esri-world-imagery');
    const bayern = ids.indexOf('dop20-bayern-imagery');
    const bw = ids.indexOf('dop20-bw-imagery');

    expect(esri).toBeGreaterThanOrEqual(0);
    expect(bayern).toBeGreaterThan(esri);
    expect(bw).toBeGreaterThan(bayern);
  });
});

describe('non-aerial styles', () => {
  for (const theme of ['daylight', 'dark'] as const) {
    it(`${theme} keeps DOP20 sources and layers out`, () => {
      const style = buildStyleForTheme(mockBase, theme);
      expect(style.sources['dop20-bayern']).toBeUndefined();
      expect(style.sources['dop20-bw']).toBeUndefined();
      const ids = style.layers.map((layer) => layer.id);
      expect(ids).not.toContain('dop20-bayern-imagery');
      expect(ids).not.toContain('dop20-bw-imagery');
    });
  }
});

describe('resolveBuildingMode', () => {
  it('uses LoD2 only when ready, in 3D and at zoom 15+', () => {
    expect(resolveBuildingMode({ lod2Ready: true, is3D: true, zoom: 15 })).toBe('lod2');
    expect(resolveBuildingMode({ lod2Ready: true, is3D: true, zoom: 16.4 })).toBe('lod2');
  });

  it('falls back to OSM buildings in every other case', () => {
    expect(resolveBuildingMode({ lod2Ready: false, is3D: true, zoom: 16 })).toBe('osm');
    expect(resolveBuildingMode({ lod2Ready: true, is3D: false, zoom: 16 })).toBe('osm');
    expect(resolveBuildingMode({ lod2Ready: true, is3D: true, zoom: 14.99 })).toBe('osm');
  });
});
