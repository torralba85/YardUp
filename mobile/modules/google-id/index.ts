import { requireOptionalNativeModule } from "expo";

/** What Android Credential Manager returns for "Sign in with Google". */
export interface GoogleIdCredential {
  idToken: string;
  /** The Google account email (`GoogleIdTokenCredential.id`). */
  email: string;
  displayName: string | null;
}

/** Codes thrown by `GoogleIdModule.kt`, plus `UNAVAILABLE` when the native module is missing. */
export type GoogleIdErrorCode =
  | "CANCELLED"
  | "NO_CREDENTIAL"
  | "FAILED"
  | "UNEXPECTED_CREDENTIAL"
  | "NO_ACTIVITY"
  | "NOT_CONFIGURED"
  | "UNAVAILABLE";

const KNOWN_CODES: ReadonlySet<string> = new Set<GoogleIdErrorCode>([
  "CANCELLED",
  "NO_CREDENTIAL",
  "FAILED",
  "UNEXPECTED_CREDENTIAL",
  "NO_ACTIVITY",
  "NOT_CONFIGURED",
  "UNAVAILABLE",
]);

interface NativeGoogleId {
  signIn(): Promise<GoogleIdCredential>;
  clearCredentialState(): Promise<boolean>;
}

export class GoogleIdError extends Error {
  constructor(
    public readonly code: GoogleIdErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "GoogleIdError";
  }
}

function nativeModule(): NativeGoogleId {
  const native = requireOptionalNativeModule<NativeGoogleId>("LotFoundryGoogleId");
  if (!native) {
    throw new GoogleIdError("UNAVAILABLE", "Google sign-in is not available in this build.");
  }
  return native;
}

/** The `GoogleIdErrorCode` of a thrown value, or `null` for anything else. */
export function googleIdErrorCode(error: unknown): GoogleIdErrorCode | null {
  if (!error || typeof error !== "object") return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && KNOWN_CODES.has(code) ? (code as GoogleIdErrorCode) : null;
}

/** Shows the Credential Manager "Sign in with Google" sheet and returns its ID token. */
export async function signInWithGoogleId(): Promise<GoogleIdCredential> {
  const result = await nativeModule().signIn();
  if (!result || typeof result.idToken !== "string" || !result.idToken) {
    throw new GoogleIdError("UNEXPECTED_CREDENTIAL", "Google returned an unexpected credential.");
  }
  return {
    idToken: result.idToken,
    email: typeof result.email === "string" ? result.email : "",
    displayName: typeof result.displayName === "string" ? result.displayName : null,
  };
}

/**
 * Forget the Google account choice, so the next sign-in shows the account
 * sheet instead of silently reusing it. Never throws: sign-out must finish.
 */
export async function clearGoogleIdState(): Promise<void> {
  try {
    await nativeModule().clearCredentialState();
  } catch {
    // The Firebase session is already gone; a remembered account choice is harmless.
  }
}
