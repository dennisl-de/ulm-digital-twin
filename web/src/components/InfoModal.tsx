'use client';

import { X } from 'lucide-react';
import { StatusDot } from '@/components/KpiPrimitives';
import type { FeedMeta } from '@/lib/types';

export function InfoModal({
  feeds,
  realTimeRatio,
  onClose,
}: {
  feeds: FeedMeta[];
  realTimeRatio: number;
  onClose: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-label="Datenquellen & Transparenz"
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/35 p-3 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        className="glass-panel max-h-[82vh] w-full max-w-lg overflow-y-auto rounded-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold tracking-tight">Datenquellen & Transparenz</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="cursor-pointer rounded-full p-1 opacity-60 hover:bg-black/5 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-2 text-xs leading-relaxed opacity-80">
          <p>
            <strong>Fahrzeug-Animation (60 FPS):</strong> Busse, Straßenbahnen & Züge bewegen sich
            entlang realer Strecken-Geometrien (DELFI / MobiData BW via Transitous) mit
            Echtzeit-Verspätungskorrektur ({realTimeRatio}% Echtzeit-Anteil im aktuellen Fenster).
          </p>
          <p>
            <strong>Neu-Ulm Parkhäuser:</strong> Neu-Ulm stellt keine offene Belegungs-API bereit —
            die 5 Häuser zeigen daher transparent nur ihre Gesamtkapazität und fließen nicht in
            Live-Quoten ein.
          </p>
        </div>

        <div className="mt-4 divide-y divide-black/8 rounded-xl bg-black/[0.03] px-3 dark:divide-white/8 dark:bg-white/[0.04]">
          {feeds.length === 0 ? (
            <div className="py-3 text-xs opacity-60">Aktiviere Layer oder Puls für Live-Status.</div>
          ) : (
            feeds.map((f) => (
              <div key={f.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <StatusDot
                    mode={
                      f.status === 'live'
                        ? 'live'
                        : f.status === 'cached'
                          ? 'calculated'
                          : f.status === 'static' || f.status === 'key_required'
                            ? 'static'
                            : 'offline'
                    }
                  />
                  <div className="min-w-0">
                    <div className="truncate font-medium">{f.label}</div>
                    <div className="truncate text-[10px] opacity-55">{f.license}</div>
                  </div>
                </div>
                <span className="tabular shrink-0 rounded-md bg-black/5 px-1.5 py-0.5 text-[10px] font-semibold dark:bg-white/10">
                  {f.status === 'key_required' ? 'Key nötig' : f.count}
                </span>
              </div>
            ))
          )}
        </div>

        <div className="mt-4 flex items-center justify-between text-[11px] opacity-55">
          <span>100 % Open Data · 0 €/Monat</span>
          <a
            href="https://github.com/dennisl-de/ulm-digital-twin"
            target="_blank"
            rel="noreferrer"
            className="font-semibold underline hover:opacity-100"
          >
            GitHub & Parquet-Archiv
          </a>
        </div>
      </div>
    </div>
  );
}
