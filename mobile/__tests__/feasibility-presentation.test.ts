import { describe, expect, test } from "@jest/globals";
import {
  buildParcelFeasibilityViewModel,
  describeFireHazard,
  describePermitAuthority,
  sanitizeUserCopy,
} from "../lib/parcel/feasibility-presentation";
import {
  buildEstimatedParcel,
  defaultAduConfig,
  defaultFinancialAssumptions,
  parcelPresets,
  type LiveParcelData,
} from "../lib/shared-core";

function makeSanDiegoParcel(overrides: Partial<LiveParcelData> = {}): LiveParcelData {
  return {
    address: "4200 Clairemont Dr",
    city: "San Diego, CA 92117",
    lotArea: 6200,
    lotWidth: 55,
    lotLength: 112,
    existingHouseSqft: 1450,
    maxLotCoveragePercent: 50,
    setbacks: { front: 15, rear: 13, side: 4 },
    zoning: "RS-1-7",
    boundaryGeoJson: null,
    lat: 32.821,
    lng: -117.204,
    source: "county-gis",
    state: "CA",
    zip: "92117",
    county: "San Diego",
    ...overrides,
  };
}

describe("sanitizeUserCopy", () => {
  test("removes data vendor and dataset names while keeping factual caveats", () => {
    const raw =
      "ATTOM matched the searched property address; Regrid and ArcGIS parcel maps and CAL FIRE plus HUD FY2027 FMR were consulted.";
    const cleaned = sanitizeUserCopy(raw);
    expect(cleaned).not.toMatch(/ATTOM|Regrid|ArcGIS|CAL FIRE|HUD|Realie|Nominatim/i);
    expect(cleaned).toContain("Public property records matched the searched property address");
  });

  test("reads naturally for the shared rent basis label", () => {
    expect(sanitizeUserCopy("HUD fair market rent · Santa Clara County, CA · 1-bed")).toBe(
      "Fair market rent benchmark · Santa Clara County, CA · 1-bed",
    );
  });
});

describe("describeFireHazard", () => {
  test("distinguishes mapped high fire zones, clear 'none', and unchecked 'unknown'", () => {
    const high = describeFireHazard(
      makeSanDiegoParcel({
        fireHazard: {
          zone: "very-high",
          responsibility: "LRA",
          source: "CAL FIRE",
          checkedAt: "2026-12-03T00:00:00Z",
        },
      }),
    );
    // A fire zone adds requirements; it never blocks a backyard home.
    expect(high.status).toBe("review");
    expect(high.badge).toBe("Very High fire zone");
    expect(high.detail).not.toMatch(/\bCAL FIRE\b/i);
    // Setbacks come from the shared rule (Setbacks card), never a blanket fire figure.
    expect(high.detail).not.toMatch(/\d+\s*ft/);

    const none = describeFireHazard(
      makeSanDiegoParcel({
        fireHazard: {
          zone: "none",
          source: "CAL FIRE",
          checkedAt: "2026-12-03T00:00:00Z",
        },
      }),
    );
    expect(none.status).toBe("clear");
    expect(none.label).toBe("Not in a mapped fire hazard zone");

    const unchecked = describeFireHazard(makeSanDiegoParcel({ fireHazard: undefined }));
    expect(unchecked.status).toBe("review");
    expect(unchecked.badge).toBe("Not checked");
  });
});

describe("describePermitAuthority", () => {
  test("renders city, unincorporated county with community, and missing states", () => {
    const city = describePermitAuthority(
      makeSanDiegoParcel({
        permitAuthority: {
          kind: "city",
          name: "San Diego",
          basis: "parcel-record",
          checkedAt: "2026-12-03T00:00:00Z",
        },
      }),
    );
    expect(city.status).toBe("clear");
    expect(city.title).toBe("City of San Diego");

    const county = describePermitAuthority(
      makeSanDiegoParcel({
        permitAuthority: {
          kind: "county",
          name: "San Diego",
          community: "Spring Valley",
          basis: "place-boundary",
          checkedAt: "2026-12-03T00:00:00Z",
        },
      }),
    );
    expect(county.status).toBe("review");
    expect(county.title).toBe("Unincorporated San Diego County (Spring Valley)");
    expect(county.detail).toContain("mailing address");

    const missing = describePermitAuthority(parcelPresets[0]);
    expect(missing.status).toBe("review");
    expect(missing.badge).toBe("Verify locally");
  });
});

