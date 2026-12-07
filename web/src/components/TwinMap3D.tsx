'use client';

import { useEffect, useRef, useState } from 'react';
import maplibregl, {
  type GeoJSONSource,
  type Marker,
  type StyleSpecification,
} from 'maplibre-gl';
import {
  buildGoogleMapsDirectionsUrl,
  CAMERA_PRESETS,
  ULM_DESTINATIONS,
} from '@/lib/data/ulm-catalog';
import type {
  AircraftTrack,
  AirSensorNode,
  AutobahnIncident,
  CameraPresetId,
  DestinationId,
  FloodGauge,
  MapTheme,
  OriginPoint,
  ParkingFacility,
  RankedParking,
  TransitHub,
  TwinLens,
  TwinSnapshot,
} from '@/lib/types';
import {
  AlertTriangle,
  Box,
  Car,
  Clock,
  Crosshair,
  ExternalLink,
  MapPin,
  Plane,
  X,
} from 'lucide-react';

const OPENFREEMAP_LIBERTY_URL = 'https://tiles.openfreemap.org/styles/liberty';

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
      } else if (id.includes('park') || id.includes('wood') || id.includes('forest') || id.includes('grass')) {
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
          'fill-extrusion-color': '#cbd5e1',
          'fill-extrusion-opacity': 0.86,
          'fill-extrusion-vertical-gradient': true,
        },
      };
    }
    return layer;
  });
  return cloned;
}

function buildCircleGeoJson(lat: number, lon: number, radiusMeters: number) {
  const steps = 48;
  const coords: [number, number][] = [];
  const earthR = 6371000;
  const latRad = (lat * Math.PI) / 180;
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * 2 * Math.PI;
    const dLat = (radiusMeters * Math.cos(angle)) / earthR;
    const dLon = (radiusMeters * Math.sin(angle)) / (earthR * Math.cos(latRad));
    coords.push([lon + (dLon * 180) / Math.PI, lat + (dLat * 180) / Math.PI]);
  }
  return {
    type: 'FeatureCollection' as const,
    features: [{ type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [coords] } }],
  };
}

function buildRouteLineGeoJson(
  origin: OriginPoint | null,
  via: { lat: number; lon: number } | null,
  dest: { lat: number; lon: number }
) {
  if (!origin) {
    return { type: 'FeatureCollection' as const, features: [] };
  }
  const coords: [number, number][] = [[origin.lon, origin.lat]];
  if (via) coords.push([via.lon, via.lat]);
  coords.push([dest.lon, dest.lat]);
  return {
    type: 'FeatureCollection' as const,
    features: [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: coords } }],
  };
}

function parkingColors(status: ParkingFacility['status']): {
  bg: string;
  border: string;
  dashed?: boolean;
} {
  switch (status) {
    case 'open':
      return { bg: '#059669', border: '#a7f3d0' };
    case 'low':
      return { bg: '#d97706', border: '#fde68a' };
    case 'critical':
      return { bg: '#dc2626', border: '#fecaca' };
    case 'static_only':
      return { bg: '#312e81', border: '#a5b4fc', dashed: true };
    default:
      return { bg: '#475569', border: '#cbd5e1' };
  }
}

export interface MapFlyTarget {
  lat: number;
  lon: number;
  zoom?: number;
  pitch?: number;
  bearing?: number;
  seq: number;
}

interface TwinMap3DProps {
  snapshot: TwinSnapshot;
  lens: TwinLens;
  theme: MapTheme;
  rankedParking: RankedParking[];
  destinationId: DestinationId;
  origin: OriginPoint | null;
  isPickingOrigin: boolean;
  selectedGarageId: string | null;
  topGarageId: string | null;
  selectedHubNumber: number;
  flyTarget: MapFlyTarget | null;
  onSelectGarage: (garageId: string | null) => void;
  onSelectHub: (stopNumber: number) => void;
  onPickOriginOnMap: (lat: number, lon: number) => void;
  onCancelOriginPick: () => void;
}

