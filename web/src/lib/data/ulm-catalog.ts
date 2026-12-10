import type {
  CameraPreset,
  CameraPresetId,
  DestinationId,
  DestinationMeta,
  OriginPoint,
  ParkingCity,
  ParkingFacilityType,
  ParkingZone,
} from '@/lib/types';

export const ULM_CENTER = {
  lat: 48.3965,
  lon: 9.9945,
} as const;

export const CAMERA_PRESETS: Record<CameraPresetId, CameraPreset> = {
  muenster: {
    id: 'muenster',
    label: 'Ulmer Münster',
    lat: 48.3985,
    lon: 9.9918,
    zoom: 15.2,
    pitch: 56,
    bearing: -18,
  },
  donau: {
    id: 'donau',
    label: 'Donau & Herdbrücke',
    lat: 48.3955,
    lon: 9.9945,
    zoom: 14.3,
    pitch: 52,
    bearing: 24,
  },
  'neu-ulm': {
    id: 'neu-ulm',
    label: 'Neu-Ulm Glacis',
    lat: 48.3935,
    lon: 10.0018,
    zoom: 15.0,
    pitch: 54,
    bearing: -28,
  },
  uni: {
    id: 'uni',
    label: 'Uni & Eselsberg',
    lat: 48.4228,
    lon: 9.9565,
    zoom: 14.4,
    pitch: 50,
    bearing: 15,
  },
  autobahn: {
    id: 'autobahn',
    label: 'A7 / A8 Korridor',
    lat: 48.428,
    lon: 10.04,
    zoom: 11.4,
    pitch: 42,
    bearing: 0,
  },
};

export const ULM_DESTINATIONS: Record<DestinationId, DestinationMeta> = {
  muenster: {
    id: 'muenster',
    name: 'Münsterplatz & Altstadt',
    shortName: 'Münsterplatz',
    subtitle: 'Ulm Zentrum, Weihnachtsmarkt & Einkaufen',
    city: 'ulm',
    lat: 48.3985,
    lon: 9.9918,
    preferredHubNumber: 1002,
  },
  bahnhof: {
    id: 'bahnhof',
    name: 'Hauptbahnhof & Sedelhöfe',
    shortName: 'Hauptbahnhof',
    subtitle: 'Ulm Hbf, ZOB & Bahnhofstraße',
    city: 'ulm',
    lat: 48.3994,
    lon: 9.9842,
    preferredHubNumber: 1008,
  },
  'neu-ulm': {
    id: 'neu-ulm',
    name: 'Neu-Ulm Zentrum & Glacis',
    shortName: 'Neu-Ulm / Glacis',
    subtitle: 'Petrusplatz, Glacis-Galerie & Bahnhof NU',
    city: 'neu-ulm',
    lat: 48.3936,
    lon: 10.0012,
    preferredHubNumber: 1700,
  },
  ccu: {
    id: 'ccu',
    name: 'Congress Centrum & Donau',
    shortName: 'CCU / Donau',
    subtitle: 'Maritim, Donauhalle & Oststadt',
    city: 'ulm',
    lat: 48.4009,
    lon: 10.0037,
    preferredHubNumber: 1050,
  },
  uni: {
    id: 'uni',
    name: 'Universität & Science Park',
    shortName: 'Uni / Science Park',
    subtitle: 'Oberer Eselsberg & Klinikum',
    city: 'ulm',
    lat: 48.4224,
    lon: 9.9565,
    preferredHubNumber: 1240,
  },
};