describe("buildParcelFeasibilityViewModel", () => {
  test("applies San Diego 0 ft vs 4 ft fire setback rules and strips vendor names", () => {
    const clearFireCity = makeSanDiegoParcel({
      fireHazard: { zone: "none", source: "CAL FIRE", checkedAt: "2026-12-03T00:00:00Z" },
      permitAuthority: {
        kind: "city",
        name: "San Diego",
        basis: "parcel-record",
        checkedAt: "2026-12-03T00:00:00Z",
      },
    });
    const lowVm = buildParcelFeasibilityViewModel(
      clearFireCity,
      defaultAduConfig,
      defaultFinancialAssumptions,
    );
    expect(lowVm.setbacks.side).toBe(0);
    expect(lowVm.setbacks.rear).toBe(0);
    expect(lowVm.rentRangeLabel).toContain("$");
    expect(lowVm.disclosureText).toContain("backyard home");

    const highFireCity = makeSanDiegoParcel({
      fireHazard: { zone: "high", source: "CAL FIRE", checkedAt: "2026-12-03T00:00:00Z" },
      permitAuthority: {
        kind: "city",
        name: "San Diego",
        basis: "parcel-record",
        checkedAt: "2026-12-03T00:00:00Z",
      },
    });
    const fireVm = buildParcelFeasibilityViewModel(
      highFireCity,
      defaultAduConfig,
      defaultFinancialAssumptions,
    );
    expect(fireVm.setbacks.side).toBe(4);
    expect(fireVm.setbacks.rear).toBe(4);

    // Ensure no vendor names leak into any user-facing string in the view model.
    const serialized = JSON.stringify({
      dataNotice: fireVm.dataNotice,
      rentBasisLabel: fireVm.rentBasisLabel,
      disclosureText: fireVm.disclosureText,
      setbacks: fireVm.setbacks,
      fireHazard: fireVm.fireHazard,
      permitAuthority: fireVm.permitAuthority,
      constraints: fireVm.summary.constraints,
    });
    expect(serialized).not.toMatch(/\b(?:ATTOM|Regrid|ArcGIS|CAL FIRE|Realie|Nominatim|HUD)\b/i);
  });

  test("keeps Certificate-only economics out of the locked view", () => {
    const vm = buildParcelFeasibilityViewModel(
      makeSanDiegoParcel(),
      defaultAduConfig,
      defaultFinancialAssumptions,
    );
    // Same as the web's locked Check step: a rent range only. Build cost, net income
    // and payback stay with the Certificate.
    expect(vm.summary.constraints.some((item) => item.group === "Economics")).toBe(false);
    expect(vm).not.toHaveProperty("costRangeLabel");
    const shown = JSON.stringify({
      constraints: vm.summary.constraints,
      rentBasisLabel: vm.rentBasisLabel,
      reviewNote: vm.summary.reviewNote,
    });
    expect(shown).not.toMatch(/NOI|payback/i);
    expect(shown).not.toContain(`${vm.result.monthlyRent.toLocaleString("en-US")}/mo`);
  });

  test("marks estimated parcels as physically estimated with an explicit data notice", () => {
    const estimated = buildEstimatedParcel({
      lat: 32.821,
      lng: -117.204,
      formattedAddress: "4200 Clairemont Dr, San Diego, CA 92117",
    });
    const vm = buildParcelFeasibilityViewModel(
      estimated,
      defaultAduConfig,
      defaultFinancialAssumptions,
    );
    expect(vm.confidence.physicalEstimated).toBe(true);
    expect(vm.confidence.footprintKnown).toBe(false);
    expect(vm.dataNotice).toBeTruthy();
  });
});