export function TwinMap3D({
  snapshot,
  lens,
  theme,
  rankedParking,
  destinationId,
  origin,
  isPickingOrigin,
  selectedGarageId,
  topGarageId,
  selectedHubNumber,
  flyTarget,
  onSelectGarage,
  onSelectHub,
  onPickOriginOnMap,
  onCancelOriginPick,
}: TwinMap3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const baseStyleRef = useRef<StyleSpecification | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const isPickingRef = useRef(isPickingOrigin);
  const onPickRef = useRef(onPickOriginOnMap);

  const [styleLoaded, setStyleLoaded] = useState(false);
  const [is3D, setIs3D] = useState(true);
  const [showAircraft, setShowAircraft] = useState(false);
  const [aircraft, setAircraft] = useState<AircraftTrack[]>([]);
  const [inspectedAutobahn, setInspectedAutobahn] = useState<AutobahnIncident | null>(null);
  const [inspectedGauge, setInspectedGauge] = useState<FloodGauge | null>(null);
  const [inspectedAir, setInspectedAir] = useState<AirSensorNode | null>(null);

  const dark = theme === 'dark';
  const selectedRanked =
    rankedParking.find((r) => r.facility.id === selectedGarageId) ?? null;

  useEffect(() => {
    isPickingRef.current = isPickingOrigin;
    onPickRef.current = onPickOriginOnMap;
    if (mapRef.current) {
      mapRef.current.getCanvas().style.cursor = isPickingOrigin ? 'crosshair' : '';
    }
  }, [isPickingOrigin, onPickOriginOnMap]);

  // Helper to ensure overlay GeoJSON sources & layers exist after every style load
  const attachOverlayLayers = (map: maplibregl.Map) => {
    const dest = ULM_DESTINATIONS[destinationId];
    if (!map.getSource('walk-radius')) {
      map.addSource('walk-radius', {
        type: 'geojson',
        data: buildCircleGeoJson(dest.lat, dest.lon, 550),
      });
      map.addLayer({
        id: 'walk-radius-fill',
        type: 'fill',
        source: 'walk-radius',
        paint: { 'fill-color': '#06b6d4', 'fill-opacity': 0.09 },
      });
      map.addLayer({
        id: 'walk-radius-line',
        type: 'line',
        source: 'walk-radius',
        paint: {
          'line-color': '#06b6d4',
          'line-width': 1.5,
          'line-dasharray': [4, 3],
          'line-opacity': 0.65,
        },
      });
    }
    if (!map.getSource('origin-route')) {
      map.addSource('origin-route', {
        type: 'geojson',
        data: buildRouteLineGeoJson(origin, null, dest),
      });
      map.addLayer({
        id: 'origin-route-line',
        type: 'line',
        source: 'origin-route',
        paint: {
          'line-color': '#10b981',
          'line-width': 2.6,
          'line-dasharray': [3, 2],
          'line-opacity': 0.85,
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
          styleToUse = theme === 'dark' ? createDarkOpsStyle(base) : createDaylight3DStyle(base);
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
        attributionControl: { compact: true },
      });

      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');

      map.on('click', (ev) => {
        if (isPickingRef.current) {
          onPickRef.current(ev.lngLat.lat, ev.lngLat.lng);
        } else {
          setInspectedAutobahn(null);
          setInspectedGauge(null);
          setInspectedAir(null);
        }
      });

      map.on('style.load', () => {
        attachOverlayLayers(map);
        setStyleLoaded(true);
      });

      mapRef.current = map;
    };

    void init();

    return () => {
      cancelled = true;
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
      setStyleLoaded(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Theme switch (instant cloned style swap)
  useEffect(() => {
    const map = mapRef.current;
    const base = baseStyleRef.current;
    if (!map || !base) return;
    setStyleLoaded(false);
    const nextStyle = theme === 'dark' ? createDarkOpsStyle(base) : createDaylight3DStyle(base);
    map.setStyle(nextStyle);
  }, [theme]);

  // 3D <-> 2D pitch toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({
      pitch: is3D ? 54 : 0,
      bearing: is3D ? -18 : 0,
      duration: 600,
    });
  }, [is3D]);

  // External flyTarget triggers (from panel clicks)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyTarget) return;
    map.flyTo({
      center: [flyTarget.lon, flyTarget.lat],
      zoom: flyTarget.zoom ?? 14.8,
      pitch: flyTarget.pitch ?? (is3D ? 54 : 0),
      bearing: flyTarget.bearing ?? map.getBearing(),
      duration: 750,
    });
  }, [flyTarget, is3D]);

  // Lens change camera framing
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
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

  // Fit bounds when origin/destination changes in mobility lens
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded || lens !== 'mobility') return;
    const dest = ULM_DESTINATIONS[destinationId];
    if (origin) {
      const bounds = new maplibregl.LngLatBounds(
        [Math.min(origin.lon, dest.lon), Math.min(origin.lat, dest.lat)],
        [Math.max(origin.lon, dest.lon), Math.max(origin.lat, dest.lat)]
      );
      map.fitBounds(bounds, {
        padding: { top: 90, bottom: 110, left: 60, right: 60 },
        maxZoom: 14.6,
        duration: 700,
      });
    }
  }, [origin, destinationId, styleLoaded, lens]);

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
    if (!showAircraft) {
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
  }, [showAircraft]);

  // Update GeoJSON overlay sources (walk radius + origin route)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;

    const dest = ULM_DESTINATIONS[destinationId];
    const focusGarage =
      rankedParking.find((r) => r.facility.id === (selectedGarageId ?? topGarageId))
        ?.facility ?? null;

    const showMobilityOverlays = lens === 'mobility' || lens === 'mining';
    const walkSrc = map.getSource('walk-radius') as GeoJSONSource | undefined;
    if (walkSrc) walkSrc.setData(buildCircleGeoJson(dest.lat, dest.lon, 550));

    const routeSrc = map.getSource('origin-route') as GeoJSONSource | undefined;
    if (routeSrc) {
      routeSrc.setData(
        showMobilityOverlays
          ? buildRouteLineGeoJson(
              origin,
              focusGarage ? { lat: focusGarage.lat, lon: focusGarage.lon } : null,
              dest
            )
          : { type: 'FeatureCollection', features: [] }
      );
    }

    if (map.getLayer('walk-radius-fill')) {
      map.setLayoutProperty(
        'walk-radius-fill',
        'visibility',
        showMobilityOverlays ? 'visible' : 'none'
      );
      map.setLayoutProperty(
        'walk-radius-line',
        'visibility',
        showMobilityOverlays ? 'visible' : 'none'
      );
    }
  }, [styleLoaded, lens, destinationId, origin, selectedGarageId, topGarageId, rankedParking]);

  // Render Lens-Driven Markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const addMarker = (el: HTMLElement, lon: number, lat: number, anchor?: 'bottom' | 'center') => {
      const m = new maplibregl.Marker({ element: el, anchor: anchor ?? 'center' })
        .setLngLat([lon, lat])
        .addTo(map);
      markersRef.current.push(m);
    };

    // --- LENS: MOBILITY / MINING ---
    if (lens === 'mobility' || lens === 'mining') {
      const dest = ULM_DESTINATIONS[destinationId];
      const destEl = document.createElement('div');
      destEl.className = 'flex flex-col items-center pointer-events-none select-none';
      destEl.innerHTML = `
        <div style="background:#06b6d4;color:#020617;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;box-shadow:0 4px 16px rgba(6,182,212,0.45);white-space:nowrap;border:1.5px solid #ffffff;">
          Ziel: ${dest.shortName}
        </div>
        <div style="width:10px;height:10px;border-radius:999px;background:#06b6d4;border:2px solid #fff;margin-top:3px;"></div>
      `;
      addMarker(destEl, dest.lon, dest.lat, 'bottom');

      if (origin) {
        const origEl = document.createElement('div');
        origEl.className = 'flex flex-col items-center pointer-events-none select-none';
        origEl.innerHTML = `
          <div style="background:#10b981;color:#020617;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;box-shadow:0 4px 16px rgba(16,185,129,0.45);white-space:nowrap;border:1.5px solid #ffffff;">
            Start: ${origin.label.slice(0, 22)}
          </div>
          <div style="width:10px;height:10px;border-radius:999px;background:#10b981;border:2px solid #fff;margin-top:3px;"></div>
        `;
        addMarker(origEl, origin.lon, origin.lat, 'bottom');
      }

      for (const item of rankedParking) {
        const f = item.facility;
        const c = parkingColors(f.status);
        const isSelected = f.id === selectedGarageId;
        const isTop = f.id === topGarageId;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.style.cssText = `
          display:inline-flex;align-items:center;gap:4px;
          padding:${isSelected ? '5px 10px' : '3px 8px'};
          border-radius:999px;
          background:${c.bg};
          color:#ffffff;
          border:${isSelected ? '2.5px solid #22d3ee' : `1.5px ${c.dashed ? 'dashed' : 'solid'} ${c.border}`};
          box-shadow:${isSelected ? '0 0 0 4px rgba(34,211,238,0.35), 0 8px 20px rgba(0,0,0,0.45)' : '0 3px 12px rgba(0,0,0,0.35)'};
          font-family:var(--font-mono), ui-monospace, monospace;
          font-size:${isSelected ? '12px' : '11px'};
          font-weight:800;
          cursor:pointer;
          z-index:${isSelected ? '20' : isTop ? '12' : '5'};
        `;
        const val = f.hasRealtime && f.vacant !== null ? String(f.vacant) : 'NU';
        btn.innerHTML = `<span style="opacity:0.85;">P</span><span>${val}</span>${isTop && !isSelected ? '<span style="font-size:9px;background:rgba(255,255,255,0.22);padding:0 4px;border-radius:99px;">TIPP</span>' : ''}`;
        btn.addEventListener('click', (ev) => {
          if (isPickingRef.current) return;
          ev.stopPropagation();
          setInspectedAutobahn(null);
          onSelectGarage(f.id);
        });
        addMarker(btn, f.lon, f.lat);
      }

      for (const hub of snapshot.transit.hubs) {
        const isSelected = hub.stopNumber === selectedHubNumber;
        const dotColor =
          hub.busTrafficState === 'frei'
            ? '#10b981'
            : hub.busTrafficState === 'zaeh'
              ? '#f59e0b'
              : '#ef4444';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.style.cssText = `
          display:inline-flex;align-items:center;gap:5px;
          padding:3px 7px;border-radius:8px;
          background:${isSelected ? '#06b6d4' : dark ? 'rgba(15,23,42,0.92)' : 'rgba(255,255,255,0.95)'};
          color:${isSelected ? '#020617' : dark ? '#e2e8f0' : '#0f172a'};
          border:1.5px solid ${hub.busTrafficState === 'stau' ? '#ef4444' : hub.city === 'neu-ulm' ? '#818cf8' : '#334155'};
          box-shadow:0 2px 10px rgba(0,0,0,0.3);
          font-size:10px;font-weight:800;cursor:pointer;
        `;
        btn.innerHTML = `<span style="width:7px;height:7px;border-radius:999px;background:${dotColor};display:inline-block;"></span><span>${hub.stopCode}</span>`;
        btn.addEventListener('click', (ev) => {
          if (isPickingRef.current) return;
          ev.stopPropagation();
          onSelectHub(hub.stopNumber);
        });
        addMarker(btn, hub.lon, hub.lat);
      }

      // Autobahn A7 / A8 markers
      for (const inc of snapshot.autobahn) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.style.cssText = `
          display:inline-flex;align-items:center;gap:3px;
          padding:3px 7px;border-radius:8px;
          background:${inc.kind === 'warning' ? '#dc2626' : '#d97706'};
          color:#ffffff;border:1.5px solid #ffffff;
          box-shadow:0 3px 10px rgba(0,0,0,0.35);
          font-family:var(--font-mono), monospace;font-size:10px;font-weight:800;cursor:pointer;
        `;
        btn.textContent = `${inc.road} ${inc.kind === 'warning' ? '⚠' : '🚧'}`;
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          onSelectGarage(null);
          setInspectedAutobahn(inc);
        });
        addMarker(btn, inc.lon, inc.lat);
      }
    }

    // --- LENS: DONAU & HOCHWASSER ---
    if (lens === 'water') {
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
          ev.stopPropagation();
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

    // --- LENS: KLIMA & LUFT ---
    if (lens === 'climate') {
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
          ev.stopPropagation();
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

    // --- OPTIONAL LIVE AIRCRAFT OVERLAY (ADS-B) ---
    if (showAircraft) {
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
    lens,
    theme,
    dark,
    snapshot,
    rankedParking,
    destinationId,
    origin,
    selectedGarageId,
    topGarageId,
    selectedHubNumber,
    showAircraft,
    aircraft,
    onSelectGarage,
    onSelectHub,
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

  return (
    <div
      className={`relative h-full w-full overflow-hidden ${
        dark ? 'bg-[#070d18]' : 'bg-slate-100'
      }`}
    >
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-Left 3D Camera Presets & Toggles */}
      <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1.5 pr-12">
        <button
          type="button"
          onClick={() => setIs3D((v) => !v)}
          className={`pointer-events-auto inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-bold shadow-md backdrop-blur transition ${
            is3D
              ? 'border-cyan-400/60 bg-slate-900/90 text-cyan-300'
              : 'border-slate-300 bg-white/95 text-slate-700'
          }`}
        >
          <Box className="h-3.5 w-3.5" />
          {is3D ? '3D' : '2D'}
        </button>

        <button
          type="button"
          onClick={() => setShowAircraft((v) => !v)}
          className={`pointer-events-auto inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold shadow-md backdrop-blur transition ${
            showAircraft
              ? 'border-sky-400 bg-sky-500/20 text-sky-300'
              : dark
                ? 'border-slate-700 bg-slate-900/85 text-slate-300 hover:border-slate-500'
                : 'border-slate-200 bg-white/95 text-slate-600 hover:bg-slate-50'
          }`}
          title="Live-Flugzeuge im 30-NM-Korridor über Ulm (adsb.lol, 0 €)"
        >
          <Plane className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">
            Flüge{showAircraft ? ` (${aircraft.length})` : ''}
          </span>
        </button>

        <div className="pointer-events-auto hidden items-center gap-1 rounded-full border border-slate-700/60 bg-slate-900/80 p-1 backdrop-blur md:flex">
          {(Object.keys(CAMERA_PRESETS) as CameraPresetId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => handleCameraPreset(id)}
              className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-slate-200 transition hover:bg-cyan-500/20 hover:text-cyan-200"
            >
              {CAMERA_PRESETS[id].label}
            </button>
          ))}
        </div>
      </div>

      {/* Map-Click Origin Pick Banner */}
      {isPickingOrigin && (
        <div className="absolute top-14 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-emerald-400 bg-slate-900/95 px-4 py-2 text-xs font-semibold text-white shadow-xl">
          <Crosshair className="h-4 w-4 text-emerald-400" />
          <span>Klicke auf die Karte, um deinen Startpunkt zu setzen</span>
          <button
            type="button"
            onClick={onCancelOriginPick}
            className="ml-1 rounded-full bg-white/15 px-2 py-0.5 text-[11px] hover:bg-white/25"
          >
            Abbrechen
          </button>
        </div>
      )}

      {/* Inspector: Selected Garage */}
      {selectedRanked && (lens === 'mobility' || lens === 'mining') && (
        <div
          className={`absolute right-3 bottom-9 left-3 z-20 mx-auto max-w-md rounded-2xl border p-4 shadow-2xl backdrop-blur ${
            dark
              ? 'border-slate-700 bg-slate-900/95 text-slate-100'
              : 'border-slate-200 bg-white/98 text-slate-900'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h4 className="truncate text-sm font-bold">{selectedRanked.facility.name}</h4>
                {selectedRanked.facility.city === 'neu-ulm' && (
                  <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold text-indigo-300">
                    NEU-ULM
                  </span>
                )}
                {selectedRanked.facility.id === topGarageId && (
                  <span className="rounded-full bg-cyan-500 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                    TIPP
                  </span>
                )}
              </div>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-400">
                <MapPin className="h-3 w-3 shrink-0" />
                <span className="truncate">{selectedRanked.facility.address}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectGarage(null)}
              className="rounded-lg p-1 text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div
            className={`mt-3 grid grid-cols-3 gap-2 rounded-xl p-2.5 text-center ${
              dark ? 'bg-slate-800/80' : 'bg-slate-50'
            }`}
          >
            <div>
              <p className="text-[10px] font-medium text-slate-400 uppercase">
                {selectedRanked.facility.hasRealtime ? 'Frei' : 'Kapazität'}
              </p>
              <p className="font-mono text-lg font-bold">
                {selectedRanked.facility.hasRealtime && selectedRanked.facility.vacant !== null
                  ? selectedRanked.facility.vacant
                  : selectedRanked.facility.total}
              </p>
              <p className="font-mono text-[10px] text-slate-400">
                {selectedRanked.facility.hasRealtime
                  ? `von ${selectedRanked.facility.total}`
                  : 'ohne Live-API'}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-medium text-slate-400 uppercase">
                {selectedRanked.driveMinutes !== null ? 'Anfahrt' : 'Auslastung'}
              </p>
              <p className="font-mono text-lg font-bold">
                {selectedRanked.driveMinutes !== null
                  ? `~${selectedRanked.driveMinutes}m`
                  : selectedRanked.facility.occupancyPct !== null
                    ? `${selectedRanked.facility.occupancyPct}%`
                    : 'k. A.'}
              </p>
              <p className="font-mono text-[10px] text-slate-400">
                {selectedRanked.driveDistanceMeters !== null
                  ? `${(selectedRanked.driveDistanceMeters / 1000).toFixed(1)} km`
                  : 'Live-Stand'}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-medium text-slate-400 uppercase">Fußweg</p>
              <p className="font-mono text-lg font-bold">~{selectedRanked.walkMinutes}m</p>
              <p className="font-mono text-[10px] text-slate-400">
                {selectedRanked.distanceMeters} m
              </p>
            </div>
          </div>

          <p className="mt-2 text-xs text-slate-400">{selectedRanked.reason}</p>
          {selectedRanked.facility.note && (
            <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-400">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {selectedRanked.facility.note}
            </p>
          )}

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-700/40 pt-2.5">
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
              {selectedRanked.facility.hasRealtime ? (
                <>
                  <Clock className="h-3 w-3" /> vor {selectedRanked.facility.ageMinutes} Min
                </>
              ) : (
                <>
                  <Car className="h-3 w-3" /> SWU: {selectedRanked.facility.nearestStopName}
                </>
              )}
            </span>
            <a
              href={buildGoogleMapsDirectionsUrl(
                selectedRanked.facility.lat,
                selectedRanked.facility.lon,
                origin
              )}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400"
            >
              {origin ? 'Route ab Start' : 'Route'}
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      )}

      {/* Inspector: Autobahn / Flood Gauge / Air Sensor */}
      {(inspectedAutobahn || inspectedGauge || inspectedAir) && (
        <div
          className={`absolute right-3 bottom-9 left-3 z-20 mx-auto max-w-sm rounded-2xl border p-3.5 shadow-2xl backdrop-blur ${
            dark
              ? 'border-slate-700 bg-slate-900/95 text-slate-100'
              : 'border-slate-200 bg-white/98 text-slate-900'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 text-xs">
              {inspectedAutobahn && (
                <>
                  <p className="font-bold text-amber-400">
                    {inspectedAutobahn.road} ·{' '}
                    {inspectedAutobahn.kind === 'warning' ? 'Verkehrswarnung' : 'Baustelle'}
                  </p>
                  <p className="mt-1 font-semibold">{inspectedAutobahn.title}</p>
                  {inspectedAutobahn.subtitle && (
                    <p className="mt-0.5 text-slate-400">{inspectedAutobahn.subtitle}</p>
                  )}
                </>
              )}
              {inspectedGauge && (
                <>
                  <p className="font-bold text-cyan-400">
                    Pegel {inspectedGauge.name} ({inspectedGauge.water})
                  </p>
                  <p className="mt-1">
                    {inspectedGauge.stateClassName} (Meldestufe {inspectedGauge.lhpClass})
                  </p>
                  <p className="mt-0.5 text-slate-400">Stand: {inspectedGauge.timestamp}</p>
                </>
              )}
              {inspectedAir && (
                <>
                  <p className="font-bold text-emerald-400">
                    Sensor.Community #{inspectedAir.id}
                  </p>
                  <p className="mt-1 font-mono">
                    PM2.5: {inspectedAir.pm25 ?? '–'} µg/m³ · PM10: {inspectedAir.pm10 ?? '–'} µg/m³
                  </p>
                  <p className="mt-0.5 text-slate-400">Messzeit: {inspectedAir.timestamp} UTC</p>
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
              className="rounded-lg p-1 text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
