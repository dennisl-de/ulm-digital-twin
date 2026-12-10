import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Map } from 'maplibre-gl';
import type { StreetViewCameraState } from '@/components/MapillaryViewer';
import { MAPILLARY_TOKEN } from './map-config';
import type { TwinMap3DProps } from './map-types';

export function useStreetView(
  enabled: boolean,
  mapRef: RefObject<Map | null>,
  pickModeRef: RefObject<TwinMap3DProps['pickMode']>
) {
  const streetViewOnRef = useRef(false);
  const [streetViewImageId, setStreetViewImageId] = useState<string | null>(null);
  const [streetViewCamera, setStreetViewCamera] =
    useState<StreetViewCameraState | null>(null);
  const [streetViewSearching, setStreetViewSearching] = useState(false);
  const [streetViewHint, setStreetViewHint] = useState<string | null>(null);

  useEffect(() => {
    streetViewOnRef.current = enabled;
    if (!enabled) {
      setStreetViewImageId(null);
      setStreetViewCamera(null);
      setStreetViewHint(null);
    }
    if (mapRef.current && !pickModeRef.current) {
      mapRef.current.getCanvas().style.cursor = enabled ? 'pointer' : '';
    }
  }, [enabled, mapRef, pickModeRef]);

  const openNearestStreetView = useCallback(async (lat: number, lon: number) => {
    if (!MAPILLARY_TOKEN) return;
    setStreetViewSearching(true);
    setStreetViewHint(null);
    try {
      const res = await fetch(
        `/api/mapillary/nearest?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) {
        setStreetViewHint('Straßenansicht gerade nicht erreichbar.');
        return;
      }
      const data = (await res.json()) as {
        image?: {
          id: string;
          lat: number;
          lon: number;
          compassAngle: number;
          capturedAt: number | null;
          isPano: boolean;
        } | null;
      };
      if (!data.image) {
        setStreetViewHint('Hier kein Street-View-Foto — klicke auf eine grüne Straße.');
        return;
      }
      setStreetViewImageId(data.image.id);
      setStreetViewCamera({
        imageId: data.image.id,
        lat: data.image.lat,
        lon: data.image.lon,
        bearing: data.image.compassAngle,
        capturedAt: data.image.capturedAt,
        isPano: data.image.isPano,
      });
    } catch {
      setStreetViewHint('Straßenansicht konnte nicht geladen werden.');
    } finally {
      setStreetViewSearching(false);
    }
  }, []);

  const handleStreetViewCameraChange = useCallback((state: StreetViewCameraState) => {
    setStreetViewCamera(state);
    setStreetViewImageId(state.imageId);
  }, []);

  return {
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
  };
}
