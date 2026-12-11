import { ExternalLink, X } from 'lucide-react';
import type { MapPoint } from '@/lib/map/focus';
import type { CityEventItem } from '@/lib/types';

const dateTime = new Intl.DateTimeFormat('de-DE', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin',
});
const dateOnly = new Intl.DateTimeFormat('de-DE', {
  dateStyle: 'medium', timeZone: 'Europe/Berlin',
});

export function EventDetails({ event }: { event: CityEventItem }) {
  return (
    <li className="space-y-1 py-2">
      <a href={event.sourceUrl} target="_blank" rel="noopener noreferrer"
        className="font-semibold underline underline-offset-2">{event.title}</a>
      <p className="text-xs opacity-80">
        {event.startDate ? (event.startDate.length === 10 ? dateOnly : dateTime)
          .format(new Date(event.startDate)) : 'Termin offen'}
        {event.venue && ` · ${event.venue}`}
      </p>
      {event.trafficHint && <p className="text-xs opacity-80">{event.trafficHint}</p>}
    </li>
  );
}

export function MapPointDetails({ point, dark, close, related, select }: {
  point: MapPoint;
  dark: boolean;
  close: () => void;
  related: MapPoint[];
  select: (id: string) => void;
}) {
  return (
    <section aria-label={`Kartendetails: ${point.title}`} className={`absolute inset-x-3 bottom-10 z-20
      mx-auto max-h-[45dvh] w-auto max-w-sm overflow-y-auto rounded-2xl border p-4 text-sm shadow-xl
      sm:left-auto sm:right-4 sm:mx-0 sm:w-[min(24rem,calc(100%-2rem))] ${dark
      ? 'border-slate-700 bg-slate-950 text-white' : 'border-slate-200 bg-white text-slate-900'}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-bold">{point.title}</h2>
          {point.subtitle && <p className="mt-1 text-xs opacity-75">{point.subtitle}</p>}
        </div>
        <button type="button" onClick={close} className="rounded-lg p-2 hover:bg-slate-500/15"
          aria-label="Kartendetails schließen"><X size={16} /></button>
      </div>
      {point.rows.length > 0 && (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
          {point.rows.map(({ label, value }, i) => (
            <div className="contents" key={`${label}:${i}`}>
              <dt className="opacity-75">{label}</dt>
              <dd className="text-right font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {point.events && (
        <ul className="mt-2 divide-y divide-slate-400/25">
          {point.events.map((event) => <EventDetails key={event.id} event={event} />)}
        </ul>
      )}
      {point.sourceUrl && (
        <a href={point.sourceUrl} target="_blank" rel="noopener noreferrer"
          className="mt-3 inline-flex items-center gap-1 text-xs font-semibold underline">
          {point.kind === 'event' ? 'Veranstaltungsort auf OpenStreetMap' : 'Quelle'} <ExternalLink size={12} />
        </a>
      )}
      {related.length > 0 && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer font-semibold">Weitere Ladepunkte am Standort</summary>
          {related.map((site) => (
            <button type="button" key={site.id} onClick={() => select(site.id)}
              className="mt-1 block w-full rounded-lg p-2 text-left hover:bg-slate-500/15">
              {site.title} {site.subtitle && `· ${site.subtitle}`}
            </button>
          ))}
        </details>
      )}
    </section>
  );
}
