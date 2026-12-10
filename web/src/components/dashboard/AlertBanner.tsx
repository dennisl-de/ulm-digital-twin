import { AlertTriangle } from 'lucide-react';

export function AlertBanner({ refreshError }: { refreshError: string | null }) {
  return (
    <>
    {refreshError && (
      <div className="mx-3 mb-2 flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 lg:mx-5">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        Aktualisierung fehlgeschlagen ({refreshError}) — zeige letzten Stand.
      </div>
    )}
    </>
  );
}
