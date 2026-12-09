type CacheEntry<T> = {
  data: T;
  fetchedAt: number;
  token: string;
};

type InflightEntry<T> = {
  promise: Promise<T>;
  token: string;
};

const DEFAULT_TTL_MS = 20_000;

const valueCache = new Map<string, CacheEntry<unknown>>();
const inflightCache = new Map<string, InflightEntry<unknown>>();

function readAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem("token");
  } catch {
    return null;
  }
}

export function invalidateRequestCache(key: string): void {
  valueCache.delete(key);
  inflightCache.delete(key);
}

export function clearAllRequestCaches(): void {
  valueCache.clear();
  inflightCache.clear();
}

export function getCachedRequestValue<T>(key: string): T | null {
  const token = readAuthToken();
  const entry = valueCache.get(key);
  if (!entry || !token || entry.token !== token) {
    return null;
  }
  return entry.data as T;
}

export function setCachedRequestValue<T>(key: string, data: T): void {
  const token = readAuthToken();
  if (!token) return;
  valueCache.set(key, {
    data,
    fetchedAt: Date.now(),
    token,
  });
}

export async function fetchWithTokenCache<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: { force?: boolean; ttlMs?: number }
): Promise<T | null> {
  const token = readAuthToken();
  if (!token) {
    invalidateRequestCache(key);
    return null;
  }

  const ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
  const cached = valueCache.get(key);
  if (cached && cached.token !== token) {
    valueCache.delete(key);
  }

  const activeInflight = inflightCache.get(key);
  if (activeInflight && activeInflight.token !== token) {
    inflightCache.delete(key);
  }

  if (!options?.force) {
    const fresh = valueCache.get(key);
    if (fresh && fresh.token === token && Date.now() - fresh.fetchedAt < ttlMs) {
      return fresh.data as T;
    }

    const inflight = inflightCache.get(key);
    if (inflight && inflight.token === token) {
      return inflight.promise as Promise<T>;
    }
  }

  const promise = (async () => {
    const data = await fetcher();
    // Only populate cache if the active session token did not change mid-flight.
    if (readAuthToken() === token) {
      valueCache.set(key, {
        data,
        fetchedAt: Date.now(),
        token,
      });
    }
    return data;
  })();

  const inflightEntry: InflightEntry<T> = { promise, token };
  const trackedPromise = promise.finally(() => {
    if (inflightCache.get(key) === inflightEntry) {
      inflightCache.delete(key);
    }
  });
  inflightEntry.promise = trackedPromise;
  inflightCache.set(key, inflightEntry);
  return trackedPromise;
}
