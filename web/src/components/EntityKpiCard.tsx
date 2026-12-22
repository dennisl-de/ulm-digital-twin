'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Bike, CarFront, ChevronDown, Clock, MapPin, X, Zap } from 'lucide-react';
import { BrandEmblem } from '@/components/BrandEmblem';
import { DonutGauge, FuelSup, Sparkline, StatusDot, occupancyColor } from '@/components/KpiPrimitives';
import { classifyDelay, cleanLineLabel, shortStopName } from '@/lib/transit/interpolate';
import type { FuelKind, FullTripDetail, SelectedEntity } from '@/lib/types';

const fmtEta = (sec: number | null) =>
  sec === null ? '—' : sec < 60 ? `${sec} s` : `${Math.ceil(sec / 60)} min`;

const stopSubtitle = (name: string): string => {
  if (/^neu[-\s]?ulm\b/i.test(name)) return 'Neu-Ulm · Haltestelle';
  if (/^ulm\b/i.test(name)) return 'Ulm · Haltestelle';
  return 'Haltestelle';
};

export function EntityKpiCard({
  entity, fuelKind = 'e10', tripDetail, tripLoading = false, tripError = false, onRetryTrip, onClose, onFocusPoint,
}: {
  entity: SelectedEntity;
  fuelKind?: FuelKind;
  tripDetail?: FullTripDetail | null;
  tripLoading?: boolean;
  tripError?: boolean;
  onRetryTrip?: () => void;
  onClose: () => void;
  onFocusPoint?: (lon: number, lat: number, zoom?: number) => void;
}) {
  const [showMeta, setShowMeta] = useState(false);
  const nextStopRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    nextStopRef.current?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [tripDetail?.tripId]);

  const card = (children: React.ReactNode) => (
    <aside aria-label="Objekt-KPIs" className="glass-panel pointer-events-auto fixed bottom-9 left-3 right-16 z-30 mx-auto max-w-md rounded-2xl p-4 sm:bottom-4 sm:right-auto sm:w-[392px]">
      {children}
    </aside>
  );

  if (entity.kind === 'stop') {
    const s = entity.data;
    const departures = s.departures.slice(0, 5);
    return card(
      <>
        <Header
          title={s.shortName}
          badge={stopSubtitle(s.name)}
          leading={
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <MapPin className="h-5 w-5" />
            </div>
          }
          onClose={onClose}
        />
        {s.lines.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {s.lines.map((line) => (
              <span key={line} className="tabular rounded-lg bg-black/[0.06] px-2 py-0.5 text-xs font-bold dark:bg-white/[0.12]">{line}</span>
            ))}
          </div>
        ) : null}
        {departures.length > 0 ? (
          <div className="mt-3 space-y-1.5">
            {departures.map((dep, idx) => (
              <div
                key={`${dep.tripId}-${idx}`}
                className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs ${
                  idx === 0 ? 'bg-emerald-500/12' : 'bg-black/[0.035] dark:bg-white/[0.06]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="tabular shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-black text-white"
                    style={{ backgroundColor: dep.color || '#059669' }}
                  >
                    {cleanLineLabel(dep.line)}
                  </span>
                  <span className="truncate font-semibold">{shortStopName(dep.dest)}</span>
                  {dep.delaySec > 90 ? (
                    <span className="tabular shrink-0 rounded bg-amber-500/15 px-1 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                      +{Math.round(dep.delaySec / 60)} min
                    </span>
                  ) : null}
                </div>
                <span className={`tabular shrink-0 font-extrabold ${idx === 0 ? 'text-emerald-700 dark:text-emerald-300' : 'opacity-85'}`}>
                  in {fmtEta(dep.etaSec)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-3 rounded-xl bg-black/[0.035] px-3 py-2 text-xs opacity-65 dark:bg-white/[0.06]">
            Aktuell keine ankommende Fahrt im 8-Min-Fenster
          </div>
        )}
      </>
    );
  }

  if (entity.kind === 'vehicle') {
    const v = entity.data;
    const delay = classifyDelay(v.delaySec);
    const stops = tripDetail?.stops ?? [];
    const nextIdx = stops.findIndex((s) => s.isNext);
    const upcomingCount = stops.filter((s) => !s.passed).length;
    const finalDest = tripDetail?.destinationName || tripDetail?.headsign || v.toName;
    return card(
      <>
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="tabular inline-flex shrink-0 items-center justify-center rounded-xl px-2.5 py-1.5 text-sm font-black text-white shadow-sm" style={{ backgroundColor: v.color }}>
              {cleanLineLabel(v.line)}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-bold">{shortStopName(finalDest)}</span>
                <StatusDot mode={v.realTime ? 'live' : 'calculated'} title={v.realTime ? 'Echtzeit' : 'Fahrplan'} />
              </div>
              <div className="flex min-w-0 items-center gap-1 text-[11px] opacity-65">
                <span className="truncate">{shortStopName(tripDetail?.originName || v.fromName)}</span>
                <ArrowRight className="h-3 w-3 shrink-0" />
                <span className="truncate">{shortStopName(v.toName)}</span>
              </div>
            </div>
          </div>
          <CloseBtn onClose={onClose} />
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className={`rounded-xl px-2.5 py-2 text-center ${delay.toneClass}`}>
            <div className="text-[10px] font-semibold uppercase tracking-wide opacity-80">Status</div>
            <div className="tabular mt-0.5 text-sm font-bold">{delay.label}</div>
          </div>
          <KpiTile label="Nächster Halt" value={fmtEta(v.etaSec)} sub={shortStopName(v.toName)} />
          <KpiTile
            label={stops.length ? 'Halte' : 'Abschnitt'}
            value={stops.length ? `${upcomingCount}/${stops.length}` : `${Math.round(v.progress * 100)} %`}
            sub={stops.length ? 'verbleibend' : 'bis Halt'}
          />
        </div>

        {stops.length > 0 ? (
          <div className="no-scrollbar scroll-fade-x mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5 pr-6">
            {stops.map((s, idx) => {
              const isNext = s.isNext || (nextIdx === -1 && !s.passed && idx === stops.findIndex((x) => !x.passed));
              return (
                <button
                  key={`${s.name}-${idx}`}
                  ref={isNext ? nextStopRef : undefined}
                  type="button"
                  onClick={() => onFocusPoint?.(s.lon, s.lat, 15.2)}
                  className={`flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition ${
                    isNext
                      ? 'text-white shadow-xs'
                      : s.passed
                        ? 'bg-black/[0.04] opacity-45 hover:opacity-75 dark:bg-white/[0.06]'
                        : 'bg-black/[0.07] hover:bg-black/[0.12] dark:bg-white/[0.1] dark:hover:bg-white/[0.16]'
                  }`}
                  style={isNext ? { backgroundColor: v.color } : undefined}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: isNext ? '#ffffff' : s.passed ? '#94a3b8' : v.color }} />
                  <span className="max-w-[120px] truncate">{shortStopName(s.name)}</span>
                </button>
              );
            })}
          </div>
        ) : tripLoading ? (
          <div className="mt-3 flex items-center gap-2 rounded-full bg-black/[0.04] px-3 py-1.5 text-[11px] font-medium opacity-70 dark:bg-white/[0.06]">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-teal-500" />
            <span>Haltepunkte werden geladen …</span>
          </div>
        ) : tripError ? (
          <button
            type="button"
            onClick={onRetryTrip}
            className="mt-3 flex w-full cursor-pointer items-center justify-center rounded-full bg-rose-500/12 px-3 py-1.5 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-500/20 dark:text-rose-300"
          >
            Haltepunkte nicht verfügbar · Erneut
          </button>
        ) : null}
      </>
    );
  }

  if (entity.kind === 'parking') {
    const g = entity.data; const col = occupancyColor(g.occupancyPct); const tr = g.deltaVacantPerHour;
    return card(
      <>
        <Header title={g.name} badge={g.city === 'neu-ulm' ? 'Neu-Ulm' : 'Ulm'} dot={g.isLive ? 'live' : 'static'} onClose={onClose} />
        {g.isLive && g.occupancyPct !== null ? (
          <div className="mt-3 flex items-center gap-4">
            <DonutGauge value={g.occupancyPct} size={80} stroke={8} color={col} label={`${g.occupancyPct}%`} sublabel="belegt" />
            <div className="grid flex-1 grid-cols-2 gap-2">
              <KpiTile label="Frei" value={(g.vacant ?? 0).toLocaleString('de-DE')} sub={`von ${g.total.toLocaleString('de-DE')}`} accent={col} />
              <KpiTile
                label={g.forecastNextHourPct !== null ? 'In 1 Std' : 'Trend / h'}
                value={g.forecastNextHourPct !== null ? `${g.forecastNextHourPct} %` : tr !== null ? `${tr > 0 ? '+' : ''}${tr}` : '—'}
                sub={g.forecastNextHourPct !== null ? 'Prognose' : 'Plätze/h'}
                icon={tr ? (tr > 0 ? <ArrowUpRight className="h-3.5 w-3.5 text-emerald-500" /> : <ArrowDownRight className="h-3.5 w-3.5 text-rose-500" />) : undefined}
              />
            </div>
          </div>
        ) : (
          <div className="mt-3 flex items-center gap-4">
            <DonutGauge value={0} size={72} stroke={7} color="#64748b" label="—" sublabel="statisch" />
            <div className="grid flex-1 grid-cols-2 gap-2">
              <KpiTile label="Kapazität" value={g.total.toLocaleString('de-DE')} sub="Plätze" />
              <KpiTile label="Live-API" value="Keine" sub="Neu-Ulm" />
            </div>
          </div>
        )}
        {g.sparklinePct.length >= 2 ? (
          <div className="mt-3 flex items-center justify-between rounded-xl bg-black/[0.035] px-3 py-2 dark:bg-white/[0.06]">
            <span className="text-[11px] font-medium opacity-65">Verlauf</span>
            <Sparkline values={g.sparklinePct} width={160} height={26} color={col} />
          </div>
        ) : null}
        <MetaToggle open={showMeta} onToggle={() => setShowMeta((v) => !v)}>
          <div className="flex justify-between"><span>Quelle</span><span className="font-medium">{g.isLive ? 'parken-in-ulm.de / MobiData BW' : 'Statischer Katalog'}</span></div>
          {g.ageMinutes !== null ? <div className="flex justify-between"><span>Datenalter</span><span className="tabular font-medium">{g.ageMinutes} min</span></div> : null}
        </MetaToggle>
      </>
    );
  }

  if (entity.kind === 'fuel') {
    const s = entity.data;
    const adv = entity.advice?.[fuelKind] ?? entity.advice?.e10 ?? null;
    const rows: Array<[FuelKind, string, number | null, number | null]> = [
      ['e10', 'E10', s.e10, entity.medianE10], ['e5', 'Super E5', s.e5, entity.medianE5], ['diesel', 'Diesel', s.diesel, entity.medianDiesel],
    ];
    return card(
      <>
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandEmblem name={s.brand || s.name} size={42} fallbackKind="fuel" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <StatusDot mode={s.isOpen ? 'live' : 'offline'} />
                <h2 className="truncate text-sm font-bold">{s.brand || s.name}</h2>
                <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${s.isOpen ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-slate-500/15 opacity-70'}`}>{s.isOpen ? 'Offen' : 'Zu'}</span>
              </div>
              <div className="truncate text-[11px] opacity-65">{s.street}, {s.place}</div>
            </div>
          </div>
          <CloseBtn onClose={onClose} />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {rows.map(([k, lbl, p, med]) => {
            const d = p !== null && med !== null ? Math.round((p - med) * 100) : null;
            return (
              <div key={k} className={`rounded-xl px-2.5 py-2 ${fuelKind === k ? 'bg-orange-500/12 ring-1 ring-orange-500/50' : 'bg-black/[0.035] dark:bg-white/[0.06]'}`}>
                <div className="text-[10px] font-semibold uppercase tracking-wide opacity-60">{lbl}</div>
                <div className="mt-0.5 text-base font-bold leading-tight"><FuelSup val={p} /></div>
                <div className={`truncate text-[10px] font-semibold ${d !== null && d < 0 ? 'text-emerald-600 dark:text-emerald-400' : 'opacity-60'}`}>
                  {d === null ? 'Liter' : d === 0 ? 'Im Schnitt' : `${d > 0 ? '+' : ''}${d} ct vs. Ø`}
                </div>
              </div>
            );
          })}
        </div>
        {adv ? (
          <div className={`mt-2.5 flex items-center gap-2 rounded-xl px-3 py-2 text-[11px] font-semibold ${
            adv.action === 'now' ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' : adv.action === 'soon' ? 'bg-amber-500/12 text-amber-800 dark:text-amber-300' : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
          }`}>
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{adv.headline}</span>
          </div>
        ) : null}
      </>
    );
  }

  if (entity.kind === 'traffic') {
    const c = entity.data; const tone = c.severity === 'jam' ? '#e11d48' : c.severity === 'slow' ? '#d97706' : '#059669';
    return card(
      <>
        <Header
          title={c.label}
          badge={c.source === 'closure' ? 'Vollsperrung' : 'Live Bus-Stauradar'}
          leading={<div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white" style={{ backgroundColor: tone }}><CarFront className="h-5 w-5" /></div>}
          onClose={onClose}
        />
        <div className="mt-3 grid grid-cols-2 gap-2">
          <KpiTile label="Lage" value={c.severity === 'jam' ? 'Stau' : c.severity === 'slow' ? 'Zäh' : 'Frei'} sub="Korridor" accent={tone} />
          <KpiTile label="Verzug" value={`+${Math.round(c.delaySec / 60)} min`} sub="Echtzeit" />
        </div>
      </>
    );
  }

  if (entity.kind === 'charging') {
    const c = entity.data;
    const pct = c.availablePoints !== null && c.totalPoints > 0 ? Math.round((c.availablePoints / c.totalPoints) * 100) : 50;
    return card(
      <>
        <Header
          title={c.name}
          badge={c.operator}
          leading={<BrandEmblem name={c.operator || c.provider || c.name} size={42} fallbackKind="ev" />}
          onClose={onClose}
        />
        <div className="mt-3 flex items-center gap-4">
          <DonutGauge value={pct} size={72} stroke={7} color="#059669" label={c.availablePoints !== null ? `${c.availablePoints}/${c.totalPoints}` : `${c.totalPoints}`} sublabel="frei" />
          <div className="grid flex-1 grid-cols-2 gap-2">
            <KpiTile label="Leistung" value={c.maxKw ? `${c.maxKw} kW` : 'AC/DC'} sub="Max" />
            <KpiTile label="Typ" value={c.kind === 'sharing' ? 'Sharing' : 'E-Laden'} sub={c.kind === 'sharing' ? 'GBFS' : 'OCPDB'} />
          </div>
        </div>
      </>
    );
  }

  if (entity.kind === 'bike') {
    const b = entity.data;
    return card(
      <>
        <Header
          title={b.name}
          badge={`${b.city === 'neu-ulm' ? 'Neu-Ulm' : 'Ulm'} · ${b.kind === 'swu2go' ? 'E-Carsharing' : 'Radzähler'}`}
          dot="live"
          leading={b.kind === 'swu2go' ? <BrandEmblem name="SWU" size={42} /> : <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white"><Bike className="h-5 w-5" /></div>}
          onClose={onClose}
        />
        {b.kind === 'swu2go' ? (
          <div className="mt-3 flex items-center gap-4">
            <DonutGauge value={b.batteryPct ?? 0} size={70} stroke={7} color="#059669" label={b.batteryPct !== null ? `${b.batteryPct}%` : '—'} sublabel="Akku" />
            <div className="grid flex-1 grid-cols-2 gap-2">
              <KpiTile label="Frei" value={String(b.latestCount ?? 0)} sub="E-Autos" icon={<Zap className="h-3.5 w-3.5 text-amber-500" />} />
              <KpiTile label="Reichweite" value={b.rangeKm ? `${b.rangeKm} km` : '—'} sub="max" />
            </div>
          </div>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <KpiTile label="Räder / Tag" value={b.latestCount !== null ? b.latestCount.toLocaleString('de-DE') : '—'} sub={b.latestDate ?? 'aktuell'} accent="#0284c7" />
              <KpiTile label="7-Tage-Summe" value={b.last7Days.length ? b.last7Days.reduce((a, x) => a + x, 0).toLocaleString('de-DE') : '—'} sub="Eco-Counter" />
            </div>
            {b.last7Days.length >= 2 ? <div className="mt-3 flex items-center justify-between rounded-xl bg-black/[0.035] px-3 py-2 dark:bg-white/[0.06]"><span className="text-[11px] opacity-65">7 Tage</span><Sparkline values={b.last7Days} width={165} height={26} color="#0284c7" /></div> : null}
          </>
        )}
      </>
    );
  }

  // Uniform data-driven layout for Water, Air, Aircraft, Roadwork & IoT
  const simple =
    entity.kind === 'water'
      ? { title: `${entity.data.name} · ${entity.data.water}`, badge: `Stufe ${entity.data.floodClass}`, tiles: [
          ['Pegel', entity.data.levelCm !== null ? `${entity.data.levelCm} cm` : '—', entity.data.stageLabel, entity.data.floodClass >= 2 ? '#e11d48' : entity.data.floodClass === 1 ? '#d97706' : '#0891b2'],
          ['Abfluss', entity.data.dischargeM3s !== null ? String(entity.data.dischargeM3s).replace('.', ',') : '—', 'm³/s'],
          ['Temp', entity.data.waterTempC !== null ? `${String(entity.data.waterTempC).replace('.', ',')} °C` : '—', 'Wasser'],
        ] as [string, string, string, string?][] }
      : entity.kind === 'air'
        ? { title: entity.data.name, badge: entity.data.kind === 'radiation' ? 'BfS ODL' : entity.data.kind === 'sensebox' ? 'SenseBox' : 'Feinstaub', tiles: (entity.data.radiationUsv !== null
            ? [['Gamma', entity.data.radiationUsv.toFixed(3).replace('.', ','), 'µSv/h', '#4f46e5'], ['Bereich', entity.data.radiationUsv < 0.2 ? 'Normal' : 'Erhöht', '0,05–0,20'], ['Sonde', '1h', 'BfS']]
            : [['PM2.5', entity.data.pm25 !== null ? String(entity.data.pm25).replace('.', ',') : '—', 'µg/m³'], ['PM10', entity.data.pm10 !== null ? String(entity.data.pm10).replace('.', ',') : '—', 'µg/m³'], ['Temp', entity.data.tempC !== null ? `${String(entity.data.tempC).replace('.', ',')} °C` : '—', entity.data.humidityPct ? `${entity.data.humidityPct} % rF` : 'Luft']]
          ) as [string, string, string, string?][] }
        : entity.kind === 'aircraft'
          ? { title: entity.data.callsign, badge: entity.data.isRescue ? 'Rettung / Heli' : entity.data.aircraftType ?? 'ADS-B', tiles: [
              ['Höhe', entity.data.altitudeFt !== null ? `${Math.round(entity.data.altitudeFt * 0.3048).toLocaleString('de-DE')} m` : '—', entity.data.altitudeFt ? `${entity.data.altitudeFt.toLocaleString('de-DE')} ft` : ''],
              ['Tempo', entity.data.speedKt !== null ? `${Math.round(entity.data.speedKt * 1.852)}` : '—', 'km/h'],
              ['Kurs', `${entity.data.heading}°`, 'Heading'],
            ] as [string, string, string, string?][] }
          : entity.kind === 'roadwork'
            ? { title: entity.data.title, badge: entity.data.severity === 'nina' ? 'NINA' : entity.data.severity === 'closure' ? 'Vollsperrung' : entity.data.severity === 'autobahn' ? entity.data.road : 'Baustelle', tiles: [
                ['Strecke', entity.data.road, entity.data.severity === 'nina' ? 'BBK' : 'Verkehr'],
                ['Bis', entity.data.endIso ? new Date(entity.data.endIso).toLocaleDateString('de-DE') : 'Aktiv', 'Zeitraum'],
              ] as [string, string, string, string?][] }
            : { title: entity.data.label, badge: entity.data.category.toUpperCase(), tiles: [
                ['Messwert', entity.data.value !== null ? `${String(entity.data.value).replace('.', ',')} ${entity.data.unit}`.trim() : 'Aktiv', entity.data.secondary ?? 'Datenhub Ulm', '#0f766e'],
                ['Stand', entity.data.timestamp ? entity.data.timestamp.slice(11, 16) || entity.data.timestamp.slice(0, 10) : 'Live', 'Sensor'],
              ] as [string, string, string, string?][] };

  return card(
    <>
      <Header title={simple.title} badge={simple.badge} dot="live" onClose={onClose} />
      <div className={`mt-3 grid gap-2 ${simple.tiles.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {simple.tiles.map(([l, v, sub, accent]) => <KpiTile key={l} label={l} value={v} sub={sub} accent={accent} />)}
      </div>
    </>
  );
}

const Header = ({
  title, badge, dot, leading, onClose,
}: {
  title: string;
  badge: string;
  dot?: 'live' | 'calculated' | 'static' | 'offline';
  leading?: React.ReactNode;
  onClose: () => void;
}) => (
  <div className="flex items-start justify-between gap-2">
    <div className="flex min-w-0 items-center gap-2.5">
      {leading}
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          {dot ? <StatusDot mode={dot} /> : null}
          <h2 className="truncate text-sm font-bold tracking-tight">{title}</h2>
        </div>
        <span className="mt-0.5 block truncate text-[11px] font-medium opacity-65">{badge}</span>
      </div>
    </div>
    <CloseBtn onClose={onClose} />
  </div>
);

const CloseBtn = ({ onClose }: { onClose: () => void }) => (
  <button type="button" onClick={onClose} aria-label="Schließen" className="cursor-pointer rounded-full p-1 opacity-65 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10">
    <X className="h-4 w-4" />
  </button>
);

const KpiTile = ({ label, value, sub, accent, icon }: { label: string; value: string; sub: string; accent?: string; icon?: React.ReactNode }) => (
  <div className="min-w-0 rounded-xl bg-black/[0.035] px-2.5 py-2 dark:bg-white/[0.06]">
    <div className="truncate text-[10px] font-semibold uppercase tracking-wide opacity-60">{label}</div>
    <div className="tabular mt-0.5 flex items-center gap-0.5 text-base font-bold leading-tight" style={accent ? { color: accent } : undefined}>
      <span className="truncate">{value}</span>{icon}
    </div>
    <div className="truncate text-[10px] opacity-60">{sub}</div>
  </div>
);

const MetaToggle = ({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: React.ReactNode }) => (
  <div className="mt-2.5 border-t border-black/8 pt-2 dark:border-white/10">
    <button type="button" onClick={onToggle} className="flex w-full cursor-pointer items-center justify-between text-[11px] font-medium opacity-60 hover:opacity-100">
      <span>Datenquelle</span><ChevronDown className={`h-3.5 w-3.5 transition ${open ? 'rotate-180' : ''}`} />
    </button>
    {open ? <div className="mt-2 space-y-1 text-[11px] opacity-80">{children}</div> : null}
  </div>
);
