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
  TwinLens,
} from '@/lib/types';
import type { Dispatch, SetStateAction, RefObject } from 'react';

import type { MapFlyTarget } from './map-types';

export function useMapFraming({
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
}: {
  mapRef: RefObject<maplibregl.Map | null>;
  flyTarget: MapFlyTarget | null;
  lastFlySeqRef: RefObject<number>;
  is3D: boolean;
  roadworksRef: RefObject<RoadworkFeature[]>;
  onSelectGarage: (garageId: string | null) => void;
  setInspectedAutobahn: Dispatch<SetStateAction<AutobahnIncident | null>>;
  setInspectedRoadwork: Dispatch<SetStateAction<RoadworkFeature | null>>;
  setInspectedGauge: Dispatch<SetStateAction<FloodGauge | null>>;
  setInspectedAir: Dispatch<SetStateAction<AirSensorNode | null>>;
  lens: TwinLens;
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
  }, [flyTarget, is3D, onSelectGarage]);

  // Lens change camera framing
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    setInspectedRoadwork(null);
    setInspectedAutobahn(null);
    setInspectedGauge(null);
    setInspectedAir(null);
    if (lens === 'water') {
      map.flyTo({
        center: [9.988, 48.384],
        zoom: 12.6,
        pitch: is3D ? 48 : 0,
        bearing: 16,
        duration: 750,
      });
    } else if (lens === 'climate') {
      map.flyTo({
        center: [9.992, 48.396],
        zoom: 12.4,
        pitch: is3D ? 45 : 0,
        bearing: -10,
        duration: 750,
      });
    }
  }, [lens, is3D]);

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
