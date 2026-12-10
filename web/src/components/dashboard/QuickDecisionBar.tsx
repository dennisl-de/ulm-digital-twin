import type { TwinLens, TwinSnapshot } from '@/lib/types';
import { ChevronUp } from 'lucide-react';

export function QuickDecisionBar({
  mobileView,
  pickMode,
  openMobilePanel,
  dark,
  lens,
  snapshot,
  totalRoadworkCount,
  liveFeedCount,
  eligibleFeeds,
}: {
  mobileView: "map" | "panel";
  pickMode: "origin" | "destination" | null;
  openMobilePanel: (source: string) => void;
  dark: boolean;
  lens: TwinLens;
  snapshot: TwinSnapshot;
  totalRoadworkCount: number;
  liveFeedCount: number;
  eligibleFeeds: number;
}) {
  return (
    <>
    {mobileView === 'map' && !pickMode && (
      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex justify-center lg:hidden">
        <button
          type="button"
          onClick={() => openMobilePanel('dock')}
          className={`pointer-events-auto flex w-full max-w-md items-center justify-between gap-2.5 rounded-2xl border px-3 py-2.5 text-left shadow-[0_12px_36px_rgba(15,23,42,0.22)] backdrop-blur-md transition active:scale-[0.985] ${
            dark
              ? 'border-slate-700/90 bg-slate-950/90 text-slate-100'
              : 'border-[#dce4e6] bg-white/95 text-[#142024]'
          }`}
        >
          {/* Compact Live Glance */}
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#1fa95c]" />
            </span>

            {lens === 'mobility' && (
              <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
                <span className="inline-flex items-center gap-1 font-bold tabular-nums">
                  <span
                    className={
                      snapshot.stressIndex.score >= 70
                        ? 'text-rose-500'
                        : snapshot.stressIndex.score >= 45
                          ? 'text-amber-500'
                          : 'text-[#148a5b]'
                    }
                  >
                    Stress {snapshot.stressIndex.score}
                  </span>
                </span>
                <span
                  className={dark ? 'text-slate-600' : 'text-slate-300'}
                >
                  ·
                </span>
                <span className="truncate font-semibold tabular-nums">
                  {snapshot.parkingTotals.totalVacant.toLocaleString(
                    'de-DE'
                  )}{' '}
                  Plätze frei
                </span>
                {totalRoadworkCount > 0 && (
                  <>
                    <span
                      className={`hidden sm:inline ${dark ? 'text-slate-600' : 'text-slate-300'}`}
                    >
                      ·
                    </span>
                    <span
                      className={`hidden text-[11px] font-medium sm:inline ${dark ? 'text-slate-400' : 'text-[#64737b]'}`}
                    >
                      {totalRoadworkCount} Baustellen
                    </span>
                  </>
                )}
              </div>
            )}

            {lens === 'water' && (
              <div className="flex min-w-0 items-center gap-2 text-xs">
                <span className="font-bold">
                  {snapshot.floodGauges.length} Pegel
                </span>
                <span
                  className={dark ? 'text-slate-600' : 'text-slate-300'}
                >
                  ·
                </span>
                <span className="truncate font-medium">
                  {snapshot.datenhub.waterTempC !== null
                    ? `Donau ${snapshot.datenhub.waterTempC.toFixed(1)} °C`
                    : (snapshot.floodGauges[0]?.stateClassName ??
                      'Donau Live')}
                </span>
              </div>
            )}

            {lens === 'climate' && (
              <div className="flex min-w-0 items-center gap-2 text-xs">
                <span className="font-bold tabular-nums">
                  {snapshot.weather
                    ? `${Math.round(snapshot.weather.temperatureC)} °C`
                    : 'Klima'}
                </span>
                <span
                  className={dark ? 'text-slate-600' : 'text-slate-300'}
                >
                  ·
                </span>
                <span className="truncate font-medium">
                  Luft: {snapshot.airQuality.aqiLabelDe}
                </span>
              </div>
            )}

            {lens === 'mining' && (
              <div className="flex min-w-0 items-center gap-2 text-xs">
                <span className="font-bold tabular-nums">
                  UlmMining
                </span>
                <span
                  className={dark ? 'text-slate-600' : 'text-slate-300'}
                >
                  ·
                </span>
                <span className="truncate font-medium tabular-nums">
                  {snapshot.archive
                    ? `${snapshot.archive.archiveStats.totalSnapshots.toLocaleString('de-DE')} Snapshots`
                    : `${liveFeedCount}/${eligibleFeeds} Feeds live`}
                </span>
              </div>
            )}
          </div>

          {/* Inviting CTA Pill */}
          <span className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#0f6258] px-3 py-1.5 text-xs font-bold text-white shadow-sm ring-2 ring-teal-500/20">
            <span>Daten</span>
            <ChevronUp className="h-3.5 w-3.5 animate-bounce" />
          </span>
        </button>
      </div>
    )}
    </>
  );
}
