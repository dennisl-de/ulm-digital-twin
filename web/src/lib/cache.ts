import { readFile } from 'node:fs/promises';
import path from 'node:path';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const g = globalThis as unknown as {
  __ulmV2Cache?: Map<string, CacheEntry<unknown>>;
  __ulmV2Inflight?: Map<string, Promise<unknown>>;
};

function store(): Map<string, CacheEntry<unknown>> {
  if (!g.__ulmV2Cache) g.__ulmV2Cache = new Map();
  return g.__ulmV2Cache;
}

function inflight(): Map<string, Promise<unknown>> {
  if (!g.__ulmV2Inflight) g.__ulmV2Inflight = new Map();
  return g.__ulmV2Inflight;
}

/** Server-side TTL cache with request coalescing to respect municipal APIs. */
export async function withServerCache<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const now = Date.now();
  const hit = store().get(key) as CacheEntry<T> | undefined;
  if (hit && hit.expiresAt > now) return hit.value;

  const running = inflight().get(key) as Promise<T> | undefined;
  if (running) return running;

  const promise = loader()
    .then((value) => {
      store().set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    })
    .finally(() => {
      inflight().delete(key);
    });

  inflight().set(key, promise);
  return promise;
}

const REPO_SLUG = 'dennisl-de/ulm-digital-twin';

/** Read a JSON artifact from local ../data first, falling back to branch-first GitHub raw for Vercel. */
export async function readDataJson<T>(filename: string): Promise<T | null> {
  const candidates = [
    path.join(process.cwd(), '..', 'data', filename),
    path.join(process.cwd(), 'data', filename),
  ];

  for (const filePath of candidates) {
    try {
      const raw = await readFile(filePath, 'utf-8');
      return JSON.parse(raw) as T;
    } catch {
      // try next path
    }
  }

  const refs = [
    process.env.VERCEL_GIT_COMMIT_REF?.trim(),
    'main',
  ].filter((v, i, arr): v is string => Boolean(v) && arr.indexOf(v) === i);

  for (const ref of refs) {
    try {
      const url = `https://raw.githubusercontent.com/${REPO_SLUG}/${encodeURIComponent(ref)}/data/${filename}`;
      const res = await fetch(url, {
        next: { revalidate: 120 },
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) return (await res.json()) as T;
    } catch {
      // try next ref
    }
  }
  return null;
}
