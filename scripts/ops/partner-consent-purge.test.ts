// @vitest-environment node
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { FieldValue } from "firebase-admin/firestore";
import { describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const { purgeExpiredPartnerConsent } = require("../../functions/partner-consent-purge.js");

interface FakeDocRecord {
  id: string;
  data: Record<string, unknown>;
}

function createFakeDb(initialDocs: FakeDocRecord[]) {
  const store = new Map<string, Record<string, unknown>>(
    initialDocs.map((doc) => [doc.id, structuredClone(doc.data)]),
  );
  const queries: Array<{ collection: string; field: string; op: string; value: unknown; limit: number }> = [];
  const committedBatches: Array<Array<{ id: string; update: Record<string, unknown> }>> = [];

  const db = {
    collection: (collectionName: string) => ({
      where: (field: string, op: string, value: unknown) => ({
        limit: (limit: number) => ({
          get: async () => {
            queries.push({ collection: collectionName, field, op, value, limit });
            const matched: Array<{ id: string; ref: { id: string }; data: () => Record<string, unknown> }> = [];
            for (const [id, doc] of Array.from(store.entries())) {
              if (matched.length >= limit) break;
              const consent = doc.consent as { retainUntil?: unknown } | undefined;
              const retainUntil = consent?.retainUntil;
              if (
                field === "consent.retainUntil" &&
                op === "<=" &&
                typeof retainUntil === "string" &&
                typeof value === "string" &&
                retainUntil <= value
              ) {
                matched.push({
                  id,
                  ref: { id },
                  data: () => structuredClone(doc),
                });
              }
            }
            return { docs: matched };
          },
        }),
      }),
    }),
    batch: () => {
      const pending: Array<{ id: string; update: Record<string, unknown> }> = [];
      return {
        update: (ref: { id: string }, data: Record<string, unknown>) => {
          pending.push({ id: ref.id, update: data });
        },
        commit: async () => {
          committedBatches.push(pending);
          for (const entry of pending) {
            const existing = store.get(entry.id);
            if (!existing) continue;
            const next = { ...existing };
            for (const [key, value] of Object.entries(entry.update)) {
              if (value instanceof FieldValue && value.isEqual(FieldValue.delete())) {
                delete next[key];
              } else {
                next[key] = value;
              }
            }
            store.set(entry.id, next);
          }
        },
      };
    },
  };

  return { db, store, queries, committedBatches };
}

function makeReferralDoc(id: string, referralId: string, retainUntil: string): FakeDocRecord {
  return {
    id,
    data: {
      referralId,
      partnerId: "greatbuildz",
      status: "contracted",
      handoff: {
        homeowner: {
          name: "Jane Secret",
          email: "jane.secret@example.com",
          phone: "626-555-0199",
          message: "Private note",
        },
      },
      consent: {
        version: "2026-12-03",
        text: "Consent text",
        smsConsent: true,
        smsText: "SMS consent text",
        phone: "626-555-0199",
        acceptedAt: "2022-01-01T00:00:00.000Z",
        retainUntil,
      },
      attribution: {
        source: "studio-connect-builders",
        state: "CA",
        county: "Los Angeles",
        aduSqft: 600,
      },
      history: [{ status: "sent", at: "2022-01-01T00:00:00.000Z" }],
    },
  };
}

describe("purgeExpiredPartnerConsent", () => {
  const now = new Date("2030-12-03T11:17:00.000Z");

  it("purges expired consent blocks while preserving fee, attribution, status, and history fields", async () => {
    const expired = makeReferralDoc("doc-1", "LFR-EXPIRED1", "2030-12-03T11:17:00.000Z");
    const older = makeReferralDoc("doc-2", "LFR-EXPIRED2", "2029-05-01T00:00:00.000Z");
    const unexpired = makeReferralDoc("doc-3", "LFR-ACTIVE01", "2030-12-03T11:17:00.001Z");
    const { db, store, queries, committedBatches } = createFakeDb([expired, older, unexpired]);

    const result = await purgeExpiredPartnerConsent(db, { now });

    expect(result).toEqual({
      matched: 2,
      purged: 2,
      referralIds: ["LFR-EXPIRED1", "LFR-EXPIRED2"],
    });
    expect(queries).toEqual([
      {
        collection: "partnerReferrals",
        field: "consent.retainUntil",
        op: "<=",
        value: "2030-12-03T11:17:00.000Z",
        limit: 200,
      },
    ]);
    expect(committedBatches).toHaveLength(1);
    expect(committedBatches[0]).toHaveLength(2);
    for (const write of committedBatches[0]) {
      expect(write.update.consent).toEqual(FieldValue.delete());
      expect(write.update.consentPurgedAt).toEqual(FieldValue.serverTimestamp());
    }

    const updated = store.get("doc-1")!;
    expect(updated).not.toHaveProperty("consent");
    expect(updated.consentPurgedAt).toEqual(FieldValue.serverTimestamp());
    expect(updated.referralId).toBe("LFR-EXPIRED1");
    expect(updated.status).toBe("contracted");
    expect(updated.attribution).toEqual(expired.data.attribution);
    expect(updated.history).toEqual(expired.data.history);

    // Unexpired row is untouched.
    expect(store.get("doc-3")).toEqual(unexpired.data);
  });

  it("writes nothing in dryRun mode and returns matched counts and referral ids", async () => {
    const expired = makeReferralDoc("doc-1", "LFR-DRYRUN01", "2028-01-01T00:00:00.000Z");
    const { db, store, committedBatches } = createFakeDb([expired]);

    const result = await purgeExpiredPartnerConsent(db, { now, dryRun: true });

    expect(result).toEqual({
      matched: 1,
      purged: 0,
      referralIds: ["LFR-DRYRUN01"],
    });
    expect(committedBatches).toHaveLength(0);
    expect(store.get("doc-1")).toEqual(expired.data);
  });

  it("returns only referral ids and counts without homeowner PII", async () => {
    const expired = makeReferralDoc("doc-1", "LFR-NOPII001", "2028-01-01T00:00:00.000Z");
    const { db } = createFakeDb([expired]);

    const result = await purgeExpiredPartnerConsent(db, { now });
    const serialized = JSON.stringify(result);

    expect(result.referralIds).toEqual(["LFR-NOPII001"]);
    expect(serialized).not.toContain("Jane Secret");
    expect(serialized).not.toContain("jane.secret@example.com");
    expect(serialized).not.toContain("626-555-0199");
  });

  it("splits more than 400 expired rows into batches of at most 400 writes", async () => {
    const docs = Array.from({ length: 450 }, (_, index) =>
      makeReferralDoc(
        `doc-${index}`,
        `LFR-${String(index).padStart(8, "0")}`,
        "2028-01-01T00:00:00.000Z",
      ),
    );
    const { db, store, committedBatches } = createFakeDb(docs);

    const result = await purgeExpiredPartnerConsent(db, { now, limit: 500 });

    expect(result.matched).toBe(450);
    expect(result.purged).toBe(450);
    expect(result.referralIds).toHaveLength(450);
    expect(committedBatches).toHaveLength(2);
    expect(committedBatches[0]).toHaveLength(400);
    expect(committedBatches[1]).toHaveLength(50);
    for (let i = 0; i < 450; i += 1) {
      expect(store.get(`doc-${i}`)).not.toHaveProperty("consent");
    }
  });
});

describe("functions/index.js scheduled partner consent purge registration", () => {
  function loadFunctionsIndex(env: Record<string, string>) {
    const exported: Record<string, unknown> = {};
    const onSchedule = vi.fn((options: unknown, handler: unknown) => ({ options, handler }));
    const purgeSpy = vi.fn().mockResolvedValue({
      matched: 2,
      purged: 2,
      referralIds: ["LFR-AAA11111", "LFR-BBB22222"],
    });
    const initializeApp = vi.fn();
    const getFirestore = vi.fn(() => ({ fake: "db" }));
    const defineSecret = (name: string) => ({ name, value: () => `${name}-val` });
    const modules: Record<string, unknown> = {
      "firebase-functions/v2/https": { onRequest: (options: unknown, handle: unknown) => ({ options, handle }) },
      "firebase-functions/v2/scheduler": { onSchedule },
      "firebase-functions/params": { defineSecret },
      "firebase-functions/core": { onInit: vi.fn() },
      "firebase-admin/app": { getApps: () => [], initializeApp },
      "firebase-admin/firestore": { getFirestore },
      "./partner-consent-purge": { purgeExpiredPartnerConsent: purgeSpy },
      path,
      "./request-replay": { requestForNext: (req: unknown) => req },
      next: () => ({ getRequestHandler: () => vi.fn(), prepare: async () => {} }),
    };

    runInNewContext(readFileSync(path.resolve("functions/index.js"), "utf8"), {
      require: (name: string) => {
        if (!(name in modules)) throw new Error(`Unexpected module ${name}`);
        return modules[name];
      },
      exports: exported,
      process: { env },
      console,
      __dirname: path.resolve("functions"),
    });

    return { exported, onSchedule, purgeSpy, initializeApp, getFirestore };
  }

  it("does not register the scheduled function when ENABLE_PARTNER_CONSENT_PURGE is unset", () => {
    const { exported, onSchedule } = loadFunctionsIndex({});
    expect(onSchedule).not.toHaveBeenCalled();
    expect(exported).not.toHaveProperty("purgeExpiredPartnerConsent");
    expect(Object.keys(exported).sort()).toEqual(["api", "apiAi", "apiStore", "apiStripe", "app"]);
  });

  it("registers the daily 03:17 PT schedule when ENABLE_PARTNER_CONSENT_PURGE is true and logs only counts and ids", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const { exported, onSchedule, purgeSpy, initializeApp } = loadFunctionsIndex({
        ENABLE_PARTNER_CONSENT_PURGE: "true",
      });
      expect(onSchedule).toHaveBeenCalledOnce();
      const fn = exported.purgeExpiredPartnerConsent as {
        options: Record<string, unknown>;
        handler: () => Promise<void>;
      };
      expect(fn.options).toMatchObject({
        schedule: "every day 03:17",
        timeZone: "America/Los_Angeles",
        region: "us-central1",
      });

      await fn.handler();
      expect(initializeApp).toHaveBeenCalledWith({ projectId: "yardup-2026" });
      expect(purgeSpy).toHaveBeenCalledWith({ fake: "db" });
      expect(logSpy).toHaveBeenCalledWith(
        "[partner-consent-purge]",
        JSON.stringify({ matched: 2, purged: 2, referralIds: ["LFR-AAA11111", "LFR-BBB22222"] }),
      );
    } finally {
      logSpy.mockRestore();
    }
  });
});
