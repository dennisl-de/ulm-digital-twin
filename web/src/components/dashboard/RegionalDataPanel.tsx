import type { TwinLens, TwinSnapshot } from '@/lib/types';

const chargingLabels = {
  available: 'Verfügbar',
  occupied: 'Belegt',
  out_of_service: 'Außer Betrieb',
  unknown: 'Status unbekannt',
};

export function RegionalDataPanel({ snapshot, lens, cardBase }: {
  snapshot: TwinSnapshot;
  lens: TwinLens;
  cardBase: string;
}) {
  const { regional } = snapshot;
  if (lens === 'mobility') {
    const sites = regional?.mobility?.features ?? [];
    const events = regional?.events?.events ?? [];
    return (
      <section className={`${cardBase} mt-3 space-y-3 p-4 text-xs`}>
        <div>
          <h2 className="mb-1 text-sm font-bold">Sharing &amp; Ladepunkte</h2>
          {sites.length === 0 ? <p>Aktuell keine verifizierten Standortdaten verfügbar.</p> : (
            <ul className="space-y-1">
              {sites.slice(0, 8).map(({ properties: site }) => (
                <li key={site.id}>
                  {site.name} · {site.kind === 'charging'
                    ? chargingLabels[site.status ?? 'unknown']
                    : site.available === null ? 'Belegung unbekannt' : `${site.available} verfügbar`}
                </li>
              ))}
            </ul>
          )}
          {regional?.mobility?.chargingAvailable !== true && <p>Live-Status der Ladepunkte ausstehend.</p>}
        </div>
        <div>
          <h2 className="mb-1 text-sm font-bold">Veranstaltungen</h2>
          {events.length === 0 ? <p>Aktuell keine Veranstaltung aus den angebundenen Quellen.</p> : (
            <ul className="space-y-1">
              {events.slice(0, 6).map((event) => (
                <li key={event.id}>
                  <a className="underline" href={event.source_url}>{event.title}</a>
                  {' · '}{event.venue_name}{' · '}
                  {new Intl.DateTimeFormat('de-DE', {
                    timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short',
                  }).format(new Date(event.start_iso))}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    );
  }

  if (lens === 'water') {
    const readings = regional?.rivers?.gauges ?? [];
    return (
      <section className={`${cardBase} mt-3 space-y-2 p-4 text-xs`}>
        <h2 className="text-sm font-bold">Regionale Pegelmesswerte</h2>
        {readings.length === 0 && <p>Aktuell keine Messwert-Snapshots verfügbar.</p>}
        {readings.map((gauge) => (
          <p key={gauge.id}>
            <strong>{gauge.water} · {gauge.name}</strong>
            {' · '}{gauge.waterLevelCm ?? '–'} cm · {gauge.dischargeM3s ?? '–'} m³/s
            {' · '}{gauge.waterTemperatureC ?? '–'} °C
          </p>
        ))}
      </section>
    );
  }

  if (lens === 'climate') {
    const observations = regional?.observations;
    return (
      <section className={`${cardBase} mt-3 space-y-2 p-4 text-xs`}>
        <h2 className="text-sm font-bold">Fahrradzähler &amp; Stadtklima</h2>
        {observations?.bikes.length ? (
          <ul className="space-y-1">
            {observations.bikes.map((counter) => (
              <li key={`${counter.city}:${counter.station_id}`}>
                {counter.city === 'ulm' ? 'Ulm' : 'Neu-Ulm'} · {counter.station_id}
                {' · '}{counter.count_hour ?? '–'} pro Stunde · {counter.count_day ?? '–'} am Messtag
              </li>
            ))}
          </ul>
        ) : <p>Aktuell keine bestätigten Fahrrad-Zählwerte.</p>}
        <p>{observations?.climate.length ?? 0} Klima-Messreihen mit aktuellem Snapshot.</p>
      </section>
    );
  }

  return null;
}
