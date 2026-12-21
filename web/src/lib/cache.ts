import { readFile } from 'node:fs/promises';
import path from 'node:path';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 256;

const g = globalThis as unknown as {
  __ulmV2Cache?: Map<string, CacheEntry<unknown>>;
  __ulmV2Inflight?: Map<string, Promise<unknown>>;
};

const store = () => (g.__ulmV2Cache ??= new Map());
const inflight = () => (g.__ulmV2Inflight ??= new Map());

function pruneCache(map: Map<string, CacheEntry<unknown>>, now: number) {
  if (map.size < MAX_CACHE_ENTRIES) return;
  for (const [k, v] of map) {
    if (v.expiresAt <= now) map.delete(k);
  }
  while (map.size >= MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

/** Bounded server-side TTL cache with request coalescing to respect municipal APIs and prevent OOM DoS. */
export async function withServerCache<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  cacheNull = true
): Promise<T> {
  const now = Date.now();
  const map = store();
  const hit = map.get(key) as CacheEntry<T> | undefined;
  if (hit && hit.expiresAt > now) return hit.value;

  const pending = inflight();
  const running = pending.get(key) as Promise<T> | undefined;
  if (running) return running;

  const promise = loader()
    .then((value) => {
      if (cacheNull || value !== null) {
        pruneCache(map, Date.now());
        map.set(key, { value, expiresAt: Date.now() + ttlMs });
      }
      return value;
    })
    .finally(() => {
      pending.delete(key);
    });

  pending.set(key, promise);
  return promise;
}

const REPO_SLUG = 'dennisl-de/ulm-digital-twin';
const SAFE_DATA_FILE = /^[a-z0-9_-]+\.(json|geojson)$/i;

/** Read a validated JSON artifact from local ../data first, falling back to branch-first GitHub raw on Vercel. */
export async function readDataJson<T>(filename: string): Promise<T | null> {
  if (!SAFE_DATA_FILE.test(filename)) return null;

  for (const filePath of [
    path.join(process.cwd(), '..', 'data', filename),
    path.join(process.cwd(), 'data', filename),
  ]) {
    try {
      return JSON.parse(await readFile(/*turbopackIgnore: true*/ filePath, 'utf-8')) as T;
    } catch {
      // try next path
    }
  }

  const refs = [process.env.VERCEL_GIT_COMMIT_REF?.trim(), 'main'].filter(
    (v, i, arr): v is string => Boolean(v) && arr.indexOf(v) === i
  );
  for (const ref of refs) {
    try {
      const res = await fetch(
        `https://raw.githubusercontent.com/${REPO_SLUG}/${encodeURIComponent(ref)}/data/${filename}`,
        { next: { revalidate: 120 }, signal: AbortSignal.timeout(6000) }
      );
      if (res.ok) return (await res.json()) as T;
    } catch {
      // try next ref
    }
  }
  return null;
}
