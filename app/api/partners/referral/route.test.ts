import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PARTNER_REFERRAL_CONSENT_VERSION } from "@/lib/partner-referrals";
import { resetRateLimitBuckets } from "@/lib/server/rate-limit";

const createPartnerReferral = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/partner-referrals", () => ({ createPartnerReferral }));
const requireApiAuth = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/api-auth", () => ({ requireApiAuth }));
const verifyReferralLocation = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/partner-referral-location", () => ({ verifyReferralLocation }));
const currentAccountPhone = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/account-phone", () => ({ currentAccountPhone }));

import { POST } from "./route";

const body = {
  partnerId: "greatbuildz",
  consentVersion: PARTNER_REFERRAL_CONSENT_VERSION,
  handoff: {
    homeowner: { name: "Jane Owner", email: "jane@example.com", phone: null, message: null },
    smsConsent: false,
    property: {
      address: "123 Elm St, Pasadena, CA 91101", city: "Pasadena", county: "Los Angeles", state: "CA", zip: "91101", lotSqft: 6000,
      existingFootprintSqft: null, zoning: "R1", fireHazard: "none",
    },
    project: {
      aduSqft: 600, widthFt: 20, lengthFt: 30, roof: "gable", finish: "standard", bedroomClass: "1br",
      buildBandLow: 200000, buildBandHigh: 275000, zoningStatus: "Compliant",
    },
  },
};

