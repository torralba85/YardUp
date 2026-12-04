import { describe, expect, it } from "vitest";
import {
  defaultAduConfig,
  defaultFinancialAssumptions,
  parcelPresets,
} from "./feasibility";
import {
  bucketBuildBand,
  bucketRentBand,
  buildConnectionSnapshot,
  connectionArea,
  buildLeadPreview,
  extractZip,
  getMatchedBuilders,
  normalizeServiceArea,
  parseParcelCityState,
  validateOwnerContact,
} from "./marketplace";
import type { BuilderProfile } from "./marketplace-types";

const builders: BuilderProfile[] = [
  {
    id: "builder-seattle",
    ownerUid: "builder-seattle",
    companyName: "Seattle ADU Works",
    contactEmail: "team@seattle.example",
    phone: null,
    licenseNumber: null,
    serviceAreas: [{ city: "Seattle", state: "WA", key: "seattle-wa" }],
    active: true,
    credits: 0,
    createdAt: null,
    updatedAt: null,
  },
  {
    id: "builder-portland",
    ownerUid: "builder-portland",
    companyName: "Portland Homes",
    contactEmail: "team@portland.example",
    phone: null,
    licenseNumber: null,
    serviceAreas: [{ city: "Portland", state: "OR", key: "portland-or" }],
    active: true,
    credits: 0,
    createdAt: null,
    updatedAt: null,
  },
  {
    id: "inactive-seattle",
    ownerUid: "inactive-seattle",
    companyName: "Inactive Builder",
    contactEmail: "inactive@example.com",
    phone: null,
    licenseNumber: null,
    serviceAreas: [{ city: "Seattle", state: "WA", key: "seattle-wa" }],
    active: false,
    credits: 0,
    createdAt: null,
    updatedAt: null,
  },
];

describe("marketplace domain helpers", () => {
  it("matches explicit county and state coverage without crossing state borders", () => {
    const candidates = [
      { id: "county", active: true, serviceAreas: [normalizeServiceArea("Los Angeles County", "California", "county")] },
      { id: "state", active: true, serviceAreas: [normalizeServiceArea("", "CA", "state")] },
      { id: "wrong-state", active: true, serviceAreas: [normalizeServiceArea("Los Angeles", "TX", "county")] },
      { id: "city", active: true, serviceAreas: [normalizeServiceArea("Los Angeles", "CA")] },
    ];
    expect(getMatchedBuilders(candidates, { city: "Sherman Oaks", state: "CA", county: "Los Angeles" }).map(b => b.id)).toEqual(["county", "state"]);
    expect(getMatchedBuilders(candidates, { city: "Sherman Oaks", state: "CA" }).map(b => b.id)).toEqual(["state"]);
    expect(getMatchedBuilders(candidates, "Sherman Oaks, XX")).toEqual([]);
    expect(parseParcelCityState("Las Vegas, Nevada 89101")?.state).toBe("NV");
  });
  it("normalizes service areas to city-state keys", () => {
    expect(normalizeServiceArea(" Seattle ", "wa")).toEqual({
      city: "Seattle",
      state: "WA",
      key: "seattle-wa",
    });
  });

  it("parses parcel city/state while ignoring zip codes", () => {
    expect(parseParcelCityState("Seattle, WA 98115")).toEqual({
      city: "Seattle",
      state: "WA",
      key: "seattle-wa",
    });
  });

  it("reads a parcel's state the same way for the Builders step and the snapshot", () => {
    const preset = parcelPresets[0];
    // A state field wins and is normalized; without one the city line supplies it.
    // Live parcels carry `state`; presets don't, so build one outside the literal.
    const live = { ...preset, city: "Los Angeles, CA 90012", state: "california" };
    expect(connectionArea(live)?.state).toBe("CA");
    expect(connectionArea({ ...preset, city: "Los Angeles, CA 90012" })?.state).toBe("CA");
    expect(connectionArea({ ...preset, city: "Somewhere" })).toBeNull();
  });

  it("matches only active builders in the parcel service area", () => {
    expect(getMatchedBuilders(builders, "Seattle, WA 98115").map((b) => b.id)).toEqual([
      "builder-seattle",
    ]);
  });

  it("validates minimal owner contact details and consent", () => {
    expect(
      validateOwnerContact({
        name: "Jane Owner",
        email: "jane@example.com",
        phone: "",
        message: "",
        consent: true,
      }),
    ).toEqual({
      ok: true,
      contact: {
        name: "Jane Owner",
        email: "jane@example.com",
        phone: null,
        message: null,
      },
    });
  });

  it("rejects missing consent", () => {
    expect(
      validateOwnerContact({
        name: "Jane Owner",
        email: "jane@example.com",
        phone: "",
        message: "",
        consent: false,
      }),
    ).toEqual({ ok: false, error: "Consent is required before sharing with builders.", field: "consent" });
  });

  it("names the first field that needs fixing", () => {
    const base = { name: "Jane Owner", email: "jane@example.com", phone: "", message: "", consent: true };
    expect(validateOwnerContact({ ...base, name: " " })).toMatchObject({ ok: false, field: "name" });
    expect(validateOwnerContact({ ...base, email: "jane@" })).toMatchObject({ ok: false, field: "email" });
    expect(validateOwnerContact({ ...base, name: "", email: "" })).toMatchObject({ ok: false, field: "name" });
  });

  it("accepts a phone number with area code and rejects one without", () => {
    const base = { name: "Jane Owner", email: "jane@example.com", phone: "", message: "", consent: true };
    expect(validateOwnerContact({ ...base, phone: "(619) 555-0123" })).toMatchObject({
      ok: true,
      contact: { phone: "(619) 555-0123" },
    });
    expect(validateOwnerContact({ ...base, phone: "+1 619 555 0123" })).toMatchObject({ ok: true });
    expect(validateOwnerContact({ ...base, phone: "555-0123" })).toEqual({
      ok: false,
      error: "Enter a phone number with area code, or leave it blank.",
      field: "phone",
    });
    expect(validateOwnerContact({ ...base, phone: "1234567890123456" })).toMatchObject({ ok: false, field: "phone" });
  });

  it("builds an immutable snapshot payload from the current scenario", () => {
    const parcel = parcelPresets[0];
    const result = {
      aduSqft: 600,
      totalFootprint: 1980,
      allowedFootprint: 2000,
      remainingCapacity: 20,
      coveragePercent: 39.6,
      maxCoveragePercent: 40,
      zoningStatus: "Compliant" as const,
      costLow: 220000,
      costHigh: 270000,
      costPerSqftLow: 367,
      costPerSqftHigh: 450,
      monthlyRent: 2050,
      annualNoi: 16605,
      paybackYears: 15.7,
      warnings: [],
      rentBasis: "Curated demo estimate",
      market: {
        source: "preset" as const,
        area: "Curated demo estimate",
        confidence: "medium" as const,
        verified: false,
      },
      operatingExpenseRatio: 0.325,
    };

    const snapshot = buildConnectionSnapshot({
      parcelKey: "oak-street",
      parcel,
      config: defaultAduConfig,
      assumptions: defaultFinancialAssumptions,
      result,
    });

    expect(snapshot.parcelCity).toBe("Seattle");
    expect(snapshot.parcelState).toBe("WA");
    expect(snapshot.reportText).toContain("LotFoundry Certificate of Feasibility");
  });
});