export const ORIGIN_PRESETS: OriginPoint[] = [
  {
    id: 'preset-nu-zup',
    label: 'Neu-Ulm Zentrum / ZUP',
    subtitle: 'Bahnhof Neu-Ulm & Glacis',
    lat: 48.39206,
    lon: 10.00328,
    kind: 'preset',
  },
  {
    id: 'preset-nu-wiley',
    label: 'Neu-Ulm Wiley / HNU',
    subtitle: 'Hochschule & ratiopharm arena',
    lat: 48.37954,
    lon: 10.00894,
    kind: 'preset',
  },
  {
    id: 'preset-wiblingen',
    label: 'Ulm-Wiblingen',
    subtitle: 'Pranger / Kloster',
    lat: 48.3605,
    lon: 9.9852,
    kind: 'preset',
  },
  {
    id: 'preset-soeflingen',
    label: 'Ulm-Söflingen',
    subtitle: 'Gemeindeplatz (Tram 1)',
    lat: 48.3991,
    lon: 9.9517,
    kind: 'preset',
  },
  {
    id: 'preset-boefingen',
    label: 'Ulm-Böfingen',
    subtitle: 'Oststadt / Tram 1',
    lat: 48.427,
    lon: 10.0258,
    kind: 'preset',
  },
  {
    id: 'preset-eselsberg',
    label: 'Eselsberg / Universität',
    subtitle: 'Wissenschaftsstadt (Tram 2)',
    lat: 48.42202,
    lon: 9.95663,
    kind: 'preset',
  },
  {
    id: 'preset-senden',
    label: 'Senden / B28 (Süd)',
    subtitle: 'Anfahrt über B28 / Neu-Ulm',
    lat: 48.32329,
    lon: 10.05037,
    kind: 'preset',
  },
  {
    id: 'preset-langenau',
    label: 'Langenau / A7 (Nord-Ost)',
    subtitle: 'Anfahrt über B19 / A7',
    lat: 48.497,
    lon: 10.119,
    kind: 'preset',
  },
];

export interface StaticGarageMeta {
  parkenInUlmId: number;
  name: string;
  address: string;
  zone: ParkingZone;
  type: ParkingFacilityType;
  lat: number;
  lon: number;
  nearestStopNumber: number;
  nearestStopName: string;
  note?: string;
}

export const ULM_GARAGE_CATALOG: Record<number, StaticGarageMeta> = {
  1: {
    parkenInUlmId: 1,
    name: 'Am Rathaus',
    address: 'Neue Straße, 89073 Ulm',
    zone: 'zentrum',
    type: 'underground',
    lat: 48.39725,
    lon: 9.99093,
    nearestStopNumber: 1002,
    nearestStopName: 'Rathaus Ulm',
  },
  2: {
    parkenInUlmId: 2,
    name: 'Salzstadel',
    address: 'Salzstadelgasse 14, 89073 Ulm',
    zone: 'zentrum',
    type: 'underground',
    lat: 48.40113,
    lon: 9.99016,
    nearestStopNumber: 1010,
    nearestStopName: 'Theater',
  },
  3: {
    parkenInUlmId: 3,
    name: 'Deutschhaus',
    address: 'Friedrich-Ebert-Straße 8, 89073 Ulm',
    zone: 'bahnhof',
    type: 'car_park',
    lat: 48.39809,
    lon: 9.98472,
    nearestStopNumber: 1008,
    nearestStopName: 'Hauptbahnhof',
  },
  4: {
    parkenInUlmId: 4,
    name: 'Fischerviertel',
    address: 'Schwilmengasse 1, 89073 Ulm',
    zone: 'zentrum',
    type: 'underground',
    lat: 48.39658,
    lon: 9.98828,
    nearestStopNumber: 1350,
    nearestStopName: 'Ehinger Tor',
  },
  5: {
    parkenInUlmId: 5,
    name: 'CCU Nord',
    address: 'Wichernstraße, 89073 Ulm',
    zone: 'oststadt',
    type: 'underground',
    lat: 48.40163,
    lon: 10.00243,
    nearestStopNumber: 1050,
    nearestStopName: 'Willy-Brandt-Platz',
  },
  6: {
    parkenInUlmId: 6,
    name: 'CCU Süd',
    address: 'Basteistraße 40, 89073 Ulm',
    zone: 'oststadt',
    type: 'underground',
    lat: 48.40031,
    lon: 10.00494,
    nearestStopNumber: 1050,
    nearestStopName: 'Willy-Brandt-Platz',
  },
  7: {
    parkenInUlmId: 7,
    name: 'Theater',
    address: 'Herbert-von-Karajan-Platz 1, 89073 Ulm',
    zone: 'zentrum',
    type: 'underground',
    lat: 48.40075,
    lon: 9.9855,
    nearestStopNumber: 1010,
    nearestStopName: 'Theater',
    note: 'Kleine Tiefgarage — abends/bei Vorstellungen oft voll oder geschlossen.',
  },
  8: {
    parkenInUlmId: 8,
    name: 'Am Bahnhof',
    address: 'Bahnhofplatz 8, 89073 Ulm',
    zone: 'bahnhof',
    type: 'underground',
    lat: 48.39823,
    lon: 9.98426,
    nearestStopNumber: 1008,
    nearestStopName: 'Hauptbahnhof',
  },
  9: {
    parkenInUlmId: 9,
    name: 'Frauenstraße',
    address: 'Rosengasse 21, 89073 Ulm',
    zone: 'zentrum',
    type: 'car_park',
    lat: 48.40104,
    lon: 9.99601,
    nearestStopNumber: 1050,
    nearestStopName: 'Willy-Brandt-Platz',
  },
  10: {
    parkenInUlmId: 10,
    name: 'Kornhaus',
    address: 'Kornhausplatz 1, 89073 Ulm',
    zone: 'zentrum',
    type: 'car_park',
    lat: 48.40095,
    lon: 9.99455,
    nearestStopNumber: 1002,
    nearestStopName: 'Rathaus Ulm',
    note: 'Kleines Objekt (70 Plätze) — zeitweise eingeschränkt/geschlossen.',
  },
  13: {
    parkenInUlmId: 13,
    name: 'Sedelhöfe',
    address: 'Keltergasse 7, 89073 Ulm',
    zone: 'bahnhof',
    type: 'underground',
    lat: 48.40011,
    lon: 9.98597,
    nearestStopNumber: 1008,
    nearestStopName: 'Hauptbahnhof',
  },
};

