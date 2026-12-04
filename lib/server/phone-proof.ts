import { getAuth, type DecodedIdToken } from "firebase-admin/auth";
import { getAdminApp } from "@/lib/server/firebase-admin";

/** Oldest phone check, by its sign-in time, that still counts for text consent. */
export const PHONE_PROOF_MAX_AGE_SECONDS = 30 * 60;

/** Longest proof token the route will read from a request body. */
export const PHONE_PROOF_MAX_LENGTH = 4096;

export interface PhoneProof {
  /** The throwaway phone-only user the check created. */
  uid: string;
  /** The number the SMS code proved, in E.164. */
  phone: string;
  /** When the code was confirmed (ISO 8601). */
  verifiedAt: string;
}

/**
 * Check that `token` is a fresh ID token from a phone-only sign-in for exactly
 * `expectedE164`, issued by this project. That is what
 * `createFirebasePhoneVerifier` produces in its separate, in-memory Auth
 * session. Anything else (another account's token, a different number, a
 * session with other sign-in methods, an old check) returns null.
 *
 * Needs no IAM permission: ID tokens are checked against Google's public keys.
 */
export async function verifyPhoneProof(
  token: string,
  expectedE164: string,
  nowMs: number = Date.now(),
): Promise<PhoneProof | null> {
  let decoded: DecodedIdToken;
  try {
    decoded = await getAuth(getAdminApp()).verifyIdToken(token);
  } catch {
    return null;
  }
  const identities = Object.keys(decoded.firebase?.identities ?? {});
  if (decoded.firebase?.sign_in_provider !== "phone") return null;
  // Only a phone-only user is ours to discard afterwards.
  if (decoded.email || identities.some((id) => id !== "phone")) return null;
  if (!decoded.phone_number || decoded.phone_number !== expectedE164) return null;
  if (nowMs / 1000 - decoded.auth_time > PHONE_PROOF_MAX_AGE_SECONDS) return null;
  return {
    uid: decoded.uid,
    phone: decoded.phone_number,
    verifiedAt: new Date(decoded.auth_time * 1000).toISOString(),
  };
}

/**
 * Delete the throwaway phone-only user behind a used proof. Best effort: a
 * leftover phone-only user holds no LotFoundry data. Uses the
 * `firebaseauth.users.delete` permission the api service account already has.
 */
export async function discardPhoneProofUser(uid: string): Promise<void> {
  try {
    await getAuth(getAdminApp()).deleteUser(uid);
  } catch (err) {
    console.error("[partners/referral] could not delete the phone-check user", uid, err);
  }
}

/** The proof token from a request body, if it is a plausible string. */
export function readPhoneProofToken(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const value = (body as { phoneProof?: unknown }).phoneProof;
  if (typeof value !== "string" || value.length === 0 || value.length > PHONE_PROOF_MAX_LENGTH) return null;
  return value;
}
