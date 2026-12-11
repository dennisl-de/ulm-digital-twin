import Link from 'next/link';
import {
  Bike, Bus, CalendarDays, CircleParking, Construction, Database, Droplets,
  Info, Layers, Moon, Navigation, RefreshCw, Sun, ThermometerSun, X, Zap,
} from 'lucide-react';
import type { MapFocus } from '@/lib/map/focus';
import type { MapTheme } from '@/lib/types';
import { AlertBanner } from './AlertBanner';
import type { TwinSnapshot } from '@/lib/types';

const topics = [
  { id: 'parking', label: 'Parken', icon: CircleParking },
  { id: 'roads', label: 'Baustellen', icon: Construction },
  { id: 'transit', label: 'Bus & Bahn', icon: Bus },
  { id: 'electric', label: 'E-Mobilität', icon: Zap },
  { id: 'water', label: 'Wasser', icon: Droplets },
  { id: 'climate', label: 'Klima', icon: ThermometerSun },
  { id: 'bikes', label: 'Radverkehr', icon: Bike },
  { id: 'events', label: 'Events', icon: CalendarDays },
] as const;

export function focusLabel(focus: MapFocus) {
  return topics.find(({ id }) => id === focus)?.label ?? 'City-Pulse';
}

const themes: MapTheme[] = ['daylight', 'dark', 'satellite'];
const themeLabels: Record<MapTheme, string> = { daylight: 'Hell', dark: 'Dunkel', satellite: 'Satellit' };

export function TopNavBar({
  focus, selectFocus, detailsOpen, toggleDetails, openRouting, openArchive,
  theme, setTheme, refresh, refreshing, refreshError, alerts,
}: {
  focus: MapFocus;
  selectFocus: (focus: MapFocus) => void;
  detailsOpen: boolean;
  toggleDetails: () => void;
  openRouting: () => void;
  openArchive: () => void;
  theme: MapTheme;
  setTheme: (theme: MapTheme) => void;
  refresh: () => void;
  refreshing: boolean;
  refreshError: string | null;
  alerts: TwinSnapshot['ninaAlerts'];
}) {
  const dark = theme === 'dark';
  const base = `inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition
    focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500 ${dark
    ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
    : 'border-slate-200 bg-white hover:bg-teal-50'}`;
  const ThemeIcon = theme === 'dark' ? Moon : theme === 'satellite' ? Layers : Sun;

  return (
    <header className={`relative z-30 shrink-0 border-b ${dark ? 'border-slate-800 bg-slate-950' : 'border-slate-200 bg-white'}`}>
      <div className="flex items-center justify-between gap-2 px-3 py-2 sm:px-4">
        <Link href="/" className="flex min-w-0 items-center gap-2 text-xs leading-tight font-bold sm:text-base"
          aria-label="Ulm & Neu-Ulm Twin · 3D-Stadt">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-teal-800 text-white"><Layers size={17} /></span>
          <span>Ulm &amp; Neu-Ulm Twin</span>
        </Link>
        <div className="flex shrink-0 gap-1 [&>button]:max-sm:size-9">
          <button className={base} onClick={openRouting} aria-label="Route planen" title="Route planen">
            <Navigation size={17} />
          </button>
          <button className={base} onClick={openArchive} aria-label="Datenarchiv" title="Datenarchiv">
            <Database size={17} />
          </button>
          <button className={base} onClick={() => setTheme(themes[(themes.indexOf(theme) + 1) % themes.length])}
            aria-label={`Kartenstil wechseln (aktuell ${themeLabels[theme]})`} title={`Kartenstil: ${themeLabels[theme]}`}>
            <ThemeIcon size={17} />
          </button>
          <button className={base} onClick={refresh} disabled={refreshing} aria-label="Daten aktualisieren" title="Daten aktualisieren">
            <RefreshCw size={17} className={refreshing ? 'animate-spin' : undefined} />
          </button>
          {focus !== 'overview' && (
            <button type="button" className={`${base} ${detailsOpen ? '!border-teal-700 !bg-teal-800 !text-white' : ''}`}
              onClick={toggleDetails} aria-expanded={detailsOpen} aria-controls="map-focus-details"
              aria-label={detailsOpen ? 'Details schließen' : `Details zu ${focusLabel(focus)}`}
              title={detailsOpen ? 'Details schließen' : 'Details einblenden'}>
              {detailsOpen ? <X size={18} /> : <Info size={18} />}
            </button>
          )}
        </div>
      </div>
      <nav aria-label="Kartenthemen" className="grid grid-cols-8 gap-1 px-3 pb-2 sm:flex sm:flex-wrap sm:px-4">
        {topics.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" className={`${base} !w-full gap-1.5 sm:!w-auto sm:px-3 ${focus === id
            ? '!border-teal-700 !bg-teal-800 !text-white' : ''}`}
            onClick={() => selectFocus(id)} aria-pressed={focus === id} aria-label={label} title={label}>
            <Icon size={17} aria-hidden="true" />
            <span className="hidden text-xs font-semibold sm:inline">{label}</span>
          </button>
        ))}
      </nav>
      <AlertBanner refreshError={refreshError} alerts={alerts} />
    </header>
  );
}
