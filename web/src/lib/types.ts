import type {
  BikeCounterSummary, CityEventItem, EvChargerSummary, HndGaugeReading, SharingSummary,
} from '@/lib/feeds/regional-snapshots';
export type {
  BikeCounterSummary, CityEventItem, EvChargerLocation, EvChargerSummary, SharingSummary,
} from '@/lib/feeds/regional-snapshots';
import type { RegionalSnapshots } from '@/lib/feeds/regional';

export type TwinLens = 'mobility' | 'water' | 'climate' | 'mining';
export type MapTheme = 'dark' | 'daylight' | 'satellite';
export type DestinationId = 'muenster' | 'bahnhof' | 'neu-ulm' | 'ccu' | 'uni';
export type CameraPresetId = 'muenster' | 'donau' | 'neu-ulm' | 'uni' | 'autobahn';
export type RouteProfile = 'driving' | 'cycling' | 'walking';

export interface RouteDestination {
  id: string;
  label: string;
  shortName: string;
  subtitle?: string;
  lat: number;
  lon: number;
  city?: 'ulm' | 'neu-ulm';
  presetId?: DestinationId;
  preferredHubNumber?: number;
  kind: 'preset' | 'search' | 'map-click' | 'garage';
}

export interface StreetRouteResult {
  profile: RouteProfile;
  provider: 'openrouteservice' | 'osrm-fallback';
  distanceMeters: number;
  durationSeconds: number;
  coordinates: [number, number][];
}

export interface RoadworkFeature {
  id: string;
  source: string;
  road: string;
  title: string;
  description: string;
  severity: 'closure' | 'restriction';
  isMajorBottleneck?: boolean;
  startDate: string | null;
  endDate: string | null;
  lat: number;
  lon: number;
  geometry:
    | { type: 'LineString'; coordinates: [number, number][] }
    | { type: 'Point'; coordinates: [number, number] };
}

export interface MapLayerVisibility {
  parking: boolean;
  evChargers: boolean;
  sharing: boolean;
  transit: boolean;
  bikeCounters: boolean;
  events: boolean;
  baustellen: boolean;
  autobahn: boolean;
  water: boolean;
  climate: boolean;
  aircraft: boolean;
  terrain3d: boolean;
  streetView: boolean;
}

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  lat: number;
  lon: number;
  zoom: number;
  pitch: number;
  bearing: number;
}

export interface DestinationMeta {
  id: DestinationId;
  name: string;
  shortName: string;
  subtitle: string;
  city: 'ulm' | 'neu-ulm';
  lat: number;
  lon: number;
  preferredHubNumber: number;
}

export interface OriginPoint {
  id: string;
  label: string;
  subtitle?: string;
  lat: number;
  lon: number;
  kind: 'preset' | 'gps' | 'search' | 'map-click';
}

export type ParkingCity = 'ulm' | 'neu-ulm';
export type ParkingZone = 'zentrum' | 'bahnhof' | 'oststadt' | 'uni' | 'neu-ulm';
export type ParkingFacilityType = 'underground' | 'car_park' | 'park_and_ride';
export type ParkingStatus =
  | 'open'
  | 'low'
  | 'critical'
  | 'full_or_closed'
  | 'static_only';

export interface ParkingFacility {
  id: string;
  externalId: string;
  name: string;
  address: string;
  city: ParkingCity;
  zone: ParkingZone;
  type: ParkingFacilityType;
  lat: number;
  lon: number;
  hasRealtime: boolean;
  vacant: number | null;
  total: number;
  occupied: number | null;
  occupancyPct: number | null;
  status: ParkingStatus;
  lastUpdateIso: string | null;
  ageMinutes: number | null;
  isStale: boolean;
  source: 'parken-in-ulm' | 'mobidata-bw' | 'neu-ulm-static';
  deltaSpaces: number | null;
  nearestStopNumber: number;
  nearestStopName: string;
  note?: string;
}

export interface TransitDeparture {
  routeName: string;
  category: 'tram' | 'bus';
  direction: string;
  platform: string;
  countdownSec: number;
  deviationSec: number;
  scheduledIso: string;
  actualIso: string;
  vehicleNumber: number | null;
}

export type BusTrafficState = 'frei' | 'zaeh' | 'stau';

