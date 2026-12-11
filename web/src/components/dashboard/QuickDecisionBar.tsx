import { RegionalOverview } from './RegionalDataPanel';
import { FREE_SATURDAY_2027_LABEL, isFreeSaturday2027 } from '@/lib/data/ulm-catalog';
import { buildQuickDecision } from '@/lib/analytics/stress-index';
import type { QuickDecisionAlert, RankedParking, StressLevel, TwinSnapshot } from '@/lib/types';

const stressStyle: Record<StressLevel, { label: string; color: string }> = {
  entspannt: { label: 'Entspannt', color: 'bg-emerald-100 text-emerald-900' },
  belebt: { label: 'Belebt', color: 'bg-yellow-100 text-yellow-950' },
  angespannt: { label: 'Angespannt', color: 'bg-orange-100 text-orange-950' },
  peak: { label: 'Hochlast', color: 'bg-red-100 text-red-950' },
};

const alertLabel: Record<QuickDecisionAlert['kind'], string> = {
  nina: 'Warnung',
  road: 'Verkehr',
  event: 'Großevent',
};

export function QuickDecisionBar({
  dark,
  snapshot,
  rankedParking,
}: {
  dark: boolean;
  snapshot: TwinSnapshot;
  rankedParking: RankedParking[];
}) {
  const { recommendation, alerts } = buildQuickDecision(snapshot, rankedParking);
  const { stressIndex } = snapshot;
  const stress = stressIndex.confidence === 'unavailable'
    ? { label: 'Unbekannt', color: 'bg-slate-200 text-slate-900' }
    : stressStyle[stressIndex.level];

  return (
    <aside
      aria-label="Aktuelle Lage und Mobilitätsempfehlung"
      className={`mb-3 rounded-2xl border px-3 py-2.5 text-xs ${
        dark ? 'border-slate-700 bg-slate-950 text-slate-100' : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold">
          Stadtstress{' '}
          <span className={`inline-flex rounded-full px-2 py-0.5 tabular-nums ${stress.color}`}>
            {stressIndex.confidence === 'unavailable' ? stress.label : `${stressIndex.score}/100 · ${stress.label}`}
          </span>
        </p>

      </div>
      <p className="mt-1 break-words"><span className="font-semibold">Tipp:</span> {recommendation}</p>
      {isFreeSaturday2027(new Date(snapshot.generatedAtIso)) && (
        <p className="mt-1 rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-900">
          {FREE_SATURDAY_2027_LABEL}
        </p>
      )}
      {alerts.length > 0 ? (
        <ol aria-label="Akute Störungen" className="mt-1 space-y-0.5">
          {alerts.map((alert) => (
            <li
              key={`${alert.kind}:${alert.id}`}
              title={alert.title}
              className="truncate"
            >
              <span className="font-semibold">{alertLabel[alert.kind]}: </span>
              {alert.title}
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-1">Keine akuten Meldungen in den verfügbaren Daten.</p>
      )}
      <RegionalOverview snapshot={snapshot} />
    </aside>
  );
}
