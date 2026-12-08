/**
 * Pure helpers for lightweight, cookieless GoatCounter traffic analytics.
 *
 * GoatCounter stores pageview history permanently (0 €/month for personal/civic
 * projects up to 100k pageviews/month, CSV/JSON export & API, no cookies, no
 * GDPR consent banner required).
 */

const GOATCOUNTER_CODE_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

/**
 * Validates and normalizes `NEXT_PUBLIC_GOATCOUNTER_CODE`.
 * Accepts either the bare site code (`ulm-twin`) or a pasted domain/URL
 * (`ulm-twin.goatcounter.com` or `https://ulm-twin.goatcounter.com/`).
 */
export function parseGoatCounterCode(raw: string | undefined): string | null {
  if (!raw) return null;
  let value = raw.trim().toLowerCase();
  if (!value) return null;

  value = value.replace(/^https?:\/\//, '');
  value = value.replace(/\/.*$/, '');
  value = value.replace(/\.goatcounter\.com$/, '');

  if (!GOATCOUNTER_CODE_RE.test(value)) {
    return null;
  }
  return value;
}

export function buildGoatCounterEndpoint(code: string): string {
  return `https://${code}.goatcounter.com/count`;
}

declare global {
  interface Window {
    goatcounter?: {
      count?: (vars: {
        path?: string;
        title?: string;
        event?: boolean;
      }) => void;
    };
  }
}

/**
 * Safely fires a GoatCounter custom event when the script is active.
 * Never throws if GoatCounter is unconfigured or blocked by an adblocker.
 */
export function trackGoatCounterEvent(path: string, title?: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.goatcounter?.count?.({
      path,
      title,
      event: true,
    });
  } catch {
    // Non-critical analytics should never interrupt UI interactions.
  }
}