export interface StaticNeuUlmGarage {
  id: string;
  name: string;
  address: string;
  type: ParkingFacilityType;
  lat: number;
  lon: number;
  total: number;
  nearestStopNumber: number;
  nearestStopName: string;
  note: string;
}

export const NEU_ULM_STATIC_GARAGES: StaticNeuUlmGarage[] = [
  {
    id: 'nu-glacis',
    name: 'Glacis-Galerie (Neu-Ulm)',
    address: 'Bahnhofstraße 1, 89231 Neu-Ulm',
    type: 'car_park',
    lat: 48.3935,
    lon: 10.0043,
    total: 1100,
    nearestStopNumber: 1700,
    nearestStopName: 'Neu-Ulm ZUP',
    note: 'Großparkhaus (1.100 Plätze) — keine offene Live-API.',
  },
  {
    id: 'nu-brueckenhaus',
    name: 'Brückenhaus (Neu-Ulm)',
    address: 'Insel 13, 89231 Neu-Ulm',
    type: 'car_park',
    lat: 48.39562,
    lon: 9.9977,
    total: 156,
    nearestStopNumber: 1708,
    nearestStopName: 'Petrusplatz',
    note: 'An der Herdbrücke (~6 Min über die Donau zum Rathaus Ulm) — ohne Live-API.',
  },
  {
    id: 'nu-petrusplatz',
    name: 'Tiefgarage Petrusplatz',
    address: 'Hermann-Köhl-Straße 10, 89231 Neu-Ulm',
    type: 'underground',
    lat: 48.39415,
    lon: 9.9988,
    total: 118,
    nearestStopNumber: 1708,
    nearestStopName: 'Petrusplatz',
    note: 'Zentrale Neu-Ulmer Tiefgarage — keine offene Live-API.',
  },
  {
    id: 'nu-edwin-scharff',
    name: 'Edwin-Scharff-Haus',
    address: 'Silcherstraße 48, 89231 Neu-Ulm',
    type: 'park_and_ride',
    lat: 48.3923,
    lon: 9.9918,
    total: 294,
    nearestStopNumber: 1708,
    nearestStopName: 'Petrusplatz',
    note: 'Donauufer Neu-Ulm (~9 Min zu Fuß Richtung Ulmer Altstadt) — ohne Live-API.',
  },
  {
    id: 'nu-suedstadtbogen',
    name: 'Tiefgarage Südstadtbogen',
    address: 'Von-Hünefeld-Straße 2, 89231 Neu-Ulm',
    type: 'underground',
    lat: 48.3915,
    lon: 10.0003,
    total: 68,
    nearestStopNumber: 1700,
    nearestStopName: 'Neu-Ulm ZUP',
    note: 'Am Bahnhof Neu-Ulm / ZUP — keine offene Live-API.',
  },
];

