'use client';

import { useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bike,
  CarFront,
  ChevronDown,
  X,
  Zap,
} from 'lucide-react';
import { BrandEmblem } from '@/components/BrandEmblem';
import { DonutGauge, Sparkline, StatusDot, occupancyColor } from '@/components/KpiPrimitives';
import type { FullTripDetail, SelectedEntity } from '@/lib/types';

function formatPrice(val: number | null): string {
  if (val === null) return '—';
  return val.toFixed(3).replace('.', ',');
}

function formatDelay(sec: number): { label: string; tone: string } {
  const min = Math.round(sec / 60);
  if (min <= 1) return { label: 'Pünktlich', tone: 'text-emerald-600 bg-emerald-500/12' };
  if (min <= 4) return { label: `+${min} min`, tone: 'text-amber-600 bg-amber-500/12' };
  return { label: `+${min} min`, tone: 'text-rose-600 bg-rose-500/12' };
}

export function EntityKpiCard({
  entity,
  tripDetail,
  onClose,
}: {
  entity: SelectedEntity;
  tripDetail?: FullTripDetail | null;
  onClose: () => void;
}) {
  const [showMeta, setShowMeta] = useState(false);

  return (
    <aside
      aria-label="Objekt-KPIs"
      className="glass-panel pointer-events-auto fixed bottom-3 left-3 right-14 z-30 mx-auto max-w-md rounded-2xl p-4 sm:right-auto sm:w-[376px]"
    >
      {entity.kind === 'parking' ? (() => {
        const g = entity.data;
        const color = occupancyColor(g.occupancyPct);
        const trend = g.deltaVacantPerHour;
        return (
          <>
            <Header
              title={g.name}
              badge={g.city === 'neu-ulm' ? 'Neu-Ulm' : 'Ulm'}
              dot={g.isLive ? 'live' : 'static'}
              dotTitle={g.isLive ? 'Live-API' : 'Statisch'}
              onClose={onClose}
            />
            {g.isLive && g.occupancyPct !== null ? (
              <div className="mt-3 flex items-center gap-4">
                <DonutGauge
                  value={g.occupancyPct}
                  size={84}
                  stroke={8}
                  color={color}
                  label={`${g.occupancyPct}%`}
                  sublabel="belegt"
                />
                <div className="grid flex-1 grid-cols-2 gap-2">
                  <KpiTile label="Frei" value={String(g.vacant ?? 0)} sub={`von ${g.total}`} accent={color} />
                  <KpiTile
                    label={g.forecastNextHourPct !== null ? 'In 1 Std' : 'Trend / h'}
                    value={
                      g.forecastNextHourPct !== null
                        ? `${g.forecastNextHourPct}%`
                        : trend !== null
                          ? `${trend > 0 ? '+' : ''}${trend}`
                          : '—'
                    }
                    sub={g.forecastNextHourPct !== null ? 'Prognose' : 'Plätze/h'}
                    icon={
                      trend !== null && trend !== 0 ? (
                        trend > 0 ? (
                          <ArrowUpRight className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <ArrowDownRight className="h-3.5 w-3.5 text-rose-600" />
                        )
                      ) : undefined
                    }
                  />
                </div>
              </div>
            ) : (
              <div className="mt-3 flex items-center gap-4">
                <DonutGauge value={0} size={76} stroke={7} color="#64748b" label="—" sublabel="statisch" />
                <div className="grid flex-1 grid-cols-2 gap-2">
                  <KpiTile label="Kapazität" value={String(g.total)} sub="Plätze" />
                  <KpiTile label="Live-API" value="Keine" sub="Neu-Ulm" />
                </div>
              </div>
            )}

            {g.sparklinePct.length >= 2 ? (
              <div className="mt-3 flex items-center justify-between rounded-xl bg-black/[0.03] px-3 py-2 dark:bg-white/[0.04]">
                <span className="text-[11px] font-medium opacity-60">Verlauf</span>
                <Sparkline values={g.sparklinePct} width={160} height={28} color={color} />
              </div>
            ) : null}

            <MetaToggle open={showMeta} onToggle={() => setShowMeta((v) => !v)}>
              <div className="flex justify-between">
                <span>Quelle</span>
                <span className="font-medium">{g.isLive ? 'Live-API Ulm / MobiData' : 'Statisch'}</span>
              </div>
              {g.ageMinutes !== null ? (
                <div className="flex justify-between">
                  <span>Datenalter</span>
                  <span className="tabular font-medium">{g.ageMinutes} min</span>
                </div>
              ) : null}
            </MetaToggle>
          </>
        );
      })() : null}

      {entity.kind === 'vehicle' ? (() => {
        const v = entity.data;
        const delay = formatDelay(v.delaySec);
        const finalDest = tripDetail?.destinationName || tripDetail?.headsign || v.toName;
        const origin = tripDetail?.originName || v.fromName;
        const upcomingStops = (tripDetail?.stops ?? []).filter((s) => !s.passed);
        const totalStops = tripDetail?.stops.length ?? 0;

        return (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="tabular inline-flex shrink-0 items-center justify-center rounded-xl px-2.5 py-1.5 text-sm font-black text-white shadow-sm"
                  style={{ backgroundColor: v.color }}
                >
                  {v.line}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-bold">{finalDest}</span>
                    <StatusDot mode={v.realTime ? 'live' : 'calculated'} />
                  </div>
                  <div className="flex items-center gap-1 text-[11px] opacity-60">
                    <span className="truncate">{origin}</span>
                    <ArrowRight className="h-3 w-3 shrink-0" />
                    <span className="shrink-0">Nächster: {v.toName}</span>
                  </div>
                </div>
              </div>
              <CloseBtn onClose={onClose} />
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className={`rounded-xl px-2.5 py-2 text-center ${delay.tone}`}>
                <div className="text-[10px] font-semibold uppercase tracking-wide opacity-75">Status</div>
                <div className="tabular mt-0.5 text-sm font-bold">{delay.label}</div>
              </div>
              <KpiTile
                label="Nächster Halt"
                value={v.etaSec >= 60 ? `${Math.ceil(v.etaSec / 60)} min` : `${v.etaSec} s`}
                sub={v.toName.slice(0, 12)}
              />
              <KpiTile
                label="Halte"
                value={totalStops > 0 ? `${upcomingStops.length}/${totalStops}` : `${Math.round(v.progress * 100)}%`}
                sub={totalStops > 0 ? 'verbleibend' : 'Abschnitt'}
              />
            </div>

            {/* Compact horizontal stop timeline along the full line */}
            {tripDetail && tripDetail.stops.length > 0 ? (
              <div className="no-scrollbar mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {tripDetail.stops.map((s, idx) => (
                  <div
                    key={`${s.name}-${idx}`}
                    className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      s.passed
                        ? 'bg-black/[0.04] opacity-45 dark:bg-white/[0.05]'
                        : 'bg-black/[0.06] dark:bg-white/[0.09]'
                    }`}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: s.passed ? '#94a3b8' : v.color }}
                    />
                    <span className="max-w-[110px] truncate">{s.name.replace(/^Ulm |^Neu-Ulm /, '')}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </>
        );
      })() : null}

      {entity.kind === 'traffic' ? (() => {
        const c = entity.data;
        const tone = c.severity === 'jam' ? '#e11d48' : c.severity === 'slow' ? '#d97706' : '#059669';
        return (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white" style={{ backgroundColor: tone }}>
                  <CarFront className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold">{c.label}</div>
                  <div className="text-[11px] opacity-60">
                    {c.source === 'closure' ? 'Vollsperrung' : 'Live Bus-Stauradar'}
                  </div>
                </div>
              </div>
              <CloseBtn onClose={onClose} />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <KpiTile
                label="Lage"
                value={c.severity === 'jam' ? 'Stau' : c.severity === 'slow' ? 'Zäh' : 'Frei'}
                sub="Korridor"
                accent={tone}
              />
              <KpiTile label="Verzug" value={`+${Math.round(c.delaySec / 60)} min`} sub="Echtzeit" />
            </div>
          </>
        );
      })() : null}

      {entity.kind === 'fuel' ? (() => {
        const s = entity.data;
        const deltaE10 =
          s.e10 !== null && entity.medianE10 !== null
            ? Math.round((s.e10 - entity.medianE10) * 100)
            : null;
        return (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <BrandEmblem name={s.brand || s.name} size={42} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <StatusDot mode={s.isOpen ? 'live' : 'offline'} />
                    <h2 className="truncate text-sm font-bold">{s.brand || s.name}</h2>
                  </div>
                  <div className="truncate text-[11px] opacity-60">{s.street}, {s.place}</div>
                </div>
              </div>
              <CloseBtn onClose={onClose} />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <KpiTile
                label="E10"
                value={`${formatPrice(s.e10)} €`}
                sub={deltaE10 !== null ? `${deltaE10 > 0 ? '+' : ''}${deltaE10} ct` : 'Liter'}
              />
              <KpiTile label="Super E5" value={`${formatPrice(s.e5)} €`} sub="Liter" />
              <KpiTile label="Diesel" value={`${formatPrice(s.diesel)} €`} sub="Liter" />
            </div>
          </>
        );
      })() : null}

      {entity.kind === 'charging' ? (() => {
        const c = entity.data;
        const pct =
          c.availablePoints !== null && c.totalPoints > 0
            ? Math.round((c.availablePoints / c.totalPoints) * 100)
            : 50;
        return (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <BrandEmblem name={c.operator || c.provider || c.name} size={42} />
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-bold">{c.name}</h2>
                  <div className="truncate text-[11px] opacity-60">{c.operator}</div>
                </div>
              </div>
              <CloseBtn onClose={onClose} />
            </div>
            <div className="mt-3 flex items-center gap-4">
              <DonutGauge
                value={pct}
                size={76}
                stroke={7}
                color="#059669"
                label={c.availablePoints !== null ? `${c.availablePoints}/${c.totalPoints}` : `${c.totalPoints}`}
                sublabel="frei"
              />
              <div className="grid flex-1 grid-cols-2 gap-2">
                <KpiTile label="Leistung" value={c.maxKw ? `${c.maxKw} kW` : 'AC/DC'} sub="Max" />
                <KpiTile label="Typ" value={c.kind === 'sharing' ? 'Sharing' : 'E-Laden'} sub={c.kind === 'sharing' ? 'GBFS' : 'OCPDB'} />
              </div>
            </div>
          </>
        );
      })() : null}

      {entity.kind === 'bike' ? (() => {
        const b = entity.data;
        return (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                {b.kind === 'swu2go' ? (
                  <BrandEmblem name="SWU" size={42} />
                ) : (
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white">
                    <Bike className="h-5 w-5" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <StatusDot mode="live" />
                    <h2 className="truncate text-sm font-bold">{b.name}</h2>
                  </div>
                  <div className="text-[11px] opacity-60">
                    {b.city === 'neu-ulm' ? 'Neu-Ulm' : 'Ulm'} · {b.kind === 'swu2go' ? 'E-Carsharing' : 'Radzähler'}
                  </div>
                </div>
              </div>
              <CloseBtn onClose={onClose} />
            </div>

            {b.kind === 'swu2go' ? (
              <div className="mt-3 flex items-center gap-4">
                <DonutGauge
                  value={b.batteryPct ?? 0}
                  size={74}
                  stroke={7}
                  color="#059669"
                  label={b.batteryPct !== null ? `${b.batteryPct}%` : '—'}
                  sublabel="Akku"
                />
                <div className="grid flex-1 grid-cols-2 gap-2">
                  <KpiTile label="Frei" value={String(b.latestCount ?? 0)} sub="E-Autos" icon={<Zap className="h-3.5 w-3.5 text-amber-500" />} />
                  <KpiTile label="Reichweite" value={b.rangeKm ? `${b.rangeKm} km` : '—'} sub="max" />
                </div>
              </div>
            ) : (
              <>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <KpiTile label="Räder / Tag" value={b.latestCount !== null ? String(b.latestCount) : '—'} sub={b.latestDate ?? 'aktuell'} accent="#0284c7" />
                  <KpiTile
                    label="7-Tage-Summe"
                    value={b.last7Days.length ? b.last7Days.reduce((a, x) => a + x, 0).toLocaleString('de-DE') : '—'}
                    sub="Eco-Counter"
                  />
                </div>
                {b.last7Days.length >= 2 ? (
                  <div className="mt-3 flex items-center justify-between rounded-xl bg-black/[0.03] px-3 py-2 dark:bg-white/[0.04]">
                    <span className="text-[11px] font-medium opacity-60">7 Tage</span>
                    <Sparkline values={b.last7Days} width={165} height={28} color="#0284c7" />
                  </div>
                ) : null}
              </>
            )}
          </>
        );
      })() : null}

      {entity.kind === 'water' ? (() => {
        const w = entity.data;
        const stageColor = w.floodClass >= 2 ? '#e11d48' : w.floodClass === 1 ? '#d97706' : '#0891b2';
        return (
          <>
            <Header title={`${w.name} · ${w.water}`} badge={`Stufe ${w.floodClass}`} dot="live" onClose={onClose} />
            <div className="mt-3 grid grid-cols-3 gap-2">
              <KpiTile label="Pegel" value={w.levelCm !== null ? `${w.levelCm} cm` : '—'} sub={w.stageLabel.slice(0, 12)} accent={stageColor} />
              <KpiTile label="Abfluss" value={w.dischargeM3s !== null ? `${w.dischargeM3s}` : '—'} sub="m³/s" />
              <KpiTile label="Temp" value={w.waterTempC !== null ? `${w.waterTempC}°C` : '—'} sub="Wasser" />
            </div>
          </>
        );
      })() : null}

      {entity.kind === 'air' ? (() => {
        const a = entity.data;
        return (
          <>
            <Header
              title={a.name}
              badge={a.kind === 'radiation' ? 'BfS ODL' : a.kind === 'sensebox' ? 'SenseBox' : 'Feinstaub'}
              dot="live"
              onClose={onClose}
            />
            <div className="mt-3 grid grid-cols-3 gap-2">
              {a.radiationUsv !== null ? (
                <>
                  <KpiTile label="Gamma" value={a.radiationUsv.toFixed(3)} sub="µSv/h" accent="#4f46e5" />
                  <KpiTile label="Bereich" value={a.radiationUsv < 0.2 ? 'Normal' : 'Erhöht'} sub="0,05–0,20" />
                  <KpiTile label="Sonde" value="1h" sub="BfS" />
                </>
              ) : (
                <>
                  <KpiTile label="PM2.5" value={a.pm25 !== null ? `${a.pm25}` : '—'} sub="µg/m³" />
                  <KpiTile label="PM10" value={a.pm10 !== null ? `${a.pm10}` : '—'} sub="µg/m³" />
                  <KpiTile label="Temp" value={a.tempC !== null ? `${a.tempC}°C` : '—'} sub={a.humidityPct ? `${a.humidityPct}% rF` : 'Luft'} />
                </>
              )}
            </div>
          </>
        );
      })() : null}

      {entity.kind === 'aircraft' ? (() => {
        const ac = entity.data;
        return (
          <>
            <Header
              title={ac.callsign}
              badge={ac.isRescue ? 'Rettung / Heli' : ac.aircraftType ?? 'ADS-B'}
              dot="live"
              onClose={onClose}
            />
            <div className="mt-3 grid grid-cols-3 gap-2">
              <KpiTile label="Höhe" value={ac.altitudeFt !== null ? `${Math.round(ac.altitudeFt * 0.3048)} m` : '—'} sub={ac.altitudeFt ? `${ac.altitudeFt} ft` : ''} />
              <KpiTile label="Tempo" value={ac.speedKt !== null ? `${Math.round(ac.speedKt * 1.852)}` : '—'} sub="km/h" />
              <KpiTile label="Kurs" value={`${ac.heading}°`} sub="Heading" />
            </div>
          </>
        );
      })() : null}

      {entity.kind === 'roadwork' ? (() => {
        const r = entity.data;
        const badge =
          r.severity === 'nina'
            ? 'NINA'
            : r.severity === 'closure'
              ? 'Vollsperrung'
              : r.severity === 'autobahn'
                ? r.road
                : 'Baustelle';
        return (
          <>
            <Header title={r.title} badge={badge} dot="live" onClose={onClose} />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <KpiTile label="Strecke" value={r.road} sub={r.severity === 'nina' ? 'BBK' : 'Verkehr'} />
              <KpiTile label="Bis" value={r.endIso ? r.endIso.slice(0, 10) : 'Aktiv'} sub="Zeitraum" />
            </div>
          </>
        );
      })() : null}

      {entity.kind === 'iot' ? (() => {
        const n = entity.data;
        return (
          <>
            <Header title={n.label} badge={n.category.toUpperCase()} dot="live" onClose={onClose} />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <KpiTile
                label="Messwert"
                value={n.value !== null ? `${n.value} ${n.unit}`.trim() : 'Aktiv'}
                sub={n.secondary ?? 'Datenhub Ulm'}
                accent="#0f766e"
              />
              <KpiTile
                label="Stand"
                value={n.timestamp ? n.timestamp.slice(11, 16) || n.timestamp.slice(0, 10) : 'Live'}
                sub="Sensor"
              />
            </div>
          </>
        );
      })() : null}
    </aside>
  );
}

function Header({
  title,
  badge,
  dot,
  dotTitle,
  onClose,
}: {
  title: string;
  badge: string;
  dot: 'live' | 'calculated' | 'static' | 'offline';
  dotTitle?: string;
  onClose: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <StatusDot mode={dot} title={dotTitle} />
          <h2 className="truncate text-sm font-bold tracking-tight">{title}</h2>
        </div>
        <span className="mt-0.5 inline-block text-[11px] font-medium opacity-60">{badge}</span>
      </div>
      <CloseBtn onClose={onClose} />
    </div>
  );
}

function CloseBtn({ onClose }: { onClose: () => void }) {
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label="Schließen"
      className="cursor-pointer rounded-full p-1 opacity-60 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
    >
      <X className="h-4 w-4" />
    </button>
  );
}

function KpiTile({
  label,
  value,
  sub,
  accent,
  icon,
}: {
  label: string;
  value: string;
  sub: string;
  accent?: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl bg-black/[0.035] px-2.5 py-2 dark:bg-white/[0.045]">
      <div className="text-[10px] font-semibold uppercase tracking-wide opacity-55">{label}</div>
      <div
        className="tabular mt-0.5 flex items-center gap-0.5 text-base font-bold leading-tight"
        style={accent ? { color: accent } : undefined}
      >
        <span>{value}</span>
        {icon}
      </div>
      <div className="truncate text-[10px] opacity-55">{sub}</div>
    </div>
  );
}

function MetaToggle({
  open,
  onToggle,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-2.5 border-t border-black/8 pt-2 dark:border-white/10">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full cursor-pointer items-center justify-between text-[11px] font-medium opacity-55 hover:opacity-90"
      >
        <span>Datenquelle</span>
        <ChevronDown className={`h-3.5 w-3.5 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open ? <div className="mt-2 space-y-1 text-[11px] opacity-75">{children}</div> : null}
    </div>
  );
}
