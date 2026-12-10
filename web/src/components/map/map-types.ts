import type {
  MapTheme,
  OriginPoint,
  ParkingFacility,
  RankedParking,
  RoadworkFeature,
  RouteDestination,
  RouteProfile,
  StreetRouteResult,
  TwinLens,
  TwinSnapshot,
} from '@/lib/types';
export interface MapFlyTarget {
  lat: number;
  lon: number;
  zoom?: number;
  pitch?: number;
  bearing?: number;
  roadworkId?: string;
  seq: number;
}

export interface TwinMap3DProps {
  snapshot: TwinSnapshot;
  lens: TwinLens;
  theme: MapTheme;
  rankedParking: RankedParking[];
  destination: RouteDestination;
  origin: OriginPoint | null;
  activeRoute: StreetRouteResult | null;
  routeLoading: boolean;
  routeProfile: RouteProfile;
  routeViaGarage: boolean;
  routeRoadworks: RoadworkFeature[];
  pickMode: 'origin' | 'destination' | null;
  selectedGarageId: string | null;
  topGarageId: string | null;
  flyTarget: MapFlyTarget | null;
  onSelectGarage: (garageId: string | null) => void;
  onChangeRouteProfile: (profile: RouteProfile) => void;
  onToggleRouteViaGarage: () => void;
  onRouteToGarage: (facility: ParkingFacility) => void;
  onPickPointOnMap: (lat: number, lon: number) => void;
  onCancelPickMode: () => void;
  onOpenClimate?: () => void;
  onOpenParking?: () => void;
}
