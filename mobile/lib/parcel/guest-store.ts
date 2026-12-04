import {
  GUEST_LOOKUP_LIMIT,
  createGuestLookupStore,
  type GuestLookupStorage,
  type GuestLookupStore,
} from "../shared-core";

/** Minimal async key-value contract (matches AsyncStorage). */
export interface AsyncKeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface HydratedGuestLookupStore extends GuestLookupStore {
  /** Whether persisted state has been loaded from disk. */
  isHydrated(): boolean;
  /** Load the stored lookup count from async persistence. Idempotent. */
  hydrate(): Promise<number>;
  /** Subscribe to changes from hydrate(), consume(), or reset(). */
  subscribe(listener: () => void): () => void;
}

const GUEST_STORAGE_KEY = "lf:guest-lookups";

/**
 * Persisted guest-lookup counter for native Android.
 *
 * Wraps the shared pure `createGuestLookupStore` (3 free lookups) with a
 * synchronous in-memory cache that hydrates from and writes through to
 * AsyncStorage. Only the numeric count is persisted under `lf:guest-lookups`;
 * searched addresses are never stored here (privacy invariant).
 */
export function createHydratedGuestLookupStore(
  asyncStorage: AsyncKeyValueStorage,
  limit = GUEST_LOOKUP_LIMIT,
): HydratedGuestLookupStore {
  const cache = new Map<string, string>();
  const listeners = new Set<() => void>();
  let hydrated = false;
  let hydrationPromise: Promise<number> | null = null;
  // Track mutations that happen before hydrate() finishes so disk never overwrites them.
  let mutatedBeforeHydrate = false;

  const notify = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const syncStorage: GuestLookupStorage = {
    getItem(key) {
      return cache.get(key) ?? null;
    },
    setItem(key, value) {
      cache.set(key, value);
      mutatedBeforeHydrate = true;
      void asyncStorage.setItem(key, value).catch(() => undefined);
    },
    removeItem(key) {
      cache.delete(key);
      mutatedBeforeHydrate = true;
      void asyncStorage.removeItem(key).catch(() => undefined);
    },
  };

  const inner = createGuestLookupStore(syncStorage, limit);

  return {
    isHydrated() {
      return hydrated;
    },
    hydrate() {
      if (hydrationPromise) return hydrationPromise;
      hydrationPromise = asyncStorage
        .getItem(GUEST_STORAGE_KEY)
        .then((raw) => {
          if (!mutatedBeforeHydrate && raw !== null) {
            cache.set(GUEST_STORAGE_KEY, raw);
          }
          hydrated = true;
          notify();
          return inner.remaining();
        })
        .catch(() => {
          hydrated = true;
          notify();
          return inner.remaining();
        });
      return hydrationPromise;
    },
    remaining() {
      return inner.remaining();
    },
    canLookup() {
      return inner.canLookup();
    },
    consume() {
      inner.consume();
      notify();
    },
    reset() {
      inner.reset();
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
