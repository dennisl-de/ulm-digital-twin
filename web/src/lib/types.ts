export type LayerId =
  | 'transit' | 'traffic' | 'parking' | 'fuel' | 'charging' | 'bikes'
  | 'water' | 'air' | 'weather' | 'airspace' | 'roadworks' | 'iot';

export type VehicleMode = 'tram' | 'bus' | 'regional_rail' | 'highspeed_rail' | 'coach';
export type FuelKind = 'e10' | 'e5' | 'diesel';
export type DelayLevel = 'on_time' | 'minor' | 'major';

export interface StressDriver {
  id: string;
  label: string;
  points: number;
  maxPoints: number;
  tone: string;
}

export interface VehicleSegment {
  id: string; tripId: string; mode: VehicleMode; line: string; color: string;
  fromName: string; toName: string; depMs: number; arrMs: number;
  delaySec: number; realTime: boolean; coords: [number, number][];
}

export interface LiveVehiclesResponse {
  updatedAtIso: string;
  source: 'transitous' | 'swu-fallback';
  windowStartMs: number;
  windowEndMs: number;
  realTimeRatio: number;
  counts: Record<VehicleMode, number>;
  segments: VehicleSegment[];
}

export interface TripStopPoint {
  name: string; lat: number; lon: number;
  timeIso: string | null; delaySec: number; passed: boolean; isNext?: boolean;
}

export interface FullTripDetail {
  tripId: string; line: string; mode: VehicleMode; color: string;
  headsign: string; originName: string; destinationName: string;
  coords: [number, number][]; stops: TripStopPoint[];
}

export interface TransitStopDeparture {
  tripId: string;
  line: string;
  color: string;
  dest: string;
  etaSec: number;
  delaySec: number;
}

export interface TransitStopItem {
  id: string;
  name: string;
  shortName: string;
  lat: number;
  lon: number;
  lines: string[];
  isHub: boolean;
  departures: TransitStopDeparture[];
  nextEtaSec: number | null;
  nextLine: string | null;
  nextColor: string | null;
  nextDest: string | null;
}

export interface InterpolatedVehicle {
  id: string; tripId: string; mode: VehicleMode; line: string; color: string;
  fromName: string; toName: string; lon: number; lat: number;
  bearing: number; progress: number; etaSec: number; delaySec: number; realTime: boolean;
}

export interface TrafficCorridorItem {
  id: string; label: string; severity: 'free' | 'slow' | 'jam';
  delaySec: number; source: 'bus-radar' | 'autobahn' | 'closure';
  lat: number; lon: number; coords: [number, number][];
}

export interface BikeItem {
  id: string; name: string; city: 'ulm' | 'neu-ulm'; kind: 'counter' | 'swu2go';
  lat: number; lon: number; latestCount: number | null; latestDate: string | null;
  last7Days: number[]; batteryPct: number | null; rangeKm: number | null;
}

export interface ParkingGarageItem {
  id: string; name: string; city: 'ulm' | 'neu-ulm'; lat: number; lon: number;
  total: number; vacant: number | null; occupancyPct: number | null;
  status: 'open' | 'closed' | 'static'; isLive: boolean; ageMinutes: number | null;
  deltaVacantPerHour: number | null; forecastNextHourPct: number | null;
  daysCollected: number; sparklinePct: number[];
}

export interface FuelStationItem {
  id: string; name: string; brand: string; street: string; place: string;
  lat: number; lon: number; isOpen: boolean;
  e5: number | null; e10: number | null; diesel: number | null;
}

export interface FuelAdvice {
  action: 'now' | 'soon' | 'wait'; headline: string;
  bestHour: number; worstHour: number;
  currentMedian: number | null; currentCheapest: number | null; expectedBestPrice: number | null;
  potentialSavingsCt: number; savingsPer50L: number;
  modelMode: 'ulm_weekly' | 'ulm_hourly' | 'mtsk_baseline';
  collectedHours: number; collectedDays: number;
  curve24h: { hour: number; price: number; isMeasured: boolean }[];
}

