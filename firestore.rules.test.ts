import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from "firebase/firestore";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { CURRENT_LEGAL_CONSENT } from "./lib/legal-consent";
import {
  ensureProfile,
  recordCurrentLegalConsent,
  type ProfileDocs,
} from "./mobile/lib/auth/profile";
import { SAMPLE_LIVE_PARCEL, SAMPLE_LIVE_PARCEL_MAX } from "./test/fixtures/live-parcel";

const PROJECT_ID = "demo-lotfoundry-rules";
const OWNER_ID = "owner-1";
const hasFirestoreEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

let testEnv: RulesTestEnvironment | undefined;

beforeAll(async () => {
  if (!hasFirestoreEmulator) return;
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(resolve("firestore.rules"), "utf8"),
    },
  });
}, 30_000);

afterEach(async () => {
  await testEnv?.clearFirestore();
});

afterAll(async () => {
  await testEnv?.cleanup();
});

function rulesEnv(): RulesTestEnvironment {
  if (!testEnv) throw new Error("Firestore rules tests require the local emulator.");
  return testEnv;
}

function ownerProfile(overrides: Record<string, unknown> = {}) {
  return {
    displayName: "Alma Reyes",
    email: "alma@example.com",
    role: "user",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

describe.skipIf(!hasFirestoreEmulator)("private Studio email leads", () => {
  it("denies guest and signed-in direct reads and writes, including queued email payloads", async () => {
    await rulesEnv().withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "studioScenarioLeads", "private-lead"), { email: "owner@example.com", emailDeliveryStatus: "queued_firestore" });
    });
    for (const context of [rulesEnv().unauthenticatedContext(), rulesEnv().authenticatedContext(OWNER_ID)]) {
      const ref = doc(context.firestore(), "studioScenarioLeads", "private-lead");
      await assertFails(getDoc(ref));
      await assertFails(setDoc(ref, { email: "other@example.com" }));
      await assertFails(deleteDoc(ref));
    }
  });
});

const AGENT_LISTING = "1-elm-st-san-diego";

describe.skipIf(!hasFirestoreEmulator)("agent passes", () => {
  it("denies guest and signed-in reads and writes of passes and redemption records", async () => {
    await rulesEnv().withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "agentPasses", "SMITH-ELM"), { certKey: AGENT_LISTING, status: "active", maxRedemptions: 10, redemptions: 0 });
      await setDoc(doc(context.firestore(), "agentPasses", "SMITH-ELM", "redemptions", OWNER_ID), { uid: OWNER_ID });
    });
    for (const context of [rulesEnv().unauthenticatedContext(), rulesEnv().authenticatedContext(OWNER_ID)]) {
      const pass = doc(context.firestore(), "agentPasses", "SMITH-ELM");
      const redemption = doc(context.firestore(), "agentPasses", "SMITH-ELM", "redemptions", OWNER_ID);
      await assertFails(getDoc(pass));
      await assertFails(setDoc(pass, { redemptions: 0 }));
      await assertFails(updateDoc(pass, { maxRedemptions: 1000 }));
      await assertFails(getDoc(redemption));
      await assertFails(deleteDoc(redemption));
    }
  });
});

function currentConsent(acceptedAt: unknown = serverTimestamp()) {
  return {
    termsVersion: CURRENT_LEGAL_CONSENT.termsVersion,
    privacyVersion: CURRENT_LEGAL_CONSENT.privacyVersion,
    adultConfirmed: true,
    acceptedAt,
  };
}

async function seedProfile(profile: Record<string, unknown>) {
  await rulesEnv().withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "users", OWNER_ID), profile);
  });
}