describe("lead preview redaction (1A paywall split)", () => {
  const result = {
    aduSqft: 600,
    totalFootprint: 1980,
    allowedFootprint: 2000,
    remainingCapacity: 20,
    coveragePercent: 39.6,
    maxCoveragePercent: 40,
    zoningStatus: "Compliant" as const,
    costLow: 218000,
    costHigh: 271000,
    costPerSqftLow: 363,
    costPerSqftHigh: 452,
    monthlyRent: 2080,
    annualNoi: 16605,
    paybackYears: 15.7,
    warnings: [],
    rentBasis: "Curated demo estimate",
    market: {
      source: "preset" as const,
      area: "Curated demo estimate",
      confidence: "medium" as const,
      verified: false,
    },
    operatingExpenseRatio: 0.325,
  };

  const snapshot = buildConnectionSnapshot({
    parcelKey: "oak-street",
    parcel: parcelPresets[0],
    config: defaultAduConfig,
    assumptions: defaultFinancialAssumptions,
    result,
  });

  it("buckets the build range into $25k bands", () => {
    expect(bucketBuildBand(218000, 271000)).toEqual({ low: 200000, high: 275000 });
  });

  it("never collapses a band to zero width", () => {
    expect(bucketBuildBand(210000, 215000)).toEqual({ low: 200000, high: 225000 });
  });

  it("buckets rent to the nearest $250", () => {
    expect(bucketRentBand(2080)).toBe(2000);
    expect(bucketRentBand(2130)).toBe(2250);
  });

  it("extracts a 5-digit ZIP and ignores its absence", () => {
    expect(extractZip("123 Maple St, Seattle, WA 98115, USA")).toBe("98115");
    expect(extractZip("123 Maple St, Seattle, WA")).toBe("");
  });

  it("never reads a five-digit house number as the ZIP", () => {
    expect(extractZip("18585 Del Monte Ave, Morgan Hill, CA 95037")).toBe("95037");
    expect(extractZip("18585 del monte ave")).toBe("");
    expect(extractZip("18585 Del Monte Ave, Morgan Hill, CA 95037-1234")).toBe("95037");
    expect(extractZip("92101")).toBe("92101");
  });

  it("produces a preview with no contact or street fields", () => {
    const preview = buildLeadPreview({ snapshot, previewSerial: "LF-abc123" });

    expect(preview.neighborhood).toBe("Seattle, WA");
    expect(preview.buildBandLow).toBe(200000);
    expect(preview.buildBandHigh).toBe(275000);
    expect(preview.rentBand).toBe(2000);
    // The rent citation rides along so the builder card matches the studio.
    expect(preview.rentBasis).toBe("Curated demo estimate");
    expect(preview.previewSerial).toBe("LF-abc123");

    const serialized = JSON.stringify(preview);
    expect(serialized).not.toContain(snapshot.parcelAddress);
    expect(serialized).not.toContain("@");
    expect(preview).not.toHaveProperty("ownerContact");
  });
});
