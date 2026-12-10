'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import type { AutobahnWebcam } from '@/lib/feeds/regional';

export function WebcamPopup({ camera, onClose }: {
  camera: AutobahnWebcam;
  onClose: () => void;
}) {
  const [refresh, setRefresh] = useState<number>();
  const [failed, setFailed] = useState(false);
  const url = new URL(camera.imageUrl);
  if (refresh !== undefined) url.searchParams.set('_ulm_refresh', String(refresh));

  return (
    <section className="absolute inset-x-4 bottom-8 z-30 mx-auto w-auto max-w-sm rounded-2xl border border-slate-200 bg-white p-3 text-slate-900 shadow-xl">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-sm font-bold">{camera.road} · {camera.title}</h2>
        <button type="button" onClick={onClose} aria-label="Webcam schließen">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {failed ? (
        <p className="my-2 text-sm">Standbild aktuell nicht erreichbar.</p>
      ) : (
        // External standstill image. Mount only for the selected camera.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url.href} alt={`Standbild: ${camera.title}`} loading="lazy"
          referrerPolicy="no-referrer" className="my-2 max-h-48 w-full rounded-lg object-contain"
          onError={() => setFailed(true)} />
      )}
      <button type="button" className="text-xs font-semibold underline" onClick={() => {
        setFailed(false);
        setRefresh(Date.now());
      }}>Standbild aktualisieren</button>
    </section>
  );
}
