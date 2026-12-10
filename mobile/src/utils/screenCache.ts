import AsyncStorage from '@react-native-async-storage/async-storage';

type CacheEntry = { ts: number; data: unknown };
const cache = new Map<string, CacheEntry>();
// Long enough to survive normal tab/stack navigation, short enough that a
// revisit after a few minutes still picks up new content.
const DEFAULT_TTL_MS = 3 * 60_000;
// Last-known-good window. Only consulted after a live reload fails, so a stale
// snapshot keeps a screen usable when the API is unreachable instead of
// blanking it the moment the short TTL expires.
const STALE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PERSIST_PREFIX = '@zyniverse:sc:';
const MAX_PERSIST_BYTES = 250_000;

function persistKey(key: string) {
  return PERSIST_PREFIX + encodeURIComponent(key).slice(0, 120);
}

function persistEntry(key: string, entry: CacheEntry) {
  try {
    const raw = JSON.stringify(entry);
    if (raw.length > MAX_PERSIST_BYTES) return;
    void AsyncStorage.setItem(persistKey(key), raw).catch(() => {});
  } catch {
    // Non-serializable or storage full - memory cache still works.
  }
}

export function getScreenCache<T>(key: string, ttlMs = DEFAULT_TTL_MS): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > ttlMs) return null;
  return entry.data as T;
}

/**
 * Ignore the short freshness TTL and return the last snapshot we saw, as long
 * as it is within the offline window. Fresh reads always win; this only exists
 * so a failed refresh can keep showing the previous data.
 */
export function getStaleScreenCache<T>(key: string, ttlMs = STALE_TTL_MS): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > ttlMs) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

/** Async fallback for cold starts (memory cache is empty after app restart). */
export async function getPersistedScreenCache<T>(key: string, ttlMs = STALE_TTL_MS): Promise<T | null> {
  const mem = getStaleScreenCache<T>(key, ttlMs);
  if (mem !== null) return mem;
  try {
    const raw = await AsyncStorage.getItem(persistKey(key));
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry;
    if (!entry || typeof entry.ts !== 'number') return null;
    if (Date.now() - entry.ts > ttlMs) {
      void AsyncStorage.removeItem(persistKey(key)).catch(() => {});
      return null;
    }
    cache.set(key, entry); // hydrate memory for sync reads
    return entry.data as T;
  } catch {
    return null;
  }
}

export function setScreenCache<T>(key: string, data: T): void {
  const entry: CacheEntry = { ts: Date.now(), data };
  cache.set(key, entry);
  persistEntry(key, entry);
}

/** Drop one cached screen (or every cached screen) after a shared write. */
export function clearScreenCache(key?: string): void {
  if (key) {
    cache.delete(key);
    void AsyncStorage.removeItem(persistKey(key)).catch(() => {});
  } else {
    cache.clear();
    void AsyncStorage.getAllKeys()
      .then((keys) => AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(PERSIST_PREFIX))))
      .catch(() => {});
  }
}
