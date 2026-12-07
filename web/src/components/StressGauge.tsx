'use client';

import { useState, type ReactNode } from 'react';
import type { MapTheme, StressIndexResult, StressLevel } from '@/lib/types';
import {
  Bus,
  Cloud,
  Info,
  ParkingSquare,
} from 'lucide-react';

const LEVEL_STYLES: Record<
  StressLevel,
  { stroke: string; badgeDark: string; badgeLight: string }
> = {
  entspannt: {
    stroke: '#169c6b',
    badgeDark: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/35',
    badgeLight: 'bg-[#e5f6ed] text-[#146c43]',
  },
  belebt: {
    stroke: '#eab308',
    badgeDark: 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/35',
    badgeLight: 'bg-[#fef3c7] text-[#92580c]',
  },
  angespannt: {
    stroke: '#f09427',
    badgeDark: 'bg-orange-500/15 text-orange-300 ring-1 ring-orange-500/35',
    badgeLight: 'bg-[#fdedd5] text-[#9a5412]',
  },
  peak: {
    stroke: '#dc3e3e',
    badgeDark: 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/35',
    badgeLight: 'bg-[#fee2e2] text-[#991b1b]',
  },
};

function componentBarColor(score: number): string {
  if (score < 35) return 'bg-[#169c6b]';
  if (score < 60) return 'bg-[#ecc94b]';
  if (score < 75) return 'bg-[#f09427]';
  if (score < 88) return 'bg-[#ea7626]';
  return 'bg-[#dc3e3e]';
}

function ComponentIcon({
  compKey,
  dark,
}: {
  compKey: 'parking' | 'transit' | 'weather';
  dark: boolean;
}) {
  const cls = `h-5 w-5 shrink-0 ${dark ? 'text-slate-300' : 'text-[#2c3a40]'}`;
  if (compKey === 'parking') return <ParkingSquare className={cls} strokeWidth={1.75} />;
  if (compKey === 'transit') return <Bus className={cls} strokeWidth={1.75} />;
  return <Cloud className={cls} strokeWidth={1.75} />;
}

interface StressGaugeProps {
  stressIndex: StressIndexResult;
  theme: MapTheme;
  recommendationSlot?: ReactNode;
  footerSlot?: ReactNode;
}

