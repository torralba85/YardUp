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
  /** Send an SMS verification code to an E.164 phone number (e.g. `+14155550123`). */
  sendCode(e164: string): Promise<void>;
  /** Confirm the 6-digit SMS code and resolve with the verified E.164 phone number. */
  confirmCode(code: string): Promise<string>;
  /** Clear any pending verification state and reCAPTCHA widget. */
  reset(): void;
}

type PendingVerification =
  | { kind: "already-verified"; e164: string }
  | { kind: "link"; confirmationResult: ConfirmationResult; e164: string }
  | { kind: "update"; verificationId: string; e164: string };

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
 * reCAPTCHA mounted in the element with `recaptchaContainerId`.
 */
export function createFirebasePhoneVerifier(recaptchaContainerId: string): PhoneVerifier {
  let recaptcha: RecaptchaVerifier | null = null;
  let pending: PendingVerification | null = null;

  function clearRecaptcha() {
    if (!recaptcha) return;
    const current = recaptcha;
    recaptcha = null;
    try {
      current.clear();
    } catch {
      // Ignore DOM teardown errors if the container has already unmounted.
    }
  }

  function reset() {
    pending = null;
    clearRecaptcha();
  }

  async function sendCode(e164: string): Promise<void> {
    const user = requireSignedInUser();

    if (existingPhoneNumber(user) === e164) {
      reset();
      pending = { kind: "already-verified", e164 };
      return;
    }

    reset();
    const verifier = new RecaptchaVerifier(auth, recaptchaContainerId, {
      size: "invisible",
    });
    recaptcha = verifier;

    try {
      if (hasPhoneProvider(user)) {
        const provider = new PhoneAuthProvider(auth);
        const verificationId = await provider.verifyPhoneNumber(e164, verifier);
        pending = { kind: "update", verificationId, e164 };
      } else {
        const confirmationResult = await linkWithPhoneNumber(user, e164, verifier);
        pending = { kind: "link", confirmationResult, e164 };
      }
    } catch (err) {
      clearRecaptcha();
      throw err;
    }
  }

  async function confirmCode(code: string): Promise<string> {
    const user = requireSignedInUser();
    if (!pending) {
      throw new Error("Request a verification code first.");
    }

    const active = pending;
    const trimmedCode = code.trim();

    if (active.kind === "already-verified") {
      await user.getIdToken(true);
      reset();
      return active.e164;
    }

    if (active.kind === "link") {
      const credential = await active.confirmationResult.confirm(trimmedCode);
      const tokenUser =
        credential &&
        typeof credential === "object" &&
        "user" in credential &&
        credential.user &&
        typeof credential.user.getIdToken === "function"
          ? credential.user
          : user;
      await tokenUser.getIdToken(true);
      reset();
      return active.e164;
    }

    const phoneCredential = PhoneAuthProvider.credential(active.verificationId, trimmedCode);
    await updatePhoneNumber(user, phoneCredential);
    await user.getIdToken(true);
    reset();
    return active.e164;
  }

  return {
    sendCode,
    confirmCode,
    reset,
  };
}
