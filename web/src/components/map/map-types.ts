import type { Dispatch, SetStateAction } from 'react';
import type { MapFocus, MapPoint } from '@/lib/map/focus';
import type {
  MapTheme,
  MapLayerVisibility,
  OriginPoint,
  ParkingFacility,
  RankedParking,
  RoadworkFeature,
  RouteDestination,
  RouteProfile,
  StreetRouteResult,
  TwinSnapshot,
} from '@/lib/types';
export interface MapFlyTarget {
  lat: number;
  lon: number;
  zoom?: number;
  pitch?: number;
  bearing?: number;
  roadworkId?: string;
  gaugeId?: string;
  seq: number;
}

export interface TwinMap3DProps {
  snapshot: TwinSnapshot;
  focus: MapFocus;
  layers: MapLayerVisibility;
  setLayers: Dispatch<SetStateAction<MapLayerVisibility>>;
  mapPoints: MapPoint[];
  selectedPointId: string | null;
  onSelectPoint: (id: string | null) => void;
  displayRoute: boolean;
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
}
