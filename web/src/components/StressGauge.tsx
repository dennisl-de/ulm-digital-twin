'use client';

import type { MapTheme, StressIndexResult, StressLevel } from '@/lib/types';
import { AlertTriangle, ShieldCheck } from 'lucide-react';

const LEVEL_STYLES: Record<
  StressLevel,
  { stroke: string; badgeDark: string; badgeLight: string }
> = {
  entspannt: {
    stroke: '#10b981',
    badgeDark: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    badgeLight: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  belebt: {
    stroke: '#f59e0b',
    badgeDark: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    badgeLight: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  angespannt: {
    stroke: '#f97316',
    badgeDark: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
    badgeLight: 'border-orange-200 bg-orange-50 text-orange-800',
  },
  peak: {
    stroke: '#ef4444',
    badgeDark: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    badgeLight: 'border-rose-200 bg-rose-50 text-rose-800',
  },
};

function componentBarColor(score: number): string {
  if (score < 35) return 'bg-emerald-500';
  if (score < 65) return 'bg-amber-500';
  if (score < 85) return 'bg-orange-500';
  return 'bg-rose-500';
}

interface StressGaugeProps {
  stressIndex: StressIndexResult;
  theme: MapTheme;
}

export function StressGauge({ stressIndex, theme }: StressGaugeProps) {
  const dark = theme !== 'daylight';
  const style = LEVEL_STYLES[stressIndex.level];
  const radius = 56;
  const circumference = Math.PI * radius;
  const progress = Math.max(0, Math.min(100, stressIndex.score)) / 100;
  const dashOffset = circumference * (1 - progress);
  const activeCount = stressIndex.components.filter((c) => c.available).length;

  return (
    <section
      className={`rounded-2xl border p-4 shadow-xs ${
        dark
          ? 'border-slate-800 bg-slate-900/90 text-slate-100'
          : 'border-slate-200/90 bg-white text-slate-900'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
            Ulm/Neu-Ulm Stress-Index
          </p>
          <p className="mt-0.5 text-xs text-slate-400">
            Live-Parkdruck · SWU-Bus-Takt · DWD-Wetter
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
            stressIndex.confidence === 'high'
              ? dark
                ? 'border-slate-700 bg-slate-800 text-slate-300'
                : 'border-slate-200 bg-slate-50 text-slate-700'
              : 'border-amber-500/40 bg-amber-500/15 text-amber-400'
          }`}
        >
          {stressIndex.confidence === 'high' ? (
            <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
          )}
          {activeCount}/3
        </span>
      </div>

      <div className="mt-3 flex items-center gap-4">
        <div className="relative flex h-[80px] w-[136px] shrink-0 items-end justify-center">
          <svg
            viewBox="0 0 136 78"
            className="h-full w-full overflow-visible"
            aria-label={`Stress-Index ${stressIndex.score} von 100`}
          >
            <path
              d="M 12 70 A 56 56 0 0 1 124 70"
              fill="none"
              stroke={dark ? '#1e293b' : '#e2e8f0'}
              strokeWidth="11"
              strokeLinecap="round"
            />
            <path
              d="M 12 70 A 56 56 0 0 1 124 70"
              fill="none"
              stroke={style.stroke}
              strokeWidth="11"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-all duration-700 ease-out"
            />
          </svg>
          <div className="absolute bottom-1 flex flex-col items-center">
            <span className="font-mono text-3xl font-bold tracking-tight">
              {stressIndex.score}
            </span>
            <span className="text-[10px] font-medium text-slate-400">von 100</span>
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${
              dark ? style.badgeDark : style.badgeLight
            }`}
          >
            {stressIndex.label}
          </span>
          <p className={`mt-2 text-xs leading-relaxed ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
            {stressIndex.summary}
          </p>
        </div>
      </div>

      <div
        className={`mt-4 space-y-2.5 border-t pt-3 ${
          dark ? 'border-slate-800' : 'border-slate-100'
        }`}
      >
        {stressIndex.components.map((comp) => (
          <div key={comp.key}>
            <div className="flex items-center justify-between text-xs">
              <span className={`font-medium ${dark ? 'text-slate-200' : 'text-slate-700'}`}>
                {comp.label}{' '}
                <span className="font-mono text-[11px] font-normal text-slate-400">
                  ({Math.round(comp.effectiveWeight * 100)} %)
                </span>
              </span>
              <span className="font-mono text-xs font-bold">
                {comp.available ? `${comp.score}/100` : 'Offline'}
              </span>
            </div>
            <div
              className={`mt-1 h-1.5 w-full overflow-hidden rounded-full ${
                dark ? 'bg-slate-800' : 'bg-slate-100'
              }`}
            >
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  comp.available ? componentBarColor(comp.score) : 'bg-slate-500'
                }`}
                style={{ width: `${comp.available ? Math.max(4, comp.score) : 0}%` }}
              />
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">{comp.detail}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