export interface TransitHub {
  stopNumber: number;
  stopCode: string;
  name: string;
  city: ParkingCity;
  lat: number;
  lon: number;
  departures: TransitDeparture[];
  avgDelaySec: number;
  busAvgDelaySec: number | null;
  busTrafficState: BusTrafficState;
  maxDelaySec: number;
  punctualPct: number;
  delayedCount: number;
  updatedAtIso: string;
}

export interface NearestStopResult {
  stopNumber: number;
  stopCode: string;
  name: string;
  lat: number;
  lon: number;
  distanceMeters: number;
  walkMinutes: number;
  departures: TransitDeparture[];
  avgDelaySec: number;
  punctualPct: number;
  updatedAtIso: string;
}

export interface TransitSummary {
  hubs: TransitHub[];
  totalDepartures: number;
  tramDepartures: number;
  busDepartures: number;
  avgDelaySec: number;
  busAvgDelaySec: number | null;
  maxDelaySec: number;
  punctualPct: number;
  delayedCount: number;
  delayBuckets: {
    onTime: number;
    minor: number;
    moderate: number;
    severe: number;
  };
}

export interface AutobahnIncident {
  id: string;
  road: 'A7' | 'A8';
  kind: 'roadwork' | 'warning';
  title: string;
  subtitle: string;
  lat: number;
  lon: number;
}

export interface FloodGauge {
  id: string;
  name: string;
  water: string;
  stateId: string;
  lat: number;
  lon: number;
  lhpClass: number; // 0 = no flood, 1..4 = flood levels
  stateClassName: string;
  timestamp: string;
  stationLink: string | null;
  waterLevelCm?: number | null;
  dischargeM3s?: number | null;
  measuredAtText?: string | null;
}

export interface DatenhubSensors {
  floodUltrasonicMm: number | null;
  floodUltrasonicTs: string | null;
  waterTempC: number | null;
  waterTempTs: string | null;
  roadSurfaceTempC: number | null;
  roadAirTempC: number | null;
  roadIceSensorId: string | null;
  roadIceTs: string | null;
  weinhofTempC: number | null;
  weinhofDayRainMm: number | null;
  weinhofSolarW: number | null;
  weinhofTs: string | null;
  weinhofPaxWifi: number | null;
  weinhofPaxTs: string | null;
}

export interface AirSensorNode {
  id: number;
  lat: number;
  lon: number;
  pm25: number | null;
  pm10: number | null;
  temperatureC: number | null;
  timestamp: string;
}

export interface AirQualitySummary {
  aqiEu: number | null;
  aqiLabelDe: string;
  pm25City: number | null;
  pm10City: number | null;
  no2City: number | null;
  ozoneCity: number | null;
  pm25SensorMean: number | null;
  pm10SensorMean: number | null;
  sensors: AirSensorNode[];
}

export interface WeatherSnapshot {
  temperatureC: number;
  apparentTempC: number | null;
  condition: string;
  conditionLabelDe: string;
  icon: string;
  precipitationMm: number;
  windSpeedKmh: number;
  visibilityM: number | null;
  humidityPct: number | null;
  cloudCoverPct: number | null;
  stationName: string;
  source: 'dwd-brightsky' | 'open-meteo';
  observedAtIso: string;
  ageMinutes: number;
  isStale: boolean;
}

export interface AircraftTrack {
  hex: string;
  flight: string;
  aircraftType: string;
  lat: number;
  lon: number;
  altitudeFt: number | null;
  speedKt: number | null;
  trackDeg: number | null;
}

export interface StressComponent {
  key: 'parking' | 'transit' | 'weather';
  label: string;
  score: number;
  baseWeight: number;
  effectiveWeight: number;
  available: boolean;
  detail: string;
}

export type StressLevel = 'entspannt' | 'belebt' | 'angespannt' | 'peak';
export type DataConfidence = 'high' | 'medium' | 'low' | 'unavailable';

export interface StressIndexResult {
  score: number;
  level: StressLevel;
  label: string;
  summary: string;
  confidence: DataConfidence;
  components: StressComponent[];
}

export interface RankedParking {
  facility: ParkingFacility;
  distanceMeters: number;
  walkMinutes: number;
  driveDistanceMeters: number | null;
  driveMinutes: number | null;
  parkingBufferMinutes: number;
  totalCarMinutes: number | null;
  recommendationScore: number;
  reason: string;
}

export interface MobilityRecommendation {
  mode: 'auto' | 'oepnv' | 'abwaegen';
  headline: string;
  subline: string;
  topGarageId: string | null;
  bestHubNumber: number;
  estimatedCarMinutes: number | null;
  estimatedTransitMinutes: number | null;
  reasons: string[];
}

