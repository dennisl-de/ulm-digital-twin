import dynamic from 'next/dynamic';
import type { StreetViewCameraState } from '@/components/MapillaryViewer';
import type { MapLayerVisibility } from '@/lib/types';
import { Eye, Loader2 } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import { MAPILLARY_TOKEN } from '../map/map-config';
const DynamicMapillaryViewer = dynamic(
  () => import('@/components/MapillaryViewer').then((m) => m.MapillaryViewer),
  { ssr: false }
);

export function StreetViewDrawer({
  layers,
  pickMode,
  streetViewSearching,
  streetViewHint,
  streetViewImageId,
  dark,
  handleStreetViewCameraChange,
  setStreetViewImageId,
  setStreetViewCamera,
}: {
  layers: MapLayerVisibility;
  pickMode: "origin" | "destination" | null;
  streetViewSearching: boolean;
  streetViewHint: string | null;
  streetViewImageId: string | null;
  dark: boolean;
  handleStreetViewCameraChange: (state: StreetViewCameraState) => void;
  setStreetViewImageId: Dispatch<SetStateAction<string | null>>;
  setStreetViewCamera: Dispatch<SetStateAction<StreetViewCameraState | null>>;
}) {
  return (
    <>
    {/* Street View Instruction / Status Banner */}
    {layers.streetView && !pickMode && (
      <div className="pointer-events-none absolute top-14 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#b6dbd5] bg-white/96 px-4 py-1.5 text-xs font-semibold text-[#0f6258] shadow-lg backdrop-blur">
        {streetViewSearching ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0f6258]" />
            <span>Suche nächstes Straßenfoto...</span>
          </>
        ) : streetViewHint ? (
          <span className="text-amber-700">{streetViewHint}</span>
        ) : (
          <>
            <Eye className="h-3.5 w-3.5 text-[#169c6b]" />
            <span>
              Klicke auf eine grün markierte Straße für Straßenansicht
            </span>
          </>
        )}
      </div>
    )}

    {/* Dockable Lazy-Loaded Mapillary Street View Panel */}
    {MAPILLARY_TOKEN && streetViewImageId && (
      <DynamicMapillaryViewer
        accessToken={MAPILLARY_TOKEN}
        imageId={streetViewImageId}
        dark={dark}
        onCameraChange={handleStreetViewCameraChange}
        onClose={() => {
          setStreetViewImageId(null);
          setStreetViewCamera(null);
        }}
      />
    )}
    </>
  );
}
