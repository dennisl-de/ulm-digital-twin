import type { OriginPoint, ParkingFacility, ParkingZone } from '@/lib/types';
import { Route } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';

import type { RankedParking } from '@/lib/types';
import { statusPill } from './dashboard-display';
import type { SortMode } from './dashboard-display';

export function ParkingPanel({
  setZoneFilter,
  zoneFilter,
  dark,
  sortMode,
  setSortMode,
  origin,
  filteredParking,
  setSelectedGarageId,
  setMobileView,
  cardBase,
  selectedGarageId,
  handleRouteToGarage,
}: {
  setZoneFilter: Dispatch<SetStateAction<"all" | ParkingZone>>;
  zoneFilter: "all" | ParkingZone;
  dark: boolean;
  sortMode: SortMode;
  setSortMode: Dispatch<SetStateAction<SortMode>>;
  origin: OriginPoint | null;
  filteredParking: RankedParking[];
  setSelectedGarageId: Dispatch<SetStateAction<string | null>>;
  setMobileView: Dispatch<SetStateAction<"map" | "panel">>;
  cardBase: string;
  selectedGarageId: string | null;
  handleRouteToGarage: (facility: ParkingFacility) => void;
}) {
  return (
    <div className="space-y-3 pb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {(
            [
              { id: 'all', label: 'Alle' },
              { id: 'zentrum', label: 'Ulm' },
              { id: 'bahnhof', label: 'Hbf' },
              { id: 'neu-ulm', label: 'Neu-Ulm' },
              { id: 'oststadt', label: 'CCU' },
              { id: 'uni', label: 'Uni' },
            ] as const
          ).map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={() => setZoneFilter(z.id)}
              className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                zoneFilter === z.id
                  ? 'border-[#0f6258] bg-[#0f6258] text-white'
                  : dark
                    ? 'border-slate-700 bg-slate-900 text-slate-300'
                    : 'border-[#dfe5e7] bg-white text-[#4c5b63] hover:bg-[#f2f6f6]'
              }`}
            >
              {z.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Parkhäuser sortieren"
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value as SortMode)}
          className={`rounded-xl border px-2.5 py-1 text-xs font-medium ${
            dark
              ? 'border-slate-700 bg-slate-900 text-slate-200'
              : 'border-[#dfe5e7] bg-white text-[#27373e]'
          }`}
        >
          <option value="recommended">Empfehlung</option>
          {origin && (
            <option value="fastest">Schnellste Gesamtzeit</option>
          )}
          <option value="vacant">Meiste frei</option>
          <option value="nearest">Kürzester Fußweg</option>
        </select>
      </div>

      <div className="space-y-2.5">
        {filteredParking.map((item) => {
          const f = item.facility;
          const pill = statusPill(f, dark);
          return (
            <article
              key={f.id}
              onClick={() => {
                setSelectedGarageId(f.id);
                setMobileView('map');
              }}
              className={`cursor-pointer p-3.5 transition ${cardBase} ${
                f.id === selectedGarageId
                  ? 'ring-2 ring-[#0f6258]/50'
                  : 'hover:border-[#b6dbd5]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="truncate text-sm font-bold">
                      {f.name}
                    </h3>
                    {f.city === 'neu-ulm' && (
                      <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                        Neu-Ulm
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#64737b]">
                    {item.driveMinutes !== null
                      ? `~${item.driveMinutes}m Fahrt + ~${item.walkMinutes}m Fuß`
                      : `~${item.walkMinutes} Min Fußweg`}{' '}
                    · {f.address}
                  </p>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <span
                    className={`inline-block rounded-lg border px-2 py-0.5 text-xs font-bold ${pill.cls}`}
                  >
                    {pill.label}
                  </span>
                  <p className="mt-0.5 text-[10px] text-[#75848c]">
                    {f.hasRealtime && f.occupancyPct !== null
                      ? `von ${f.total} (${f.occupancyPct}%)`
                      : 'keine Live-API'}
                  </p>
                </div>
              </div>

              <div
                className={`mt-2.5 h-1.5 w-full overflow-hidden rounded-full ${
                  dark ? 'bg-slate-800' : 'bg-[#edf1f2]'
                }`}
              >
                {f.hasRealtime && f.occupancyPct !== null ? (
                  <div
                    className={`h-full rounded-full ${pill.bar}`}
                    style={{
                      width: `${Math.max(3, f.occupancyPct)}%`,
                    }}
                  />
                ) : (
                  <div className="h-full w-full bg-indigo-200" />
                )}
              </div>

              <div className="mt-2 flex items-center justify-between text-[11px] text-[#64737b]">
                <span className="truncate">{item.reason}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRouteToGarage(f);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#0f6258] hover:underline"
                >
                  <Route className="h-3 w-3" /> Als Ziel
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
