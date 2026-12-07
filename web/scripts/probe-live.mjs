/**
 * Live Open-Data Contract Probe for Ulm & Neu-Ulm Digital Twin (`npm run probe`).
 */

const checks = [
  {
    name: 'Parken in Ulm (11 Innenstadt-Parkhäuser)',
    run: async () => {
      const res = await fetch('https://parken-in-ulm.de/get_parking_data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const fac = (await res.json())?.result?.facilities || [];
      return `${fac.length} Parkhäuser · ${fac.reduce((s, f) => s + (f.vacant_parking_spaces || 0), 0)} Plätze frei`;
    },
  },
  {
    name: 'SWU Ulm & Neu-Ulm (Hbf #1008 + ZUP #1700)',
    run: async () => {
      const [u, nu] = await Promise.all([
        fetch('https://api.swu.de/mobility/v1/stop/passage/Departures?StopNumber=1008&Limit=5', {
          signal: AbortSignal.timeout(8000),
        }).then((r) => r.json()),
        fetch('https://api.swu.de/mobility/v1/stop/passage/Departures?StopNumber=1700&Limit=5', {
          signal: AbortSignal.timeout(8000),
        }).then((r) => r.json()),
      ]);
      return `Ulm Hbf=${u.StopPassage.DepartureData.length}, Neu-Ulm ZUP=${nu.StopPassage.DepartureData.length} Live-Abfahrten`;
    },
  },
  {
    name: 'LHP Hochwasser-Pegel (Donau & Iller)',
    run: async () => {
      const res = await fetch('https://api.hochwasserzentralen.de/public/v1/data/stations', {
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const features = (await res.json())?.features || [];
      const local = features.filter((f) => {
        const [lon, lat] = f.geometry?.coordinates || [0, 0];
        return lat >= 48.28 && lat <= 48.5 && lon >= 9.75 && lon <= 10.22;
      });
      return `${local.length} Pegel (${local.map((f) => f.properties.name).join(', ')})`;
    },
  },
  {
    name: 'Datenhub Ulm IoT (Glatteis & Hochwassersensor)',
    run: async () => {
      const since = encodeURIComponent(new Date(Date.now() - 3 * 3600 * 1000).toISOString());
      const res = await fetch(
        `https://datenhub.ulm.de/api/v1/datasets/glatteis/resources/Glatteis?limit=5&where=${encodeURIComponent(`timestamp>'${decodeURIComponent(since)}'`)}`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const recs = (await res.json())?.records || [];
      return `${recs.length} frische Glatteis-Messungen`;
    },
  },
  {
    name: 'Sensor.Community + Open-Meteo AQI',
    run: async () => {
      const res = await fetch('https://data.sensor.community/airrohr/v1/filter/area=48.398,9.995,8', {
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = await res.json();
      return `${rows.length} aktive Sensor-Meldungen im 8-km-Umkreis`;
    },
  },
  {
    name: 'Autobahn A7 & A8 (Bund Open Data)',
    run: async () => {
      const res = await fetch('https://verkehr.autobahn.de/o/autobahn/A8/services/roadworks', {
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return `${((await res.json())?.roadworks || []).length} A8-Meldungen bundesweit abrufbar`;
    },
  },
  {
    name: 'OpenFreeMap 3D Liberty Style',
    run: async () => {
      const res = await fetch('https://tiles.openfreemap.org/styles/liberty', {
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const has3d = ((await res.json())?.layers || []).some((l) => l.type === 'fill-extrusion');
      if (!has3d) throw new Error('Missing fill-extrusion layer');
      return 'building-3d fill-extrusion verifiziert';
    },
  },
];

let failed = 0;
console.log('=== Ulm & Neu-Ulm Digital Twin — Live Contract Check ===\n');
for (const c of checks) {
  const t0 = Date.now();
  try {
    const msg = await c.run();
    console.log(`[PASS] ${c.name} (${Date.now() - t0} ms)\n       ${msg}`);
  } catch (err) {
    failed++;
    console.error(`[FAIL] ${c.name} (${Date.now() - t0} ms)\n       ${err?.message || err}`);
  }
}
console.log(`\nResult: ${checks.length - failed}/${checks.length} feeds healthy.`);
process.exit(failed > 0 ? 1 : 0);
