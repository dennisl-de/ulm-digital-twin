'use client';

import { useEffect, useRef, useState } from 'react';
import 'mapillary-js/dist/mapillary.css';
import type { Viewer } from 'mapillary-js';
import {
  Calendar,
  Compass,
  Loader2,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react';

export interface StreetViewCameraState {
  imageId: string;
  lat: number;
  lon: number;
  bearing: number;
  capturedAt: number | null;
  isPano: boolean;
}

interface MapillaryViewerProps {
  accessToken: string;
  imageId: string;
  dark: boolean;
  onCameraChange: (state: StreetViewCameraState) => void;
  onClose: () => void;
}

export function MapillaryViewer({
  accessToken,
  imageId,
  dark,
  onCameraChange,
  onClose,
}: MapillaryViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<Viewer | null>(null);
  const cameraRef = useRef<StreetViewCameraState | null>(null);
  const onCameraChangeRef = useRef(onCameraChange);

  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [meta, setMeta] = useState<{ capturedAt: number | null; isPano: boolean }>({
    capturedAt: null,
    isPano: false,
  });

  useEffect(() => {
    onCameraChangeRef.current = onCameraChange;
  }, [onCameraChange]);

  // Lazily load mapillary-js and mount Viewer once
  useEffect(() => {
    if (!containerRef.current || !accessToken) return;
    let cancelled = false;
    let mountedViewer: Viewer | null = null;

    const mount = async () => {
      try {
        const { Viewer: MlyViewer } = await import('mapillary-js');
        if (cancelled || !containerRef.current) return;

        const viewer = new MlyViewer({
          accessToken,
          container: containerRef.current,
          imageId,
          component: {
            cover: false,
            direction: true,
            sequence: true,
            zoom: true,
            bearing: true,
          },
        });

        mountedViewer = viewer;
        viewerRef.current = viewer;

        viewer.on('image', (event) => {
          const img = event.image;
          if (!img) return;
          const pos = img.originalLngLat ?? img.lngLat;
          const bearing =
            typeof img.compassAngle === 'number' ? img.compassAngle : 0;
          const nextState: StreetViewCameraState = {
            imageId: img.id,
            lat: pos.lat,
            lon: pos.lng,
            bearing,
            capturedAt: typeof img.capturedAt === 'number' ? img.capturedAt : null,
            isPano: Boolean(img.cameraType && img.cameraType.includes('spherical')),
          };
          cameraRef.current = nextState;
          setMeta({
            capturedAt: nextState.capturedAt,
            isPano: nextState.isPano,
          });
          setLoading(false);
          onCameraChangeRef.current(nextState);
        });

        viewer.on('bearing', (event) => {
          if (!cameraRef.current) return;
          const updated: StreetViewCameraState = {
            ...cameraRef.current,
            bearing: event.bearing,
          };
          cameraRef.current = updated;
          onCameraChangeRef.current(updated);
        });
      } catch {
        setLoading(false);
      }
    };

    void mount();

    return () => {
      cancelled = true;
      if (mountedViewer) {
        try {
          mountedViewer.remove();
        } catch {
          // ignore cleanup errors
        }
      }
      viewerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  // Smoothly navigate existing WebGL viewer when user clicks a new street on the 3D map
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || !imageId) return;
    if (cameraRef.current?.imageId === imageId) return;
    setLoading(true);
    void viewer.moveTo(imageId).catch(() => {
      setLoading(false);
    });
  }, [imageId]);

  // Trigger resize when toggling compact <-> expanded
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const timer = setTimeout(() => {
      try {
        viewer.resize();
      } catch {
        // ignore
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [expanded]);

  const dateLabel = meta.capturedAt
    ? new Date(meta.capturedAt).toLocaleDateString('de-DE', {
        month: 'short',
        year: 'numeric',
      })
    : null;

  return (
    <div
      className={`absolute right-3 bottom-24 z-30 flex flex-col overflow-hidden rounded-2xl border shadow-2xl transition-all duration-200 ${
        expanded
          ? 'left-3 h-[68%] sm:left-auto sm:w-[720px] sm:max-w-[calc(100%-24px)]'
          : 'left-3 h-[265px] sm:left-auto sm:w-[410px] sm:h-[290px]'
      } ${
        dark
          ? 'border-teal-500/45 bg-slate-950/95 text-slate-100'
          : 'border-[#dfe5e7] bg-white text-[#142024]'
      }`}
    >
      {/* Header Bar */}
      <div
        className={`flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2 text-xs ${
          dark
            ? 'border-slate-800 bg-slate-900/95'
            : 'border-[#e5eaeb] bg-[#f8fafa]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <Compass className="h-3.5 w-3.5 shrink-0 text-[#0f6258]" />
          <span className="truncate font-bold">Street View (Mapillary)</span>
          {meta.isPano && (
            <span className="rounded bg-[#ebf5f3] px-1.5 py-0.5 text-[10px] font-bold text-[#0f6258]">
              360°
            </span>
          )}
          {dateLabel && (
            <span className="hidden items-center gap-1 text-[11px] text-[#75848c] sm:inline-flex">
              <Calendar className="h-3 w-3" />
              {dateLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? 'Verkleinern' : 'Vergrößern'}
            className={`rounded-lg p-1 transition ${
              dark
                ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                : 'text-[#64737b] hover:bg-[#e7ecee] hover:text-[#142024]'
            }`}
          >
            {expanded ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Street View schließen"
            className={`rounded-lg p-1 transition ${
              dark
                ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                : 'text-[#64737b] hover:bg-[#e7ecee] hover:text-[#142024]'
            }`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Mapillary WebGL Canvas */}
      <div className="relative min-h-0 flex-1 bg-slate-950">
        <div ref={containerRef} className="h-full w-full" />
        {loading && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs">
            <span className="inline-flex items-center gap-2 rounded-full bg-slate-900/90 px-3 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/40">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Lade Straßenansicht...
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
