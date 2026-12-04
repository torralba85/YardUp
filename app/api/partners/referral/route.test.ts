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
const verifyPhoneProof = vi.hoisted(() => vi.fn());
const discardPhoneProofUser = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/phone-proof", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/phone-proof")>()),
  verifyPhoneProof,
  discardPhoneProofUser,
}));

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
    function withSms(phone: string | null, smsConsent: boolean, phoneProof?: string) {
      return {
        ...body,
        ...(phoneProof ? { phoneProof } : {}),
        handoff: {
          ...body.handoff,
          smsConsent,
          homeowner: { ...body.handoff.homeowner, phone },
        },
      };
    }

    const proof = { uid: "phone-check-1", phone: "+16265550100", verifiedAt: "2026-12-07T18:00:00.000Z" };

    beforeEach(() => {
      verifyPhoneProof.mockReset();
      discardPhoneProofUser.mockReset();
      discardPhoneProofUser.mockResolvedValue(undefined);
    });

    it("drops a texts opt-in while NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION is off, since the number is unproven", async () => {
      vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "");
      const res = await POST(post(withSms("(626) 555-0100", true)));
      expect(res.status).toBe(200);
      expect(createPartnerReferral).toHaveBeenCalledOnce();
      const [, request] = createPartnerReferral.mock.calls[0];
      expect(request.handoff.smsConsent).toBe(false);
      // The typed number still goes along for email or a manually dialed call.
      expect(request.handoff.homeowner.phone).toBe("(626) 555-0100");
      expect(verifyPhoneProof).not.toHaveBeenCalled();
    });

    it("takes a texts opt-in with a valid proof, records when it was verified, then discards the check's user", async () => {
      vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "true");
      verifyPhoneProof.mockResolvedValue(proof);

      const res = await POST(post(withSms("(626) 555-0100", true, "proof-token")));

      expect(res.status).toBe(200);
      expect(verifyPhoneProof).toHaveBeenCalledWith("proof-token", "+16265550100");
      expect(createPartnerReferral).toHaveBeenCalledOnce();
      const [, request] = createPartnerReferral.mock.calls[0];
      expect(request.handoff.smsConsent).toBe(true);
      // The verified number is what gets stored and sent, not the typed text.
      expect(request.handoff.homeowner.phone).toBe("+16265550100");
      expect(request.phoneVerifiedAt).toBe("2026-12-07T18:00:00.000Z");
      // The proof is a credential: it never reaches the ledger.
      expect(JSON.stringify(request)).not.toContain("proof-token");
      expect(discardPhoneProofUser).toHaveBeenCalledWith("phone-check-1");
    });

    it("rejects a texts opt-in with 403 and writes nothing when the proof is missing or doesn't check out", async () => {
      vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "true");

      const missingRes = await POST(post(withSms("(626) 555-0100", true)));
      expect(missingRes.status).toBe(403);
      expect(await missingRes.json()).toEqual({ error: "Verify your phone number before agreeing to texts." });
      expect(verifyPhoneProof).not.toHaveBeenCalled();

      verifyPhoneProof.mockResolvedValue(null);
      const badRes = await POST(post(withSms("(626) 555-0100", true, "someone-elses-token")));
      expect(badRes.status).toBe(403);

      expect(createPartnerReferral).not.toHaveBeenCalled();
      expect(discardPhoneProofUser).not.toHaveBeenCalled();
    });

    it("keeps the check's user when the referral fails, so a retry can reuse the proof", async () => {
      vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "true");
      verifyPhoneProof.mockResolvedValue(proof);
      createPartnerReferral.mockRejectedValue(new Error("firestore down"));
      vi.spyOn(console, "error").mockImplementation(() => {});

      const res = await POST(post(withSms("(626) 555-0100", true, "proof-token")));
      expect(res.status).toBe(500);
      expect(discardPhoneProofUser).not.toHaveBeenCalled();
    });

    it("needs no proof when the text box is left unticked", async () => {
      vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "true");
      const res = await POST(post(withSms("(626) 555-0100", false)));
      expect(res.status).toBe(200);
      expect(createPartnerReferral).toHaveBeenCalledOnce();
      expect(createPartnerReferral.mock.calls[0][1].phoneVerifiedAt).toBeNull();
      expect(verifyPhoneProof).not.toHaveBeenCalled();
    });
  });
});
