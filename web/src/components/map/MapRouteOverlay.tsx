import maplibregl from 'maplibre-gl';
import type {
  AirSensorNode,
  AutobahnIncident,
  FloodGauge,
  OriginPoint,
  RankedParking,
  RoadworkFeature,
  RouteProfile,
  StreetRouteResult,
} from '@/lib/types';
import {
  AlertTriangle,
  Bike,
  Car,
  Crosshair,
  Footprints,
  Loader2,
  Route,
} from 'lucide-react';
import type { Dispatch, SetStateAction, RefObject } from 'react';

export function MapRouteOverlay({
  pickMode,
  onCancelPickMode,
  origin,
  selectedRanked,
  inspectedRoadwork,
  inspectedAutobahn,
  inspectedGauge,
  inspectedAir,
  dark,
  routeProfile,
  onChangeRouteProfile,
  routeLoading,
  activeRoute,
  topGarageId,
  onToggleRouteViaGarage,
  routeViaGarage,
  routeRoadworks,
  setInspectedRoadwork,
  mapRef,
}: {
  pickMode: "origin" | "destination" | null;
  onCancelPickMode: () => void;
  origin: OriginPoint | null;
  selectedRanked: RankedParking | null;
  inspectedRoadwork: RoadworkFeature | null;
  inspectedAutobahn: AutobahnIncident | null;
  inspectedGauge: FloodGauge | null;
  inspectedAir: AirSensorNode | null;
  dark: boolean;
  routeProfile: RouteProfile;
  onChangeRouteProfile: (profile: RouteProfile) => void;
  routeLoading: boolean;
  activeRoute: StreetRouteResult | null;
  topGarageId: string | null;
  onToggleRouteViaGarage: () => void;
  routeViaGarage: boolean;
  routeRoadworks: RoadworkFeature[];
  setInspectedRoadwork: Dispatch<SetStateAction<RoadworkFeature | null>>;
  mapRef: RefObject<maplibregl.Map | null>;
}) {
  return (
    <>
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
    </>
  );
}
