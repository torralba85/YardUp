import { describe, expect, jest, test } from "@jest/globals";
import { CURRENT_LEGAL_CONSENT } from "../../lib/legal-consent";
import {
  ensureProfile,
  recordCurrentLegalConsent,
  type ProfileDocs,
  type ProfileIdentity,
} from "../lib/auth/profile";

const SENTINEL = { __sentinel: "serverTimestamp" } as const;

const IDENTITY: ProfileIdentity = {
  uid: "user-1",
  email: "alice@example.com",
  displayName: "Alice",
};

function createFakeProfileDocs(initial: Record<string, Record<string, unknown>> = {}) {
  const store = new Map<string, Record<string, unknown>>(
    Object.entries(initial).map(([uid, data]) => [uid, { ...data }]),
  );

  const read = jest.fn(async (uid: string): Promise<Record<string, unknown> | null> => {
    const existing = store.get(uid);
    return existing ? { ...existing } : null;
  });

  const write = jest.fn(async (uid: string, data: Record<string, unknown>): Promise<void> => {
    const existing = store.get(uid) ?? {};
    store.set(uid, { ...existing, ...data });
  });

  const serverTimestamp = jest.fn(() => SENTINEL);

  const docs: ProfileDocs = { read, write, serverTimestamp };
  return { docs, store, read, write, serverTimestamp };
}

describe("auth profile", () => {
  test("creates a new user profile with current legal consent and server timestamps", async () => {
    const { docs, write } = createFakeProfileDocs();

    const result = await ensureProfile(docs, IDENTITY, {
      legalConsent: CURRENT_LEGAL_CONSENT,
    });

    expect(result.created).toBe(true);
    expect(result.profile).toEqual({
      uid: "user-1",
      email: "alice@example.com",
      displayName: "Alice",
      role: "user",
      createdAt: null,
      legalConsentCurrent: true,
    });

    expect(write).toHaveBeenCalledTimes(1);
    const [writtenUid, writtenData] = write.mock.calls[0];
    expect(writtenUid).toBe("user-1");
    expect(Object.keys(writtenData).sort()).toEqual([
      "createdAt",
      "displayName",
      "email",
      "legalConsent",
      "role",
      "updatedAt",
    ]);
    expect(writtenData).toStrictEqual({
      displayName: "Alice",
      email: "alice@example.com",
      role: "user",
      legalConsent: {
        ...CURRENT_LEGAL_CONSENT,
        acceptedAt: SENTINEL,
      },
      createdAt: SENTINEL,
      updatedAt: SENTINEL,
    });
  });

  test("creates a new user profile without legalConsent when none is passed", async () => {
    const { docs, write } = createFakeProfileDocs();

    const result = await ensureProfile(docs, IDENTITY);

    expect(result.created).toBe(true);
    expect(result.profile.legalConsentCurrent).toBe(false);

    expect(write).toHaveBeenCalledTimes(1);
    const [, writtenData] = write.mock.calls[0];
    expect("legalConsent" in writtenData).toBe(false);
    expect(Object.keys(writtenData).sort()).toEqual([
      "createdAt",
      "displayName",
      "email",
      "role",
      "updatedAt",
    ]);
  });

  test("reads an existing profile with a current receipt without writing and preserves builder role", async () => {
    const createdDate = new Date("2026-11-26T12:00:00.000Z");
    const { docs, write } = createFakeProfileDocs({
      "user-1": {
        email: "alice@example.com",
        displayName: "Alice Builder",
        role: "builder",
        legalConsent: {
          ...CURRENT_LEGAL_CONSENT,
          acceptedAt: "stored-ts",
        },
        createdAt: { toDate: () => createdDate },
      },
    });

    const result = await ensureProfile(docs, {
      uid: "user-1",
      email: "alice@example.com",
      displayName: null,
    });

    expect(write).not.toHaveBeenCalled();
    expect(result).toEqual({
      created: false,
      fromFallback: false,
      profile: {
        uid: "user-1",
        email: "alice@example.com",
        displayName: "Alice Builder",
        role: "builder",
        createdAt: createdDate,
        legalConsentCurrent: true,
      },
    });
  });

  test("merges updated legalConsent on an existing profile with a stale receipt without touching createdAt", async () => {
    const createdDate = new Date("2026-10-15T08:30:00.000Z");
    const { docs, store, write } = createFakeProfileDocs({
      "user-1": {
        email: "alice@example.com",
        displayName: "Alice",
        role: "builder",
        legalConsent: {
          termsVersion: "2026-10-30",
          privacyVersion: "2026-10-30",
          adultConfirmed: true,
          acceptedAt: "old-ts",
        },
        createdAt: { toDate: () => createdDate },
      },
    });

    const result = await ensureProfile(docs, IDENTITY, {
      role: "user",
      legalConsent: CURRENT_LEGAL_CONSENT,
    });

    expect(result.created).toBe(false);
    expect(result.profile.role).toBe("builder");
    expect(result.profile.createdAt).toBe(createdDate);
    expect(result.profile.legalConsentCurrent).toBe(true);

    expect(write).toHaveBeenCalledTimes(1);
    const [writtenUid, writtenData] = write.mock.calls[0];
    expect(writtenUid).toBe("user-1");
    expect("createdAt" in writtenData).toBe(false);
    expect(Object.keys(writtenData).sort()).toEqual([
      "displayName",
      "email",
      "legalConsent",
      "role",
      "updatedAt",
    ]);
    expect(writtenData).toStrictEqual({
      displayName: "Alice",
      email: "alice@example.com",
      role: "builder",
      legalConsent: {
        ...CURRENT_LEGAL_CONSENT,
        acceptedAt: SENTINEL,
      },
      updatedAt: SENTINEL,
    });
    expect(store.get("user-1")?.createdAt).toBeDefined();
  });

  test("does not rewrite an existing profile whose receipt is already current when current consent is passed", async () => {
    const { docs, write } = createFakeProfileDocs({
      "user-1": {
        email: "alice@example.com",
        displayName: "Alice",
        role: "user",
        legalConsent: {
          ...CURRENT_LEGAL_CONSENT,
          acceptedAt: "already-accepted",
        },
        createdAt: { toDate: () => new Date("2026-11-28T00:00:00.000Z") },
      },
    });

    const result = await ensureProfile(docs, IDENTITY, {
      role: "user",
      legalConsent: CURRENT_LEGAL_CONSENT,
    });

    expect(write).not.toHaveBeenCalled();
    expect(result.created).toBe(false);
    expect(result.profile.legalConsentCurrent).toBe(true);
  });

  test("marks legalConsentCurrent false without writing when an existing receipt is stale and no consent is passed", async () => {
    const { docs, write } = createFakeProfileDocs({
      "user-1": {
        email: "alice@example.com",
        displayName: "Alice",
        role: "user",
        legalConsent: {
          termsVersion: "2026-11-06",
          privacyVersion: "2026-11-06",
          adultConfirmed: true,
          acceptedAt: "old-ts",
        },
      },
    });

    const result = await ensureProfile(docs, IDENTITY);

    expect(write).not.toHaveBeenCalled();
    expect(result.created).toBe(false);
    expect(result.profile.legalConsentCurrent).toBe(false);
  });

  test("falls back to an in-memory profile with undefined legalConsentCurrent when read fails without consent", async () => {
    const { docs, read, write } = createFakeProfileDocs();
    read.mockRejectedValueOnce(new Error("firestore unavailable"));

    const result = await ensureProfile(docs, IDENTITY);

    expect(write).not.toHaveBeenCalled();
    expect(result).toEqual({
      created: false,
      fromFallback: true,
      profile: {
        uid: "user-1",
        email: "alice@example.com",
        displayName: "Alice",
        role: "user",
        createdAt: null,
        legalConsentCurrent: undefined,
      },
    });
  });

  test("fails closed when read or write fails while legalConsent is supplied", async () => {
    const { docs: readFailDocs, read } = createFakeProfileDocs();
    read.mockRejectedValueOnce(new Error("read failed"));

    await expect(
      ensureProfile(readFailDocs, IDENTITY, { legalConsent: CURRENT_LEGAL_CONSENT }),
    ).rejects.toThrow("read failed");

    const { docs: writeFailDocs, write } = createFakeProfileDocs();
    write.mockRejectedValueOnce(new Error("write failed"));

    await expect(
      ensureProfile(writeFailDocs, IDENTITY, { legalConsent: CURRENT_LEGAL_CONSENT }),
    ).rejects.toThrow("write failed");
  });

  test("recordCurrentLegalConsent writes only legalConsent and updatedAt", async () => {
    const { docs, write } = createFakeProfileDocs();

    await recordCurrentLegalConsent(docs, "user-1");

    expect(write).toHaveBeenCalledTimes(1);
    const [writtenUid, writtenData] = write.mock.calls[0];
    expect(writtenUid).toBe("user-1");
    expect(Object.keys(writtenData).sort()).toEqual(["legalConsent", "updatedAt"]);
    expect(writtenData).toStrictEqual({
      legalConsent: {
        ...CURRENT_LEGAL_CONSENT,
        acceptedAt: SENTINEL,
      },
      updatedAt: SENTINEL,
    });
  });
});

