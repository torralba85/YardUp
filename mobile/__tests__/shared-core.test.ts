import { describe, expect, test } from "@jest/globals";
import {
  COLOR,
  CURRENT_LEGAL_CONSENT,
  GUEST_LOOKUP_LIMIT,
  STORE_PRODUCTS,
  calculateFeasibility,
  createGuestLookupStore,
  createSavedScenarioStore,
  defaultAduConfig,
  defaultFinancialAssumptions,
  isValidCurrentLegalConsent,
  parcelPresets,
  summarizeFeasibility,
  type GuestLookupStorage,
  type SavedScenarioStorage,
} from "../lib/shared-core";

function createMemoryStorage(): GuestLookupStorage & SavedScenarioStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe("shared-core boundary", () => {
  test("executes real feasibility and verdict calculations inside React Native", () => {
    const preset = parcelPresets[0];
    const result = calculateFeasibility(
      preset,
      defaultAduConfig,
      defaultFinancialAssumptions,
    );
    const summary = summarizeFeasibility(preset, result, defaultAduConfig);

    expect(result.aduSqft).toBe(600);
    expect(result.costLow).toBeGreaterThan(0);
    expect(result.costHigh).toBeGreaterThanOrEqual(result.costLow);
    expect(result.monthlyRent).toBeGreaterThan(0);
    expect(["Likely Feasible", "Needs Review", "Unlikely"]).toContain(summary.verdict);
    expect(summary.constraints.length).toBeGreaterThan(0);
  });

  test("shares canonical Play product IDs, legal consent, and design tokens", () => {
    expect(STORE_PRODUCTS.certificate.id).toBe("com.lotfoundry.certificate.credit1");
    expect(isValidCurrentLegalConsent(CURRENT_LEGAL_CONSENT)).toBe(true);
    expect(isValidCurrentLegalConsent({ ...CURRENT_LEGAL_CONSENT, adultConfirmed: false })).toBe(
      false,
    );
    expect(COLOR["lot-chalk"]).toBe("#F5F5F0");
    expect(COLOR["lot-orange"]).toBe("#E56330");
  });

  test("runs storage-agnostic guest-lookup and saved-scenario stores without DOM globals", () => {
    const storage = createMemoryStorage();
    const guest = createGuestLookupStore(storage);

    expect(guest.remaining()).toBe(GUEST_LOOKUP_LIMIT);
    expect(guest.canLookup()).toBe(true);
    for (let i = 0; i < GUEST_LOOKUP_LIMIT; i += 1) {
      guest.consume();
    }
    expect(guest.remaining()).toBe(0);
    expect(guest.canLookup()).toBe(false);
    guest.reset();
    expect(guest.remaining()).toBe(GUEST_LOOKUP_LIMIT);

    const scenarios = createSavedScenarioStore(storage);
    const saved = scenarios.save({
      name: "San Diego 600 sf",
      parcelId: parcelPresets[0].id,
      config: defaultAduConfig,
      assumptions: defaultFinancialAssumptions,
    });
    expect(scenarios.list()).toHaveLength(1);
    expect(scenarios.load(saved.id)?.name).toBe("San Diego 600 sf");
    scenarios.remove(saved.id);
    expect(scenarios.list()).toHaveLength(0);
  });
});
