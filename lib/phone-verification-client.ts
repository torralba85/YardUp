import {
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signOut,
  type ConfirmationResult,
  type User,
} from "firebase/auth";
import { auth, getPhoneProofAuth } from "@/lib/firebase";

/** Client contract for verifying a US phone number by SMS code. */
export interface PhoneVerifier {
  /**
   * Send an SMS verification code to an E.164 phone number (e.g. `+14155550123`).
   * Resolves `{ alreadyVerified: true }`, without texting, when this page
   * already holds a fresh proof for that number from the same account; the
   * caller then treats it as verified.
   */
  sendCode(e164: string): Promise<SendCodeResult>;
  /** Confirm the 6-digit SMS code and resolve with the verified E.164 phone number. */
  confirmCode(code: string): Promise<string>;
  /**
   * The proof the referral route checks for a number verified on this page by
   * the signed-in account, or null when there is none or it is too old to send.
   */
  proofFor(e164: string): string | null;
  /** Clear any pending verification state and reCAPTCHA widget. */
  reset(): void;
}

export interface SendCodeResult {
  alreadyVerified: boolean;
}

/**
 * How long a proof stays usable on the page. The route accepts proofs up to
 * 30 minutes old; the margin covers a slow submit.
 */
export const PHONE_PROOF_REUSE_MS = 20 * 60 * 1000;

/** A code in flight, tied to the account that asked for it. */
interface PendingVerification {
  uid: string;
  confirmationResult: ConfirmationResult;
  e164: string;
}

/** A verified number: the throwaway session's ID token, for one account. */
interface HeldProof {
  uid: string;
  e164: string;
  token: string;
  at: number;
}

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  "auth/invalid-verification-code": "That code didn't match. Check the text and try again.",
  "auth/code-expired": "That code expired. Send a new code and try again.",
  "auth/too-many-requests": "Too many attempts right now. Wait a few minutes and try again.",
  "auth/invalid-phone-number": "That phone number isn't valid. Enter a 10-digit US number.",
  "auth/quota-exceeded": "We can't send verification texts right now. Try again later.",
  "auth/captcha-check-failed": "The security check didn't go through. Try again.",
};

const FALLBACK_ERROR_MESSAGE = "We couldn't verify that number right now. Try again.";

function readErrorCode(err: unknown): string | null {
  if (typeof err === "object" && err !== null && "code" in err) {
    const { code } = err as { code?: unknown };
    if (typeof code === "string") {
      return code;
    }
  }
  return null;
}

/** Map a phone-verification error to a plain sentence with no vendor names or codes. */
export function phoneVerificationErrorMessage(err: unknown): string {
  const code = readErrorCode(err);
  if (code && code in ERROR_MESSAGES) {
    return ERROR_MESSAGES[code];
  }
  return FALLBACK_ERROR_MESSAGE;
}

function requireSignedInUser(): User {
  const user = auth.currentUser;
  if (!user || user.isAnonymous) {
    throw new Error("Sign in to verify your phone number.");
  }
  return user;
}

/**
 * Create a {@link PhoneVerifier} backed by Firebase Phone Auth and an invisible
 * reCAPTCHA mounted inside the element with `recaptchaContainerId`.
 *
 * The code is checked by signing in to a separate, in-memory Auth instance
 * (`getPhoneProofAuth`), never by linking the number to the homeowner's
 * LotFoundry account, so the number never becomes a way to sign in to it. The
 * resulting ID token is the proof the referral route verifies; the route then
 * deletes the throwaway phone-only user.
 *
 * Each send renders its widget into a fresh child of that element and removes
 * it on reset: an invisible widget renders straight into its container and
 * Firebase's `clear()` leaves it there, so reusing one element would fail on
 * the second send. A generation counter drops results from a send or confirm
 * that a later send or reset has overtaken.
 */
export function createFirebasePhoneVerifier(recaptchaContainerId: string): PhoneVerifier {
  let recaptcha: { verifier: RecaptchaVerifier; element: HTMLElement } | null = null;
  let pending: PendingVerification | null = null;
  // Kept across reset(): unticking the text box drops a half-done check, not a finished one.
  let proof: HeldProof | null = null;
  let generation = 0;

  function clearRecaptcha() {
    if (!recaptcha) return;
    const current = recaptcha;
    recaptcha = null;
    try {
      current.verifier.clear();
    } catch {
      // Already cleared, or the container has unmounted.
    }
    current.element.remove();
  }

  function reset() {
    generation += 1;
    pending = null;
    clearRecaptcha();
  }

  function proofFor(e164: string): string | null {
    const user = auth.currentUser;
    if (!proof || !user || proof.uid !== user.uid || proof.e164 !== e164) return null;
    if (Date.now() - proof.at > PHONE_PROOF_REUSE_MS) return null;
    return proof.token;
  }

  async function sendCode(e164: string): Promise<SendCodeResult> {
    requireSignedInUser();
    reset();
    const current = generation;

    if (proofFor(e164)) return { alreadyVerified: true };

    const host = document.getElementById(recaptchaContainerId);
    if (!host) {
      throw new Error("The verification check isn't ready. Try again.");
    }
    const proofAuth = getPhoneProofAuth();
    const element = document.createElement("div");
    host.appendChild(element);
    const verifier = new RecaptchaVerifier(proofAuth, element, { size: "invisible" });
    recaptcha = { verifier, element };

    try {
      const confirmationResult = await signInWithPhoneNumber(proofAuth, e164, verifier);
      // Re-read the account: the code belongs to whoever asked for it.
      const uid = requireSignedInUser().uid;
      if (current === generation) pending = { uid, confirmationResult, e164 };
      return { alreadyVerified: false };
    } catch (err) {
      if (recaptcha?.verifier === verifier) clearRecaptcha();
      throw err;
    }
  }

  async function confirmCode(code: string): Promise<string> {
    const user = requireSignedInUser();
    if (!pending) {
      throw new Error("Request a verification code first.");
    }

    const active = pending;
    // Signed in as someone else since the code was sent: it isn't theirs.
    if (active.uid !== user.uid) {
      reset();
      throw new Error("Request a verification code first.");
    }
    const current = generation;

    const credential = await active.confirmationResult.confirm(code.trim());
    const token = await credential.user.getIdToken();
    proof = { uid: user.uid, e164: active.e164, token, at: Date.now() };
    if (current === generation) reset();
    // The token stays valid without the session; nothing about it is kept.
    await signOut(getPhoneProofAuth()).catch(() => {});
    return active.e164;
  }

  return {
    sendCode,
    confirmCode,
    proofFor,
    reset,
  };
}
