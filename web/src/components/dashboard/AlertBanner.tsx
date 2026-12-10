'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type { NinaAlert } from '@/lib/types';

const DISMISSED_WARNINGS_KEY = 'ulm-twin-dismissed-nina-warnings';

export function AlertBanner({
  refreshError,
  alerts = [],
}: {
  refreshError: string | null;
  alerts?: NinaAlert[];
}) {
  const [dismissed, setDismissed] = useState<string[]>([]);

  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(sessionStorage.getItem(DISMISSED_WARNINGS_KEY) ?? '[]');
      if (Array.isArray(stored)) setDismissed(stored.filter((value) => typeof value === 'string'));
    } catch {
      // The dismissal still works while storage is unavailable.
    }
  }, []);

  function dismiss(key: string) {
    const next = [...dismissed, key];
    setDismissed(next);
    try {
      sessionStorage.setItem(DISMISSED_WARNINGS_KEY, JSON.stringify(next));
    } catch {
      // Keep the in-memory dismissal for this page.
    }
  }

  const visible = alerts.filter((alert) => !dismissed.includes(`${alert.id}:${alert.sentAt}`));

  return (
    <>
      {visible.length > 0 && (
        <section aria-label="Amtliche Warnungen" className="mx-3 mb-2 max-h-[20dvh] space-y-1 overflow-y-auto lg:mx-5">
          {visible.map((alert) => {
            const key = `${alert.id}:${alert.sentAt}`;
            const severe = alert.severity === 'Extreme' || alert.severity === 'Severe';
            return (
              <div
                key={key}
                className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-sm ${
                  severe ? 'border-red-300 bg-red-100 text-red-950' : 'border-orange-300 bg-orange-100 text-orange-950'
                }`}
              >
                <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                <div role="alert" className="min-w-0 flex-1">
                  <a href={alert.sourceUrl} className="break-words font-bold underline">
                    {alert.headline}
                  </a>
                  <p className="text-xs">NINA · {alert.area}</p>
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(key)}
                  aria-label={`Warnung ausblenden: ${alert.headline}`}
                  className="shrink-0 rounded p-1 hover:bg-black/10"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </section>
      )}
      {refreshError && (
        <div className="mx-3 mb-2 flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 lg:mx-5">
          <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          Aktualisierung fehlgeschlagen ({refreshError}) — zeige letzten Stand.
        </div>
      )}
    </>
  );
}
