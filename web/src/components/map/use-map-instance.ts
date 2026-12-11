import { useEffect } from 'react';
import maplibregl,{ type StyleSpecification } from 'maplibre-gl';
import type { StreetViewCameraState } from '@/components/MapillaryViewer';
import type {
  AirSensorNode,
  AutobahnIncident,
  FloodGauge,
  MapTheme,
  RoadworkFeature,
  RouteProfile,
} from '@/lib/types';
import type { Dispatch, SetStateAction, RefObject } from 'react';

import { MAPILLARY_TOKEN, MAP_CAMERA, OPENFREEMAP_LIBERTY_URL } from './map-config';
import { attachOverlayLayers, buildStyleForTheme } from './map-layers';
import type { TwinMap3DProps } from './map-types';

export function useMapInstance({
  routeProfile,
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
}: {
  routeProfile: RouteProfile;
  containerRef: RefObject<HTMLDivElement | null>;
  mapRef: RefObject<maplibregl.Map | null>;
  baseStyleRef: RefObject<maplibregl.StyleSpecification | null>;
  theme: MapTheme;
  pickModeRef: RefObject<TwinMap3DProps["pickMode"]>;
  onPickRef: RefObject<TwinMap3DProps["onPickPointOnMap"]>;
  onSelectPoint: TwinMap3DProps["onSelectPoint"];
  streetViewOnRef: RefObject<boolean>;
  setStreetViewHint: Dispatch<SetStateAction<string | null>>;
  setStreetViewImageId: Dispatch<SetStateAction<string | null>>;
  setStreetViewCamera: Dispatch<SetStateAction<StreetViewCameraState | null>>;
  openNearestStreetView: (lat: number, lon: number) => Promise<void>;
  roadworksRef: RefObject<RoadworkFeature[]>;
  onSelectGarage: (garageId: string | null) => void;
  setInspectedAutobahn: Dispatch<SetStateAction<AutobahnIncident | null>>;
  setInspectedGauge: Dispatch<SetStateAction<FloodGauge | null>>;
  setInspectedAir: Dispatch<SetStateAction<AirSensorNode | null>>;
  setInspectedRoadwork: Dispatch<SetStateAction<RoadworkFeature | null>>;
  terrainActiveRef: RefObject<boolean>;
  setStyleLoaded: Dispatch<SetStateAction<boolean>>;
  animFrameRef: RefObject<number | null>;
  streetViewMarkerRef: RefObject<maplibregl.Marker | null>;
  markersRef: RefObject<maplibregl.Marker[]>;
  is3D: boolean;
}) {
  // Initialize MapLibre 3D once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    let cancelled = false;

    const init = async () => {
      let styleToUse: string | StyleSpecification = OPENFREEMAP_LIBERTY_URL;
      try {
        const res = await fetch(OPENFREEMAP_LIBERTY_URL);
        if (res.ok) {
          const base = (await res.json()) as StyleSpecification;
          baseStyleRef.current = base;
          styleToUse = buildStyleForTheme(base, theme);
        }
      } catch {
        // fallback to URL directly
      }

      if (cancelled || !containerRef.current) return;

      const map = new maplibregl.Map({
        container: containerRef.current,
        style: styleToUse,
        ...MAP_CAMERA,
      });

      map.addControl(
        new maplibregl.NavigationControl({ visualizePitch: true }),
        'top-right'
      );

      map.on('click', (ev) => {
        if (pickModeRef.current) {
          onPickRef.current(ev.lngLat.lat, ev.lngLat.lng);
          return;
        }
        onSelectPoint(null);
        // If Street View mode is active, open photo directly from vector dot or nearest API lookup
        if (streetViewOnRef.current && MAPILLARY_TOKEN) {
          if (map.getLayer('mapillary-images')) {
            const mlyHits = map.queryRenderedFeatures(ev.point, {
              layers: ['mapillary-images'],
            });
            const mlyId = mlyHits[0]?.properties?.id;
            if (mlyId) {
              setStreetViewHint(null);
              setStreetViewImageId(String(mlyId));
              setStreetViewCamera({
                imageId: String(mlyId),
                lat: ev.lngLat.lat,
                lon: ev.lngLat.lng,
                bearing: Number(mlyHits[0]?.properties?.compass_angle ?? 0),
                capturedAt: null,
                isPano: Boolean(mlyHits[0]?.properties?.is_pano),
              });
              return;
            }
          }
          void openNearestStreetView(ev.lngLat.lat, ev.lngLat.lng);
          return;
        }
        // Check if user clicked a Baustellen polyline directly
        if (map.getLayer('baustellen-line-core')) {
          const hits = map.queryRenderedFeatures(ev.point, {
            layers: ['baustellen-line-core'],
          });
          const hitId = hits[0]?.properties?.id as string | undefined;
          if (hitId) {
            const found = roadworksRef.current.find((rw) => rw.id === hitId);
            if (found) {
              onSelectGarage(null);
              setInspectedAutobahn(null);
              setInspectedGauge(null);
              setInspectedAir(null);
              setInspectedRoadwork(found);
              return;
            }
          }
        }
        setInspectedRoadwork(null);
        setInspectedAutobahn(null);
        setInspectedGauge(null);
        setInspectedAir(null);
      });

      map.on('style.load', () => {
        terrainActiveRef.current = false;
        attachOverlayLayers(map, routeProfile, streetViewOnRef.current);
        setStyleLoaded(true);
      });

      mapRef.current = map;
    };

    void init();

    return () => {
      cancelled = true;
      if (animFrameRef.current !== null) cancelAnimationFrame(animFrameRef.current);
      streetViewMarkerRef.current?.remove();
      streetViewMarkerRef.current = null;
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
      setStyleLoaded(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Theme switch (Dark 3D / Daylight / Satellit 3D)
  useEffect(() => {
    const map = mapRef.current;
    const base = baseStyleRef.current;
    if (!map || !base) return;
    setStyleLoaded(false);
    map.setStyle(buildStyleForTheme(base, theme));
  }, [theme]);

  // 3D <-> 2D pitch + AWS Terrarium DEM terrain toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({
      pitch: is3D ? 54 : 0,
      bearing: is3D ? -18 : 0,
      duration: 600,
    });
  }, [is3D]);

}
