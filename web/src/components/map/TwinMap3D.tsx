'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import maplibregl, { type Marker, type StyleSpecification } from 'maplibre-gl';
import type {
  AirSensorNode,
  AutobahnIncident,
  FloodGauge,
  RoadworkFeature,
} from '@/lib/types';

import type { TwinMap3DProps } from './map-types';

import { MapControls } from './MapControls';
import { MapPointDetails } from './MapPointDetails';
import { pointLayers } from '@/lib/map/focus';
import { MapRouteOverlay } from './MapRouteOverlay';
import { MapInspectors } from './MapInspectors';
import { StreetViewDrawer } from '../dashboard/StreetViewDrawer';
import { useMapInstance } from './use-map-instance';
import { useMapTerrain } from './use-map-terrain';
import { useLod2Buildings } from './use-lod2-buildings';
import { useMapFraming } from './use-map-framing';
import { useStreetViewLayers } from './use-street-view-layers';
import { useMapRoute } from './use-map-route';
import { useMapMarkers } from './use-map-markers';
import { useStreetView } from './use-street-view';
import { useRegionalMarkers } from './use-regional-markers';
import { useAircraft } from './use-aircraft';

export function TwinMap3D({
  snapshot,
  focus,
  layers,
  setLayers,
  mapPoints,
  selectedPointId,
  onSelectPoint,
  displayRoute,
  theme,
  rankedParking,
  destination,
  origin,
  activeRoute,
  routeLoading,
  routeProfile,
  routeViaGarage,
  routeRoadworks,
  pickMode,
  selectedGarageId,
  topGarageId,
  flyTarget,
  onSelectGarage,
  onChangeRouteProfile,
  onToggleRouteViaGarage,
  onRouteToGarage,
  onPickPointOnMap,
  onCancelPickMode,
}: TwinMap3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const baseStyleRef = useRef<StyleSpecification | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const streetViewMarkerRef = useRef<Marker | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const pickModeRef = useRef(pickMode);
  const onPickRef = useRef(onPickPointOnMap);
  const roadworksRef = useRef(snapshot.roadworks);
  const lastFlySeqRef = useRef<number>(-1);
  const terrainActiveRef = useRef(false);

  const [styleLoaded, setStyleLoaded] = useState(false);
  const [is3D, setIs3D] = useState(true);
  const [layerDrawerOpen, setLayerDrawerOpen] = useState(false);
  const [inspectedRoadwork, setInspectedRoadwork] = useState<RoadworkFeature | null>(null);
  const [inspectedAutobahn, setInspectedAutobahn] = useState<AutobahnIncident | null>(null);
  const [inspectedGauge, setInspectedGauge] = useState<FloodGauge | null>(null);
  const [inspectedAir, setInspectedAir] = useState<AirSensorNode | null>(null);

  const dark = theme === 'dark';
  const selectedRanked = layers.parking
    ? rankedParking.find((r) => r.facility.id === selectedGarageId) ?? null
    : null;
  const point = mapPoints.find((item) => item.id === selectedPointId && layers[pointLayers[item.kind]]);
  const pointAlternatives = point?.kind === 'charger' ? mapPoints.filter((item) =>
    item.kind === 'charger' && item.id !== point.id && item.lat === point.lat && item.lon === point.lon) : [];

  const selectMapPoint = useCallback((id: string) => {
    onSelectGarage(null);
    setInspectedRoadwork(null);
    setInspectedAutobahn(null);
    setInspectedGauge(null);
    setInspectedAir(null);
    onSelectPoint(id);
  }, [onSelectGarage, onSelectPoint]);

  useEffect(() => {
    roadworksRef.current = snapshot.roadworks;
  }, [snapshot.roadworks]);

  useEffect(() => {
    pickModeRef.current = pickMode;
    onPickRef.current = onPickPointOnMap;
    if (mapRef.current) {
      mapRef.current.getCanvas().style.cursor = pickMode ? 'crosshair' : '';
    }
  }, [pickMode, onPickPointOnMap]);

  const {
    streetViewOnRef,
    streetViewImageId,
    setStreetViewImageId,
    streetViewCamera,
    setStreetViewCamera,
    streetViewSearching,
    streetViewHint,
    setStreetViewHint,
    openNearestStreetView,
    handleStreetViewCameraChange,
  } = useStreetView(layers.streetView, mapRef, pickModeRef);

  useMapInstance({
    containerRef,
    mapRef,
    baseStyleRef,
    theme,
    pickModeRef,
    onPickRef,
    onSelectPoint,
    streetViewOnRef,
    setStreetViewHint,
    setStreetViewImageId,
    setStreetViewCamera,
    openNearestStreetView,
    roadworksRef,
    onSelectGarage,
    setInspectedAutobahn,
    setInspectedGauge,
    setInspectedAir,
    setInspectedRoadwork,
    terrainActiveRef,
    setStyleLoaded,
    animFrameRef,
    streetViewMarkerRef,
    markersRef,
    is3D,
    routeProfile,
  });
  useMapTerrain({
    mapRef,
    styleLoaded,
    is3D,
    layers,
    terrainActiveRef,
  });
  useLod2Buildings({
    mapRef,
    styleLoaded,
    is3D,
    theme,
  });
  const handleCameraPreset = useMapFraming({
    mapRef,
    flyTarget,
    lastFlySeqRef,
    is3D,
    roadworksRef,
    gauges: snapshot.floodGauges,
    onSelectGarage,
    setInspectedAutobahn,
    setInspectedRoadwork,
    setInspectedGauge,
    setInspectedAir,
    focus,
    selectedGarageId: layers.parking ? selectedGarageId : null,
    rankedParking,
  });
  const aircraft = useAircraft(layers.aircraft);
  useStreetViewLayers({
    mapRef,
    styleLoaded,
    layers,
    streetViewCamera,
    streetViewMarkerRef,
  });
  useMapRoute({
    mapRef,
    styleLoaded,
    layers,
    snapshot,
    animFrameRef,
    activeRoute: displayRoute ? activeRoute : null,
    routeProfile,
    origin: displayRoute ? origin : null,
  });
  useMapMarkers({
    mapRef,
    styleLoaded,
    markersRef,
    origin,
    destination,
    displayRoute,
    layers,
    rankedParking,
    selectedGarageId,
    pickModeRef,
    setInspectedRoadwork,
    setInspectedAutobahn,
    onSelectGarage,
    onSelectPoint,
    snapshot,
    routeRoadworks,
    setInspectedGauge,
    setInspectedAir,
    aircraft,
  });
  useRegionalMarkers({
    mapRef, ready: styleLoaded, points: mapPoints, layers, pickModeRef, selectPoint: selectMapPoint,
  });

  return (
    <div
      className={`relative h-full w-full overflow-hidden ${
        dark ? 'bg-[#070d18]' : 'bg-[#eef2f3]'
      }`}
    >
      <div ref={containerRef} className="h-full w-full" />
      <MapControls
        layers={layers}
        setLayers={setLayers}
        setIs3D={setIs3D}
        is3D={is3D}
        dark={dark}
        handleCameraPreset={handleCameraPreset}
        setLayerDrawerOpen={setLayerDrawerOpen}
        layerDrawerOpen={layerDrawerOpen}
        snapshot={snapshot}
        aircraft={aircraft}
      />
      <StreetViewDrawer
        layers={layers}
        pickMode={pickMode}
        streetViewSearching={streetViewSearching}
        streetViewHint={streetViewHint}
        streetViewImageId={streetViewImageId}
        dark={dark}
        handleStreetViewCameraChange={handleStreetViewCameraChange}
        setStreetViewImageId={setStreetViewImageId}
        setStreetViewCamera={setStreetViewCamera}
      />
      <MapRouteOverlay
        pickMode={pickMode}
        onCancelPickMode={onCancelPickMode}
        origin={displayRoute && !point ? origin : null}
        selectedRanked={selectedRanked}
        inspectedRoadwork={layers.baustellen ? inspectedRoadwork : null}
        inspectedAutobahn={layers.autobahn ? inspectedAutobahn : null}
        inspectedGauge={layers.water ? inspectedGauge : null}
        inspectedAir={layers.climate ? inspectedAir : null}
        dark={dark}
        routeProfile={routeProfile}
        onChangeRouteProfile={onChangeRouteProfile}
        routeLoading={routeLoading}
        activeRoute={activeRoute}
        topGarageId={topGarageId}
        onToggleRouteViaGarage={onToggleRouteViaGarage}
        routeViaGarage={routeViaGarage}
        routeRoadworks={routeRoadworks}
        setInspectedRoadwork={setInspectedRoadwork}
        mapRef={mapRef}
      />
      {point && !pickMode && (
        <MapPointDetails point={point} dark={dark} related={pointAlternatives} select={selectMapPoint}
          close={() => onSelectPoint(null)} />
      )}
      <MapInspectors
        selectedRanked={selectedRanked}
        dark={dark}
        topGarageId={topGarageId}
        onSelectGarage={onSelectGarage}
        onRouteToGarage={onRouteToGarage}
        origin={origin}
        inspectedRoadwork={layers.baustellen ? inspectedRoadwork : null}
        setInspectedRoadwork={setInspectedRoadwork}
        inspectedAutobahn={layers.autobahn ? inspectedAutobahn : null}
        inspectedGauge={layers.water ? inspectedGauge : null}
        inspectedAir={layers.climate ? inspectedAir : null}
        setInspectedAutobahn={setInspectedAutobahn}
        setInspectedGauge={setInspectedGauge}
        setInspectedAir={setInspectedAir}
      />
    </div>
  );
}
