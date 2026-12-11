import type { TwinSnapshot } from '@/lib/types';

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

export function RegionalClimatePanel({ snapshot, cardBase }: {
  snapshot: TwinSnapshot;
  cardBase: string;
}) {
  const { regional } = snapshot;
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
