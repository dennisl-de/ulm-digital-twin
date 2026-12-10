import type { TwinSnapshot } from '@/lib/types';
import { Construction } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';

import type { RoadworkFeature } from '@/lib/types';
import { formatDateShort } from './dashboard-display';
import type { RoadFilter } from './dashboard-display';

export function RoadworksPanel({
  cardBase,
  closureCount,
  totalRoadworkCount,
  snapshot,
  setRoadFilter,
  roadFilter,
  dark,
  sortedRoadworks,
  triggerFlyTo,
}: {
  cardBase: string;
  closureCount: number;
  totalRoadworkCount: number;
  snapshot: TwinSnapshot;
  setRoadFilter: Dispatch<SetStateAction<RoadFilter>>;
  roadFilter: RoadFilter;
  dark: boolean;
  sortedRoadworks: RoadworkFeature[];
  triggerFlyTo: (lat: number, lon: number, zoom?: number, roadworkId?: string) => void;
}) {
  return (
    <div className="space-y-3 pb-4">
      <section className={`${cardBase} p-4`}>
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-bold">
            Baustellen &amp; Sperrungen
          </p>
          <span className="rounded-lg bg-[#fee2e2] px-2 py-0.5 text-[11px] font-bold text-[#991b1b] tabular-nums">
            {closureCount} Vollsperrungen
          </span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-[#64737b]">
          Offizielle BEMaS-Baustellen (MobiData BW / SVZ-BW) inkl.
          Straßengeometrie + Autobahn GmbH A7/A8. Klicke zum Anfliegen
          auf der Karte.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: `Alle (${totalRoadworkCount})` },
              {
                id: 'closures',
                label: `Vollsperrung (${closureCount})`,
              },
              {
                id: 'autobahn',
                label: `A7 / A8 (${snapshot.autobahn.length})`,
              },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setRoadFilter(f.id)}
              className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                roadFilter === f.id
                  ? 'border-[#0f6258] bg-[#0f6258] text-white'
                  : dark
                    ? 'border-slate-700 bg-slate-900 text-slate-300'
                    : 'border-[#dfe5e7] bg-[#f8fafa] text-[#4c5b63] hover:bg-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </section>

      {roadFilter !== 'autobahn' && (
        <div className="space-y-2">
          {sortedRoadworks.length === 0 ? (
            <p className={`${cardBase} p-4 text-xs text-[#64737b]`}>
              Keine passenden regionalen Baustellen gemeldet.
            </p>
          ) : (
            sortedRoadworks.map((rw) => (
              <button
                key={rw.id}
                type="button"
                onClick={() =>
                  triggerFlyTo(rw.lat, rw.lon, 14.6, rw.id)
                }
                className={`w-full p-3.5 text-left transition hover:border-[#f09427] ${cardBase}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold">
                    <Construction
                      className={`h-3.5 w-3.5 ${
                        rw.severity === 'closure'
                          ? 'text-[#dc3e3e]'
                          : 'text-[#ea7626]'
                      }`}
                    />
                    {rw.road}
                  </span>
                  <span
                    className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                      rw.severity === 'closure'
                        ? 'bg-[#fee2e2] text-[#991b1b]'
                        : 'bg-[#fdedd5] text-[#9a5412]'
                    }`}
                  >
                    {rw.severity === 'closure'
                      ? 'Vollsperrung'
                      : 'Einschränkung'}
                  </span>
                </div>
                <p className="mt-1 text-xs font-semibold">
                  {rw.title}
                </p>
                {rw.description && (
                  <p className="mt-0.5 text-[11px] text-[#64737b]">
                    {rw.description}
                  </p>
                )}
                {(rw.startDate || rw.endDate) && (
                  <p className="mt-1 text-[11px] text-[#75848c] tabular-nums">
                    {formatDateShort(rw.startDate) ?? 'aktiv'} –{' '}
                    {formatDateShort(rw.endDate) ?? 'offen'}
                  </p>
                )}
              </button>
            ))
          )}
        </div>
      )}

      {roadFilter !== 'closures' && snapshot.autobahn.length > 0 && (
        <div className="space-y-2 pt-1">
          <p className="px-1 text-xs font-semibold text-[#64737b]">
            Autobahn A7 &amp; A8 Korridor
          </p>
          {snapshot.autobahn.map((inc) => (
            <button
              key={inc.id}
              type="button"
              onClick={() => triggerFlyTo(inc.lat, inc.lon, 13.5)}
              className={`w-full p-3.5 text-left transition hover:border-[#f09427] ${cardBase}`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                  <Construction
                    className={`h-3.5 w-3.5 ${
                      inc.kind === 'warning'
                        ? 'text-[#dc3e3e]'
                        : 'text-[#ea7626]'
                    }`}
                  />
                  {inc.road} ·{' '}
                  {inc.kind === 'warning' ? 'Warnung' : 'Baustelle'}
                </span>
              </div>
              <p className="mt-1 text-xs font-semibold">
                {inc.title}
              </p>
              {inc.subtitle && (
                <p className="mt-0.5 text-[11px] text-[#64737b]">
                  {inc.subtitle}
                </p>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