export interface ChargingStationItem {
  id: string; name: string; operator: string; lat: number; lon: number;
  totalPoints: number; availablePoints: number | null; maxKw: number | null;
  kind: 'ev' | 'sharing'; provider?: string;
}

export interface WaterGaugeItem {
  id: string; name: string; water: string; lat: number; lon: number;
  levelCm: number | null; dischargeM3s: number | null;
  floodClass: number; stageLabel: string; waterTempC: number | null;
  updatedAt: string | null; isLive: boolean;
}

export interface AirStationItem {
  id: string; name: string; kind: 'pm' | 'radiation' | 'sensebox';
  lat: number; lon: number; pm25: number | null; pm10: number | null;
  radiationUsv: number | null; tempC: number | null; humidityPct: number | null;
  updatedAt: string | null;
}

export interface WeatherHourPoint {
  timeIso: string; hourLabel: string; tempC: number;
  rainProbPct: number; rainMm: number; windKmh: number; icon: string;
}

export interface WeatherLayerPayload {
  updatedAtIso: string;
  tempC: number | null; feelsLikeC: number | null; humidityPct: number | null;
  windKmh: number | null; precipitationMm: number | null;
  condition: string; icon: string; aqiEu: number | null; uvIndex: number | null;
  rainProbNext2h: number | null;
  radarHost: string | null; radarPath: string | null; radarTimeIso: string | null;
  radarFrames: { timeIso: string; path: string }[];
  hourly: WeatherHourPoint[];
}

export interface AircraftItem {
  hex: string; callsign: string; lat: number; lon: number;
  altitudeFt: number | null; speedKt: number | null; heading: number;
  aircraftType: string | null; isRescue: boolean;
}

export interface RoadworkItem {
  id: string; title: string; road: string;
  severity: 'closure' | 'restriction' | 'autobahn' | 'nina';
  lat: number; lon: number; startIso: string | null; endIso: string | null;
  description: string; coords?: [number, number][];
}

export interface IotItem {
  id: string; label: string;
  category: 'climate' | 'road' | 'air' | 'crowd' | 'bike' | 'event' | 'energy';
  lat: number; lon: number; value: number | null; unit: string;
  secondary: string | null; timestamp: string | null;
}

export interface FeedMeta {
  id: string; label: string;
  status: 'live' | 'cached' | 'key_required' | 'static' | 'offline';
  count: number; license: string; updatedAtIso: string | null;
}

export interface LayerResponse {
  layer: LayerId;
  updatedAtIso: string;
  status: 'live' | 'cached' | 'key_required' | 'error';
  meta: FeedMeta[];
  traffic?: { state: 'frei' | 'zaeh' | 'stau'; busAvgDelaySec: number; corridors: TrafficCorridorItem[] };
  parking?: ParkingGarageItem[];
  fuel?: {
    medianE5: number | null; medianE10: number | null; medianDiesel: number | null;
    cheapestE5: number | null; cheapestE10: number | null; cheapestDiesel: number | null;
    stations: FuelStationItem[];
    advice: Partial<Record<FuelKind, FuelAdvice | null>>;
  };
  charging?: ChargingStationItem[];
  bikes?: BikeItem[];
  water?: WaterGaugeItem[];
  air?: { aqiEu: number | null; pm25Mean: number | null; odlMeanUsv: number | null; stations: AirStationItem[] };
  weather?: WeatherLayerPayload;
  airspace?: AircraftItem[];
  roadworks?: RoadworkItem[];
  iot?: {
    energy: {
      spotPriceCtKwh: number | null; spotPriceEurMwh: number | null;
      renewableSharePct: number | null; solarGw: number | null; windGw: number | null;
    };
    nodes: IotItem[];
  };
}

export interface CityPulseResponse {
  updatedAtIso: string;
  briefing: string;
  stressScore: number;
  stressLabel: 'Entspannt' | 'Lebhaft' | 'Voll' | 'Stau';
  stressDrivers: StressDriver[];
  parking: { vacant: number; total: number; occupancyPct: number; liveGarages: number };
  transit: { punctualPct: number | null; avgDelaySec: number | null; activeVehicles: number };
  traffic: { state: 'frei' | 'zaeh' | 'stau'; busAvgDelaySec: number; roadworksCount: number; autobahnCount: number };
  weather: {
    tempC: number | null; windKmh: number | null; condition: string;
    icon: string; aqiEu: number | null; rainProbNext2h: number | null;
  };
  fuel: {
    cheapestE10: number | null;
    medianE10: number | null;
    bestHour: number | null;
    savingsCt: number;
    action: 'now' | 'soon' | 'wait' | null;
  } | null;
  alerts: { ninaCount: number; maxFloodClass: number };
  feeds: FeedMeta[];
}