describe("auth profile receipt versions (installed-app skew)", () => {
  const NEWER_RECEIPT = {
    termsVersion: "2099-01-01",
    privacyVersion: "2099-01-01",
    adultConfirmed: true,
    acceptedAt: "accepted-on-web",
  };

  test("treats a newer receipt accepted on the web as current and never downgrades it", async () => {
    const { docs, write } = createFakeProfileDocs({
      [IDENTITY.uid]: { email: IDENTITY.email, role: "user", legalConsent: NEWER_RECEIPT },
    });

    const result = await ensureProfile(docs, IDENTITY, { role: "user", legalConsent: CURRENT_LEGAL_CONSENT });

    expect(write).not.toHaveBeenCalled();
    expect(result.profile.legalConsentCurrent).toBe(true);
    expect(result.fromFallback).toBe(false);
  });

  test("rejects malformed or missing receipt versions as not current", async () => {
    const { docs } = createFakeProfileDocs({
      [IDENTITY.uid]: {
        email: IDENTITY.email,
        role: "user",
        legalConsent: { termsVersion: "latest", privacyVersion: "2099-01-01", adultConfirmed: true },
      },
    });

    const result = await ensureProfile(docs, IDENTITY);

    expect(result.profile.legalConsentCurrent).toBe(false);
  });

  test("marks a failed read as a fallback profile", async () => {
    const { docs, read } = createFakeProfileDocs();
    read.mockRejectedValueOnce({ code: "firestore/unavailable" });

    const result = await ensureProfile(docs, IDENTITY);

    expect(result).toMatchObject({ created: false, fromFallback: true });
    expect(result.profile.legalConsentCurrent).toBeUndefined();
  });
});
