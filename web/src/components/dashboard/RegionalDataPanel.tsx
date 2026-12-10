import type { TwinLens, TwinSnapshot } from '@/lib/types';

const chargingLabels = {
  available: 'Verfügbar',
  occupied: 'Belegt',
  out_of_service: 'Außer Betrieb',
  unknown: 'Status unbekannt',
};

export function RegionalOverview({ snapshot }: { snapshot: TwinSnapshot }) {
  const { regional } = snapshot;
  const cameras = regional?.traffic?.items.filter((item) => item.kind === 'webcam') ?? [];
  const stations = regional?.rivers?.gauges.length ?? snapshot.floodGauges.length;
  const climate = regional?.observations?.climate.length ?? snapshot.airQuality.sensors.length;

  return (
    <details className="mt-2 border-t border-slate-400/40 pt-1.5">
      <summary className="cursor-pointer rounded-sm font-semibold underline underline-offset-2">
        Regionaldaten
        {climate > 0 && <span className="font-normal"> · {climate} Klima-Messreihen</span>}
      </summary>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt>Verkehr</dt><dd>{snapshot.roadworks.length} Baustellen · {snapshot.autobahn.length} A7/A8-Meldungen</dd>
        <dt>Webcams</dt><dd>{cameras.length ? `${cameras.length} auf der Karte` : 'Kein Standbild verfügbar'}</dd>
        <dt>Flüsse</dt><dd>{stations ? `${stations} Pegelstationen` : 'Keine Pegeldaten verfügbar'}</dd>
        <dt>Klima</dt><dd>{climate ? `${climate} Messreihen` : 'Keine Messreihen verfügbar'}</dd>
        <dt>Radzählung</dt><dd>{regional?.observations?.bikes.length
          ? `${regional.observations.bikes.length} Zählstellen` : 'Zählwerte ausstehend'}</dd>
        <dt>Sharing &amp; Laden</dt><dd>{regional?.mobility?.features.length
          ? `${regional.mobility.features.length} Standorte` : 'Standortdaten ausstehend'}</dd>
        <dt>Veranstaltungen</dt><dd>{regional?.events?.events.length
          ? `${regional.events.events.length} Einträge` : 'Keine bestätigten Einträge'}</dd>
      </dl>
    </details>
  );
}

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
      <section className={`${cardBase} mb-3 space-y-3 p-4 text-xs`}>
        <div>
          <h2 className="mb-1 text-sm font-bold">A7/A8 · Regionale Verkehrsmeldungen</h2>
          {snapshot.autobahn.length > 0 ? (
            <ul className="space-y-1">
              {snapshot.autobahn.slice(0, 6).map((incident) => (
                <li key={incident.id}>{incident.road} · {incident.title}</li>
              ))}
            </ul>
          ) : <p>Aktuell keine regionalen Autobahnmeldungen verfügbar.</p>}
        </div>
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
        {readings.length === 0 && (
          snapshot.floodGauges.length > 0 ? (
            <ul className="space-y-1">
              {snapshot.floodGauges.map((gauge) => (
                <li key={gauge.id}>{gauge.water} · {gauge.name} · {gauge.stateClassName}</li>
              ))}
            </ul>
          ) : <p>Aktuell keine Pegelmeldungen verfügbar.</p>
        )}
        {readings.length === 0 && snapshot.floodGauges.length > 0 && (
          <p>Das Hochwasserportal meldet Warnstufen. Wasserstand und Abfluss sind hier noch offen.</p>
        )}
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
    const readings = observations?.climate.length
      ? observations.climate
      : snapshot.airQuality.sensors.map((sensor) => ({
          station_id: String(sensor.id), source: 'Sensor.Community',
          temperature_c: sensor.temperatureC, pm25: sensor.pm25, pm10: sensor.pm10,
        }));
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
        <p>
          {readings.length} Klima-Messreihen
          {observations?.climate.length ? ` · Stand ${new Intl.DateTimeFormat('de-DE', {
            timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short',
          }).format(new Date(observations.generatedAtIso))} Uhr` : ''}
        </p>
        {readings.length > 0 && (
          <ul className="space-y-1">
            {readings.slice(0, 6).map((reading) => (
              <li key={`${reading.source}:${reading.station_id}`}>
                <strong>{reading.source} · {reading.station_id}</strong>
                {' · '}{reading.temperature_c ?? '–'} °C
                {' · '}PM2,5 {reading.pm25 ?? '–'} · PM10 {reading.pm10 ?? '–'} µg/m³
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  return null;
}