function post(payload: unknown) {
  return new NextRequest("http://localhost/api/partners/referral", {
    method: "POST",
    body: JSON.stringify(payload),
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  resetRateLimitBuckets();
  createPartnerReferral.mockReset();
  createPartnerReferral.mockResolvedValue({ referralId: "LFR-ABCDEF12", status: "sent", duplicate: false });
  requireApiAuth.mockReset();
  requireApiAuth.mockResolvedValue({ uid: "owner-1", email: "jane@example.com", emailVerified: true });
  verifyReferralLocation.mockReset();
  verifyReferralLocation.mockResolvedValue({ status: "verified", county: "Los Angeles", state: "CA" });
  vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/partners/referral", () => {
  it("is not available until the launch flag is on", async () => {
    vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "");
    const res = await POST(post(body));
    expect(res.status).toBe(404);
    expect(createPartnerReferral).not.toHaveBeenCalled();
  });

  it("records a valid referral for the signed-in owner", async () => {
    const res = await POST(post(body));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ referralId: "LFR-ABCDEF12", status: "sent", duplicate: false });
    expect(createPartnerReferral).toHaveBeenCalledWith("owner-1", expect.objectContaining({ partnerId: "greatbuildz" }));
  });

  it("introduces the account's verified email, not the one in the request", async () => {
    const edited = structuredClone(body);
    edited.handoff.homeowner.email = "someone-else@example.com";
    expect((await POST(post(edited))).status).toBe(200);
    const [, sent] = createPartnerReferral.mock.calls[0];
    expect(sent.handoff.homeowner.email).toBe("jane@example.com");
  });

  it("refuses an account without a verified email", async () => {
    requireApiAuth.mockResolvedValue({ uid: "owner-1", email: "jane@example.com", emailVerified: false });
    expect((await POST(post(body))).status).toBe(403);
    requireApiAuth.mockResolvedValue({ uid: "owner-1" });
    expect((await POST(post(body))).status).toBe(403);
    expect(createPartnerReferral).not.toHaveBeenCalled();
  });

  it("rejects an out-of-area or stale-consent request without recording it", async () => {
    const outside = structuredClone(body);
    outside.handoff.property.county = "Sacramento";
    expect((await POST(post(outside))).status).toBe(400);
    expect((await POST(post({ ...body, consentVersion: "old" }))).status).toBe(400);
    expect(createPartnerReferral).not.toHaveBeenCalled();
  });

  it("limits each account to five referrals an hour", async () => {
    for (let i = 0; i < 5; i += 1) expect((await POST(post(body))).status).toBe(200);
    expect((await POST(post(body))).status).toBe(429);
  });

  it("returns a generic error when the ledger write fails", async () => {
    createPartnerReferral.mockRejectedValue(new Error("firestore down"));
    const res = await POST(post(body));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Could not send this referral. Please try again." });
  });

  it("rejects with 422 and writes nothing when the Census location check mismatches", async () => {
    verifyReferralLocation.mockResolvedValue({ status: "mismatch", county: "Sacramento", state: "CA" });

    const res = await POST(post(body));

    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      error: "We couldn't confirm this property's county. Please search the address again.",
    });
    expect(createPartnerReferral).not.toHaveBeenCalled();
  });

  it("checks the county with the property's city, state and ZIP, not the street alone", async () => {
    const streetOnly = {
      ...body,
      handoff: { ...body.handoff, property: { ...body.handoff.property, address: "123 Elm St" } },
    };
    await POST(post(streetOnly));
    expect(verifyReferralLocation).toHaveBeenCalledWith({
      address: "123 Elm St",
      city: "Pasadena",
      county: "Los Angeles",
      state: "CA",
      zip: "91101",
    });
  });

  it("continues and records locationCheck when the Census lookup is unverified or verified", async () => {
    verifyReferralLocation.mockResolvedValueOnce({ status: "unverified" });
    const unverifiedRes = await POST(post(body));
    expect(unverifiedRes.status).toBe(200);
    expect(createPartnerReferral).toHaveBeenLastCalledWith(
      "owner-1",
      expect.objectContaining({ locationCheck: { status: "unverified" } }),
    );

    const verifiedCheck = { status: "verified", county: "Los Angeles", state: "CA" };
    verifyReferralLocation.mockResolvedValueOnce(verifiedCheck);
    const verifiedRes = await POST(post(body));
    expect(verifiedRes.status).toBe(200);
    expect(createPartnerReferral).toHaveBeenLastCalledWith(
      "owner-1",
      expect.objectContaining({ locationCheck: verifiedCheck }),
    );
  });

  describe("phone verification for text consent", () => {
    function withSms(phone: string | null, smsConsent: boolean) {
      return {
        ...body,
        handoff: {
          ...body.handoff,
          smsConsent,
          homeowner: { ...body.handoff.homeowner, phone },
        },
      };
    }

    it("drops a texts opt-in while NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION is off, since the number is unproven", async () => {
      vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "");
      const res = await POST(post(withSms("(626) 555-0100", true)));
      expect(res.status).toBe(200);
      expect(createPartnerReferral).toHaveBeenCalledOnce();
      const [, request] = createPartnerReferral.mock.calls[0];
      expect(request.handoff.smsConsent).toBe(false);
      // The typed number still goes along for email or a manually dialed call.
      expect(request.handoff.homeowner.phone).toBe("(626) 555-0100");
      expect(currentAccountPhone).not.toHaveBeenCalled();
    });

    it("allows smsConsent when the flag is on and the token phone matches", async () => {
      vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "true");
      requireApiAuth.mockResolvedValue({
        uid: "owner-1",
        email: "jane@example.com",
        emailVerified: true,
        phoneNumber: "+16265550100",
      });

      currentAccountPhone.mockResolvedValue("+16265550100");
      const res = await POST(post(withSms("(626) 555-0100", true)));

      expect(res.status).toBe(200);
      expect(currentAccountPhone).toHaveBeenCalledWith("owner-1");
      expect(createPartnerReferral).toHaveBeenCalledOnce();
      // The verified number is what gets stored and sent, not the typed text.
      expect(createPartnerReferral.mock.calls[0][1].handoff.homeowner.phone).toBe("+16265550100");
    });

    it("rejects smsConsent with 403 and writes nothing when the token phone is missing or differs", async () => {
      vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "true");

      const missingRes = await POST(post(withSms("(626) 555-0100", true)));
      expect(missingRes.status).toBe(403);
      expect(await missingRes.json()).toEqual({
        error: "Verify your phone number before agreeing to texts.",
      });

      requireApiAuth.mockResolvedValue({
        uid: "owner-1",
        email: "jane@example.com",
        emailVerified: true,
        phoneNumber: "+16265550199",
      });
      const mismatchRes = await POST(post(withSms("(626) 555-0100", true)));
      expect(mismatchRes.status).toBe(403);
      expect(await mismatchRes.json()).toEqual({
        error: "Verify your phone number before agreeing to texts.",
      });
      expect(createPartnerReferral).not.toHaveBeenCalled();
    });

    it("rejects a token whose number the account no longer has", async () => {
      vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "true");
      requireApiAuth.mockResolvedValue({
        uid: "owner-1",
        email: "jane@example.com",
        emailVerified: true,
        phoneNumber: "+16265550100",
      });
      currentAccountPhone.mockResolvedValue("+16265550199");

      const res = await POST(post(withSms("(626) 555-0100", true)));
      expect(res.status).toBe(403);
      expect(createPartnerReferral).not.toHaveBeenCalled();
    });

    it("says so, rather than blaming the number, when the account record can't be read", async () => {
      vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "true");
      requireApiAuth.mockResolvedValue({
        uid: "owner-1",
        email: "jane@example.com",
        emailVerified: true,
        phoneNumber: "+16265550100",
      });
      currentAccountPhone.mockRejectedValue(Object.assign(new Error("denied"), { code: "auth/insufficient-permission" }));
      vi.spyOn(console, "error").mockImplementation(() => {});

      const res = await POST(post(withSms("(626) 555-0100", true)));
      expect(res.status).toBe(503);
      expect(createPartnerReferral).not.toHaveBeenCalled();
    });

    it("allows requests without smsConsent when the flag is on and no phone is verified", async () => {
      vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "true");
      const res = await POST(post(withSms("(626) 555-0100", false)));
      expect(res.status).toBe(200);
      expect(createPartnerReferral).toHaveBeenCalledOnce();
    });
  });
});
