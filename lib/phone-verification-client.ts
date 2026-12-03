import {
  PhoneAuthProvider,
  RecaptchaVerifier,
  linkWithPhoneNumber,
  updatePhoneNumber,
  type ConfirmationResult,
  type User,
} from "firebase/auth";
import { auth } from "@/lib/firebase";

/** Client contract for verifying a US phone number by SMS code. */
export interface PhoneVerifier {
  /**
   * Send an SMS verification code to an E.164 phone number (e.g. `+14155550123`).
   * Resolves `{ alreadyVerified: true }`, without texting, when the account
   * already has that number; the caller then treats it as verified.
   */
  sendCode(e164: string): Promise<SendCodeResult>;
  /** Confirm the 6-digit SMS code and resolve with the verified E.164 phone number. */
  confirmCode(code: string): Promise<string>;
  /** Clear any pending verification state and reCAPTCHA widget. */
  reset(): void;
}

export interface SendCodeResult {
  alreadyVerified: boolean;
}

/** A code in flight, tied to the account that asked for it. */
type PendingVerification =
  | { kind: "link"; uid: string; confirmationResult: ConfirmationResult; e164: string }
  | { kind: "update"; uid: string; verificationId: string; e164: string };

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  "auth/invalid-verification-code": "That code didn't match. Check the text and try again.",
  "auth/code-expired": "That code expired. Send a new code and try again.",
  "auth/too-many-requests": "Too many attempts right now. Wait a few minutes and try again.",
  "auth/credential-already-in-use": "That number is already on another LotFoundry account.",
  "auth/account-exists-with-different-credential":
    "That number is already on another LotFoundry account.",
  "auth/invalid-phone-number": "That phone number isn't valid. Enter a 10-digit US number.",
  "auth/quota-exceeded": "We can't send verification texts right now. Try again later.",
  "auth/captcha-check-failed": "The security check didn't go through. Try again.",
  "auth/provider-already-linked": "This account already has a phone number. Send a new code to replace it.",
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

function existingPhoneNumber(user: User): string | null {
  if (user.phoneNumber) {
    return user.phoneNumber;
  }
  const phoneProvider = user.providerData?.find((entry) => entry.providerId === "phone");
  return phoneProvider?.phoneNumber ?? null;
}

function hasPhoneProvider(user: User): boolean {
  return (
    Boolean(user.phoneNumber) ||
    Boolean(user.providerData?.some((entry) => entry.providerId === "phone"))
  );
}

/**
 * Create a {@link PhoneVerifier} backed by Firebase Phone Auth and an invisible
 * reCAPTCHA mounted inside the element with `recaptchaContainerId`.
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

  async function sendCode(e164: string): Promise<SendCodeResult> {
    const user = requireSignedInUser();
    reset();
    const current = generation;

    // Another tab may have added or changed the number since this one loaded.
    try {
      await user.reload?.();
    } catch {
      // Use what this tab knows; Firebase rejects a stale link attempt anyway.
    }
    if (current !== generation) return { alreadyVerified: false };

    if (existingPhoneNumber(user) === e164) {
      await user.getIdToken(true);
      return { alreadyVerified: true };
    }

    const host = document.getElementById(recaptchaContainerId);
    if (!host) {
      throw new Error("The verification check isn't ready. Try again.");
    }
    const element = document.createElement("div");
    host.appendChild(element);
    const verifier = new RecaptchaVerifier(auth, element, { size: "invisible" });
    recaptcha = { verifier, element };

    try {
      let next: PendingVerification;
      if (hasPhoneProvider(user)) {
        const provider = new PhoneAuthProvider(auth);
        const verificationId = await provider.verifyPhoneNumber(e164, verifier);
        next = { kind: "update", uid: user.uid, verificationId, e164 };
      } else {
        const confirmationResult = await linkWithPhoneNumber(user, e164, verifier);
        next = { kind: "link", uid: user.uid, confirmationResult, e164 };
      }
      if (current === generation) pending = next;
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
    const trimmedCode = code.trim();

    let tokenUser: User = user;
    if (active.kind === "link") {
      const credential = await active.confirmationResult.confirm(trimmedCode);
      if (
        credential &&
        typeof credential === "object" &&
        "user" in credential &&
        credential.user &&
        typeof credential.user.getIdToken === "function"
      ) {
        tokenUser = credential.user;
      }
    } else {
      const phoneCredential = PhoneAuthProvider.credential(active.verificationId, trimmedCode);
      await updatePhoneNumber(user, phoneCredential);
    }

    // The code is spent once the number is on the account. If the token refresh
    // below fails, the next send sees the number and skips the text.
    if (current === generation) reset();
    await tokenUser.getIdToken(true);
    return active.e164;
  }

  return {
    sendCode,
    confirmCode,
    reset,
  };
}
