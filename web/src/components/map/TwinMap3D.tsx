'use client';

import { useEffect, useRef, useState } from 'react';
import maplibregl, { type Marker, type StyleSpecification } from 'maplibre-gl';
import type {
  AirSensorNode,
  AutobahnIncident,
  FloodGauge,
  MapLayerVisibility,
  RoadworkFeature,
} from '@/lib/types';

import type { TwinMap3DProps } from './map-types';

import { MapControls } from './MapControls';
import { MapSummary } from './MapSummary';
import { MapRouteOverlay } from './MapRouteOverlay';
import { MapInspectors } from './MapInspectors';
import { StreetViewDrawer } from '../dashboard/StreetViewDrawer';
import { useMapInstance } from './use-map-instance';
import { useMapTerrain } from './use-map-terrain';
import { useMapFraming } from './use-map-framing';
import { useStreetViewLayers } from './use-street-view-layers';
import { useMapRoute } from './use-map-route';
import { useMapMarkers } from './use-map-markers';
import { useStreetView } from './use-street-view';
import { WebcamPopup } from './WebcamPopup';
import { useRegionalMarkers } from './use-regional-markers';
import type { AutobahnWebcam } from '@/lib/feeds/regional';
import { useAircraft } from './use-aircraft';

export function TwinMap3D({
  snapshot,
  lens,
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
  onOpenClimate,
  onOpenParking,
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

  const [camera, setCamera] = useState<AutobahnWebcam | null>(null);
  const [styleLoaded, setStyleLoaded] = useState(false);
  const [is3D, setIs3D] = useState(true);
  const [layerDrawerOpen, setLayerDrawerOpen] = useState(false);
  const [layers, setLayers] = useState<MapLayerVisibility>({
    parking: true,
    baustellen: true,
    autobahn: true,
    water: false,
    climate: false,
    aircraft: false,
    terrain3d: false,
    streetView: false,
  });
  const [inspectedRoadwork, setInspectedRoadwork] = useState<RoadworkFeature | null>(null);
  const [inspectedAutobahn, setInspectedAutobahn] = useState<AutobahnIncident | null>(null);
  const [inspectedGauge, setInspectedGauge] = useState<FloodGauge | null>(null);
  const [inspectedAir, setInspectedAir] = useState<AirSensorNode | null>(null);

  const dark = theme === 'dark';
  const selectedRanked =
    rankedParking.find((r) => r.facility.id === selectedGarageId) ?? null;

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

  // Keep lens-relevant layers naturally switched on when user changes lenses
  useEffect(() => {
    if (lens === 'water') {
      setLayers((prev) => ({ ...prev, water: true }));
    } else if (lens === 'climate') {
      setLayers((prev) => ({ ...prev, climate: true }));
    } else if (lens === 'mobility') {
      setLayers((prev) => ({ ...prev, parking: true, baustellen: true }));
    }
  }, [lens]);

  useMapInstance({
    containerRef,
    mapRef,
    baseStyleRef,
    theme,
    pickModeRef,
    onPickRef,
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
  const handleCameraPreset = useMapFraming({
    mapRef,
    flyTarget,
    lastFlySeqRef,
    is3D,
    roadworksRef,
    onSelectGarage,
    setInspectedAutobahn,
    setInspectedRoadwork,
    setInspectedGauge,
    setInspectedAir,
    lens,
    selectedGarageId,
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
    activeRoute,
    routeProfile,
    origin,
  });
  useMapMarkers({
    mapRef,
    styleLoaded,
    markersRef,
    origin,
    destination,
    layers,
    rankedParking,
    selectedGarageId,
    pickModeRef,
    setInspectedRoadwork,
    setInspectedAutobahn,
    onSelectGarage,
    snapshot,
    routeRoadworks,
    setInspectedGauge,
    setInspectedAir,
    aircraft,
  });
  useRegionalMarkers(mapRef, styleLoaded, snapshot.regional, layers.autobahn,
    layers.parking, pickMode, setCamera);

  const hasBottomPopup = Boolean(
    camera || selectedRanked ||
      inspectedRoadwork ||
      inspectedAutobahn ||
      inspectedGauge ||
      inspectedAir ||
      (origin && activeRoute) ||
      streetViewImageId
  );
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
      <MapSummary
        snapshot={snapshot}
        dark={dark}
        hasBottomPopup={hasBottomPopup}
        onOpenClimate={onOpenClimate}
        onOpenParking={onOpenParking}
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
        origin={origin}
        selectedRanked={selectedRanked}
        inspectedRoadwork={inspectedRoadwork}
        inspectedAutobahn={inspectedAutobahn}
        inspectedGauge={inspectedGauge}
        inspectedAir={inspectedAir}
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
      {camera && layers.autobahn && !pickMode && (
        <WebcamPopup key={camera.id} camera={camera} onClose={() => setCamera(null)} />
      )}
      <MapInspectors
        selectedRanked={selectedRanked}
        dark={dark}
        topGarageId={topGarageId}
        onSelectGarage={onSelectGarage}
        onRouteToGarage={onRouteToGarage}
        origin={origin}
        inspectedRoadwork={inspectedRoadwork}
        setInspectedRoadwork={setInspectedRoadwork}
        inspectedAutobahn={inspectedAutobahn}
        inspectedGauge={inspectedGauge}
        inspectedAir={inspectedAir}
        setInspectedAutobahn={setInspectedAutobahn}
        setInspectedGauge={setInspectedGauge}
        setInspectedAir={setInspectedAir}
      />
    </div>
  );
}
