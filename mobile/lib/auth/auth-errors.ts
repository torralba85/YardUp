import { ApiClientError } from "../api-client";
import { googleIdErrorCode } from "../../modules/google-id";

export const APP_CHECK_MESSAGE =
  "This copy of the app couldn't be verified with Google Play. Install LotFoundry from Google Play and try again.";

/**
 * App Check rejections surface with different codes depending on which SDK
 * hit them: `appCheck/*` from App Check itself, `auth/*` codes or native
 * messages naming App Check from Identity Toolkit, and `firestore/unauthenticated`.
 */
function isAppCheckFailure(error: unknown, code: unknown): boolean {
  if (typeof code === "string" && (/app-?check/i.test(code) || code === "firestore/unauthenticated")) {
    return true;
  }
  if (!error || typeof error !== "object") return false;
  const { message, nativeErrorMessage } = error as { message?: unknown; nativeErrorMessage?: unknown };
  return [message, nativeErrorMessage].some(
    (text) => typeof text === "string" && /app ?check/i.test(text),
  );
}

/**
 * User-facing copy for a failed sign-in, account or consent action, or `null`
 * when the user cancelled and nothing should be shown.
 */
export function authErrorMessage(error: unknown): string | null {
  const googleCode = googleIdErrorCode(error);
  if (googleCode) {
    switch (googleCode) {
      case "CANCELLED":
        return null;
      case "NO_CREDENTIAL":
        return "No Google account is on this device. Add one in Android Settings, then try again.";
      case "NOT_CONFIGURED":
      case "UNAVAILABLE":
        return "Google sign-in isn't available in this version of the app.";
      default:
        return "Google sign-in didn't finish. Please try again.";
    }
  }

  if (error instanceof ApiClientError) return error.userMessage;

  const code = error && typeof error === "object" ? (error as { code?: unknown }).code : undefined;
  if (isAppCheckFailure(error, code)) return APP_CHECK_MESSAGE;
  switch (code) {
    case "auth/network-request-failed":
    case "firestore/unavailable":
      return "Network error. Check your connection and try again.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/user-disabled":
      return "This account has been disabled. Contact support@lotfoundry.net for help.";
    case "auth/account-exists-with-different-credential":
      return "An account already exists for this email using another sign-in method. Sign in on lotfoundry.net with that method.";
    case "auth/invalid-credential":
      return "Google sign-in expired before it finished. Please try again.";
    case "firestore/permission-denied":
      return "Signed in, but your account setup was blocked. Please try again.";
    default:
      break;
  }
  // Our own validation errors carry user copy; SDK errors (which have a code) never show raw text.
  if (code === undefined && error instanceof Error && error.message) return error.message;
  return "Something went wrong. Please try again.";
}
