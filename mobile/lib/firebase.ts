import { getApp } from "@react-native-firebase/app";
import {
  initializeAppCheck,
  ReactNativeFirebaseAppCheckProvider,
} from "@react-native-firebase/app-check";
import {
  getAuth,
  getIdToken,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signOut,
  type User,
} from "@react-native-firebase/auth";
import {
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
} from "@react-native-firebase/firestore";
import type { ProfileDocs } from "./auth/profile";
import type { AuthPort, SessionUser } from "./auth/session";

/**
 * Firebase for the native app: project `yardup-2026`, configured at build time
 * from `google-services.json` (never committed; see `mobile/RELEASE.md`).
 *
 * App Check comes first. Identity Toolkit and Firestore enforce it, so a
 * request sent before the provider is installed is rejected. Release builds
 * attest with Play Integrity; debug builds use a debug token registered in
 * Firebase App Check (`EXPO_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN`), which the
 * minifier drops from release bundles with the rest of the `__DEV__` branch.
 */
const appCheckProvider = new ReactNativeFirebaseAppCheckProvider();
appCheckProvider.configure({
  android: __DEV__
    ? { provider: "debug", debugToken: process.env.EXPO_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN }
    : { provider: "playIntegrity" },
});
const appCheckOptions = { provider: appCheckProvider, isTokenAutoRefreshEnabled: true };
const appCheck = initializeAppCheck(getApp(), appCheckOptions);

/**
 * Resolves once the native App Check provider is installed. The modular
 * `initializeAppCheck` configures in the background and exposes no promise,
 * so this re-runs the instance's idempotent configure step to get one.
 * Never rejects: a failure is logged, and Firebase then reports it per call.
 */
export const appCheckReady: Promise<void> = (
  appCheck as unknown as { initializeAppCheck(options: typeof appCheckOptions): Promise<void> }
)
  .initializeAppCheck(appCheckOptions)
  .catch((error: unknown) => {
    console.error("[LotFoundry] App Check provider setup failed:", error);
  });

const auth = getAuth();
const db = getFirestore();

function toSessionUser(user: User): SessionUser {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    isAnonymous: user.isAnonymous,
  };
}

export const firebaseAuthPort: AuthPort = {
  onUserChanged(listener) {
    return onAuthStateChanged(auth, (user) => listener(user ? toSessionUser(user) : null));
  },
  async signInWithGoogleIdToken(idToken) {
    const credential = GoogleAuthProvider.credential(idToken);
    const result = await signInWithCredential(auth, credential);
    return toSessionUser(result.user);
  },
  signOut() {
    return signOut(auth);
  },
};

/** The signed-in user's Firebase ID token for `Authorization: Bearer`, or null. */
export async function currentIdToken(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user || user.isAnonymous) return null;
  return getIdToken(user);
}

export const firestoreProfileDocs: ProfileDocs = {
  async read(uid) {
    const snapshot = await getDoc(doc(db, "users", uid));
    return snapshot.exists() ? (snapshot.data() as Record<string, unknown>) : null;
  },
  async write(uid, data) {
    await setDoc(doc(db, "users", uid), data, { merge: true });
  },
  serverTimestamp,
};