export interface AnalyticsPayload {
  generatedAtIso: string;
  archive: {
    totalSnapshots: number; totalParquetBytes: number;
    firstSnapshotIso: string | null; lastSnapshotIso: string | null;
    rowCounts: Record<string, number>;
    files: { path: string; bytes: number }[];
  };
  parking: {
    garages: Record<string, {
      id: string; name: string; latestVacant: number; total: number; latestOccupancyPct: number;
      deltaVacantPerHour: number | null; forecastNextHourPct: number | null;
      daysCollected: number; forecastMinDays: number; sparklinePct: number[];
    }>;
    series: { ts: string; vacant: number; total: number; occupancyPct: number }[];
  };
  transit: {
    ulm: { avgPunctualPct: number | null; avgDelaySec: number | null };
    neuUlm: { avgPunctualPct: number | null; avgDelaySec: number | null };
    hubs: {
      stopCode: string; stopName: string; city: string; samples: number;
      avgPunctualPct: number | null; avgDelaySec: number | null; maxDelaySec: number;
    }[];
    series: { ts: string; punctualPct: number | null; avgDelaySec: number | null; busDelaySec: number | null }[];
  };
  environment: {
    series: {
      ts: string; tempC: number | null; pm25: number | null; aqiEu: number | null;
      paxWifi: number | null; waterTempC: number | null;
      spotPriceEurMwh: number | null; renewablePct: number | null; odlMeanUsv: number | null;
    }[];
  };
  fuel: {
    latest?: {
      updatedAtIso: string | null; stationCount: number; openCount: number;
      medianE10: number | null; medianE5: number | null; medianDiesel: number | null;
      cheapestE10: number | null; cheapestE5: number | null; cheapestDiesel: number | null;
      spreadE10Ct: number | null; spreadDieselCt: number | null;
    } | null;
    series: { ts: string; e10: number | null; e5?: number | null; diesel: number | null; minE10?: number | null; minDiesel?: number | null }[];
    hourlyCurve: { hour: number; e10: number | null; e5?: number | null; diesel: number | null; samples?: number }[];
    weekdayCurve?: { weekday: number; label: string; e10: number | null; e5?: number | null; diesel: number | null; samples: number }[];
    cheapestOpen?: { id: string; name: string; brand: string; street: string; place: string; isOpen: boolean; e10: number | null; e5: number | null; diesel: number | null }[];
    byBrand?: { brand: string; count: number; avgE10: number | null; avgE5: number | null; avgDiesel: number | null }[];
    advice?: Partial<Record<FuelKind, FuelAdvice | null>>;
  };
  rail: {
    series: { ts: string; station: string; punctualPct: number | null; avgDelayMin: number | null; cancelled: number }[];
  };
}

export type SelectedEntity =
  | { kind: 'vehicle'; data: InterpolatedVehicle }
  | { kind: 'stop'; data: TransitStopItem }
  | { kind: 'traffic'; data: TrafficCorridorItem }
  | { kind: 'parking'; data: ParkingGarageItem }
  | {
      kind: 'fuel'; data: FuelStationItem;
      medianE10: number | null; medianE5: number | null; medianDiesel: number | null;
      advice: Partial<Record<FuelKind, FuelAdvice | null>>;
    }
  | { kind: 'charging'; data: ChargingStationItem }
  | { kind: 'bike'; data: BikeItem }
  | { kind: 'water'; data: WaterGaugeItem }
  | { kind: 'air'; data: AirStationItem }
  | { kind: 'aircraft'; data: AircraftItem }
  | { kind: 'roadwork'; data: RoadworkItem }
  | { kind: 'iot'; data: IotItem };
