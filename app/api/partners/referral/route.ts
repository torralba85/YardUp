import { type NextRequest, NextResponse } from "next/server";
import {
  isGreatBuildzReferralEnabled,
  validatePartnerReferralRequest,
} from "@/lib/partner-referrals";
import { checkAIRateLimit } from "@/lib/server/ai-rate-limit";
import { requireApiAuth } from "@/lib/server/api-auth";
import { createPartnerReferral } from "@/lib/server/partner-referrals";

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
 * sits outside the pilot agreement's liability cap (§ 13.3).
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

  try {
    const { handoff } = validation.value;
    const referral = await createPartnerReferral(auth.uid, {
      ...validation.value,
      handoff: { ...handoff, homeowner: { ...handoff.homeowner, email: auth.email } },
    });
    return NextResponse.json(referral, { headers });
  } catch (err) {
    console.error("[partners/referral] failed for uid", auth.uid, err);
    return NextResponse.json(
      { error: "Could not send this referral. Please try again." },
      { status: 500, headers },
    );
  }
}
