import { describe, expect, test } from "@jest/globals";
import { buildParcelPlanModel } from "../lib/parcel/plan-geometry";
import {
  aduSetbacks,
  buildEstimatedParcel,
  defaultAduConfig,
  footprintOptions,
  parcelPresets,
  scenePlacement,
} from "../lib/shared-core";

describe("buildParcelPlanModel", () => {
  test("builds valid 2D SVG geometry for a sample lot with known existing house", () => {
    const parcel = parcelPresets[0];
    const pose = scenePlacement.getDefaultAduPose(parcel, defaultAduConfig);
    const plan = buildParcelPlanModel(parcel, defaultAduConfig, pose);

    expect(plan.valid).toBe(true);
    if (!plan.valid) return;

    expect(plan.lotRect).toEqual({ x: -20, y: -62.5, width: 40, height: 125 });
    expect(plan.envelopePoints).toBeTruthy();
    expect(plan.existingHousePoints).toBeTruthy();
    expect(plan.aduPoints).toBeTruthy();
    expect(plan.frontLabel.text).toBe("FRONT · 40 FT");
    expect(plan.accessibilityLabel).toContain(parcel.address);
    expect(plan.accessibilityLabel).toContain("Existing home footprint shown");
  });

  test("never draws a guessed house polygon when existing footprint is unknown", () => {
    const estimated = buildEstimatedParcel({
      lat: 32.821,
      lng: -117.204,
      formattedAddress: "4200 Clairemont Dr, San Diego, CA 92117",
    });
    const pose = scenePlacement.getDefaultAduPose(estimated, defaultAduConfig);
    const plan = buildParcelPlanModel(estimated, defaultAduConfig, pose);

    expect(plan.valid).toBe(true);
    if (!plan.valid) return;

    expect(plan.existingHousePoints).toBeNull();
    expect(plan.aduPoints).toBeTruthy();
    expect(plan.accessibilityLabel).toContain("Existing home footprint unknown");
  });

  test("updates ADU footprint geometry across selectable footprint options", () => {
    const parcel = parcelPresets[1];
    const smallOpt = footprintOptions[0];
    const largeOpt = footprintOptions[3];

    const smallCfg = {
      ...defaultAduConfig,
      footprint: smallOpt.value,
      width: smallOpt.width,
      length: smallOpt.length,
    };
    const largeCfg = {
      ...defaultAduConfig,
      footprint: largeOpt.value,
      width: largeOpt.width,
      length: largeOpt.length,
    };

    const smallPlan = buildParcelPlanModel(
      parcel,
      smallCfg,
      scenePlacement.getDefaultAduPose(parcel, smallCfg),
    );
    const largePlan = buildParcelPlanModel(
      parcel,
      largeCfg,
      scenePlacement.getDefaultAduPose(parcel, largeCfg),
    );

    expect(smallPlan.valid && largePlan.valid).toBe(true);
    if (!smallPlan.valid || !largePlan.valid) return;
    expect(smallPlan.aduPoints).not.toBe(largePlan.aduPoints);
  });

  test("returns invalid fallback instead of NaN when parcel dimensions are degenerate", () => {
    const broken = { ...parcelPresets[0], lotWidth: 0, lotLength: Number.NaN };
    const plan = buildParcelPlanModel(broken, defaultAduConfig, {
      x: 0,
      z: 0,
      rotationDeg: 0,
    });
    expect(plan.valid).toBe(false);
  });

  test("draws no setback line when the setbacks leave no buildable area", () => {
    const base = parcelPresets[0];
    const side = aduSetbacks(base, defaultAduConfig).side;
    expect(side).toBeGreaterThan(0);
    // Side setbacks consume the full width: the envelope collapses to a line.
    const narrow = { ...base, lotWidth: side * 2 };
    const plan = buildParcelPlanModel(narrow, defaultAduConfig, { x: 0, z: 0, rotationDeg: 0 });
    expect(plan.valid).toBe(true);
    if (!plan.valid) return;
    expect(plan.envelopePoints).toBeNull();
  });
});
