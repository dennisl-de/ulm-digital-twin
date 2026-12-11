import { CAMERA_PRESETS } from '@/lib/data/ulm-catalog';
import type {
  AircraftTrack,
  CameraPresetId,
  MapLayerVisibility,
  TwinSnapshot,
} from '@/lib/types';
import { Box, ChevronDown, Eye, Layers, Mountain, Plane, X } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';

import { MAPILLARY_TOKEN } from './map-config';

export function MapControls({
  layers,
  setLayers,
  setIs3D,
  is3D,
  dark,
  handleCameraPreset,
  setLayerDrawerOpen,
  layerDrawerOpen,
  snapshot,
  aircraft,
}: {
  layers: MapLayerVisibility;
  setLayers: Dispatch<SetStateAction<MapLayerVisibility>>;
  setIs3D: Dispatch<SetStateAction<boolean>>;
  is3D: boolean;
  dark: boolean;
  handleCameraPreset: (id: CameraPresetId) => void;
  setLayerDrawerOpen: Dispatch<SetStateAction<boolean>>;
  layerDrawerOpen: boolean;
  snapshot: TwinSnapshot;
  aircraft: AircraftTrack[];
}) {
  const activeLayerCount = Object.values(layers).filter(Boolean).length;
  const toggleLayer = (key: keyof MapLayerVisibility) =>
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  return (
    <>
    {/* Top-Left: Subtle Camera Presets + 3D & Street View Pills */}
    <div className="pointer-events-none absolute top-3 left-3 z-10 flex items-center gap-1.5">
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
        <span className="sr-only">Street View</span>
      </button>

    </div>

    {/* Top-Right: Crisp White Layer Pill (just above MapLibre NavigationControl) */}
    <div className="pointer-events-auto absolute top-3 right-3 z-20">
      <button
        type="button"
        onClick={() => setLayerDrawerOpen((v) => !v)}
        aria-label="Kartenebenen und Ansichten"
        aria-expanded={layerDrawerOpen}
        className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold shadow-[0_4px_16px_rgba(15,23,42,0.10)] backdrop-blur transition ${
          layerDrawerOpen
            ? 'border-[#0f6258] bg-[#0f6258] text-white'
            : dark
              ? 'border-slate-700 bg-slate-900/95 text-slate-100 hover:border-teal-500/60'
              : 'border-[#dfe5e7] bg-white/96 text-[#142024] hover:bg-white'
        }`}
      >
        <Layers className="h-4 w-4" />
        <span className="sr-only">Kartenebenen</span>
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
          className={`absolute top-full right-0 z-30 mt-2 max-h-[calc(100dvh-11rem)] w-64 overflow-y-auto rounded-2xl border p-3 shadow-2xl backdrop-blur-md ${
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
                  key: 'evChargers',
                  label: 'E-Ladesäulen',
                  badge: snapshot.evChargers ? `${snapshot.evChargers.totalLocations}` : '–',
                },
                {
                  key: 'sharing',
                  label: 'Sharing',
                  badge: `${snapshot.sharing?.stations.length ?? 0}`,
                },
                {
                  key: 'transit',
                  label: 'Bus & Bahn',
                  badge: `${snapshot.transit.hubs.length}`,
                },
                {
                  key: 'bikeCounters',
                  label: 'Fahrradzähler',
                  badge: `${snapshot.bikeCounters?.filter((counter) => counter.lat != null && counter.lon != null).length ?? 0}`,
                },
                {
                  key: 'events',
                  label: 'Veranstaltungen',
                  badge: `${snapshot.cityEvents?.length ?? 0}`,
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
          <details className="mt-2 border-t border-slate-400/30 pt-2 text-xs">
          <summary className="cursor-pointer font-semibold">Kameraansichten</summary>
          <div className="mt-2 flex flex-wrap gap-1">
            {(Object.keys(CAMERA_PRESETS) as CameraPresetId[]).map((id) => (
              <button type="button" key={id} onClick={() => handleCameraPreset(id)}
                className="rounded-lg border border-slate-400/30 px-2 py-1 hover:bg-teal-500/15">
                {CAMERA_PRESETS[id].label}
              </button>
            ))}
          </div>
        </details>
      </div>
      )}
    </div>
    </>
  );
}
