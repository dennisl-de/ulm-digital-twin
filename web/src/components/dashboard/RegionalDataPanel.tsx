import type { TwinLens, TwinSnapshot } from '@/lib/types';

const countFormat = new Intl.NumberFormat('de-DE');
const eventDateTime = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short',
});
const eventDay = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', dateStyle: 'short',
});

export function RegionalOverview({ snapshot }: { snapshot: TwinSnapshot }) {
  const { regional } = snapshot;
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
        <dt>Flüsse</dt><dd>{stations ? `${stations} Pegelstationen` : 'Keine Pegeldaten verfügbar'}</dd>
        <dt>Klima</dt><dd>{climate ? `${climate} Messreihen` : 'Keine Messreihen verfügbar'}</dd>
        <dt>Radzählung</dt><dd>{snapshot.bikeCounters?.some((counter) => counter.status === 'ok')
          ? `${snapshot.bikeCounters.filter((counter) => counter.status === 'ok').length} Zählstellen` : 'Zählwerte ausstehend'}</dd>
        <dt>Sharing &amp; Laden</dt><dd>{snapshot.evChargers || snapshot.sharing
          ? `${(snapshot.evChargers?.totalLocations ?? 0) + (snapshot.sharing?.stations.length ?? 0)} Standorte` : 'Standortdaten ausstehend'}</dd>
        <dt>Veranstaltungen</dt><dd>{snapshot.cityEvents?.length
          ? `${snapshot.cityEvents.length} Einträge` : 'Keine bestätigten Einträge'}</dd>
      </dl>
    </details>
  );
}

export function RegionalDataPanel({ snapshot, lens, cardBase, showRoads = true }: {
  snapshot: TwinSnapshot;
  lens: TwinLens;
  cardBase: string;
  showRoads?: boolean;
}) {
  const { regional } = snapshot;
  if (lens === 'mobility') {
    const { evChargers, sharing } = snapshot;
    const unknownEvses = evChargers?.locations.reduce((sum, site) => sum + site.unknownCount, 0) ?? 0;
    const events = snapshot.cityEvents?.filter((event) => event.isMajorTrafficEvent) ?? [];
    return (
      <section className={`${cardBase} mb-3 space-y-3 p-4 text-xs`}>
        {showRoads && <div>
          <h2 className="mb-1 text-sm font-bold">A7/A8 · Regionale Verkehrsmeldungen</h2>
          {snapshot.autobahn.length > 0 ? (
            <ul className="space-y-1">
              {snapshot.autobahn.slice(0, 6).map((incident) => (
                <li key={incident.id}>{incident.road} · {incident.title}</li>
              ))}
            </ul>
          ) : <p>Aktuell keine regionalen Autobahnmeldungen verfügbar.</p>}
        </div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <h2 className="mb-1 text-sm font-bold">E-Ladesäulen</h2>
            {evChargers ? (
              <>
                <p><strong>{countFormat.format(evChargers.availableEvses)}</strong> von {countFormat.format(evChargers.totalEvses)} Ladepunkten frei gemeldet</p>
                <p className="mt-1 opacity-75">
                  {evChargers.totalLocations} Standorte
                  {unknownEvses > 0 && ` · ${countFormat.format(unknownEvses)} ohne Belegungsstatus`}
                </p>
              </>
            ) : <p>Ladepunktdaten derzeit nicht verfügbar.</p>}
          </div>
          <div>
            <h2 className="mb-1 text-sm font-bold">Sharing</h2>
            {!sharing ? <p>Sharing-Daten derzeit nicht verfügbar.</p> : sharing.status === 'empty'
              ? <p>Keine Sharing-Angebote im Kartenausschnitt gemeldet.</p> : (
                <>
                  <p><strong>{sharing.totalAvailableVehicles}</strong> verfügbare Fahrzeuge · {sharing.stations.length} Stationen</p>
                  <p className="mt-1 opacity-75">{[...new Set(sharing.providers.map((provider) => provider.name))].join(' · ')}</p>
                </>
              )}
          </div>
        </div>
        <div>
          <h2 className="mb-1 text-sm font-bold">Kommende Großevents</h2>
          {events.length ? (
            <ul className="divide-y divide-slate-400/30">
              {events.slice(0, 6).map((event) => (
                <li key={event.id} className="py-2">
                  <a className="font-semibold underline underline-offset-2" href={event.sourceUrl}
                    target="_blank" rel="noopener noreferrer">{event.title}</a>
                  <p className="mt-0.5">
                    {event.startDate ? (event.startDate.length === 10 ? eventDay : eventDateTime)
                      .format(new Date(event.startDate)) : 'Termin offen'}
                    {event.venue && ` · ${event.venue}`}
                  </p>
                  {event.trafficHint && <p className="mt-0.5 opacity-75">{event.trafficHint}</p>}
                </li>
              ))}
            </ul>
          ) : <p>Keine bevorstehenden Großevents gemeldet.</p>}
        </div>
      </section>
    );
  }

  if (lens === 'water' && !snapshot.hndGauges?.length) {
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
        <h2 className="text-sm font-bold">Stadtklima</h2>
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
