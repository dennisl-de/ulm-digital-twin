import type { MapLayerVisibility, TwinSnapshot } from '@/lib/types';

export type MapFocus = 'overview' | 'parking' | 'roads' | 'transit'
  | 'electric' | 'water' | 'climate' | 'bikes' | 'events';

const focusLayers: Record<MapFocus, (keyof MapLayerVisibility)[]> = {
  overview: ['parking', 'baustellen', 'autobahn'],
  parking: ['parking'],
  roads: ['baustellen', 'autobahn'],
  transit: ['transit'],
  electric: ['evChargers', 'sharing'],
  water: ['water'],
  climate: ['climate'],
  bikes: ['bikeCounters'],
  events: ['events'],
};

export function layersForFocus(focus: MapFocus, terrain3d = false): MapLayerVisibility {
  const has = (key: keyof MapLayerVisibility) => focusLayers[focus].includes(key);
  return {
    parking: has('parking'), baustellen: has('baustellen'), autobahn: has('autobahn'),
    evChargers: has('evChargers'), sharing: has('sharing'), water: has('water'),
    climate: has('climate'), bikeCounters: has('bikeCounters'), events: has('events'),
    transit: has('transit'), aircraft: false, streetView: false, terrain3d,
  };
}

export type PointKind = 'charger' | 'sharing' | 'bike' | 'event' | 'gauge' | 'transit';

export interface MapPoint {
  id: string;
  kind: PointKind;
  title: string;
  subtitle?: string;
  lat: number;
  lon: number;
  rows: { label: string; value: string }[];
  sourceUrl?: string;
  state?: 'available' | 'occupied' | 'unknown';
  events?: NonNullable<TwinSnapshot['cityEvents']>;
}

export const pointLayers: Record<PointKind, keyof MapLayerVisibility> = {
  charger: 'evChargers', sharing: 'sharing', bike: 'bikeCounters',
  event: 'events', gauge: 'water', transit: 'transit',
};

const hndLocations: Record<string, [number, number]> = {
  // LHP GeoJSON station coordinates and HND station 11526000 (ETRS89 / UTM 32N).
  '10026293': [48.3891, 9.9866],
  '11405000': [48.3709, 9.9877],
  '11526000': [48.398644, 9.964812],
};

const eventPlaces = [
  {
    label: 'Münsterplatz', names: ['münsterplatz', 'münsterplatz ulm', 'münsterplatzlöwenbrunnen'],
    lat: 48.3983076, lon: 9.9910180, sourceUrl: 'https://www.openstreetmap.org/relation/3875083',
  },
  {
    label: 'Eissportanlage Donaubad', names: ['eissportanlage des donaubad', 'donaubad eissportanlage'],
    lat: 48.3844769, lon: 9.9847571, sourceUrl: 'https://www.openstreetmap.org/way/753041983',
  },
];

const vehicleLabels = { car: 'Auto', bike: 'Fahrrad', scooter: 'E-Scooter', cargo_bike: 'Lastenrad' };

export const mapNumber = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });

function measure(value: number | null, unit: string) {
  return value == null ? '–' : `${mapNumber.format(value)} ${unit}`;
}

export function buildMapPoints(snapshot: TwinSnapshot): MapPoint[] {
  const points: MapPoint[] = [];

  for (const site of snapshot.evChargers?.locations ?? []) {
    points.push({
      id: `charger:${site.id}`, kind: 'charger', lat: site.lat, lon: site.lon,
      title: site.name || site.address || 'Ladestandort',
      subtitle: [site.operator, site.address === site.name ? null : site.address, site.city]
        .filter(Boolean).join(' · '),
      state: site.availableCount > 0 ? 'available' : site.occupiedCount > 0 ? 'occupied' : 'unknown',
      rows: [
        { label: 'Frei gemeldet', value: `${site.availableCount} von ${site.totalEvses}` },
        { label: 'Belegt', value: String(site.occupiedCount) },
        { label: 'Außer Betrieb', value: String(site.outOfOrderCount) },
        { label: 'Status offen', value: String(site.unknownCount) },
        { label: 'Max. Leistung', value: measure(site.maxPowerKw, 'kW') },
      ],
    });
  }

  for (const station of snapshot.sharing?.stations ?? []) {
    points.push({
      id: `sharing:${station.id}`, kind: 'sharing', lat: station.lat, lon: station.lon,
      title: station.name, subtitle: `${station.provider} · ${vehicleLabels[station.vehicleType]}`,
      rows: [
        { label: 'Fahrzeuge frei', value: String(station.vehiclesAvailable ?? '–') },
        { label: 'Stellplätze frei', value: String(station.docksAvailable ?? '–') },
      ],
    });
  }

  for (const counter of snapshot.bikeCounters ?? []) {
    if (counter.lat == null || counter.lon == null) continue;
    points.push({
      id: `bike:${counter.id}`, kind: 'bike', lat: counter.lat, lon: counter.lon,
      title: counter.name, subtitle: counter.city === 'ulm' ? 'Ulm' : 'Neu-Ulm',
      sourceUrl: counter.sourceUrl,
      rows: [
        { label: 'Heute', value: String(counter.todayCount ?? '–') },
        { label: 'Gestern', value: String(counter.yesterdayCount ?? '–') },
        ...counter.last7Days.map(({ date, count }) => ({
          label: `${date.slice(8, 10)}.${date.slice(5, 7)}.`, value: mapNumber.format(count),
        })),
        ...(counter.note ? [{ label: 'Hinweis', value: counter.note }] : []),
      ],
    });
  }

  for (const [index, place] of eventPlaces.entries()) {
    const events = (snapshot.cityEvents ?? []).filter(({ venue }) =>
      place.names.includes(venue.trim().toLowerCase()));
    if (events.length === 0) continue;
    points.push({
      id: `event:${index}`, kind: 'event', title: place.label,
      lat: place.lat, lon: place.lon, sourceUrl: place.sourceUrl, rows: [], events,
    });
  }

  for (const gauge of snapshot.hndGauges ?? []) {
    const location = hndLocations[gauge.id];
    if (!location || snapshot.floodGauges.some((item) =>
      item.name.toLowerCase() === gauge.name.toLowerCase()
        && item.water.toLowerCase() === gauge.water.toLowerCase())) continue;
    points.push({
      id: `gauge:${gauge.id}`, kind: 'gauge', lat: location[0], lon: location[1],
      title: `Pegel ${gauge.name}`, subtitle: gauge.water, sourceUrl: gauge.stationUrl,
      rows: [
        { label: 'Wasserstand', value: measure(gauge.waterLevelCm, 'cm') },
        { label: 'Abfluss', value: measure(gauge.dischargeM3s, 'm³/s') },
        { label: 'Gemessen', value: gauge.measuredAtText },
      ],
    });
  }

  for (const hub of snapshot.transit.hubs) {
    points.push({
      id: `transit:${hub.stopNumber}`, kind: 'transit', lat: hub.lat, lon: hub.lon,
      title: hub.name, subtitle: 'SWU · Nächste Abfahrten',
      rows: hub.departures.slice(0, 5).map((departure) => ({
        label: departure.routeName,
        value: `${departure.direction} · ${Math.max(0, Math.ceil(departure.countdownSec / 60))} min`,
      })),
    });
  }

  return points;
}