export interface StaticTransitHub {
  stopNumber: number;
  stopCode: string;
  name: string;
  city: ParkingCity;
  lat: number;
  lon: number;
}

export const SWU_KEY_HUBS: StaticTransitHub[] = [
  { stopNumber: 1008, stopCode: 'HBF', name: 'Hauptbahnhof', city: 'ulm', lat: 48.39935, lon: 9.98421 },
  { stopNumber: 1350, stopCode: 'EHI', name: 'Ehinger Tor', city: 'ulm', lat: 48.39471, lon: 9.98103 },
  { stopNumber: 1002, stopCode: 'RATH', name: 'Rathaus Ulm', city: 'ulm', lat: 48.39755, lon: 9.99347 },
  { stopNumber: 1010, stopCode: 'THEA', name: 'Theater', city: 'ulm', lat: 48.40129, lon: 9.98766 },
  { stopNumber: 1050, stopCode: 'WBPL', name: 'Willy-Brandt-Platz', city: 'ulm', lat: 48.40258, lon: 10.00114 },
  { stopNumber: 1240, stopCode: 'UNIS', name: 'Universität Süd', city: 'ulm', lat: 48.42202, lon: 9.95663 },
  { stopNumber: 1700, stopCode: 'ZUP', name: 'Neu-Ulm ZUP', city: 'neu-ulm', lat: 48.39206, lon: 10.00328 },
  { stopNumber: 1708, stopCode: 'PETR', name: 'Petrusplatz (NU)', city: 'neu-ulm', lat: 48.39464, lon: 9.99817 },
  { stopNumber: 1743, stopCode: 'HONU', name: 'Hochschule Neu-Ulm', city: 'neu-ulm', lat: 48.37954, lon: 10.00894 },
];

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function estimateWalkMinutes(straightLineMeters: number): number {
  return Math.max(1, Math.round((straightLineMeters * 1.25) / 75));
}

export function estimateDriveMinutes(straightLineMeters: number): number {
  const roadKm = (straightLineMeters * 1.32) / 1000;
  const avgKmh = roadKm <= 3 ? 26 : roadKm <= 8 ? 36 : 48;
  return Math.max(2, Math.round((roadKm / avgKmh) * 60 + 2));
}

export function estimateTransitRideMinutes(straightLineMeters: number): number {
  const routeKm = (straightLineMeters * 1.28) / 1000;
  return Math.max(4, Math.round((routeKm / 19) * 60));
}

export function buildGoogleMapsDirectionsUrl(
  destLat: number,
  destLon: number,
  origin?: { lat: number; lon: number } | null,
  travelmode: 'driving' | 'transit' | 'walking' | 'bicycling' = 'driving'
): string {
  const params = new URLSearchParams({
    api: '1',
    destination: `${destLat.toFixed(5)},${destLon.toFixed(5)}`,
    travelmode,
  });
  if (origin) {
    params.set('origin', `${origin.lat.toFixed(5)},${origin.lon.toFixed(5)}`);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export const SWU_NETWORK_2027_START = '2027-01-01';
export const SWU_NETWORK_2027_URL =
  'https://www.swu.de/privatkunden/produkte-leistungen/nahverkehr/swu-verkehr-neues-stadtliniennetz-in-ulm-neu-ulm';

export const SWU_PARK_AND_RIDE_2027 = [
  { id: 'science-park-ii', name: 'P+R Science Park II', line: '2', stopNumber: 1249 },
  { id: 'kuhberg-schulzentrum', name: 'P+R Kuhberg Schulzentrum', line: '2', stopNumber: 1390 },
  { id: 'donauhalle-stockmahd', name: 'P+R Donauhalle / Stockmahd', line: '1', stopNumber: 1054 },
] as const;

export const FREE_SATURDAY_2027_LABEL = 'Heute kostenlos Bus & Bahn fahren (Waben 10/20)';

const berlinDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getBerlinDate(date: Date): string {
  return berlinDate.format(date);
}

const freeSaturdays2027 = new Set([
  '2027-01-02', '2027-01-09', '2027-01-16', '2027-01-23', '2027-01-30',
  '2027-02-06', '2027-02-13', '2027-02-20', '2027-02-27',
]);

export function isFreeSaturday2027(date: Date): boolean {
  return Number.isFinite(date.getTime()) && freeSaturdays2027.has(getBerlinDate(date));
}
