import { useState } from 'react';
import { ArrowUpRight, Bike, CalendarDays, CarFront, Zap } from 'lucide-react';
import type { MapFocus, MapPoint } from '@/lib/map/focus';
import type { TwinSnapshot } from '@/lib/types';
import { EventDetails } from '../map/MapPointDetails';

export function FocusDetails({ focus, snapshot, points, select }: {
  focus: MapFocus;
  snapshot: TwinSnapshot;
  points: MapPoint[];
  select: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(20);
  const [kind, setKind] = useState<'charger' | 'sharing'>('charger');
  const row = (point: MapPoint) => (
    <li key={point.id}>
      <button type="button" onClick={() => select(point.id)}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-400/30 p-3 text-left hover:bg-teal-600/10">
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{point.title}</span>
          {point.subtitle && <span className="block truncate text-xs opacity-75">{point.subtitle}</span>}
        </span>
        <ArrowUpRight size={16} className="shrink-0" aria-hidden="true" />
      </button>
    </li>
  );

  if (focus === 'electric') {
    const total = points.filter((point) => point.kind === kind);
    const results = total.filter(({ title, subtitle }) =>
      `${title} ${subtitle ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()));
    return (
      <section className="space-y-3">
        <div className="flex gap-2" aria-label="E-Mobilitätsangebote">
          {([{ id: 'charger', label: 'Laden', Icon: Zap }, { id: 'sharing', label: 'Sharing', Icon: CarFront }] as const)
            .map(({ id, label, Icon }) => (
              <button type="button" key={id} aria-pressed={kind === id}
                onClick={() => { setKind(id); setLimit(20); setQuery(''); }}
                className={`flex items-center gap-1.5 rounded-xl border border-slate-400/30 px-3 py-2 text-sm font-medium ${kind === id ? 'bg-teal-800 text-white' : ''}`}>
                <Icon size={16} />{label}
              </button>
            ))}
        </div>
        {kind === 'charger' && snapshot.evChargers && (
          <p className="text-sm">{snapshot.evChargers.availableEvses} von {snapshot.evChargers.totalEvses} Ladepunkten frei gemeldet</p>
        )}
        {kind === 'sharing' && snapshot.sharing && (
          <p className="text-sm">{snapshot.sharing.totalAvailableVehicles} Fahrzeuge frei · {snapshot.sharing.stations.length} Stationen</p>
        )}
        <input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setLimit(20); }}
          placeholder="Standort suchen" aria-label="Standort suchen"
          className="w-full rounded-xl border border-slate-400/50 bg-transparent p-2.5 text-sm" />
        <ul className="space-y-2">{results.slice(0, limit).map(row)}</ul>
        {results.length === 0 && <p className="text-sm opacity-75">Keine passenden Standorte.</p>}
        {results.length > limit && (
          <button type="button" onClick={() => setLimit((value) => value + 20)}
            className="rounded-lg border border-slate-400/30 px-3 py-2 text-sm">Mehr Standorte</button>
        )}
      </section>
    );
  }

  if (focus === 'bikes') {
    return (
      <section className="space-y-3">
        <ul className="space-y-2">{points.filter(({ kind }) => kind === 'bike').map(row)}</ul>
        {snapshot.bikeCounters?.filter((counter) => counter.lat == null || counter.lon == null).map((counter) => (
          <p className="flex gap-2 text-sm opacity-80" key={counter.id}>
            <Bike className="shrink-0" size={16} />
            <span><strong>{counter.name}</strong><br />{counter.note ?? 'Koordinaten nicht verfügbar.'}</span>
          </p>
        ))}
        {!snapshot.bikeCounters?.length && <p className="text-sm">Keine Zählstellen verfügbar.</p>}
      </section>
    );
  }

  if (focus === 'events') {
    const venues = points.filter(({ kind }) => kind === 'event');
    const onMap = new Set(venues.flatMap((venue) => venue.events?.map(({ id }) => id) ?? []));
    const remaining = snapshot.cityEvents?.filter(({ id }) => !onMap.has(id)) ?? [];
    return (
      <section className="space-y-3">
        <ul className="space-y-2">{venues.map(row)}</ul>
        {remaining.length > 0 && (
          <details className="rounded-xl border border-slate-400/30 p-3">
            <summary className="cursor-pointer text-sm font-semibold"><CalendarDays className="mr-1 inline" size={16} />Weitere Termine</summary>
            <ul className="mt-2 divide-y divide-slate-400/25">{remaining.map((event) => <EventDetails key={event.id} event={event} />)}</ul>
          </details>
        )}
        {!snapshot.cityEvents?.length && <p className="text-sm">Keine Termine verfügbar.</p>}
      </section>
    );
  }

  return null;
}