describe.skipIf(!hasFirestoreEmulator)("users/{uid} legal consent receipts", () => {
  it("allows the owner to create a current receipt using the server write time", async () => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();

    await assertSucceeds(
      setDoc(
        doc(db, "users", OWNER_ID),
        ownerProfile({ legalConsent: currentConsent() }),
      ),
    );
  });

  it("rejects a receipt written by another user", async () => {
    const db = rulesEnv().authenticatedContext("other-user").firestore();

    await assertFails(
      setDoc(
        doc(db, "users", OWNER_ID),
        ownerProfile({ legalConsent: currentConsent() }),
      ),
    );

  });

  it("rejects client-selected versions and timestamps", async () => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const ref = doc(db, "users", OWNER_ID);

    await assertFails(
      setDoc(
        ref,
        ownerProfile({
          legalConsent: {
            ...currentConsent(Timestamp.fromDate(new Date("2026-08-01T00:00:00Z"))),
            termsVersion: "draft-version",
          },
        }),
      ),
    );

    await assertFails(
      setDoc(
        ref,
        ownerProfile({
          legalConsent: currentConsent(
            Timestamp.fromDate(new Date("2026-10-30T00:00:00Z")),
          ),
        }),
      ),
    );

    await assertFails(
      setDoc(
        ref,
        ownerProfile({
          legalConsent: {
            ...currentConsent(),
            adultConfirmed: false,
          },
        }),
      ),
    );
  });

  it("keeps legacy receipt-free profiles editable", async () => {
    await seedProfile({
      displayName: "Legacy User",
      email: "legacy@example.com",
      role: "user",
      createdAt: Timestamp.fromDate(new Date("2026-07-01T00:00:00Z")),
      updatedAt: Timestamp.fromDate(new Date("2026-07-01T00:00:00Z")),
    });
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();

    await assertSucceeds(
      updateDoc(doc(db, "users", OWNER_ID), {
        displayName: "Legacy User Updated",
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it("allows an older receipt to remain unchanged during profile edits", async () => {
    const acceptedAt = Timestamp.fromDate(new Date("2026-07-01T00:00:00Z"));
    await seedProfile({
      ...ownerProfile({
        createdAt: acceptedAt,
        updatedAt: acceptedAt,
      }),
      legalConsent: {
        termsVersion: "2026-07-01",
        privacyVersion: "2026-07-01",
        adultConfirmed: true,
        acceptedAt,
      },
    });
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();

    await assertSucceeds(
      updateDoc(doc(db, "users", OWNER_ID), {
        displayName: "Alma Reyes Updated",
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it("prevents removing or tampering with an existing receipt", async () => {
    const acceptedAt = Timestamp.fromDate(new Date("2026-10-30T00:00:00Z"));
    await seedProfile({
      ...ownerProfile({
        createdAt: acceptedAt,
        updatedAt: acceptedAt,
      }),
      legalConsent: currentConsent(acceptedAt),
    });
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const ref = doc(db, "users", OWNER_ID);

    await assertFails(
      updateDoc(ref, {
        legalConsent: deleteField(),
        updatedAt: serverTimestamp(),
      }),
    );

    await assertFails(
      updateDoc(ref, {
        legalConsent: {
          ...currentConsent(acceptedAt),
          privacyVersion: "tampered-version",
        },
        updatedAt: serverTimestamp(),
      }),
    );

    await assertFails(
      updateDoc(ref, {
        legalConsent: currentConsent(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it("allows upgrading from the 2026-10-30 receipt to the current versions", async () => {
    const acceptedAt = Timestamp.fromDate(new Date("2026-10-30T00:00:00Z"));
    await seedProfile({
      ...ownerProfile({
        createdAt: acceptedAt,
        updatedAt: acceptedAt,
      }),
      legalConsent: {
        termsVersion: "2026-10-30",
        privacyVersion: "2026-10-30",
        adultConfirmed: true,
        acceptedAt,
      },
    });
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();

    await assertSucceeds(
      updateDoc(doc(db, "users", OWNER_ID), {
        legalConsent: currentConsent(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it("allows upgrading from the 2026-08-26 receipt to the current versions", async () => {
    const acceptedAt = Timestamp.fromDate(new Date("2026-08-26T00:00:00Z"));
    await seedProfile({
      ...ownerProfile({
        createdAt: acceptedAt,
        updatedAt: acceptedAt,
      }),
      legalConsent: {
        termsVersion: "2026-08-26",
        privacyVersion: "2026-08-26",
        adultConfirmed: true,
        acceptedAt,
      },
    });
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();

    await assertSucceeds(
      updateDoc(doc(db, "users", OWNER_ID), {
        legalConsent: currentConsent(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it.each(["2026-11-25", "2026-11-19", "2026-11-06"])("accepts the %s versions on a new profile while stale pages roll over", async version => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();

    await assertSucceeds(
      setDoc(
        doc(db, "users", OWNER_ID),
        ownerProfile({
          legalConsent: {
            ...currentConsent(),
            termsVersion: version,
            privacyVersion: version,
          },
        }),
      ),
    );
  });

  it.each(["2026-10-30", "2026-08-26"])("rejects the retired %s versions on a new profile", async version => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();

    await assertFails(
      setDoc(
        doc(db, "users", OWNER_ID),
        ownerProfile({
          legalConsent: {
            ...currentConsent(),
            termsVersion: version,
            privacyVersion: version,
          },
        }),
      ),
    );
  });

  it("never lets an existing receipt be rewritten to the previous versions", async () => {
    const acceptedAt = Timestamp.fromDate(new Date("2026-11-06T00:00:00Z"));
    await seedProfile({
      ...ownerProfile({
        createdAt: acceptedAt,
        updatedAt: acceptedAt,
      }),
      legalConsent: currentConsent(acceptedAt),
    });
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();

    await assertFails(
      updateDoc(doc(db, "users", OWNER_ID), {
        legalConsent: {
          ...currentConsent(),
          termsVersion: "2026-08-26",
          privacyVersion: "2026-08-26",
        },
        updatedAt: serverTimestamp(),
      }),
    );

    await assertFails(
      updateDoc(doc(db, "users", OWNER_ID), {
        legalConsent: {
          ...currentConsent(),
          termsVersion: "2026-10-30",
          privacyVersion: "2026-10-30",
        },
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it("allows an older receipt to be upgraded to the current versions", async () => {
    const acceptedAt = Timestamp.fromDate(new Date("2026-07-01T00:00:00Z"));
    await seedProfile({
      ...ownerProfile({
        createdAt: acceptedAt,
        updatedAt: acceptedAt,
      }),
      legalConsent: {
        termsVersion: "2026-07-01",
        privacyVersion: "2026-07-01",
        adultConfirmed: true,
        acceptedAt,
      },
    });
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();

    await assertSucceeds(
      updateDoc(doc(db, "users", OWNER_ID), {
        legalConsent: currentConsent(),
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

describe.skipIf(!hasFirestoreEmulator)("users/{uid} native Android profile payloads", () => {
  const identity = { uid: OWNER_ID, email: "native.tester@example.com", displayName: "Native Tester" };
  const profileFields = { email: identity.email, displayName: identity.displayName, role: "user" };
  const originalTimestamp = Timestamp.fromDate(new Date("2026-11-19T00:00:00Z"));
  const staleReceipt = {
    ...currentConsent(originalTimestamp),
    termsVersion: "2026-11-19",
    privacyVersion: "2026-11-19",
  };

  function googleProfileDocs(uid: string = identity.uid, email: string = identity.email): ProfileDocs {
    const db = rulesEnv().authenticatedContext(uid, {
      email,
      firebase: { sign_in_provider: "google.com" },
    }).firestore();

    return {
      async read(profileUid) {
        return (await getDoc(doc(db, "users", profileUid))).data() ?? null;
      },
      write(profileUid, data) {
        return setDoc(doc(db, "users", profileUid), data, { merge: true });
      },
      serverTimestamp,
    };
  }

  function seedNativeProfile(legalConsent: Record<string, unknown>) {
    return seedProfile({
      ...profileFields,
      createdAt: originalTimestamp,
      updatedAt: originalTimestamp,
      legalConsent,
    });
  }

  async function expectStoredProfile(expected: Record<string, unknown>) {
    await rulesEnv().withSecurityRulesDisabled(async (context) => {
      const snapshot = await getDoc(doc(context.firestore(), "users", identity.uid));
      expect(snapshot.data()).toEqual({ ...profileFields, ...expected });
    });
  }

  it("creates a Google profile with the current receipt and server timestamps", async () => {
    const result = await assertSucceeds(ensureProfile(googleProfileDocs(), identity, {
      role: "user",
      legalConsent: CURRENT_LEGAL_CONSENT,
    }));

    expect(result.created).toBe(true);
    await expectStoredProfile({
      legalConsent: currentConsent(expect.any(Timestamp)),
      createdAt: expect.any(Timestamp),
      updatedAt: expect.any(Timestamp),
    });
  });

  it("upgrades a returning Google user's stale receipt and preserves createdAt", async () => {
    await seedNativeProfile(staleReceipt);

    const result = await assertSucceeds(ensureProfile(googleProfileDocs(), identity, {
      role: "user",
      legalConsent: CURRENT_LEGAL_CONSENT,
    }));

    expect(result.created).toBe(false);
    expect(result.profile.legalConsentCurrent).toBe(true);
    await expectStoredProfile({
      legalConsent: currentConsent(expect.any(Timestamp)),
      createdAt: originalTimestamp,
      updatedAt: expect.any(Timestamp),
    });
  });

  it("records the current receipt on a stale profile without changing its identity or createdAt", async () => {
    await seedNativeProfile(staleReceipt);

    await assertSucceeds(recordCurrentLegalConsent(googleProfileDocs(), identity.uid));

    await expectStoredProfile({
      legalConsent: currentConsent(expect.any(Timestamp)),
      createdAt: originalTimestamp,
      updatedAt: expect.any(Timestamp),
    });
  });

  it("rejects refreshing the timestamp on an already-current receipt", async () => {
    const legalConsent = currentConsent(originalTimestamp);
    await seedNativeProfile(legalConsent);

    // The rules preserve an identical receipt and only allow a new acceptance
    // timestamp when consent is missing or at least one stored version is stale.
    await assertFails(recordCurrentLegalConsent(googleProfileDocs(), identity.uid));
    await expectStoredProfile({
      legalConsent,
      createdAt: originalTimestamp,
      updatedAt: originalTimestamp,
    });
  });

  it("denies a different Google user writing the owner's receipt", async () => {
    await seedNativeProfile(staleReceipt);
    const otherDocs = googleProfileDocs("other-user", "other.user@example.com");

    await assertFails(recordCurrentLegalConsent(otherDocs, identity.uid));
  });

  it("allows the auth listener to create a first profile without consent", async () => {
    // This mirrors the web auth listener: when neither document has a
    // receipt, the rules allow profile creation without one.
    const result = await assertSucceeds(ensureProfile(googleProfileDocs(), identity));

    expect(result.created).toBe(true);
    await expectStoredProfile({
      createdAt: expect.any(Timestamp),
      updatedAt: expect.any(Timestamp),
    });
  });
});

describe.skipIf(!hasFirestoreEmulator)("users/{userId}/savedScenarios/{scenarioId} rules", () => {
  const SCENARIO_ID = "scenario-123";

  function sampleScenario(overrides: Record<string, unknown> = {}) {
    return {
      name: "Standard Backyard Suite",
      parcelId: "oak-street",
      version: 2,
      heightConvention: "wall",
      pose: { x: 10, z: -5, rotationDeg: 90 },
      config: {
        footprint: 600,
        width: 20,
        length: 30,
        height: 12,
        roof: "shed",
        finish: "cedar",
        includeOpenings: true,
      },
      assumptions: {
        costPerSqft: {
          cedar: 340,
          lap: 315,
          stucco: 330,
          board: 355,
        },
        softCostMultiplier: 1.18,
        operatingExpenseRatio: 0.325,
        rentScenario: "conservative",
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      ...overrides,
    };
  }

  function sampleLiveParcel(overrides: Record<string, unknown> = {}) {
    return { ...SAMPLE_LIVE_PARCEL, ...overrides };
  }

  it("rejects non-numeric bounded fields without separate numeric type expressions", async () => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const ref = doc(db, "users", OWNER_ID, "savedScenarios", "bad-number");
    const sample = sampleScenario();
    for (const value of ["600", true, null, [], {}]) {
      await assertFails(setDoc(ref, sampleScenario({ config: { ...sample.config, footprint: value } })));
      await assertFails(setDoc(ref, sampleScenario({ assumptions: { ...sample.assumptions, softCostMultiplier: value } })));
      await assertFails(setDoc(ref, sampleScenario({ liveParcel: sampleLiveParcel({ lotArea: value }) })));
    }
  });

  it("allows safe plan references within the live-parcel expression budget and rejects metadata or malformed IDs", async () => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const ref = doc(db, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);
    const preapprovedPlan = { planId: "sacramento-studio-367", jurisdictionId: "ca-sacramento" };
    await assertSucceeds(setDoc(ref, sampleScenario({ liveParcel: SAMPLE_LIVE_PARCEL_MAX, preapprovedPlan })));
    for (const value of [null, {}, { ...preapprovedPlan, planId: "../invalid" }, { ...preapprovedPlan, planId: "a".repeat(101) }, { ...preapprovedPlan, approval: "guaranteed" }]) {
      await assertFails(setDoc(doc(db, "users", OWNER_ID, "savedScenarios", "bad-plan"), sampleScenario({ preapprovedPlan: value })));
    }
    for (const context of [rulesEnv().unauthenticatedContext(), rulesEnv().authenticatedContext("other-user")]) {
      const foreign = doc(context.firestore(), "users", OWNER_ID, "savedScenarios", SCENARIO_ID);
      await assertFails(getDoc(foreign));
      await assertFails(setDoc(foreign, sampleScenario({ preapprovedPlan })));
    }
  });

  it("allows owner to create a scenario with scene model fields", async () => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const scenarioRef = doc(db, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);

    await assertSucceeds(setDoc(scenarioRef, sampleScenario()));
  });

  it("allows owner to create a scenario with extended liveParcel", async () => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const scenarioRef = doc(db, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);

    await assertSucceeds(
      setDoc(
        scenarioRef,
        sampleScenario({
          liveParcel: sampleLiveParcel(),
        }),
      ),
    );
  });

  it("allows the county GIS parcel source and rejects unknown sources", async () => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const acceptedRef = doc(
      db,
      "users",
      OWNER_ID,
      "savedScenarios",
      "county-gis-source",
    );
    const rejectedRef = doc(
      db,
      "users",
      OWNER_ID,
      "savedScenarios",
      "unknown-source",
    );

    await assertSucceeds(
      setDoc(
        acceptedRef,
        sampleScenario({
          liveParcel: sampleLiveParcel({ source: "county-gis" }),
        }),
      ),
    );
    await assertFails(
      setDoc(
        rejectedRef,
        sampleScenario({
          liveParcel: sampleLiveParcel({ source: "untrusted-provider" }),
        }),
      ),
    );
  });

  it("allows owner to create a scenario with every optional field populated", async () => {
    // Guards Firestore's hard ceiling of 1000 evaluated expressions per
    // request. Every optional field that is present costs another branch, so
    // this maximal document — not the lighter SAMPLE_LIVE_PARCEL — is what says
    // whether validation still fits the budget. It did not once: adding
    // isValidMarketData pushed the extended-parcel create over the ceiling and
    // every real save would have failed with PERMISSION_DENIED.
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const scenarioRef = doc(db, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);

    await assertSucceeds(
      setDoc(
        scenarioRef,
        sampleScenario({
          liveParcel: {
            ...SAMPLE_LIVE_PARCEL_MAX,
            bearingDeg: 45,
            existingBuilding: {
              outlineGeoJson: { type: "Polygon", coordinates: [{ points: [
                { lng: -117, lat: 32 }, { lng: -117.001, lat: 32 },
                { lng: -117.001, lat: 32.001 }, { lng: -117, lat: 32 },
              ] }] },
              detachedOutlinesGeoJson: [], roofPitchDegrees: 25, roofAzimuthDegrees: 90,
              footprintSqft: 800, entranceLatLng: { lat: 32, lng: -117 }, geometrySource: "usa-structures",
            },
          },
        }),
      ),
    );
  });

  it("rejects observed geometry fields with the wrong type", async () => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();

    await assertFails(
      setDoc(
        doc(db, "users", OWNER_ID, "savedScenarios", "bad-bearing"),
        sampleScenario({ liveParcel: sampleLiveParcel({ bearingDeg: "45" }) }),
      ),
    );
    await assertFails(
      setDoc(
        doc(db, "users", OWNER_ID, "savedScenarios", "bad-building"),
        sampleScenario({ liveParcel: sampleLiveParcel({ existingBuilding: "outline" }) }),
      ),
    );
  });

  it("allows owner to read and delete their saved scenario", async () => {
    await rulesEnv().withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), "users", OWNER_ID, "savedScenarios", SCENARIO_ID),
        sampleScenario({
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
        }),
      );
    });

    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const scenarioRef = doc(db, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);

    await assertSucceeds(getDoc(scenarioRef));
    await assertSucceeds(deleteDoc(scenarioRef));
  });

  it("rejects create by another user or unauthenticated client", async () => {
    const unauthedDb = rulesEnv().unauthenticatedContext().firestore();
    const otherUserDb = rulesEnv().authenticatedContext("other-user").firestore();
    const scenarioRef1 = doc(unauthedDb, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);
    const scenarioRef2 = doc(otherUserDb, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);

    await assertFails(setDoc(scenarioRef1, sampleScenario()));
    await assertFails(setDoc(scenarioRef2, sampleScenario()));
  });

  it("rejects create with invalid pose bounds or unknown properties", async () => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const scenarioRef = doc(db, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);

    // Invalid rotation
    await assertFails(
      setDoc(
        scenarioRef,
        sampleScenario({
          pose: { x: 0, z: 0, rotationDeg: 500 },
        }),
      ),
    );

    // Unknown property
    await assertFails(
      setDoc(
        scenarioRef,
        sampleScenario({
          unknownField: "hacked",
        }),
      ),
    );
  });

  it("allows a legacy create with no version, heightConvention, or pose", async () => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const scenarioRef = doc(db, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);
    const legacy = sampleScenario();
    delete (legacy as Record<string, unknown>).version;
    delete (legacy as Record<string, unknown>).heightConvention;
    delete (legacy as Record<string, unknown>).pose;

    await assertSucceeds(setDoc(scenarioRef, legacy));
  });

  it("rejects nested config, cost, and setback maps missing a required key", async () => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const scenarioRef = doc(db, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);

    // The paired hasAll() checks were removed from isValidAduConfig,
    // isValidCostPerSqft, and isValidSetbacks to stay under Firestore's
    // 1000-expression ceiling. Required-ness now rests entirely on the
    // per-field checks: reading a key that is absent is an error, and an error
    // denies the write. These cases are what proves that, so a future edit
    // cannot quietly turn a required field optional.
    const noFootprint = sampleScenario();
    delete (noFootprint.config as Record<string, unknown>).footprint;
    await assertFails(setDoc(scenarioRef, noFootprint));

    const noFinish = sampleScenario();
    delete (noFinish.config as Record<string, unknown>).finish;
    await assertFails(setDoc(scenarioRef, noFinish));

    const noCedar = sampleScenario();
    delete (
      (noCedar.assumptions as Record<string, unknown>).costPerSqft as Record<
        string,
        unknown
      >
    ).cedar;
    await assertFails(setDoc(scenarioRef, noCedar));

    const noSideSetback = sampleScenario({
      liveParcel: sampleLiveParcel({ setbacks: { front: 20, rear: 20 } }),
    });
    await assertFails(setDoc(scenarioRef, noSideSetback));
  });

  it("rejects version 2 without the heightConvention and pose it implies", async () => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const scenarioRef = doc(db, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);

    // migrateDesign refuses to hydrate a v2 record missing either field, so a
    // document accepted here would be written and then silently unreadable.
    const noConvention = sampleScenario();
    delete (noConvention as Record<string, unknown>).heightConvention;
    await assertFails(setDoc(scenarioRef, noConvention));

    const noPose = sampleScenario();
    delete (noPose as Record<string, unknown>).pose;
    await assertFails(setDoc(scenarioRef, noPose));
  });

  it("rejects an unrecognized scenario version", async () => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const scenarioRef = doc(db, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);

    await assertFails(setDoc(scenarioRef, sampleScenario({ version: 1 })));
    await assertFails(setDoc(scenarioRef, sampleScenario({ version: 3 })));
    await assertFails(
      setDoc(scenarioRef, sampleScenario({ heightConvention: "ridge" })),
    );
  });

  it("rejects liveParcel properties outside the allowlist", async () => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const scenarioRef = doc(db, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);

    await assertFails(
      setDoc(
        scenarioRef,
        sampleScenario({ liveParcel: sampleLiveParcel({ apn: "123-456-789" }) }),
      ),
    );
    await assertFails(
      setDoc(
        scenarioRef,
        sampleScenario({
          liveParcel: sampleLiveParcel({
            boundaryGeoJson: { type: "Polygon", coordinates: [], bbox: [0, 0, 1, 1] },
          }),
        }),
      ),
    );
  });

  it("rejects malformed liveParcel state, zip, county, and marketData", async () => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const scenarioRef = doc(db, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);

    await assertFails(
      setDoc(scenarioRef, sampleScenario({ liveParcel: sampleLiveParcel({ state: 6 }) })),
    );
    await assertFails(
      setDoc(scenarioRef, sampleScenario({ liveParcel: sampleLiveParcel({ zip: "z".repeat(21) }) })),
    );
    // county is `string | undefined` on LiveParcelData - null is not a shape it models.
    await assertFails(
      setDoc(scenarioRef, sampleScenario({ liveParcel: sampleLiveParcel({ county: null }) })),
    );
    await assertFails(
      setDoc(
        scenarioRef,
        sampleScenario({ liveParcel: sampleLiveParcel({ marketData: "not-a-map" }) }),
      ),
    );
    // An arbitrary blob is no longer accepted just because it is a map.
    await assertFails(
      setDoc(
        scenarioRef,
        sampleScenario({ liveParcel: sampleLiveParcel({ marketData: { junk: "x" } }) }),
      ),
    );
  });

  it("accepts a full San Diego county GIS parcel with lineage and a fire zone", async () => {
    // The shape /api/parcel returns for a real San Diego lot, after
    // normalizeLiveParcel and the Firestore boundary encoding: every optional
    // parcel field, market components and the full dataQuality block. The
    // budget guard above leaves dataQuality out, so this case keeps the
    // fire-zone check honest against the payload a real save sends.
    const evidence = (status: string, confidence: string) => ({
      status,
      source: { provider: "ArcGIS", dataset: "California (statewide) parcels", sourceUrl: "https://example.test/parcels" },
      retrievedAt: "2026-10-16T00:00:00.000Z",
      confidence,
      warnings: ["Setbacks are planning assumptions, not address-specific rules."],
    });
    const realistic = {
      ...SAMPLE_LIVE_PARCEL_MAX,
      address: "4321 Tecolote Rd",
      city: "San Diego, CA 92110",
      lat: 32.788,
      lng: -117.195,
      source: "county-gis",
      zip: "92110",
      county: "San Diego",
      zoning: "Unknown",
      marketData: {
        ...SAMPLE_LIVE_PARCEL_MAX.marketData,
        components: {
          rent: evidence("observed", "high"),
          constructionCost: evidence("derived", "medium"),
          operatingExpenses: evidence("defaulted", "low"),
        },
      },
      fireHazard: {
        zone: "very-high",
        responsibility: "LRA",
        source: "City of San Diego FHSZ map (2025)",
        checkedAt: "2026-10-16T00:00:00.000Z",
      },
      dataQuality: {
        version: 1,
        fields: Object.fromEntries(
          ["address", "lotArea", "lotDimensions", "existingHouseSqft", "maxLotCoveragePercent", "setbacks", "zoning", "boundaryGeoJson"]
            .map((field) => [field, evidence("observed", "high")]),
        ),
        providerAttempts: [
          { provider: "ArcGIS", dataset: "California (statewide) parcels", sourceUrl: "https://example.test/parcels", outcome: "matched" },
        ],
        warnings: ["Zoning, setbacks, and maximum lot coverage are unverified; confirm local planning rules."],
      },
    };
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const scenarioRef = doc(db, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);

    await assertSucceeds(setDoc(scenarioRef, sampleScenario({ liveParcel: realistic })));
  });

  it("rejects a malformed fire zone", async () => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const scenarioRef = doc(db, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);
    const valid = SAMPLE_LIVE_PARCEL_MAX.fireHazard;

    for (const fireHazard of [
      "very-high",
      { ...valid, zone: "extreme" },
      { ...valid, source: 7 },
      { ...valid, source: "s".repeat(201) },
      { zone: "high", source: "x" },
      { ...valid, polygonId: 12 },
    ]) {
      await assertFails(
        setDoc(scenarioRef, sampleScenario({ liveParcel: sampleLiveParcel({ fireHazard }) })),
      );
    }
    await assertSucceeds(
      setDoc(scenarioRef, sampleScenario({ liveParcel: sampleLiveParcel({ fireHazard: valid }) })),
    );
  });

  it("rejects a malformed permitting jurisdiction", async () => {
    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const scenarioRef = doc(db, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);
    const valid = SAMPLE_LIVE_PARCEL_MAX.permitAuthority;

    // The rule checks only what the expression budget allows; the other
    // fields are checked on read (pickPermitAuthority, saved-scenarios tests).
    for (const permitAuthority of [
      "county",
      { ...valid, kind: "town" },
      { ...valid, name: 7 },
      { ...valid, name: "n".repeat(101) },
      { ...valid, code: "CN" },
    ]) {
      await assertFails(
        setDoc(scenarioRef, sampleScenario({ liveParcel: sampleLiveParcel({ permitAuthority }) })),
      );
    }
    // Scenarios are create-only, so each accepted record gets its own document.
    const city = { kind: "city", name: "Poway", basis: "parcel-record", checkedAt: valid.checkedAt };
    await assertSucceeds(
      setDoc(doc(db, "users", OWNER_ID, "savedScenarios", "city-authority"),
        sampleScenario({ liveParcel: sampleLiveParcel({ permitAuthority: city }) })),
    );
    await assertSucceeds(
      setDoc(scenarioRef, sampleScenario({ liveParcel: sampleLiveParcel({ permitAuthority: valid }) })),
    );
  });

  it("rejects update on existing scenarios", async () => {
    await rulesEnv().withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), "users", OWNER_ID, "savedScenarios", SCENARIO_ID),
        sampleScenario({
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
        }),
      );
    });

    const db = rulesEnv().authenticatedContext(OWNER_ID).firestore();
    const scenarioRef = doc(db, "users", OWNER_ID, "savedScenarios", SCENARIO_ID);

    await assertFails(
      updateDoc(scenarioRef, {
        name: "Updated Name",
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

describe.skipIf(!hasFirestoreEmulator)("connectionRequests/{requestId} ownerVerified rules", () => {
  function sampleConnectionRequest(overrides: Record<string, unknown> = {}) {
    return {
      ownerUid: OWNER_ID,
      preview: {
        neighborhood: "North Park, CA",
        zip: "92104",
        state: "CA",
        lotSqft: 5000,
        aduSqft: 600,
        buildBandLow: 200000,
        buildBandHigh: 250000,
        rentBand: 2250,
        paybackYears: 14.5,
        zoningStatus: "Compliant",
        matchReasons: ["Covers San Diego County"],
        previewSerial: "LF-1234AB",
      },
      matchedBuilderIds: ["builder-1"],
      status: "submitted",
      ownerVerified: true,
      headStartUntil: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      ...overrides,
    };
  }

  it("allows ownerVerified: true only when request.auth.token.email_verified is true", async () => {
    const verifiedDb = rulesEnv()
      .authenticatedContext(OWNER_ID, { email_verified: true })
      .firestore();

    await assertSucceeds(
      setDoc(
        doc(verifiedDb, "connectionRequests", "req-verified-ok"),
        sampleConnectionRequest({ ownerVerified: true }),
      ),
    );

    await assertFails(
      setDoc(
        doc(verifiedDb, "connectionRequests", "req-verified-mismatch"),
        sampleConnectionRequest({ ownerVerified: false }),
      ),
    );
  });

  it("requires ownerVerified: false when email_verified is false or absent, preventing spoofing", async () => {
    for (const token of [{ email_verified: false }, {}]) {
      const unverifiedDb = rulesEnv()
        .authenticatedContext(OWNER_ID, token)
        .firestore();

      await assertFails(
        setDoc(
          doc(unverifiedDb, "connectionRequests", `req-spoof-${String(token.email_verified)}`),
          sampleConnectionRequest({ ownerVerified: true }),
        ),
      );

      await assertSucceeds(
        setDoc(
          doc(unverifiedDb, "connectionRequests", `req-honest-${String(token.email_verified)}`),
          sampleConnectionRequest({ ownerVerified: false }),
        ),
      );
    }
  });
});

describe.skipIf(!hasFirestoreEmulator)("anonymous checkout isolation rules", () => {
  it("keeps payment transfer markers inaccessible to all client sessions", async () => {
    await rulesEnv().withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "certificateTransfers", "anon-1_lot-1"), { targetUid: "member-1" });
    });
    for (const provider of ["anonymous", "password"] as const) {
      const db = rulesEnv().authenticatedContext("anon-1", { firebase: { sign_in_provider: provider } }).firestore();
      await assertFails(getDoc(doc(db, "certificateTransfers", "anon-1_lot-1")));
      await assertFails(deleteDoc(doc(db, "certificateTransfers", "anon-1_lot-1")));
      await assertFails(setDoc(doc(db, "certificateTransfers", "anon-1_lot-2"), { targetUid: "anon-1" }));
    }
  });

  it("allows an anonymous checkout uid to read only its own certificatePurchases grant and blocks member writes", async () => {
    await rulesEnv().withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "certificatePurchases", "anon-1_lot-1"), {
        uid: "anon-1",
        certKey: "lot-1",
        status: "granted",
      });
      await setDoc(doc(context.firestore(), "certificatePurchases", "other-1_lot-1"), {
        uid: "other-1",
        certKey: "lot-1",
        status: "granted",
      });
    });

    const anonDb = rulesEnv()
      .authenticatedContext("anon-1", { firebase: { sign_in_provider: "anonymous" } })
      .firestore();

    await assertSucceeds(getDoc(doc(anonDb, "certificatePurchases", "anon-1_lot-1")));
    await assertFails(getDoc(doc(anonDb, "certificatePurchases", "other-1_lot-1")));
    await assertFails(
      setDoc(doc(anonDb, "certificatePurchases", "anon-1_lot-2"), {
        uid: "anon-1",
        certKey: "lot-2",
      }),
    );
    await assertFails(
      setDoc(
        doc(anonDb, "users", "anon-1"),
        ownerProfile({ legalConsent: currentConsent() }),
      ),
    );
    await assertFails(
      setDoc(doc(anonDb, "builders", "anon-1"), {
        ownerUid: "anon-1",
        companyName: "Anon Builder",
        contactEmail: "anon@example.com",
        serviceAreas: ["San Diego, CA"],
        active: true,
        credits: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });
});


