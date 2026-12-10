import Link from 'next/link';
import type {
  MapTheme,
  OriginPoint,
  RouteDestination,
  TwinLens,
  TwinSnapshot,
} from '@/lib/types';
import { DestinationPicker } from '@/components/DestinationPicker';
import { OriginPicker } from '@/components/OriginPicker';
import {
  ArrowLeftRight,
  Bus,
  Construction,
  Gauge,
  Globe,
  Map as MapIcon,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';

import { domainNavItems as domainNavItemsConfig } from './dashboard-display';
import type { MobilitySubTab } from './dashboard-display';

import { AlertBanner } from './AlertBanner';
/** Minimal architectural Ulmer Münster & skyline mark */
function UlmSkylineMark({ dark }: { dark: boolean }) {
  return (
    <svg
      viewBox="0 0 44 36"
      className={`h-8 w-10 shrink-0 ${dark ? 'text-slate-100' : 'text-[#1c2c32]'}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* Left town roofs */}
      <path d="M2 32V23L6 19L10 23V32" />
      <path d="M10 32V21L13.5 17.5L17 21V32" />
      {/* Ulmer Münster spire & nave */}
      <path d="M22 3V32" />
      <path d="M18.5 32V15L22 4.5L25.5 15V32" />
      <path d="M19.8 18.5H24.2" />
      <path d="M19.3 24H24.7" />
      {/* Right historic roofs / Neu-Ulm side */}
      <path d="M27 32V20L31 16.5L35 20V32" />
      <path d="M35 32V24L38.5 21L42 24V32" />
      {/* Danube baseline */}
      <path d="M2 32H42" strokeWidth="1.5" />
    </svg>
  );
}

export function TopNavBar({
  dark,
  updatedTimeStr,
  liveFeedCount,
  eligibleFeeds,
  domainNavItems,
  lens,
  setLens,
  destination,
  theme,
  pickMode,
  handleSelectDestination,
  setPickMode,
  setMobileView,
  mobileView,
  openMobilePanel,
  currentDomainMeta,
  setMobilitySubTab,
  mobilitySubTab,
  snapshot,
  totalRoadworkCount,
  origin,
  setOrigin,
  handleSwapEndpoints,
  setTheme,
  refreshTwin,
  isRefreshing,
  secondsToNextRefresh,
  refreshError,
}: {
  dark: boolean;
  updatedTimeStr: string;
  liveFeedCount: number;
  eligibleFeeds: number;
  domainNavItems: typeof domainNavItemsConfig;
  lens: TwinLens;
  setLens: Dispatch<SetStateAction<TwinLens>>;
  destination: RouteDestination;
  theme: MapTheme;
  pickMode: "origin" | "destination" | null;
  handleSelectDestination: (next: RouteDestination) => void;
  setPickMode: Dispatch<SetStateAction<"origin" | "destination" | null>>;
  setMobileView: Dispatch<SetStateAction<"map" | "panel">>;
  mobileView: "map" | "panel";
  openMobilePanel: (source: string) => void;
  currentDomainMeta: (typeof domainNavItemsConfig)[number];
  setMobilitySubTab: Dispatch<SetStateAction<MobilitySubTab>>;
  mobilitySubTab: MobilitySubTab;
  snapshot: TwinSnapshot;
  totalRoadworkCount: number;
  origin: OriginPoint | null;
  setOrigin: Dispatch<SetStateAction<OriginPoint | null>>;
  handleSwapEndpoints: () => void;
  setTheme: Dispatch<SetStateAction<MapTheme>>;
  refreshTwin: (force?: boolean) => Promise<void>;
  isRefreshing: boolean;
  secondsToNextRefresh: number;
  refreshError: string | null;
}) {
  return (
    <header
      className={`z-30 shrink-0 border-b ${
        dark
          ? 'border-slate-800 bg-slate-950'
          : 'border-[#e6ecee] bg-white'
      }`}
    >
      <div className="flex items-center justify-between gap-3 px-3 py-2.5 lg:px-5">
        {/* Left: Skyline Mark + Brand + Live Pill */}
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex items-center gap-2.5">
            <UlmSkylineMark dark={dark} />
            <div className="min-w-0">
              <h1 className="truncate text-[16px] leading-tight font-bold tracking-tight sm:text-[17px]">
                <Link href="/" aria-label="Ulm & Neu-Ulm Twin · 3D-Stadt">
                  Ulm &amp; Neu-Ulm Twin
                </Link>
              </h1>
              <Link
                href="/zahlen"
                prefetch={false}
                className={`block truncate text-[11px] hover:underline ${
                  dark ? 'text-slate-400' : 'text-[#64737b]'
                }`}
              >
                Ulm in Zahlen
              </Link>
            </div>
          </div>

          <div
            className={`hidden h-6 w-px sm:block ${
              dark ? 'bg-slate-800' : 'bg-[#e6ecee]'
            }`}
          />

          <span
            title={`Letztes Live-Update: ${updatedTimeStr} Uhr`}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums ${
              dark
                ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/35'
                : 'bg-[#e6f7ed] text-[#157347]'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-[#1fa95c]" />
            {liveFeedCount}/{eligibleFeeds} LIVE
          </span>
        </div>

        {/* Center: 4 Main Domain Tabs (Desktop — right in the header like the screenshot!) */}
        <nav
          aria-label="Themenbereiche"
          className="hidden items-center gap-1 lg:flex"
        >
          {domainNavItems.map(({ id, label, icon: Icon }) => {
            const active = lens === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setLens(id)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[14px] font-medium transition ${
                  active
                    ? dark
                      ? 'bg-teal-500/20 font-semibold text-teal-200'
                      : 'bg-[#e6f3f0] font-semibold text-[#0f6258]'
                    : dark
                      ? 'text-slate-300 hover:bg-slate-900 hover:text-white'
                      : 'text-[#3b4b52] hover:bg-[#f2f6f6] hover:text-[#142024]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.85} />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right: Clean Search/Destination Field + Mobile Panel/Map Toggle */}
        <div className="flex items-center gap-2">
          <div className="hidden lg:block">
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

          {/* Mobile 3D / Daten Switcher (3D-first) */}
          <div
            className={`flex rounded-xl border p-0.5 lg:hidden ${
              dark
                ? 'border-slate-800 bg-slate-900'
                : 'border-[#dfe5e7] bg-[#f2f5f6]'
            }`}
          >
            <button
              type="button"
              onClick={() => setMobileView('map')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                mobileView === 'map'
                  ? 'bg-[#0f6258] text-white'
                  : dark
                    ? 'text-slate-400'
                    : 'text-[#55646b]'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              3D
            </button>
            <button
              type="button"
              onClick={() => openMobilePanel('header')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                mobileView === 'panel'
                  ? 'bg-[#0f6258] text-white'
                  : dark
                    ? 'text-slate-400'
                    : 'text-[#55646b]'
              }`}
            >
              <Gauge className="h-3.5 w-3.5" />
              Daten
            </button>
          </div>
        </div>
      </div>

      {/* Row 2: Secondary Contextual Sub-Bar (Desktop) */}
      <div
        className={`hidden items-center justify-between gap-3 border-t px-5 py-2 lg:flex ${
          dark
            ? 'border-slate-800/80 bg-slate-950/80'
            : 'border-[#edf1f2] bg-[#fafcfc]'
        }`}
      >
        {/* Left: Domain Title + Mobility Sub-Tabs */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-sm font-bold">
            {lens === 'mobility' ? (
              <Gauge className="h-4 w-4 text-[#0f6258]" />
            ) : (
              <currentDomainMeta.icon className="h-4 w-4 text-[#0f6258]" />
            )}
            <span>{currentDomainMeta.label}</span>
          </div>

          <div
            className={`h-5 w-px ${dark ? 'bg-slate-800' : 'bg-[#dfe5e7]'}`}
          />

          {lens === 'mobility' ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMobilitySubTab('pulse')}
                className={`rounded-xl px-4 py-1.5 text-[13px] font-semibold transition ${
                  mobilitySubTab === 'pulse'
                    ? 'bg-[#0f6258] text-white shadow-2xs'
                    : dark
                      ? 'text-slate-300 hover:bg-slate-800'
                      : 'text-[#3b4b52] hover:bg-[#edf2f3]'
                }`}
              >
                Pulse
              </button>

              <button
                type="button"
                onClick={() => setMobilitySubTab('parking')}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-[13px] font-medium transition ${
                  mobilitySubTab === 'parking'
                    ? 'bg-[#0f6258] font-semibold text-white shadow-2xs'
                    : dark
                      ? 'text-slate-300 hover:bg-slate-800'
                      : 'text-[#3b4b52] hover:bg-[#edf2f3]'
                }`}
              >
                <span>Parken</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                    mobilitySubTab === 'parking'
                      ? 'bg-white/20 text-white'
                      : dark
                        ? 'bg-slate-800 text-teal-300'
                        : 'bg-[#e6f3f0] text-[#0f6258]'
                  }`}
                >
                  {snapshot.parking.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setMobilitySubTab('swu')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[13px] font-medium transition ${
                  mobilitySubTab === 'swu'
                    ? 'bg-[#0f6258] font-semibold text-white shadow-2xs'
                    : dark
                      ? 'text-slate-300 hover:bg-slate-800'
                      : 'text-[#3b4b52] hover:bg-[#edf2f3]'
                }`}
              >
                <Bus className="h-3.5 w-3.5" />
                <span>SWU &amp; Stau</span>
              </button>

              <button
                type="button"
                onClick={() => setMobilitySubTab('roads')}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-[13px] font-medium transition ${
                  mobilitySubTab === 'roads'
                    ? 'bg-[#0f6258] font-semibold text-white shadow-2xs'
                    : dark
                      ? 'text-slate-300 hover:bg-slate-800'
                      : 'text-[#3b4b52] hover:bg-[#edf2f3]'
                }`}
              >
                <Construction className="h-3.5 w-3.5" />
                <span>Baustellen</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                    mobilitySubTab === 'roads'
                      ? 'bg-white/20 text-white'
                      : dark
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-[#fdedd5] text-[#9a5412]'
                  }`}
                >
                  {totalRoadworkCount}
                </span>
              </button>
            </div>
          ) : (
            <p
              className={`text-xs ${
                dark ? 'text-slate-400' : 'text-[#55646b]'
              }`}
            >
              {lens === 'water' &&
                `Hochwasserportal Bayern/BW & Datenhub Ulm · ${snapshot.floodGauges.length} Pegel`}
              {lens === 'climate' &&
                `DWD Ulm-Mähringen, Weinhof-Sensorik & ${snapshot.airQuality.sensors.length} Feinstaub-Knoten`}
              {lens === 'mining' &&
                `UlmMining Langzeitarchiv (Zstd Parquet) · ${snapshot.archive?.archiveStats.totalSnapshots ?? 0} Snapshots`}
            </p>
          )}
        </div>

        {/* Right: Start Route Picker + Basemap Switcher + Refresh */}
        <div className="flex items-center gap-2">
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

          {origin && (
            <button
              type="button"
              onClick={handleSwapEndpoints}
              title="Start und Ziel tauschen"
              className={`rounded-xl border p-1.5 transition ${
                dark
                  ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-teal-500/60 hover:text-teal-300'
                  : 'border-[#dfe5e7] bg-white text-[#4c5b63] hover:bg-[#f2f5f6]'
              }`}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </button>
          )}

          <div
            className={`h-5 w-px ${dark ? 'bg-slate-800' : 'bg-[#dfe5e7]'}`}
          />

          {/* Compact 3-Mode Basemap Switch */}
          <div
            className={`flex items-center rounded-xl border p-0.5 ${
              dark
                ? 'border-slate-800 bg-slate-900'
                : 'border-[#dfe5e7] bg-[#f2f5f6]'
            }`}
            role="group"
            aria-label="Kartenstil wechseln"
          >
            {(
              [
                { id: 'daylight', label: 'Hell', icon: Sun, title: 'Daylight 3D' },
                {
                  id: 'satellite',
                  label: 'Satellit',
                  icon: Globe,
                  title: 'Satellit 3D (Luftbild + 3D-Gebäude)',
                },
                { id: 'dark', label: 'Nacht', icon: Moon, title: 'Dark 3D' },
              ] as const
            ).map(({ id, label, icon: Icon, title }) => {
              const active = theme === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTheme(id)}
                  title={title}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                    active
                      ? 'bg-[#0f6258] text-white shadow-2xs'
                      : dark
                        ? 'text-slate-400 hover:text-slate-100'
                        : 'text-[#55646b] hover:text-[#142024]'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span className="hidden xl:inline">{label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void refreshTwin(true)}
            disabled={isRefreshing}
            title={`Daten jetzt aktualisieren (Stand ${updatedTimeStr} Uhr)`}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-60 ${
              dark
                ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-600'
                : 'border-[#dfe5e7] bg-white text-[#4c5b63] hover:bg-[#f4f7f7]'
            }`}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#0f6258] ${
                isRefreshing ? 'animate-spin' : ''
              }`}
            />
            <span className="text-[11px] text-[#75848c] tabular-nums">
              {secondsToNextRefresh}s
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Slim Domain Nav Strip (maximizes 3D Map viewport) */}
      <div
        className={`border-t px-3 py-1.5 lg:hidden ${
          dark ? 'border-slate-800 bg-slate-950' : 'border-[#edf1f2] bg-[#fafcfc]'
        }`}
      >
        <div className="grid grid-cols-4 gap-1">
          {domainNavItems.map(({ id, label, icon: Icon }) => {
            const active = lens === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setLens(id)}
                className={`flex items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-xs font-semibold transition ${
                  active
                    ? dark
                      ? 'bg-teal-500/20 text-teal-200'
                      : 'bg-[#e6f3f0] text-[#0f6258]'
                    : dark
                      ? 'text-slate-400'
                      : 'text-[#55646b]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <AlertBanner refreshError={refreshError} alerts={snapshot.ninaAlerts} />
    </header>
  );
}
