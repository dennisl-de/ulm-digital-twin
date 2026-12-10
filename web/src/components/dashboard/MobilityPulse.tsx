import { buildGoogleMapsDirectionsUrl } from '@/lib/data/ulm-catalog';
import type {
  MapTheme,
  NearestStopResult,
  OriginPoint,
  RouteDestination,
  RouteProfile,
  StreetRouteResult,
  TwinLens,
  TwinSnapshot,
} from '@/lib/types';
import { StressGauge } from '@/components/StressGauge';
import {
  AlertTriangle,
  Bike,
  Bus,
  Car,
  ChevronRight,
  Compass,
  ExternalLink,
  Footprints,
  Loader2,
  ParkingSquare,
  Radio,
  Route,
  TrainFront,
} from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';

import type {
  MobilityRecommendation,
  RankedParking,
  RoadworkFeature,
  TransitHub,
} from '@/lib/types';
import type { MobilitySubTab } from './dashboard-display';

export function MobilityPulse({
  origin,
  dark,
  activeRoute,
  destination,
  routeProfile,
  setRouteProfile,
  topGarage,
  setRouteViaGarage,
  routeViaGarage,
  routeLoading,
  routeError,
  routeRoadworks,
  triggerFlyTo,
  snapshot,
  theme,
  recommendation,
  setSelectedGarageId,
  setMobileView,
  setMobilitySubTab,
  nearestLoading,
  nearestStop,
  busDelayDisplay,
  cardBase,
  busyBusHubs,
  setSelectedHubNumber,
  setLens,
}: {
  origin: OriginPoint | null;
  dark: boolean;
  activeRoute: StreetRouteResult | null;
  destination: RouteDestination;
  routeProfile: RouteProfile;
  setRouteProfile: Dispatch<SetStateAction<RouteProfile>>;
  topGarage: RankedParking | null;
  setRouteViaGarage: Dispatch<SetStateAction<boolean>>;
  routeViaGarage: boolean;
  routeLoading: boolean;
  routeError: string | null;
  routeRoadworks: RoadworkFeature[];
  triggerFlyTo: (lat: number, lon: number, zoom?: number, roadworkId?: string) => void;
  snapshot: TwinSnapshot;
  theme: MapTheme;
  recommendation: MobilityRecommendation;
  setSelectedGarageId: Dispatch<SetStateAction<string | null>>;
  setMobileView: Dispatch<SetStateAction<"map" | "panel">>;
  setMobilitySubTab: Dispatch<SetStateAction<MobilitySubTab>>;
  nearestLoading: boolean;
  nearestStop: NearestStopResult | null;
  busDelayDisplay: number;
  cardBase: string;
  busyBusHubs: TransitHub[];
  setSelectedHubNumber: Dispatch<SetStateAction<number>>;
  setLens: Dispatch<SetStateAction<TwinLens>>;
}) {
  return (
    <div className="space-y-3.5 pb-4">
      {/* Active Street Route Card (when Start is chosen) */}
      {origin && (
        <section
          className={`rounded-2xl border p-4 ${
            dark
              ? 'border-teal-500/35 bg-slate-900 text-slate-100'
              : 'border-[#cde6e1] bg-white shadow-[0_2px_12px_rgba(15,23,42,0.04)]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0f6258]">
              <Route className="h-3.5 w-3.5" />
              Echte Straßenroute (A → B)
            </span>
            {activeRoute && (
              <span
                className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                  dark
                    ? 'bg-slate-800 text-slate-300'
                    : 'bg-[#f2f5f6] text-[#55646b]'
                }`}
              >
                {activeRoute.provider === 'openrouteservice'
                  ? 'OpenRouteService'
                  : 'OSRM'}
              </span>
            )}
          </div>

          <p className="mt-1 truncate text-xs font-semibold">
            {origin.label} → {destination.shortName}
          </p>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'driving', label: 'Auto', icon: Car },
                { id: 'cycling', label: 'Fahrrad', icon: Bike },
                { id: 'walking', label: 'Zu Fuß', icon: Footprints },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = routeProfile === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRouteProfile(id)}
                  className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-semibold transition ${
                    active
                      ? 'border-[#0f6258] bg-[#0f6258] text-white'
                      : dark
                        ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                        : 'border-[#dfe5e7] bg-[#f8fafa] text-[#3b4b52] hover:bg-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              );
            })}
            {routeProfile === 'driving' && topGarage && (
              <button
                type="button"
                onClick={() => setRouteViaGarage((v) => !v)}
                className={`rounded-xl border px-2.5 py-1 text-xs font-semibold transition ${
                  routeViaGarage
                    ? 'border-[#b6dbd5] bg-[#ebf5f3] text-[#0f6258]'
                    : dark
                      ? 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                      : 'border-[#dfe5e7] bg-white text-[#55646b]'
                }`}
              >
                {routeViaGarage ? '✓ über Parkhaus' : '+ über Parkhaus'}
              </button>
            )}
          </div>

          <div className="mt-3 flex items-baseline justify-between gap-2 tabular-nums">
            {routeLoading ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-[#0f6258]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Berechne Straßenweg...
              </span>
            ) : activeRoute ? (
              <div className="flex items-baseline gap-2.5">
                <span className="text-xl font-extrabold text-[#0f6258]">
                  {Math.max(1, Math.round(activeRoute.durationSeconds / 60))}{' '}
                  Min
                </span>
                <span className="text-sm font-semibold text-[#55646b]">
                  {(activeRoute.distanceMeters / 1000)
                    .toFixed(1)
                    .replace('.', ',')}{' '}
                  km
                </span>
              </div>
            ) : (
              <span className="text-xs text-rose-600">
                {routeError ?? 'Keine Route berechnet'}
              </span>
            )}

            <a
              href={buildGoogleMapsDirectionsUrl(
                destination.lat,
                destination.lon,
                origin,
                routeProfile === 'cycling'
                  ? 'bicycling'
                  : routeProfile === 'walking'
                    ? 'walking'
                    : 'driving'
              )}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0f6258] hover:underline"
            >
              Google Maps <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          {routeRoadworks.length > 0 && (
            <div
              className={`mt-3 space-y-1.5 rounded-xl border p-2.5 ${
                dark
                  ? 'border-amber-500/40 bg-amber-500/10'
                  : 'border-[#f6d9ab] bg-[#fff9ef]'
              }`}
            >
              <p
                className={`flex items-center gap-1.5 text-xs font-semibold ${
                  dark ? 'text-amber-300' : 'text-[#9a5412]'
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {routeRoadworks.length}{' '}
                {routeRoadworks.length === 1
                  ? 'Baustelle liegt'
                  : 'Baustellen liegen'}{' '}
                entlang deiner Route:
              </p>
              {routeRoadworks.slice(0, 3).map((rw) => (
                <button
                  key={rw.id}
                  type="button"
                  onClick={() =>
                    triggerFlyTo(rw.lat, rw.lon, 15.2, rw.id)
                  }
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-[11px] ${
                    dark
                      ? 'bg-slate-950/50 hover:bg-slate-900'
                      : 'bg-white hover:bg-[#fef6e7]'
                  }`}
                >
                  <span className="truncate font-semibold">
                    <span className="font-mono text-[#9a5412]">
                      {rw.road}
                    </span>{' '}
                    · {rw.title}
                  </span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      rw.severity === 'closure'
                        ? 'bg-[#fee2e2] text-[#991b1b]'
                        : 'bg-[#fdedd5] text-[#9a5412]'
                    }`}
                  >
                    {rw.severity === 'closure' ? 'Sperrung' : 'Baust.'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Unified Hero Stress Card (matching the screenshot's friendly white sidebar card) */}
      <StressGauge
        stressIndex={snapshot.stressIndex}
        theme={theme}
        recommendationSlot={
          <div
            className={`rounded-xl border p-3 transition ${
              dark
                ? 'border-teal-500/30 bg-teal-950/35'
                : 'border-[#d6ebe7] bg-[#ebf6f4]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                  dark ? 'text-teal-300' : 'text-[#0f6258]'
                }`}
              >
                <Compass className="h-3.5 w-3.5" />
                Empfehlung
              </span>
              <span
                className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                  dark
                    ? 'bg-teal-500/20 text-teal-200'
                    : 'bg-white/80 text-[#0f6258]'
                }`}
              >
                {recommendation.mode === 'auto'
                  ? 'Auto OK'
                  : recommendation.mode === 'oepnv'
                    ? 'ÖPNV Tipp'
                    : 'Abwägen'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                if (topGarage) {
                  setSelectedGarageId(topGarage.facility.id);
                  setMobileView('map');
                } else {
                  setMobilitySubTab('parking');
                }
              }}
              className="mt-1 flex w-full items-center justify-between gap-2 text-left group"
            >
              <h3 className="text-[14px] leading-snug font-bold group-hover:text-[#0f6258]">
                {recommendation.headline}
              </h3>
              <ChevronRight
                className={`h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                  dark ? 'text-teal-300' : 'text-[#0f6258]'
                }`}
              />
            </button>

            <p
              className={`mt-0.5 text-[11.5px] leading-snug ${
                dark ? 'text-slate-300' : 'text-[#485a60]'
              }`}
            >
              {recommendation.subline}
            </p>

            {origin && (
              <div className="mt-3 grid grid-cols-2 gap-2 tabular-nums">
                <div
                  className={`rounded-xl border p-2.5 ${
                    dark
                      ? 'border-slate-800 bg-slate-950/70'
                      : 'border-white bg-white'
                  }`}
                >
                  <p className="flex items-center gap-1 text-[11px] font-medium text-[#64737b]">
                    <Car className="h-3.5 w-3.5 text-[#0f6258]" /> Auto + Parken
                  </p>
                  <p className="mt-0.5 text-base font-bold">
                    {recommendation.estimatedCarMinutes !== null
                      ? `~${recommendation.estimatedCarMinutes} Min`
                      : '–'}
                  </p>
                  <p className="truncate text-[10px] text-[#75848c]">
                    {topGarage
                      ? `${topGarage.driveMinutes}m + ${topGarage.walkMinutes}m Fuß`
                      : 'Kein Haus frei'}
                  </p>
                </div>
                <div
                  className={`rounded-xl border p-2.5 ${
                    dark
                      ? 'border-slate-800 bg-slate-950/70'
                      : 'border-white bg-white'
                  }`}
                >
                  <p className="flex items-center gap-1 text-[11px] font-medium text-[#64737b]">
                    <TrainFront className="h-3.5 w-3.5 text-[#0f6258]" /> SWU
                    ÖPNV
                  </p>
                  <p className="mt-0.5 text-base font-bold">
                    {nearestLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin text-[#0f6258]" />
                    ) : recommendation.estimatedTransitMinutes !== null ? (
                      `~${recommendation.estimatedTransitMinutes} Min`
                    ) : (
                      '–'
                    )}
                  </p>
                  <p className="truncate text-[10px] text-[#75848c]">
                    {nearestStop
                      ? `ab ${nearestStop.name}`
                      : 'SWU-Nahbereich'}
                  </p>
                </div>
              </div>
            )}
          </div>
        }
        footerSlot={
          <div className="grid grid-cols-2 items-center divide-x divide-[#edf1f2] tabular-nums">
            <button
              type="button"
              onClick={() => setMobilitySubTab('parking')}
              className="flex items-center gap-2.5 pr-3 text-left transition hover:opacity-80"
            >
              <ParkingSquare
                className={`h-6 w-6 shrink-0 ${
                  dark ? 'text-slate-300' : 'text-[#2c3a40]'
                }`}
                strokeWidth={1.65}
              />
              <div className="min-w-0">
                <p className="text-[16px] leading-tight font-extrabold">
                  {snapshot.parkingTotals.totalVacant.toLocaleString('de-DE')}
                </p>
                <p
                  className={`truncate text-[11px] ${
                    dark ? 'text-slate-400' : 'text-[#64737b]'
                  }`}
                >
                  freie Plätze
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMobilitySubTab('swu')}
              className="flex items-center gap-2.5 pl-3.5 text-left transition hover:opacity-80"
            >
              <Bus
                className={`h-6 w-6 shrink-0 ${
                  dark ? 'text-slate-300' : 'text-[#2c3a40]'
                }`}
                strokeWidth={1.65}
              />
              <div className="min-w-0">
                <p className="text-[16px] leading-tight font-extrabold">
                  +{busDelayDisplay} s
                </p>
                <p
                  className={`truncate text-[11px] ${
                    dark ? 'text-slate-400' : 'text-[#64737b]'
                  }`}
                >
                  Bus-Verzögerung
                </p>
              </div>
            </button>
          </div>
        }
      />

      {/* SWU-Bus-Stau-Radar Compact Card */}
      <section className={`${cardBase} p-4`}>
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-sm font-bold">
            <Radio className="h-4 w-4 text-[#f09427]" />
            SWU Bus-Stau-Radar
          </span>
          <button
            type="button"
            onClick={() => setMobilitySubTab('swu')}
            className="text-xs font-semibold text-[#0f6258] hover:underline"
          >
            Alle Knoten →
          </button>
        </div>
        <div className="mt-3 space-y-1.5">
          {busyBusHubs.slice(0, 3).map((hub) => (
            <button
              key={hub.stopNumber}
              type="button"
              onClick={() => {
                setSelectedHubNumber(hub.stopNumber);
                triggerFlyTo(hub.lat, hub.lon, 15.2);
              }}
              className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs transition ${
                dark
                  ? 'border-slate-800 bg-slate-800/50 hover:border-teal-500/40'
                  : 'border-[#edf1f2] bg-[#f8fafa] hover:border-[#b6dbd5] hover:bg-white'
              }`}
            >
              <span className="truncate font-semibold">
                {hub.name}{' '}
                <span className="text-[11px] font-normal text-[#75848c]">
                  ({hub.city === 'neu-ulm' ? 'NU' : 'UL'})
                </span>
              </span>
              <span
                className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                  hub.busTrafficState === 'frei'
                    ? dark
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-[#e5f6ed] text-[#146c43]'
                    : hub.busTrafficState === 'zaeh'
                      ? dark
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-[#fef3c7] text-[#92580c]'
                      : dark
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-[#fee2e2] text-[#991b1b]'
                }`}
              >
                +{hub.busAvgDelaySec} s ·{' '}
                {hub.busTrafficState === 'frei'
                  ? 'Frei'
                  : hub.busTrafficState === 'zaeh'
                    ? 'Zäh'
                    : 'Stau'}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Cross-Lens Quick Glance */}
      <section className="grid grid-cols-3 gap-2 tabular-nums">
        <button
          type="button"
          onClick={() => setLens('water')}
          className={`${cardBase} p-3 text-left transition hover:border-[#b6dbd5]`}
        >
          <p className="text-[11px] font-medium text-[#64737b]">
            Donau Pegel
          </p>
          <p className="mt-1 text-base font-bold text-[#0f6258]">
            MS{' '}
            {snapshot.floodGauges.reduce(
              (m, g) => Math.max(m, g.lhpClass),
              0
            )}
          </p>
          <p className="truncate text-[10px] text-[#75848c]">
            Blau {snapshot.datenhub.waterTempC ?? '–'} °C
          </p>
        </button>

        <button
          type="button"
          onClick={() => setLens('climate')}
          className={`${cardBase} p-3 text-left transition hover:border-[#b6dbd5]`}
        >
          <p className="text-[11px] font-medium text-[#64737b]">
            Fahrbahn
          </p>
          <p className="mt-1 text-base font-bold text-[#1d6fd6]">
            {snapshot.datenhub.roadSurfaceTempC !== null
              ? `${snapshot.datenhub.roadSurfaceTempC.toFixed(1).replace('.', ',')} °C`
              : '–'}
          </p>
          <p className="truncate text-[10px] text-[#75848c]">
            AQI {snapshot.airQuality.aqiEu ?? '–'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setLens('mining')}
          className={`${cardBase} p-3 text-left transition hover:border-[#b6dbd5]`}
        >
          <p className="text-[11px] font-medium text-[#64737b]">
            UlmMining
          </p>
          <p className="mt-1 text-base font-bold text-[#146c43]">
            {snapshot.archive?.archiveStats.totalSnapshots ?? 0} Snaps
          </p>
          <p className="truncate text-[10px] text-[#75848c]">
            {snapshot.archive
              ? `${(snapshot.archive.archiveStats.totalParquetBytes / 1024).toFixed(1).replace('.', ',')} KB`
              : 'Parquet'}
          </p>
        </button>
      </section>
    </div>
  );
}
