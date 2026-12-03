import { describe, expect, it, vi } from "vitest";
import { referralLookupAddress, verifyReferralLocation } from "./partner-referral-location";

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

  it("looks up the full one-line address when the parcel carries only the street", async () => {
    const lookupAddress = vi.fn().mockResolvedValue({ state: "CA", county: "Los Angeles County" });
    await expect(
      verifyReferralLocation(
        { address: "123 Elm St", city: "Pasadena", county: "Los Angeles", state: "CA", zip: "91101" },
        { lookupAddress },
      ),
    ).resolves.toMatchObject({ status: "verified" });
    expect(lookupAddress).toHaveBeenCalledWith("123 Elm St, Pasadena, CA 91101");
  });
});

describe("referralLookupAddress", () => {
  it.each([
    [{ address: "123 Elm St, Pasadena, CA 91101", city: "Pasadena", state: "CA", zip: "91101" }, "123 Elm St, Pasadena, CA 91101"],
    [{ address: "123 Elm St", city: "Pasadena", state: "CA", zip: "91101" }, "123 Elm St, Pasadena, CA 91101"],
    [{ address: "123 Elm St", city: "Pasadena, CA 91101", state: "CA", zip: "91101" }, "123 Elm St, Pasadena, CA 91101"],
    [{ address: "123 Elm St", city: "Pasadena, CA", state: "CA", zip: "91101" }, "123 Elm St, Pasadena, CA 91101"],
    [{ address: "123 Elm St", city: "", state: "CA", zip: "91101" }, "123 Elm St, CA 91101"],
    [{ address: "123 Elm St", city: "Cathedral City", state: "CA", zip: "" }, "123 Elm St, Cathedral City, CA"],
    [{ address: "123 Main St, Apt 4", city: "Pasadena", state: "CA", zip: "91101" }, "123 Main St, Apt 4, Pasadena, CA 91101"],
  ])("builds %o into %s", (property, expected) => {
    expect(referralLookupAddress(property)).toBe(expected);
  });
});
