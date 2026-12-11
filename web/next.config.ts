import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.resolve(process.cwd(), '..'),
  outputFileTracingIncludes: {
    '/*': [
      './data/regional/*',
      '../data/{gauges-hnd,ev-chargers,sharing,events,bike-counters}.json',
    ],
  },
};

export default nextConfig;
