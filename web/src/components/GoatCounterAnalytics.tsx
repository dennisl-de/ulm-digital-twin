'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import Script from 'next/script';
import {
  buildGoatCounterEndpoint,
  parseGoatCounterCode,
} from '@/lib/analytics/goatcounter';

const GOATCOUNTER_SCRIPT_SRC = 'https://gc.zgo.at/count.js';
const DEFAULT_GOATCOUNTER_CODE = 'ulm-twin';

export function GoatCounterAnalytics() {
  const pathname = usePathname();
  const isFirstMount = useRef(true);
  const code = parseGoatCounterCode(
    process.env.NEXT_PUBLIC_GOATCOUNTER_CODE || DEFAULT_GOATCOUNTER_CODE
  );

  useEffect(() => {
    if (!code) return;
    // Initial pageview is counted automatically by count.js on load.
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }
    try {
      window.goatcounter?.count?.({
        path: pathname || '/',
      });
    } catch {
      // Ignore blocked analytics requests.
    }
  }, [code, pathname]);

  if (!code) {
    return null;
  }

  return (
    <Script
      src={GOATCOUNTER_SCRIPT_SRC}
      data-goatcounter={buildGoatCounterEndpoint(code)}
      strategy="afterInteractive"
      async
    />
  );
}
