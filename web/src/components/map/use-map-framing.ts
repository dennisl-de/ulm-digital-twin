import { useEffect } from 'react';
import maplibregl from 'maplibre-gl';
import { CAMERA_PRESETS } from '@/lib/data/ulm-catalog';
import type {
  AirSensorNode,
  AutobahnIncident,
  CameraPresetId,
  FloodGauge,
  RankedParking,
  RoadworkFeature,
} from '@/lib/types';
import type { Dispatch, SetStateAction, RefObject } from 'react';

import type { MapFocus } from '@/lib/map/focus';
import type { MapFlyTarget } from './map-types';

export function useMapFraming({
  mapRef,
  flyTarget,
  lastFlySeqRef,
  is3D,
  roadworksRef,
  gauges,
  onSelectGarage,
  setInspectedAutobahn,
  setInspectedRoadwork,
  setInspectedGauge,
  setInspectedAir,
  focus,
  selectedGarageId,
  rankedParking,
}: {
  mapRef: RefObject<maplibregl.Map | null>;
  flyTarget: MapFlyTarget | null;
  lastFlySeqRef: RefObject<number>;
  is3D: boolean;
  roadworksRef: RefObject<RoadworkFeature[]>;
  gauges: FloodGauge[];
  onSelectGarage: (garageId: string | null) => void;
  setInspectedAutobahn: Dispatch<SetStateAction<AutobahnIncident | null>>;
  setInspectedRoadwork: Dispatch<SetStateAction<RoadworkFeature | null>>;
  setInspectedGauge: Dispatch<SetStateAction<FloodGauge | null>>;
  setInspectedAir: Dispatch<SetStateAction<AirSensorNode | null>>;
  focus: MapFocus;
  selectedGarageId: string | null;
  rankedParking: RankedParking[];
}) {
  // External flyTarget triggers (from sidebar clicks)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyTarget || flyTarget.seq === lastFlySeqRef.current) return;
    lastFlySeqRef.current = flyTarget.seq;
    map.flyTo({
      center: [flyTarget.lon, flyTarget.lat],
      zoom: flyTarget.zoom ?? 14.8,
      pitch: flyTarget.pitch ?? (is3D ? 54 : 0),
      bearing: flyTarget.bearing ?? map.getBearing(),
      duration: 750,
    });
    if (flyTarget.roadworkId) {
      const rw = roadworksRef.current.find((item) => item.id === flyTarget.roadworkId);
      if (rw) {
        onSelectGarage(null);
        setInspectedAutobahn(null);
        setInspectedRoadwork(rw);
      }
    }
    if (flyTarget.gaugeId) {
      const gauge = gauges.find((item) => item.id === flyTarget.gaugeId);
      if (gauge) {
        setInspectedAir(null);
        setInspectedGauge(gauge);
      }
    }
  }, [flyTarget, gauges, is3D, onSelectGarage, setInspectedAir, setInspectedGauge]);

  // Lens change camera framing
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    setInspectedRoadwork(null);
    setInspectedAutobahn(null);
    setInspectedGauge(null);
    setInspectedAir(null);
    if (focus === 'overview' || focus === 'parking') return;
    const center: [number, number] = focus === 'water' ? [9.988, 48.384]
      : focus === 'bikes' ? [10.0033459, 48.3958885] : [9.992, 48.396];
    const zoom = focus === 'bikes' ? 14.7 : focus === 'events' ? 13.7 : 12.6;
    map.flyTo({ center, zoom, pitch: is3D ? 42 : 0, duration: 650 });
  }, [focus]);

  // Fly to selected garage
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedGarageId) return;
    const found = rankedParking.find((r) => r.facility.id === selectedGarageId);
    if (!found) return;
    map.flyTo({
      center: [found.facility.lon, found.facility.lat],
      zoom: Math.max(map.getZoom(), 15.2),
      duration: 550,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGarageId]);

  const handleCameraPreset = (id: CameraPresetId) => {
    const p = CAMERA_PRESETS[id];
    mapRef.current?.flyTo({
      center: [p.lon, p.lat],
      zoom: p.zoom,
      pitch: is3D ? p.pitch : 0,
      bearing: is3D ? p.bearing : 0,
      duration: 800,
    });
  };

  return handleCameraPreset;
}
