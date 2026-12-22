'use client';

import { useCallback, useEffect, useState } from 'react';

const THEME_KEY = 'ulm-theme';

export const fmtDe = (val: number, decimals = 0): string =>
  val.toLocaleString('de-DE', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

export function FuelSup({ val, className = '' }: { val: number | null | undefined; className?: string }) {
  if (val == null) return <span>—</span>;
  const s = val.toFixed(3).replace('.', ',');
  return (
    <span className={`tabular ${className}`}>
      {s.slice(0, 4)}
      <sup className="ml-[1px] text-[0.65em] font-bold">{s.slice(4)}</sup> €
    </span>
  );
}

export function usePersistedDark() {
  const [dark, setDark] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem(THEME_KEY) === 'dark') setDark(true);
    } catch { /* ignore */ }
    setHydrated(true);
  }, []);
  const toggleDark = useCallback(() => {
    setDark((prev) => {
      const next = !prev;
      try { localStorage.setItem(THEME_KEY, next ? 'dark' : 'light'); } catch { /* ignore */ }
      return next;
    });
  }, []);
  return { dark, hydrated, toggleDark };
}

interface DonutGaugeProps {
  value: number; // 0..100
  size?: number;
  stroke?: number;
  color: string;
  label: string;
  sublabel?: string;
}

export function DonutGauge({
  value,
  size = 76,
  stroke = 7,
  color,
  label,
  sublabel,
}: DonutGaugeProps) {
  const clamped = Math.max(0, Math.min(100, value));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped / 100);

  return (
    <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="opacity-12"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 450ms cubic-bezier(0.22,1,0.36,1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="tabular text-base font-bold tracking-tight">{label}</span>
        {sublabel ? <span className="mt-0.5 text-[10px] font-medium opacity-60">{sublabel}</span> : null}
      </div>
    </div>
  );
}

interface SparklineProps {
  values: number[];
  width?: number;
  height?: number;
  color?: string;
}

export function Sparkline({
  values,
  width = 112,
  height = 30,
  color = '#0f766e',
}: SparklineProps) {
  if (values.length < 2) {
    return <div style={{ width, height }} className="flex items-center text-[11px] opacity-40">—</div>;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 3;
  const pts = values.map((v, i) => {
    const x = pad + (i / (values.length - 1)) * (width - pad * 2);
    const y = height - pad - ((v - min) / span) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const area = `${pad},${height - pad} ${pts.join(' ')} ${width - pad},${height - pad}`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      <polygon points={area} fill={color} fillOpacity={0.12} />
      <polyline
        points={pts.join(' ')}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function StatusDot({
  mode,
  title,
}: {
  mode: 'live' | 'calculated' | 'static' | 'offline';
  title?: string;
}) {
  const styles = {
    live: 'bg-emerald-500',
    calculated: 'bg-sky-500',
    static: 'bg-slate-400',
    offline: 'bg-rose-500',
  }[mode];
  return (
    <span
      title={title}
      className={`inline-block h-2 w-2 shrink-0 rounded-full ${styles}`}
      aria-label={title ?? mode}
    />
  );
}

export function occupancyColor(pct: number | null): string {
  if (pct === null) return '#64748b';
  if (pct >= 88) return '#e11d48';
  if (pct >= 68) return '#d97706';
  return '#059669';
}
