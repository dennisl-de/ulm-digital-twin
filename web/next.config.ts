import path from 'node:path';
import type { NextConfig } from 'next';

const SCRIPT_EVAL = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '';

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${SCRIPT_EVAL} https://gc.zgo.at`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob: https://tiles.openfreemap.org https://*.basemaps.cartocdn.com https://tilecache.rainviewer.com https://*.tile.openstreetmap.org https://geoservices.bayern.de https://owsproxy.lgl-bw.de https://*.goatcounter.com",
  "connect-src 'self' data: blob: https://tiles.openfreemap.org https://*.basemaps.cartocdn.com https://tilecache.rainviewer.com https://*.tile.openstreetmap.org https://geoservices.bayern.de https://owsproxy.lgl-bw.de https://*.goatcounter.com https://gc.zgo.at https://api.swu.de https://api.transitous.org",
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: CONTENT_SECURITY_POLICY },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  outputFileTracingRoot: path.resolve(process.cwd(), '..'),
  outputFileTracingIncludes: {
    '/*': [
      '../data/{analytics,bike-counters,civic-sensors,ev-chargers,events,fuel,gauges-hnd,sharing}.json',
      '../data/baustellen.geojson',
    ],
  },
  async headers() {
    return [{ source: '/:path*', headers: SECURITY_HEADERS }];
  },
};

export default nextConfig;
