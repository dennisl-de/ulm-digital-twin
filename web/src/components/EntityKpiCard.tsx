'use client';

import { useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, ChevronDown, X } from 'lucide-react';
import { DonutGauge, Sparkline, StatusDot, occupancyColor } from '@/components/KpiPrimitives';
import type { SelectedEntity } from '@/lib/types';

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
  onClose,
}: {
  entity: SelectedEntity;
  onClose: () => void;
}) {
  const [showMeta, setShowMeta] = useState(false);

  return (
    <aside
      aria-label="Objekt-KPIs"
      className="glass-panel pointer-events-auto fixed bottom-3 left-3 right-3 z-30 mx-auto max-w-md rounded-2xl p-4 sm:right-auto sm:w-[360px]"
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
              dotTitle={g.isLive ? 'Live-API' : 'Statisch (keine Live-API)'}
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
                  <KpiTile
                    label="Frei"
                    value={String(g.vacant ?? 0)}
                    sub={`von ${g.total}`}
                    accent={color}
                  />
                  <KpiTile
                    label={g.forecastNextHourPct !== null ? 'In 1 Std' : 'Trend / h'}
                    value={
                      g.forecastNextHourPct !== null
                        ? `${g.forecastNextHourPct}%`
                        : trend !== null
                          ? `${trend > 0 ? '+' : ''}${trend}`
                          : '—'
                    }
                    sub={
                      g.forecastNextHourPct !== null
                        ? 'Prognose'
                        : trend !== null
                          ? 'Plätze/h'
                          : 'sammelt'
                    }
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
                <Sparkline values={g.sparklinePct} width={150} height={28} color={color} />
              </div>
            ) : null}

            <MetaToggle open={showMeta} onToggle={() => setShowMeta((v) => !v)}>
              <div className="flex justify-between">
                <span>Quelle</span>
                <span className="font-medium">{g.isLive ? 'Live-Sensor (parken-in-ulm / MobiData)' : 'Statischer Katalog'}</span>
              </div>
              {g.ageMinutes !== null ? (
                <div className="flex justify-between">
                  <span>Datenalter</span>
                  <span className="tabular font-medium">{g.ageMinutes} min</span>
                </div>
              ) : null}
              <div className="flex justify-between">
                <span>Archiv-Basis</span>
                <span className="tabular font-medium">{g.daysCollected} / 14 Tage für Prognose</span>
              </div>
            </MetaToggle>
          </>
        );
      })() : null}

      {entity.kind === 'vehicle' ? (() => {
        const v = entity.data;
        const delay = formatDelay(v.delaySec);
        const modeLabel = {
          tram: 'Tram',
          bus: 'Bus',
          regional_rail: 'Regio',
          highspeed_rail: 'Fernverkehr',
          coach: 'Fernbus',
        }[v.mode];
        return (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="tabular inline-flex shrink-0 items-center justify-center rounded-xl px-2.5 py-1.5 text-sm font-bold text-white shadow-sm"
                  style={{ backgroundColor: v.color }}
                >
                  {v.line}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-bold">{v.toName}</span>
                    <StatusDot
                      mode={v.realTime ? 'live' : 'calculated'}
                      title={v.realTime ? 'Echtzeit-Korrektur aktiv' : 'Fahrplan-Interpolation'}
                    />
                  </div>
                  <div className="flex items-center gap-1 text-[11px] opacity-60">
                    <span className="truncate">{v.fromName}</span>
                    <ArrowRight className="h-3 w-3 shrink-0" />
                    <span className="shrink-0">{modeLabel}</span>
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
                sub="ETA"
              />
              <KpiTile
                label="Abschnitt"
                value={`${Math.round(v.progress * 100)}%`}
                sub="Fortschritt"
              />
            </div>

            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${Math.max(4, Math.round(v.progress * 100))}%`, backgroundColor: v.color }}
              />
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
            <Header
              title={s.brand || s.name}
              badge={s.isOpen ? 'Offen' : 'Geschlossen'}
              dot={s.isOpen ? 'live' : 'offline'}
              onClose={onClose}
            />
            <div className="mt-3 grid grid-cols-3 gap-2">
              <KpiTile label="E10" value={`${formatPrice(s.e10)} €`} sub={deltaE10 !== null ? `${deltaE10 > 0 ? '+' : ''}${deltaE10} ct` : 'MTS-K'} />
              <KpiTile label="Super E5" value={`${formatPrice(s.e5)} €`} sub="Liter" />
              <KpiTile label="Diesel" value={`${formatPrice(s.diesel)} €`} sub="Liter" />
            </div>
            <div className="mt-2 text-[11px] opacity-60">{s.street}, {s.place}</div>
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
            <Header
              title={c.name}
              badge={c.kind === 'sharing' ? c.provider ?? 'Sharing' : 'E-Laden'}
              dot="live"
              onClose={onClose}
            />
            <div className="mt-3 flex items-center gap-4">
              <DonutGauge
                value={pct}
                size={76}
                stroke={7}
                color="#16a34a"
                label={c.availablePoints !== null ? `${c.availablePoints}/${c.totalPoints}` : `${c.totalPoints}`}
                sublabel="frei"
              />
              <div className="grid flex-1 grid-cols-2 gap-2">
                <KpiTile label="Leistung" value={c.maxKw ? `${c.maxKw} kW` : 'AC/DC'} sub="Max" />
                <KpiTile label="Betreiber" value={c.operator.slice(0, 12)} sub={c.kind === 'sharing' ? 'GBFS' : 'OCPDB'} />
              </div>
            </div>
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
              <KpiTile
                label="Pegel"
                value={w.levelCm !== null ? `${w.levelCm} cm` : '—'}
                sub={w.stageLabel.slice(0, 12)}
                accent={stageColor}
              />
              <KpiTile
                label="Abfluss"
                value={w.dischargeM3s !== null ? `${w.dischargeM3s}` : '—'}
                sub="m³/s"
              />
              <KpiTile
                label="Temp"
                value={w.waterTempC !== null ? `${w.waterTempC}°C` : '—'}
                sub="Wasser"
              />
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
                  <KpiTile label="Gamma" value={`${a.radiationUsv.toFixed(3)}`} sub="µSv/h" accent="#4f46e5" />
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
      <div className="tabular mt-0.5 flex items-center gap-0.5 text-base font-bold leading-tight" style={accent ? { color: accent } : undefined}>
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
