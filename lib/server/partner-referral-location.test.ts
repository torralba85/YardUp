import { describe, expect, it, vi } from "vitest";
import { verifyReferralLocation } from "./partner-referral-location";

const baseProperty = {
  address: "123 Elm St, Pasadena, CA 91101",
  county: "Los Angeles",
  state: "CA",
};

describe("verifyReferralLocation", () => {
  it("returns verified when Census state and county match", async () => {
    const lookupAddress = vi.fn().mockResolvedValue({
      state: "CA",
      county: "Los Angeles",
      zip: "91101",
    });

    await expect(verifyReferralLocation(baseProperty, { lookupAddress })).resolves.toEqual({
      status: "verified",
      county: "Los Angeles",
      state: "CA",
    });
    expect(lookupAddress).toHaveBeenCalledWith(baseProperty.address);
  });

  it("compares state and county case-insensitively and ignores a trailing County suffix", async () => {
    const lookupAddress = vi.fn().mockResolvedValue({
      state: "ca",
      county: "los angeles County",
      zip: "91101",
    });

    await expect(
      verifyReferralLocation(
        { ...baseProperty, county: "LOS ANGELES county", state: "ca" },
        { lookupAddress },
      ),
    ).resolves.toEqual({
      status: "verified",
      county: "los angeles",
      state: "CA",
    });
  });

  it("returns mismatch when Census resolves the address to a different county", async () => {
    const lookupAddress = vi.fn().mockResolvedValue({
      state: "CA",
      county: "Sacramento",
      zip: "95814",
    });

    await expect(verifyReferralLocation(baseProperty, { lookupAddress })).resolves.toEqual({
      status: "mismatch",
      county: "Sacramento",
      state: "CA",
    });
  });

  it("returns mismatch when Census resolves the address to a different state", async () => {
    const lookupAddress = vi.fn().mockResolvedValue({
      state: "NV",
      county: "Clark",
      zip: "89101",
    });

    await expect(verifyReferralLocation(baseProperty, { lookupAddress })).resolves.toEqual({
      status: "mismatch",
      county: "Clark",
      state: "NV",
    });
  });

  it("returns unverified when Census has no match or times out", async () => {
    const lookupAddress = vi.fn().mockResolvedValue(null);

    await expect(verifyReferralLocation(baseProperty, { lookupAddress })).resolves.toEqual({
      status: "unverified",
    });
  });

  it("returns unverified when the lookup throws", async () => {
    const lookupAddress = vi.fn().mockRejectedValue(new Error("network down"));

    await expect(verifyReferralLocation(baseProperty, { lookupAddress })).resolves.toEqual({
      status: "unverified",
    });
  });

  it("returns unverified when Census returns a matching state without a county", async () => {
    const lookupAddress = vi.fn().mockResolvedValue({
      state: "CA",
      zip: "91101",
    });

    await expect(verifyReferralLocation(baseProperty, { lookupAddress })).resolves.toEqual({
      status: "unverified",
      state: "CA",
    });
  });
});
