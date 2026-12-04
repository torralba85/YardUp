import { getApps, initializeApp } from "firebase/app";
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from "firebase/app-check";
import { getAuth, inMemoryPersistence, initializeAuth, type Auth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getAI, GoogleAIBackend } from "firebase/ai";

// NEXT_PUBLIC_* vars must be referenced statically so Next.js inlines them
// into the browser bundle at build time — a dynamic process.env[key] lookup
// is not replaced by the compiler and resolves to undefined in the browser.
const firebaseConfig = {
  apiKey:
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() ||
    "AIzaSyDqUcyMOM_sS77xVkwFIxqgAjv8hKksrJc",
  // A subdomain, not the apex: the Android app claims every lotfoundry.net
  // URL as a verified app link, so Google's return to the apex's
  // /__/auth/handler can open outside the signing-in tab and lose Firebase's
  // sessionStorage. auth.lotfoundry.net is unclaimed but still same-site, so
  // the helper iframe is not storage-partitioned.
  authDomain:
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() ||
    "auth.lotfoundry.net",
  projectId:
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() || "yardup-2026",
  storageBucket:
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim() ||
    "yardup-2026.firebasestorage.app",
  messagingSenderId:
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim() ||
    "166268911022",
  appId:
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim() ||
    "1:166268911022:web:08b5493550c6f176305c3f",
};

const app = initializeApp(firebaseConfig);

const appCheckSiteKey =
  process.env.NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY?.trim() ||
  "6Ld8T1AtAAAAAJNbNuVPFb0CxBTE42cRerKUk9ra";
const appCheckDebugToken =
  process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN?.trim();

// Kept on globalThis with the init flag so a hot-reloaded module still finds it.
type AppCheckGlobal = typeof globalThis & {
  FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean | string;
  __lotFoundryAppCheckInitialized?: boolean;
  __lotFoundryAppCheck?: AppCheck;
};

/**
 * App Check must initialize before Auth/Firestore usage when enforcement is on.
 *
 * Localhost cannot satisfy reCAPTCHA Enterprise without a **debug token**:
 * 1. Run the app once with the debug flag (see below) and copy the UUID logged
 *    as "App Check debug token".
 * 2. Firebase Console → App Check → Manage debug tokens → register that UUID.
 * 3. Put it in `.env.local` as NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN=…
 * 4. Restart `npm run dev`.
 *
 * Never ship a debug token in production builds.
 */
export function initAppCheck(): AppCheck | undefined {
  if (typeof window === "undefined" || process.env.NODE_ENV === "test") {
    return undefined;
  }
  const appCheckGlobal = globalThis as AppCheckGlobal;

  if (!appCheckGlobal.__lotFoundryAppCheckInitialized) {
    const isLocalHost =
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";

    if (appCheckDebugToken) {
      appCheckGlobal.FIREBASE_APPCHECK_DEBUG_TOKEN = appCheckDebugToken;
    } else if (isLocalHost || process.env.NODE_ENV === "development") {
      // `true` makes the SDK mint a debug token and print it to the console
      // once — register that value in Firebase App Check, then pin it in env.
      appCheckGlobal.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
      console.warn(
        "[LotFoundry] App Check debug mode is on for local dev. " +
          "Copy the App Check debug token from the console, register it in " +
          "Firebase → App Check → Manage debug tokens, then set " +
          "NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN in .env.local and restart. " +
          "Without that, Google/email sign-in fails with recaptcha-error.",
      );
    }

    try {
      appCheckGlobal.__lotFoundryAppCheck = initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
    } catch (err) {
      console.error("[LotFoundry] App Check failed to initialize:", err);
    }
    appCheckGlobal.__lotFoundryAppCheckInitialized = true;
  }

  return appCheckGlobal.__lotFoundryAppCheck;
}

// Must run before getAuth/getFirestore below, never deferred: Identity Toolkit
// enforces App Check, so Auth's startup lookup of a persisted user without a
// token gets a 401 and the SDK deletes that user, signing out members and
// stranding anonymous certificate buyers on their return from Stripe.
// reCAPTCHA Enterprise still loads asynchronously, and only on pages that
// import Firebase.
initAppCheck();

/** The browser's App Check instance; undefined on the server, in tests, or if init failed. */
export function getClientAppCheck(): AppCheck | undefined {
  return initAppCheck();
}

/** The Firebase Authentication instance for the client app. */
export const auth = getAuth(app);

const PHONE_PROOF_APP_NAME = "partner-phone-proof";

type PhoneProofGlobal = typeof globalThis & { __lotFoundryPhoneProofAuth?: Auth };

/**
 * A second Firebase app whose Auth session lives only in memory, used to prove
 * that a homeowner controls a phone number before partner text consent counts.
 *
 * Signing in here with an SMS code never touches the homeowner's LotFoundry
 * account, so the number never becomes a way into that account (a carrier can
 * reassign a number). The referral route checks the phone-only session's ID
 * token and then deletes that throwaway user. It gets its own App Check
 * instance because Identity Toolkit enforces App Check.
 */
export function getPhoneProofAuth(): Auth {
  const proofGlobal = globalThis as PhoneProofGlobal;
  if (proofGlobal.__lotFoundryPhoneProofAuth) return proofGlobal.__lotFoundryPhoneProofAuth;

  const existing = getApps().find((candidate) => candidate.name === PHONE_PROOF_APP_NAME);
  const proofApp = existing ?? initializeApp(firebaseConfig, PHONE_PROOF_APP_NAME);
  if (!existing && typeof window !== "undefined" && process.env.NODE_ENV !== "test") {
    // Sets the shared debug-token global first on localhost.
    initAppCheck();
    try {
      initializeAppCheck(proofApp, {
        provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
    } catch (err) {
      console.error("[LotFoundry] App Check failed to initialize for phone checks:", err);
    }
  }
  const proofAuth = existing ? getAuth(proofApp) : initializeAuth(proofApp, { persistence: inMemoryPersistence });
  proofGlobal.__lotFoundryPhoneProofAuth = proofAuth;
  return proofAuth;
}
/** The Firestore database instance for the client app. */
export const db = getFirestore(app);
/** Firebase AI Logic handle (Gemini Developer API backend) for client-side AI calls. */
export const ai = getAI(app, { backend: new GoogleAIBackend() });
export { app };
