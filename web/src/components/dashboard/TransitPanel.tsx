import { SWU_NETWORK_2027_URL, SWU_PARK_AND_RIDE_2027 } from '@/lib/data/ulm-catalog';
import type { NearestStopResult, OriginPoint, TwinSnapshot } from '@/lib/types';
import type { Dispatch, SetStateAction } from 'react';

import type { TransitHub } from '@/lib/types';
import { formatCountdown, formatDelayBadge } from './dashboard-display';

export function TransitPanel({
  origin,
  nearestStop,
  dark,
  snapshot,
  activeHub,
  setSelectedHubNumber,
  cardBase,
}: {
  origin: OriginPoint | null;
  nearestStop: NearestStopResult | null;
  dark: boolean;
  snapshot: TwinSnapshot;
  activeHub: TransitHub | null;
  setSelectedHubNumber: Dispatch<SetStateAction<number>>;
  cardBase: string;
}) {
  return (
    <div className="space-y-3 pb-4">
      {origin && nearestStop && (
        <section
          className={`overflow-hidden rounded-2xl border ${
            dark
              ? 'border-teal-500/40 bg-slate-900'
              : 'border-[#cde6e1] bg-white shadow-[0_2px_12px_rgba(15,23,42,0.04)]'
          }`}
        >
          <div
            className={`border-b px-4 py-2.5 ${
              dark
                ? 'border-teal-500/20 bg-teal-500/10'
                : 'border-[#d6ebe7] bg-[#ebf6f4]'
            }`}
          >
            <p className="text-[11px] font-semibold text-[#0f6258]">
              Nächste SWU-Haltestelle ab {origin.label}
            </p>
            <h3 className="text-sm font-bold">
              {nearestStop.name} · ~{nearestStop.walkMinutes} Min (
              {nearestStop.distanceMeters} m)
            </h3>
          </div>
          <ul
            className={`divide-y ${
              dark ? 'divide-slate-800' : 'divide-[#edf1f2]'
            }`}
          >
            {nearestStop.departures.slice(0, 5).map((dep, i) => {
              const delay = formatDelayBadge(dep, dark);
              return (
                <li
                  key={`ns-${dep.routeName}-${i}`}
                  className="flex items-center justify-between px-4 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`flex h-6 w-8 items-center justify-center rounded-md text-[11px] font-bold text-white ${
                        dep.category === 'tram'
                          ? 'bg-rose-600'
                          : 'bg-[#0f6258]'
                      }`}
                    >
                      {dep.routeName}
                    </span>
                    <span className="font-semibold">
                      {dep.direction}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 tabular-nums">
                    <span className="font-bold">
                      {formatCountdown(dep.countdownSec)}
                    </span>
                    <span
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${delay.cls}`}
                    >
                      {delay.text}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap gap-1.5">
        {snapshot.transit.hubs.map((hub) => {
          const active = activeHub?.stopNumber === hub.stopNumber;
          return (
            <button
              key={hub.stopNumber}
              type="button"
              onClick={() => setSelectedHubNumber(hub.stopNumber)}
              className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition tabular-nums ${
                active
                  ? 'border-[#0f6258] bg-[#0f6258] text-white'
                  : dark
                    ? 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600'
                    : 'border-[#dfe5e7] bg-white text-[#3b4b52] hover:bg-[#f2f6f6]'
              }`}
            >
              {hub.name}{' '}
              <span className="text-[11px] opacity-75">
                {hub.punctualPct}%
              </span>
            </button>
          );
        })}
      </div>

      {activeHub && (
        <section className={`overflow-hidden ${cardBase}`}>
          <div
            className={`flex items-center justify-between border-b px-4 py-3 ${
              dark
                ? 'border-slate-800 bg-slate-900'
                : 'border-[#edf1f2] bg-[#f8fafa]'
            }`}
          >
            <div>
              <h3 className="text-sm font-bold">{activeHub.name}</h3>
              <p className="text-[11px] text-[#64737b] tabular-nums">
                Bus Ø +{activeHub.busAvgDelaySec ?? 0} s · Gesamt Ø +
                {activeHub.avgDelaySec} s
              </p>
            </div>
            <span
              className={`rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                activeHub.busTrafficState === 'frei'
                  ? dark
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-[#e5f6ed] text-[#146c43]'
                  : activeHub.busTrafficState === 'zaeh'
                    ? dark
                      ? 'bg-amber-500/15 text-amber-300'
                      : 'bg-[#fef3c7] text-[#92580c]'
                    : dark
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-[#fee2e2] text-[#991b1b]'
              }`}
            >
              {activeHub.busTrafficState === 'frei'
                ? 'Frei'
                : activeHub.busTrafficState === 'zaeh'
                  ? 'Zäh'
                  : 'Stau'}
            </span>
          </div>
          <ul
            className={`divide-y ${
              dark ? 'divide-slate-800' : 'divide-[#edf1f2]'
            }`}
          >
            {activeHub.departures.map((dep, i) => {
              const delay = formatDelayBadge(dep, dark);
              return (
                <li
                  key={`${dep.routeName}-${dep.scheduledIso}-${i}`}
                  className="flex items-center justify-between gap-2 px-4 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-7 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white ${
                        dep.category === 'tram'
                          ? 'bg-rose-600'
                          : 'bg-[#0f6258]'
                      }`}
                    >
                      {dep.routeName}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold">
                        {dep.direction}
                      </p>
                      <p className="text-[11px] text-[#75848c]">
                        {dep.category === 'tram' ? 'Tram' : 'Bus'} ·
                        Steig {dep.platform}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <p className="text-xs font-bold">
                      {formatCountdown(dep.countdownSec)}
                    </p>
                    <span
                      className={`mt-0.5 inline-block rounded-md border px-1.5 py-0.2 text-[10px] font-semibold ${delay.cls}`}
                    >
                      {delay.text}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section className={`${cardBase} space-y-2 p-4`}>
        <h2 className="text-sm font-bold">SWU-Netz 2027 und Park &amp; Ride</h2>
        {snapshot.swuNetwork2027 ? (
          <p className="text-xs">
            Linien laut GTFS-Fahrplan bis {snapshot.swuNetwork2027.validThrough.split('-').reverse().join('.')}{': '}
            {snapshot.swuNetwork2027.lines.join(', ')}
          </p>
        ) : (
          <p className="text-xs">Der GTFS-Fahrplan für das Netz 2027 ist hier noch nicht verfügbar.</p>
        )}
        <a href={SWU_NETWORK_2027_URL} className="inline-block text-xs underline">
          Liniennetz und Fahrpläne bei der SWU
        </a>
        <ul className="space-y-1 text-xs">
          {SWU_PARK_AND_RIDE_2027.map((site) => {
            const details = snapshot.swuParkAndRide?.find((item) => item.id === site.id);
            return (
              <li key={site.id}>
                {details ? (
                  <a className="underline" href={details.sourceUrl}>{site.name}</a>
                ) : site.name}
                {' · '}Linie {site.line}{' · '}
                {details ? `${details.capacity} Stellplätze · Belegung unbekannt` : 'Standortdaten ausstehend'}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
