import { useEffect } from 'react';
import maplibregl from 'maplibre-gl';
import type {
  AircraftTrack,
  AirSensorNode,
  AutobahnIncident,
  FloodGauge,
  MapLayerVisibility,
  OriginPoint,
  RankedParking,
  RoadworkFeature,
  RouteDestination,
  TwinSnapshot,
} from '@/lib/types';
import type { Dispatch, SetStateAction, RefObject } from 'react';

import { mapIconSvg, parkingColors } from './map-icons';
import type { TwinMap3DProps } from './map-types';

export function useMapMarkers({
  mapRef,
  styleLoaded,
  markersRef,
  origin,
  destination,
  displayRoute,
  layers,
  rankedParking,
  selectedGarageId,
  pickModeRef,
  setInspectedRoadwork,
  setInspectedAutobahn,
  onSelectGarage,
  onSelectPoint,
  snapshot,
  routeRoadworks,
  setInspectedGauge,
  setInspectedAir,
  aircraft,
}: {
  mapRef: RefObject<maplibregl.Map | null>;
  styleLoaded: boolean;
  markersRef: RefObject<maplibregl.Marker[]>;
  origin: OriginPoint | null;
  destination: RouteDestination;
  displayRoute: boolean;
  layers: MapLayerVisibility;
  rankedParking: RankedParking[];
  selectedGarageId: string | null;
  pickModeRef: RefObject<TwinMap3DProps["pickMode"]>;
  setInspectedRoadwork: Dispatch<SetStateAction<RoadworkFeature | null>>;
  setInspectedAutobahn: Dispatch<SetStateAction<AutobahnIncident | null>>;
  onSelectGarage: (garageId: string | null) => void;
  onSelectPoint: TwinMap3DProps["onSelectPoint"];
  snapshot: TwinSnapshot;
  routeRoadworks: RoadworkFeature[];
  setInspectedGauge: Dispatch<SetStateAction<FloodGauge | null>>;
  setInspectedAir: Dispatch<SetStateAction<AirSensorNode | null>>;
  aircraft: AircraftTrack[];
}) {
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
    const showDestPin = displayRoute && (Boolean(origin) || destination.kind !== 'preset');
    if (showDestPin) {
      const destEl = document.createElement('div');
      destEl.className = 'flex flex-col items-center pointer-events-none select-none';
      destEl.innerHTML = `
        <div style="background:#0f6258;color:#ffffff;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;box-shadow:0 4px 14px rgba(15,98,88,0.35);white-space:nowrap;border:1.5px solid #ffffff;">

        </div>
        <div style="width:10px;height:10px;border-radius:999px;background:#0f6258;border:2px solid #fff;margin-top:3px;"></div>
      `;
      destEl.firstElementChild!.textContent = `Ziel: ${destination.shortName.slice(0, 24)}`;
      addMarker(destEl, destination.lon, destination.lat, 'bottom');
    }

    if (displayRoute && origin) {
      const origEl = document.createElement('div');
      origEl.className = 'flex flex-col items-center pointer-events-none select-none';
      origEl.innerHTML = `
        <div style="background:#169c6b;color:#ffffff;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;box-shadow:0 4px 14px rgba(22,156,107,0.35);white-space:nowrap;border:1.5px solid #ffffff;">

        </div>
        <div style="width:10px;height:10px;border-radius:999px;background:#169c6b;border:2px solid #fff;margin-top:3px;"></div>
      `;
      origEl.firstElementChild!.textContent = `Start: ${origin.label.slice(0, 22)}`;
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
        btn.setAttribute('aria-label', `Parkhaus: ${f.name}`);
        if (f.hasRealtime && f.vacant !== null) {
          btn.innerHTML = `${mapIconSvg('parking')}<span style="opacity:0.92;">${f.vacant}</span>`;
        } else {
          btn.innerHTML = `${mapIconSvg('parking')}<span style="font-size:10px;opacity:0.9;">NU</span>`;
        }
        btn.addEventListener('click', (ev) => {
          if (pickModeRef.current) return;
          ev.stopPropagation();
          onSelectPoint(null);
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
        btn.innerHTML = mapIconSvg(isClosure ? 'warning' : 'roadwork');
        btn.append(rw.road);
        btn.setAttribute('aria-label', `Baustelle: ${rw.road}`);
        btn.addEventListener('click', (ev) => {
          if (pickModeRef.current) return;
          ev.stopPropagation();
          onSelectPoint(null);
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
        btn.textContent = inc.road;
        btn.insertAdjacentHTML('beforeend', mapIconSvg(inc.kind === 'warning' ? 'warning' : 'roadwork'));
        btn.addEventListener('click', (ev) => {
          if (pickModeRef.current) return;
          ev.stopPropagation();
          onSelectPoint(null);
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
        btn.setAttribute('aria-label', `Pegel: ${g.name}`);
        btn.innerHTML = `<span></span><span style="background:rgba(0,0,0,0.22);padding:1px 5px;border-radius:99px;font-family:monospace;">MS ${g.lhpClass}</span>`;
        btn.firstElementChild!.innerHTML = mapIconSvg('gauge');
        btn.title = g.name;
        btn.addEventListener('click', (ev) => {
          if (pickModeRef.current) return;
          ev.stopPropagation();
          onSelectPoint(null);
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
          onSelectPoint(null);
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
        el.innerHTML = `<span style="display:inline-block;transform:rotate(${rot}deg);">✈</span><span data-flight></span><span style="opacity:0.7;">${ac.altitudeFt ? `${Math.round(ac.altitudeFt / 1000)}k ft` : ''}</span>`;
        el.querySelector('[data-flight]')!.textContent = ac.flight;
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
    displayRoute,
    onSelectPoint,
    routeRoadworks,
    aircraft,
    onSelectGarage,
  ]);
}
