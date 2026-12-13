'use client';

import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
  Wind,
  Zap,
} from 'lucide-react';

interface BrandInfo {
  label: string;
  bg: string;
  fg: string;
  glyph: 'tesla' | 'shell' | 'enbw' | 'swu' | 'ionity' | 'aral' | 'jet' | 'aldi' | 'lidl' | 'ewe' | 'generic';
}

/** Match EV charger operators & fuel brands to crisp iconic emblem colors & SVG glyphs. */
export function resolveBrand(rawName: string): BrandInfo {
  const s = rawName.toLowerCase();
  if (s.includes('tesla')) return { label: 'Tesla', bg: '#e31937', fg: '#ffffff', glyph: 'tesla' };
  if (s.includes('shell')) return { label: 'Shell', bg: '#fbce07', fg: '#dd1d21', glyph: 'shell' };
  if (s.includes('enbw')) return { label: 'EnBW', bg: '#00387b', fg: '#ff9e1b', glyph: 'enbw' };
  if (s.includes('swu') || s.includes('stadtwerke ulm')) return { label: 'SWU', bg: '#f59e0b', fg: '#0f172a', glyph: 'swu' };
  if (s.includes('ionity')) return { label: 'IONITY', bg: '#111827', fg: '#38bdf8', glyph: 'ionity' };
  if (s.includes('aral')) return { label: 'Aral', bg: '#0066b3', fg: '#ffffff', glyph: 'aral' };
  if (s.includes('jet')) return { label: 'JET', bg: '#facc15', fg: '#1d4ed8', glyph: 'jet' };
  if (s.includes('aldi')) return { label: 'ALDI', bg: '#004b93', fg: '#38bdf8', glyph: 'aldi' };
  if (s.includes('lidl')) return { label: 'Lidl', bg: '#0050aa', fg: '#fff000', glyph: 'lidl' };
  if (s.includes('ewe')) return { label: 'EWE Go', bg: '#005ca9', fg: '#ffffff', glyph: 'ewe' };
  return { label: rawName.slice(0, 12) || 'Laden', bg: '#059669', fg: '#ffffff', glyph: 'generic' };
}

export function BrandEmblem({ name, size = 40 }: { name: string; size?: number }) {
  const b = resolveBrand(name);
  return (
    <div
      title={b.label}
      className="flex shrink-0 items-center justify-center rounded-xl shadow-xs"
      style={{ width: size, height: size, backgroundColor: b.bg, color: b.fg }}
    >
      {b.glyph === 'tesla' ? (
        <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 32 32" fill="currentColor">
          <path d="M16 7.5c4.5 0 8.8.8 11.8 2.2l-1.1 2.2c-2.3-1-5.1-1.5-8.2-1.7L16 13.8l-2.5-3.6c-3.1.2-5.9.7-8.2 1.7L4.2 9.7C7.2 8.3 11.5 7.5 16 7.5zm0 6.8l2.6-2.8L16 28l-2.6-16.5L16 14.3z" />
        </svg>
      ) : b.glyph === 'shell' ? (
        <svg width={size * 0.64} height={size * 0.64} viewBox="0 0 32 32" fill="currentColor">
          <path d="M16 5C9.5 5 5 10 5 16.5c0 4 2.4 7.3 5.8 9L12 27h8l1.2-1.5c3.4-1.7 5.8-5 5.8-9C27 10 22.5 5 16 5zm0 3l2 14h-4l2-14zm-5 1.8l2.8 12.2h-2.5L8.5 13c.6-1.2 1.4-2.3 2.5-3.2zm10 0c1.1.9 1.9 2 2.5 3.2l-2.8 9h-2.5L21 9.8z" />
        </svg>
      ) : b.glyph === 'aral' ? (
        <svg width={size * 0.64} height={size * 0.64} viewBox="0 0 32 32" fill="none">
          <polygon points="16,3 29,16 16,29 3,16" stroke="currentColor" strokeWidth="2.4" />
          <text x="16" y="19.5" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="currentColor">
            ARAL
          </text>
        </svg>
      ) : b.glyph === 'enbw' || b.glyph === 'swu' || b.glyph === 'jet' || b.glyph === 'aldi' || b.glyph === 'lidl' || b.glyph === 'ewe' ? (
        <span className="text-[11px] font-black tracking-tight">{b.label}</span>
      ) : b.glyph === 'ionity' ? (
        <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="currentColor">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.2" />
          <path d="M13 6l-5 7h4l-1 5 5-7h-4l1-5z" />
        </svg>
      ) : (
        <Zap className="h-5 w-5" />
      )}
    </div>
  );
}

export function WeatherIcon({ icon, className = 'h-7 w-7' }: { icon: string; className?: string }) {
  const k = icon.toLowerCase();
  if (k.includes('thunder')) return <CloudLightning className={`${className} text-amber-500`} />;
  if (k.includes('snow') || k.includes('sleet') || k.includes('hail'))
    return <CloudSnow className={`${className} text-sky-400`} />;
  if (k.includes('rain')) return <CloudRain className={`${className} text-blue-500`} />;
  if (k.includes('drizzle')) return <CloudDrizzle className={`${className} text-sky-500`} />;
  if (k.includes('fog')) return <CloudFog className={`${className} text-slate-400`} />;
  if (k.includes('wind')) return <Wind className={`${className} text-teal-500`} />;
  if (k.includes('clear-night')) return <Moon className={`${className} text-indigo-400`} />;
  if (k.includes('clear')) return <Sun className={`${className} text-amber-500`} />;
  if (k.includes('partly')) return <CloudSun className={`${className} text-amber-500`} />;
  return <Cloud className={`${className} text-slate-500`} />;
}
