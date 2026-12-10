import type {
  MapTheme,
  OriginPoint,
  RouteDestination,
  TwinLens,
  TwinSnapshot,
} from '@/lib/types';
import { DestinationPicker } from '@/components/DestinationPicker';
import { OriginPicker } from '@/components/OriginPicker';
import { X } from 'lucide-react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';

import { domainNavItems as domainNavItemsConfig } from './dashboard-display';
import type { MobilitySubTab } from './dashboard-display';

export function DetailDrawer({
  mobileView,
  setMobileView,
  dark,
  currentDomainMeta,
  origin,
  theme,
  pickMode,
  setOrigin,
  setPickMode,
  destination,
  handleSelectDestination,
  lens,
  snapshot,
  totalRoadworkCount,
  setMobilitySubTab,
  mobilitySubTab,
  children,
}: {
  mobileView: "map" | "panel";
  setMobileView: Dispatch<SetStateAction<"map" | "panel">>;
  dark: boolean;
  currentDomainMeta: (typeof domainNavItemsConfig)[number];
  origin: OriginPoint | null;
  theme: MapTheme;
  pickMode: "origin" | "destination" | null;
  setOrigin: Dispatch<SetStateAction<OriginPoint | null>>;
  setPickMode: Dispatch<SetStateAction<"origin" | "destination" | null>>;
  destination: RouteDestination;
  handleSelectDestination: (next: RouteDestination) => void;
  lens: TwinLens;
  snapshot: TwinSnapshot;
  totalRoadworkCount: number;
  setMobilitySubTab: Dispatch<SetStateAction<MobilitySubTab>>;
  mobilitySubTab: MobilitySubTab;
  children: ReactNode;
}) {
  return (
    <>
      {/* Mobile Bottom-Sheet Backdrop */}
      {mobileView === 'panel' && (
        <button
          type="button"
          aria-label="Cockpit schließen und zurück zur 3D-Karte"
          onClick={() => setMobileView('map')}
          className="fixed inset-0 z-30 bg-slate-950/45 backdrop-blur-[2px] transition-opacity lg:hidden"
        />
      )}

      {/* Left Sidebar (Desktop) / Animated Bottom-Sheet (Mobile) */}
      <aside
        className={`${
          mobileView === 'panel'
            ? 'translate-y-0 pointer-events-auto'
            : 'translate-y-full pointer-events-none lg:pointer-events-auto'
        } fixed inset-x-0 bottom-0 z-40 flex h-[84dvh] max-h-[84dvh] w-full shrink-0 flex-col rounded-t-3xl border-t shadow-[0_-16px_48px_rgba(15,23,42,0.28)] transition-transform duration-300 ease-out lg:static lg:z-auto lg:h-full lg:max-h-none lg:w-[375px] lg:translate-y-0 lg:rounded-none lg:border-t-0 lg:border-r lg:shadow-none xl:w-[395px] ${
          dark
            ? 'border-slate-800/90 bg-slate-950'
            : 'border-[#e5eaeb] bg-[#f5f7f7]'
        }`}
      >
        {/* Mobile Bottom-Sheet Handle + Header */}
        <div
          className={`shrink-0 rounded-t-3xl border-b px-3.5 pt-2 pb-2.5 lg:hidden ${
            dark
              ? 'border-slate-800 bg-slate-950'
              : 'border-[#e5eaeb] bg-white'
          }`}
        >
          <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-400/40" />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#1fa95c]" />
              <span className="text-xs font-bold tracking-tight">
                Live-Cockpit · {currentDomainMeta.label}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileView('map')}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition ${
                dark
                  ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                  : 'border-[#dfe5e7] bg-[#f5f7f7] text-[#324148] hover:bg-[#eaf0f1]'
              }`}
            >
              <X className="h-3.5 w-3.5" />
              3D-Karte
            </button>
          </div>
          {/* Mobile Start/Ziel Strip inside Bottom-Sheet */}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <OriginPicker
              origin={origin}
              theme={theme}
              isPickingOnMap={pickMode === 'origin'}
              onSelectOrigin={setOrigin}
              onToggleMapPick={() => {
                setPickMode((m) => (m === 'origin' ? null : 'origin'));
                setMobileView('map');
              }}
            />
            <DestinationPicker
              destination={destination}
              theme={theme}
              isPickingOnMap={pickMode === 'destination'}
              onSelectDestination={handleSelectDestination}
              onToggleMapPick={() => {
                setPickMode((m) => (m === 'destination' ? null : 'destination'));
                setMobileView('map');
              }}
            />
          </div>
        </div>

        {/* Mobile-Only Mobility Sub-Tabs */}
        {lens === 'mobility' && (
          <div
            className={`grid shrink-0 grid-cols-4 gap-1 border-b px-3 py-2 text-[11px] font-semibold lg:hidden ${
              dark
                ? 'border-slate-800 bg-slate-900/60'
                : 'border-[#e5eaeb] bg-white'
            }`}
          >
            {(
              [
                { id: 'pulse', label: 'Pulse' },
                { id: 'parking', label: `Parken (${snapshot.parking.length})` },
                { id: 'swu', label: 'SWU & Stau' },
                { id: 'roads', label: `Baust. (${totalRoadworkCount})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setMobilitySubTab(t.id)}
                className={`rounded-lg py-1.5 transition ${
                  mobilitySubTab === t.id
                    ? 'bg-[#0f6258] text-white'
                    : dark
                      ? 'text-slate-400'
                      : 'text-[#55646b]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}

        {/* Scrollable Body */}
        <div className="twin-scroll min-h-0 flex-1 overflow-y-auto p-3.5">
          {children}
        </div>

        {/* Legal Open-Data Attribution Footer */}
        <footer
          className={`shrink-0 border-t px-3.5 py-2 text-[10px] leading-snug ${
            dark
              ? 'border-slate-800 bg-slate-950 text-slate-500'
              : 'border-[#e5eaeb] bg-white text-[#75848c]'
          }`}
        >
          Open Data (0 €): Parken in Ulm (dl-de/by-2-0) · MobiData BW / BEMaS
          · SWU (CC-0) · Datenhub Ulm (CC-0) · LHP · DWD · Sensor.Community ·
          Autobahn GmbH · ORS/OSRM · AWS Terrain · Esri · Mapillary · © OSM
        </footer>
      </aside>
    </>
  );
}