export function StressGauge({
  stressIndex,
  theme,
  recommendationSlot,
  footerSlot,
}: StressGaugeProps) {
  const [showInfo, setShowInfo] = useState(false);
  const dark = theme === 'dark';
  const style = LEVEL_STYLES[stressIndex.level];
  const radius = 74;
  const circumference = Math.PI * radius;
  const progress = Math.max(0, Math.min(100, stressIndex.score)) / 100;
  const dashOffset = circumference * (1 - progress);
  const activeCount = stressIndex.components.filter((c) => c.available).length;

  return (
    <section
      className={`rounded-2xl border p-4 transition-colors ${
        dark
          ? 'border-slate-800 bg-slate-900/95 text-slate-100'
          : 'border-[#e5eaeb] bg-white text-[#142024] shadow-[0_2px_14px_rgba(15,23,42,0.05)]'
      }`}
    >
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[16px] font-bold tracking-tight">
          Ulm/Neu-Ulm Stress-Index
        </h2>
        <button
          type="button"
          onClick={() => setShowInfo((v) => !v)}
          aria-label="Details zum Stress-Index anzeigen"
          title={`Datenqualität: ${activeCount}/3 Live-Quellen aktiv`}
          className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition ${
            dark
              ? 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              : 'text-[#7b8a91] hover:bg-[#f2f5f6] hover:text-[#142024]'
          }`}
        >
          <Info className="h-4 w-4" />
        </button>
      </div>

      {showInfo && (
        <div
          className={`mt-2 rounded-xl border px-3 py-2 text-xs leading-relaxed ${
            dark
              ? 'border-slate-800 bg-slate-950/70 text-slate-300'
              : 'border-[#e5eaeb] bg-[#f7f9fa] text-[#526067]'
          }`}
        >
          Gewichteter Live-Index aus {activeCount}/3 offenen Quellen: Parkdruck
          (parken-in-ulm.de), SWU-Takt &amp; Bus-Stau (CC-0) sowie DWD-Wetter.
        </div>
      )}

      {/* Centered Semi-Circular Gauge */}
      <div className="mt-1.5 flex flex-col items-center">
        <div className="relative flex h-[96px] w-[180px] items-end justify-center">
          <svg
            viewBox="0 0 180 98"
            className="h-full w-full overflow-visible"
            aria-label={`Stress-Index ${stressIndex.score} von 100`}
          >
            <path
              d="M 16 88 A 74 74 0 0 1 164 88"
              fill="none"
              stroke={dark ? '#1e293b' : '#e7ecee'}
              strokeWidth="13"
              strokeLinecap="round"
            />
            <path
              d="M 16 88 A 74 74 0 0 1 164 88"
              fill="none"
              stroke={style.stroke}
              strokeWidth="13"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-all duration-700 ease-out"
            />
          </svg>
          <div className="absolute bottom-1 flex items-baseline gap-0.5 tabular-nums">
            <span className="text-[34px] leading-none font-extrabold tracking-tight">
              {stressIndex.score}
            </span>
            <span
              className={`text-base font-medium ${
                dark ? 'text-slate-400' : 'text-[#64737b]'
              }`}
            >
              /100
            </span>
          </div>
        </div>

        <span
          className={`mt-1 inline-flex items-center rounded-lg px-3 py-0.5 text-xs font-semibold ${
            dark ? style.badgeDark : style.badgeLight
          }`}
        >
          {stressIndex.label}
        </span>

        <p
          className={`mt-2 text-center text-xs leading-snug ${
            dark ? 'text-slate-300' : 'text-[#55646b]'
          }`}
        >
          {stressIndex.summary}
        </p>
      </div>

      {/* Component Breakdown */}
      <div className="mt-3.5 space-y-2.5">
        {stressIndex.components.map((comp) => (
          <div key={comp.key} className="flex items-start gap-2.5">
            <div className="mt-0.5">
              <ComponentIcon compKey={comp.key} dark={dark} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2 text-[13px]">
                <span
                  className={`truncate font-semibold ${
                    dark ? 'text-slate-100' : 'text-[#1c2a30]'
                  }`}
                >
                  {comp.label}
                </span>
                <span className="shrink-0 tabular-nums">
                  {comp.available ? (
                    <>
                      <strong className="font-bold">{comp.score}</strong>
                      <span
                        className={`text-xs ${
                          dark ? 'text-slate-400' : 'text-[#6f7e86]'
                        }`}
                      >
                        /100
                      </span>
                    </>
                  ) : (
                    <span className="text-xs text-slate-400">Offline</span>
                  )}
                </span>
              </div>
              <div
                className={`mt-1 h-1.5 w-full overflow-hidden rounded-full ${
                  dark ? 'bg-slate-800' : 'bg-[#edf1f2]'
                }`}
              >
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    comp.available ? componentBarColor(comp.score) : 'bg-slate-400'
                  }`}
                  style={{ width: `${comp.available ? Math.max(4, comp.score) : 0}%` }}
                />
              </div>
              <p
                className={`mt-0.5 text-[10.5px] leading-snug ${
                  dark ? 'text-slate-400' : 'text-[#75848c]'
                }`}
              >
                {comp.detail}
              </p>
            </div>
          </div>
        ))}
      </div>

      {recommendationSlot && <div className="mt-3.5">{recommendationSlot}</div>}

      {footerSlot && (
        <div
          className={`mt-3 border-t pt-3 ${
            dark ? 'border-slate-800' : 'border-[#edf1f2]'
          }`}
        >
          {footerSlot}
        </div>
      )}
    </section>
  );
}