export interface FeedHealth {
  id:
    | 'parken-in-ulm'
    | 'mobidata-bw'
    | 'neu-ulm-static'
    | 'swu'
    | 'weather'
    | 'lhp-flood'
    | 'datenhub-ulm'
    | 'air-quality'
    | 'autobahn'
    | 'nina'
    | 'baustellen'
    | 'hnd-bayern'
    | 'ev-chargers'
    | 'sharing'
    | 'city-events'
    | 'bike-counters';
  label: string;
  license: string;
  status: 'live' | 'degraded' | 'offline' | 'static';
  latencyMs: number;
  itemCount: number;
  updatedAtIso: string | null;
  note?: string;
}

export interface ArchiveSummary {
  generatedAtIso: string;
  archiveStats: {
    totalSnapshots: number;
    parkingRows: number;
    transitRows: number;
    environmentRows: number;
    firstSnapshotIso: string | null;
    lastSnapshotIso: string | null;
    totalParquetBytes: number;
    files: { path: string; bytes: number }[];
  };
  latestFeedStatus: Record<string, string>;
  swuMining: {
    ulm: {
      avgPunctualPct: number | null;
      avgDelaySec: number | null;
      busAvgDelaySec: number | null;
    };
    neuUlm: {
      avgPunctualPct: number | null;
      avgDelaySec: number | null;
      busAvgDelaySec: number | null;
    };
    hubs: {
      stopCode: string;
      stopName: string;
      city: 'ulm' | 'neu-ulm';
      samples: number;
      avgPunctualPct: number;
      avgDelaySec: number;
      busAvgDelaySec: number | null;
      maxDelaySec: number;
    }[];
  };
  parkingMining: {
    garageId: string;
    name: string;
    source: string;
    total: number;
    samples: number;
    avgOccupancyPct: number;
    maxOccupancyPct: number;
    minVacant: number;
  }[];
  recentTimeline: {
    timestampIso: string;
    totalVacant: number | null;
    openOccupancyPct: number | null;
    avgDelaySec: number | null;
    busAvgDelaySec: number | null;
    tempC: number | null;
    roadSurfaceTempC: number | null;
    pm25Mean: number | null;
    lhpMaxClass: number | null;
  }[];
}

export interface NinaAlert {
  id: string;
  severity: 'Extreme' | 'Severe' | 'Moderate' | 'Minor' | 'Unknown';
  headline: string;
  area: string;
  sentAt: string;
  sourceUrl: string;
}

export interface QuickDecisionAlert {
  id: string;
  kind: 'nina' | 'road' | 'event';
  title: string;
}

export interface SwuParkAndRideSite {
  id: string;
  name: string;
  line: string;
  lat: number;
  lon: number;
  capacity: number;
  stopNumber: number;
  sourceUrl: string;
}

export interface SwuNetwork2027 {
  validThrough: string;
  lines: string[];
}

export interface TwinSnapshot {
  generatedAtIso: string;
  parking: ParkingFacility[];
  parkingTotals: {
    activeGarages: number;
    realtimeGarages: number;
    staticGarages: number;
    totalGarages: number;
    totalVacant: number;
    totalCapacity: number;
    innerCityOccupancyPct: number;
    fullOrClosedCount: number;
    staleCount: number;
  };
  transit: TransitSummary;
  swuNetwork2027?: SwuNetwork2027;
  swuParkAndRide?: SwuParkAndRideSite[];
  swuParkAndRideDepartures?: TransitHub[];
  autobahn: AutobahnIncident[];
  roadworks: RoadworkFeature[];
  /** Active NINA warnings and major events, when their feeds are connected. */
  ninaAlerts?: NinaAlert[];
  regional?: RegionalSnapshots;
  quickAlerts?: Array<QuickDecisionAlert & { kind: 'nina' | 'event' }>;
  floodGauges: FloodGauge[];
  hndGauges?: HndGaugeReading[];
  evChargers?: EvChargerSummary | null;
  sharing?: SharingSummary | null;
  cityEvents?: CityEventItem[];
  bikeCounters?: BikeCounterSummary[];
  datenhub: DatenhubSensors;
  airQuality: AirQualitySummary;
  weather: WeatherSnapshot | null;
  stressIndex: StressIndexResult;
  feeds: FeedHealth[];
  archive: ArchiveSummary | null;
}
