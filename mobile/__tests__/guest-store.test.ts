import { describe, expect, jest, test } from "@jest/globals";
import {
  createHydratedGuestLookupStore,
  type AsyncKeyValueStorage,
} from "../lib/parcel/guest-store";
import { GUEST_LOOKUP_LIMIT } from "../lib/shared-core";

function createAsyncMemoryStorage(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  const storage: AsyncKeyValueStorage = {
    getItem: jest.fn(async (key: string) => data.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      data.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      data.delete(key);
    }),
  };
  return { storage, data };
}

describe("createHydratedGuestLookupStore", () => {
  test("hydrates persisted count, consumes down to zero, and resets on sign-in", async () => {
    const { storage, data } = createAsyncMemoryStorage({ "lf:guest-lookups": "2" });
    const store = createHydratedGuestLookupStore(storage);
    const listener = jest.fn();
    store.subscribe(listener);

    expect(store.isHydrated()).toBe(false);
    const remainingAfterHydrate = await store.hydrate();
    expect(store.isHydrated()).toBe(true);
    expect(remainingAfterHydrate).toBe(GUEST_LOOKUP_LIMIT - 2);
    expect(store.remaining()).toBe(1);
    expect(store.canLookup()).toBe(true);

    store.consume();
    expect(store.remaining()).toBe(0);
    expect(store.canLookup()).toBe(false);
    expect(data.get("lf:guest-lookups")).toBe("3");
    // Privacy invariant: only the numeric counter key is ever written.
    expect(Array.from(data.keys())).toEqual(["lf:guest-lookups"]);

    store.reset();
    expect(store.remaining()).toBe(GUEST_LOOKUP_LIMIT);
    expect(store.canLookup()).toBe(true);
    expect(data.has("lf:guest-lookups")).toBe(false);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  test("preserves a consume that happens before async hydration resolves", async () => {
    let releaseRead!: (value: string | null) => void;
    const storage: AsyncKeyValueStorage = {
      getItem: () =>
        new Promise<string | null>((resolve) => {
          releaseRead = resolve;
        }),
      setItem: async () => undefined,
      removeItem: async () => undefined,
    };

    const store = createHydratedGuestLookupStore(storage);
    const pending = store.hydrate();
    store.consume();
    expect(store.remaining()).toBe(GUEST_LOOKUP_LIMIT - 1);

    // Late disk read returns stale "0" — must not clobber the in-session consume.
    releaseRead("0");
    await pending;
    expect(store.remaining()).toBe(GUEST_LOOKUP_LIMIT - 1);
  });

  test("degrades gracefully when AsyncStorage throws", async () => {
    const broken: AsyncKeyValueStorage = {
      getItem: async () => {
        throw new Error("disk error");
      },
      setItem: async () => {
        throw new Error("disk error");
      },
      removeItem: async () => {
        throw new Error("disk error");
      },
    };
    const store = createHydratedGuestLookupStore(broken);

    await expect(store.hydrate()).resolves.toBe(GUEST_LOOKUP_LIMIT);
    expect(store.isHydrated()).toBe(true);
    store.consume();
    expect(store.remaining()).toBe(GUEST_LOOKUP_LIMIT - 1);
    store.reset();
    expect(store.remaining()).toBe(GUEST_LOOKUP_LIMIT);
  });
});
