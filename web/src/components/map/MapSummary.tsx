import type { TwinSnapshot } from '@/lib/types';
import { ChevronRight, Cloud, CloudRain, CloudSun, Leaf, Sun } from 'lucide-react';

import type { TwinMap3DProps } from './map-types';

export function MapSummary({
  snapshot,
  dark,
  hasBottomPopup,
  onOpenClimate,
  onOpenParking,
}: {
  snapshot: TwinSnapshot;
  dark: boolean;
  hasBottomPopup: boolean;
  onOpenClimate: TwinMap3DProps["onOpenClimate"];
  onOpenParking: TwinMap3DProps["onOpenParking"];
}) {
  const weatherIcon = (() => {
    const cond = snapshot.weather?.condition.toLowerCase() ?? '';
    if (cond.includes('rain') || cond.includes('drizzle')) {
      return <CloudRain className="h-7 w-7 text-[#5b6f78]" strokeWidth={1.6} />;
    }
    if (cond.includes('clear') || cond.includes('sun')) {
      return <Sun className="h-7 w-7 text-amber-500" strokeWidth={1.6} />;
    }
    if (cond.includes('partly')) {
      return <CloudSun className="h-7 w-7 text-[#5b6f78]" strokeWidth={1.6} />;
    }
    return <Cloud className="h-7 w-7 text-[#6b7d85]" strokeWidth={1.6} />;
  })();

  const aqiVal = snapshot.airQuality.aqiEu;
  const aqiBadgeCls =
    aqiVal === null || aqiVal <= 40
      ? dark
        ? 'bg-emerald-500/20 text-emerald-300'
        : 'bg-[#e5f6ed] text-[#157347]'
      : aqiVal <= 60
        ? dark
          ? 'bg-amber-500/20 text-amber-300'
          : 'bg-[#fef3c7] text-[#92580c]'
        : dark
          ? 'bg-rose-500/20 text-rose-300'
          : 'bg-[#fee2e2] text-[#991b1b]';
  return (
    <>
    {!hasBottomPopup && (
      <div className="pointer-events-none absolute right-4 bottom-7 left-4 z-10 hidden items-stretch justify-between gap-3 lg:flex">
        {/* Weather + AQI Card */}
        <div
          className={`pointer-events-auto flex items-center rounded-2xl border px-4 py-2.5 shadow-[0_8px_28px_rgba(15,23,42,0.11)] backdrop-blur-md ${
            dark
              ? 'border-slate-700/80 bg-slate-900/95 text-slate-100'
              : 'border-[#e5eaeb] bg-white/96 text-[#142024]'
          }`}
        >
          <button
            type="button"
            onClick={onOpenClimate}
            className="flex items-center gap-3 pr-5 text-left transition hover:opacity-80"
            title="Klima- & Wetterdetails öffnen"
          >
            {weatherIcon}
            <div>
              <p
                className={`text-[11px] font-semibold ${
                  dark ? 'text-slate-400' : 'text-[#64737b]'
                }`}
              >
                Wetter
              </p>
              <p className="mt-0.5 text-[14px] font-bold tabular-nums">
                {snapshot.weather
                  ? `${snapshot.weather.conditionLabelDe} · ${snapshot.weather.temperatureC
                      .toFixed(1)
                      .replace('.', ',')} °C`
                  : 'Keine Wetterdaten'}
              </p>
            </div>
          </button>

          <div
            className={`h-9 w-px shrink-0 ${
              dark ? 'bg-slate-800' : 'bg-[#e6ecee]'
            }`}
          />

          <button
            type="button"
            onClick={onOpenClimate}
            className="flex items-center gap-3 pl-5 text-left transition hover:opacity-80"
            title="Luftqualität & Feinstaub öffnen"
          >
            <Leaf className="h-6 w-6 text-[#169c6b]" strokeWidth={1.8} />
            <div>
              <p
                className={`text-[11px] font-semibold ${
                  dark ? 'text-slate-400' : 'text-[#64737b]'
                }`}
              >
                Luftqualität (AQI)
              </p>
              <div className="mt-0.5 flex items-center gap-1.5 text-[14px] font-bold tabular-nums">
                <span>{snapshot.airQuality.aqiEu ?? '–'}</span>
                <span className="text-[#94a3b8]">·</span>
                <span
                  className={`rounded-md px-2 py-0.5 text-xs font-semibold ${aqiBadgeCls}`}
                >
                  {snapshot.airQuality.aqiLabelDe}
                </span>
              </div>
            </div>
          </button>
        </div>

        {/* Parking Total Card */}
        <button
          type="button"
          onClick={onOpenParking}
          className={`pointer-events-auto flex items-center gap-3 rounded-2xl border px-4 py-2.5 text-left shadow-[0_8px_28px_rgba(15,23,42,0.11)] backdrop-blur-md transition ${
            dark
              ? 'border-slate-700/80 bg-slate-900/95 text-slate-100 hover:border-teal-500/50'
              : 'border-[#e5eaeb] bg-white/96 text-[#142024] hover:border-[#b6dbd5] hover:bg-white'
          }`}
          title="Alle Parkhäuser in Ulm & Neu-Ulm anzeigen"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1d6fd6] text-base font-extrabold text-white shadow-xs">
            P
          </span>
          <div className="min-w-0">
            <p
              className={`text-[12px] font-semibold ${
                dark ? 'text-slate-300' : 'text-[#4c5b63]'
              }`}
            >
              Parken{' '}
              <span className="font-normal text-[#75848c]">(gesamt)</span>
            </p>
            <p className="mt-0.5 text-[15px] font-extrabold tabular-nums">
              {snapshot.parkingTotals.totalVacant.toLocaleString('de-DE')}{' '}
              <span className="font-normal text-[#55646b]">freie Plätze</span>
            </p>
          </div>
          <ChevronRight
            className={`ml-1 h-4 w-4 shrink-0 ${
              dark ? 'text-slate-400' : 'text-[#75848c]'
            }`}
          />
        </button>
      </div>
    )}
    </>
  );
}
