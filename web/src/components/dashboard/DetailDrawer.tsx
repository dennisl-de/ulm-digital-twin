import { X } from 'lucide-react';
import type { ReactNode } from 'react';

export function DetailDrawer({ dark, title, close, children }: {
  dark: boolean;
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <aside id="map-focus-details" aria-label={title} className={`absolute inset-x-0 bottom-0 z-30
      flex max-h-[72dvh] flex-col overflow-hidden rounded-t-2xl border shadow-xl
      lg:inset-x-auto lg:bottom-4 lg:left-3 lg:top-16 lg:max-h-none lg:w-[360px] lg:rounded-2xl
      ${dark ? 'border-slate-700 bg-slate-950 text-slate-100' : 'border-slate-200 bg-white text-slate-900'}`}>
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-400/25 px-4 py-2">
        <h1 className="text-sm font-bold">{title}</h1>
        <button type="button" onClick={close} className="rounded-lg p-2 hover:bg-slate-500/15"
          aria-label="Detailbereich schließen"><X size={18} /></button>
      </header>
      <div className="twin-scroll min-h-0 flex-1 overflow-y-auto p-3.5">{children}</div>
      <details className="shrink-0 border-t border-slate-400/25 px-4 py-2 text-[10px] opacity-80">
        <summary className="cursor-pointer font-semibold">Datenquellen</summary>
        <p className="mt-1">Parken in Ulm · MobiData BW / BEMaS · SWU · HND / LHP · Stadt Ulm · Eco-Counter · DWD · Sensor.Community · Autobahn GmbH · © OpenStreetMap</p>
      </details>
    </aside>
  );
}
