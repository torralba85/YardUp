import { type NextRequest, NextResponse } from "next/server";
import {
  isGreatBuildzReferralEnabled,
  isPartnerPhoneVerificationEnabled,
  validatePartnerReferralRequest,
} from "@/lib/partner-referrals";
import { toE164US } from "@/lib/phone-e164";
import { checkAIRateLimit } from "@/lib/server/ai-rate-limit";
import { requireApiAuth } from "@/lib/server/api-auth";
import { verifyReferralLocation } from "@/lib/server/partner-referral-location";
import { createPartnerReferral } from "@/lib/server/partner-referrals";
import {
  discardPhoneProofUser,
  readPhoneProofToken,
  verifyPhoneProof,
  type PhoneProof,
} from "@/lib/server/phone-proof";

/** Run on the Node.js runtime: the Admin SDK is not Edge-compatible. */
export const runtime = "nodejs";

const headers = { "Cache-Control": "private, no-store" };

/**
 * POST /api/partners/referral
 *
 * Homeowner-directed referral to a partner network (GreatBuildz). Signed-in
 * only, off unless `NEXT_PUBLIC_GREATBUILDZ_REFERRAL=true`, limited per
 * account. The body is rebuilt from known fields before it is stored in the
 * server-only `partnerReferrals` ledger and emailed to the partner.
 *
 * The homeowner email is the account's verified email, never the one in the
 * body: the introduction copies it, and the consent record kept against it
 * sits outside the pilot agreement's liability cap (Section 13.4).
 */
export async function POST(request: NextRequest) {
  if (!isGreatBuildzReferralEnabled()) {
    return NextResponse.json({ error: "Partner referrals are not available." }, { status: 404, headers });
  }

  const auth = await requireApiAuth(request);
  if (auth instanceof NextResponse) return auth;
  if (!auth.email || !auth.emailVerified) {
    return NextResponse.json(
      { error: "Verify your account email before sending an introduction." },
      { status: 403, headers },
    );
  }

  // Firestore-backed, so the cap holds across function instances.
  const limited = await checkAIRateLimit(request, {
    namespace: "partner-referral",
    clientKey: auth.uid,
    limit: 5,
    windowMs: 60 * 60 * 1000,
  });
  if (limited) return limited;

  const body = await request.json().catch(() => null);
  const validation = validatePartnerReferralRequest(body);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400, headers });
  }

  const { handoff } = validation.value;
  let homeownerPhone = handoff.homeowner.phone;
  // Text consent counts only for a number proven to be the homeowner's. With the
  // SMS check off, a typed number could be anyone's, so the opt-in is dropped and
  // neither the consent record nor the introduction claims it.
  const smsConsent = isPartnerPhoneVerificationEnabled() && handoff.smsConsent;

  let phoneProof: PhoneProof | null = null;
  if (smsConsent) {
    // The proof is a phone-only session's ID token, sent beside the request and
    // never stored: it shows the homeowner entered an SMS code sent to this number.
    const normalizedPhone = handoff.homeowner.phone ? toE164US(handoff.homeowner.phone) : null;
    const token = readPhoneProofToken(body);
    phoneProof = normalizedPhone && token ? await verifyPhoneProof(token, normalizedPhone) : null;
    if (!phoneProof) {
      return NextResponse.json(
        { error: "Verify your phone number before agreeing to texts." },
        { status: 403, headers },
      );
    }
    // Store and send the number that was verified, not the typed text.
    homeownerPhone = phoneProof.phone;
  }

  const locationCheck = await verifyReferralLocation({
    address: handoff.property.address,
    city: handoff.property.city,
    county: handoff.property.county,
    state: handoff.property.state,
    zip: handoff.property.zip,
  });
  if (locationCheck.status === "mismatch") {
    return NextResponse.json(
      { error: "We couldn't confirm this property's county. Please search the address again." },
      { status: 422, headers },
    );
  }

  try {
    const referral = await createPartnerReferral(auth.uid, {
      ...validation.value,
      handoff: {
        ...handoff,
        smsConsent,
        homeowner: { ...handoff.homeowner, email: auth.email, phone: homeownerPhone },
      },
      locationCheck,
      phoneVerifiedAt: phoneProof?.verifiedAt ?? null,
    });
    // The throwaway phone-only user has done its job; the ledger keeps the proof's time.
    if (phoneProof) await discardPhoneProofUser(phoneProof.uid);
    return NextResponse.json(referral, { headers });
  } catch (err) {
    console.error("[partners/referral] failed for uid", auth.uid, err);
    return NextResponse.json(
      { error: "Could not send this referral. Please try again." },
      { status: 500, headers },
    );
  }
}
