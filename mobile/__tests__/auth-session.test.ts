import { describe, expect, jest, test } from "@jest/globals";
import { CURRENT_LEGAL_CONSENT } from "../../lib/legal-consent";
import type { ProfileDocs } from "../lib/auth/profile";
import {
  AuthSession,
  CONSENT_REQUIRED_MESSAGE,
  SIGN_IN_IN_PROGRESS_MESSAGE,
  SIGN_IN_INTERRUPTED_MESSAGE,
  type AccountApiPort,
  type AuthPort,
  type GoogleIdPort,
  type SessionUser,
  type SignupAnalyticsPort,
  type SignupSucceededEvent,
} from "../lib/auth/session";

const SENTINEL = { __sentinel: "serverTimestamp" } as const;

const REGISTERED_USER: SessionUser = {
  uid: "u1",
  email: "a@example.com",
  displayName: "A",
  isAnonymous: false,
};

async function flushPromises(turns = 5): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

function createSessionHarness(initialDocs: Record<string, Record<string, unknown>> = {}) {
  const store = new Map<string, Record<string, unknown>>(
    Object.entries(initialDocs).map(([uid, data]) => [uid, { ...data }]),
  );

  const read = jest.fn(async (uid: string): Promise<Record<string, unknown> | null> => {
    const existing = store.get(uid);
    return existing ? { ...existing } : null;
  });

  const write = jest.fn(async (uid: string, data: Record<string, unknown>): Promise<void> => {
    const existing = store.get(uid) ?? {};
    store.set(uid, { ...existing, ...data });
  });

  const docs: ProfileDocs = {
    read,
    write,
    serverTimestamp: () => SENTINEL,
  };

  let authListener: ((user: SessionUser | null) => void) | null = null;
  const emitAuthUser = (user: SessionUser | null): void => {
    authListener?.(user);
  };

  const signOut = jest.fn(async (): Promise<void> => undefined);
  const signInWithGoogleIdToken = jest.fn(async (_idToken: string): Promise<SessionUser> => {
    authListener?.(REGISTERED_USER);
    return REGISTERED_USER;
  });

  const auth: AuthPort = {
    onUserChanged: (listener) => {
      authListener = listener;
      return () => {
        if (authListener === listener) {
          authListener = null;
        }
      };
    },
    signInWithGoogleIdToken,
    signOut,
  };

  const googleSignIn = jest.fn(async () => ({ idToken: "tok" }));
  const googleClear = jest.fn(async (): Promise<void> => undefined);
  const googleId: GoogleIdPort = {
    signIn: googleSignIn,
    clear: googleClear,
  };

  const deleteAccountApi = jest.fn(async (): Promise<void> => undefined);
  const accountApi: AccountApiPort = {
    deleteAccount: deleteAccountApi,
  };

  const signupSucceeded = jest.fn<(event: SignupSucceededEvent) => void>();
  const analytics: SignupAnalyticsPort = {
    signupSucceeded,
  };

  const session = new AuthSession({
    auth,
    docs,
    googleId,
    accountApi,
    analytics,
    appCheckReady: Promise.resolve(),
  });

  return {
    session,
    store,
    read,
    write,
    emitAuthUser,
    signInWithGoogleIdToken,
    signOut,
    googleSignIn,
    googleClear,
    deleteAccountApi,
    signupSucceeded,
  };
}

describe("AuthSession", () => {
  test("starts in loading state and transitions to signed-out when null is emitted", async () => {
    const { session, emitAuthUser } = createSessionHarness();

    expect(session.getState()).toEqual({
      status: "loading",
      user: null,
      profile: null,
    });

    session.start();
    emitAuthUser(null);
    await flushPromises();

    expect(session.getState()).toEqual({
      status: "signed-out",
      user: null,
      profile: null,
    });
  });

  test("treats an anonymous user as signed-out without reading or writing users/*", async () => {
    const { session, emitAuthUser, read, write } = createSessionHarness();

    session.start();
    emitAuthUser({
      uid: "anon-1",
      email: null,
      displayName: null,
      isAnonymous: true,
    });
    await flushPromises();

    expect(session.getState()).toEqual({
      status: "signed-out",
      user: null,
      profile: null,
    });
    expect(read).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  test("signs in an emitted registered user with an existing profile without writing", async () => {
    const createdDate = new Date("2026-11-27T10:00:00.000Z");
    const { session, emitAuthUser, write } = createSessionHarness({
      u1: {
        email: "a@example.com",
        displayName: "A",
        role: "builder",
        legalConsent: {
          ...CURRENT_LEGAL_CONSENT,
          acceptedAt: "ts",
        },
        createdAt: { toDate: () => createdDate },
      },
    });

    session.start();
    emitAuthUser(REGISTERED_USER);
    await flushPromises();

    expect(write).not.toHaveBeenCalled();
    expect(session.getState()).toEqual({
      status: "signed-in",
      user: REGISTERED_USER,
      profile: {
        uid: "u1",
        email: "a@example.com",
        displayName: "A",
        role: "builder",
        createdAt: createdDate,
        legalConsentCurrent: true,
      },
    });
  });

  test("rejects signInWithGoogle(undefined) with CONSENT_REQUIRED_MESSAGE before calling Google ID", async () => {
    const { session, googleSignIn, signInWithGoogleIdToken } = createSessionHarness();

    await expect(session.signInWithGoogle(undefined)).rejects.toThrow(
      CONSENT_REQUIRED_MESSAGE,
    );
    expect(googleSignIn).not.toHaveBeenCalled();
    expect(signInWithGoogleIdToken).not.toHaveBeenCalled();
  });

  test("registers a new user via Google once, suppresses duplicate listener writes, and tracks signup", async () => {
    const { session, write, read, signupSucceeded } = createSessionHarness();
    session.start();

    const result = await session.signInWithGoogle(CURRENT_LEGAL_CONSENT);
    await flushPromises();

    expect(result).toEqual({ profileCreated: true });
    expect(session.getState().status).toBe("signed-in");
    expect(session.getState().user).toEqual(REGISTERED_USER);
    expect(session.getState().profile?.legalConsentCurrent).toBe(true);

    expect(read).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith("u1", {
      displayName: "A",
      email: "a@example.com",
      role: "user",
      legalConsent: {
        ...CURRENT_LEGAL_CONSENT,
        acceptedAt: SENTINEL,
      },
      createdAt: SENTINEL,
      updatedAt: SENTINEL,
    });
    expect(signupSucceeded).toHaveBeenCalledTimes(1);
    expect(signupSucceeded).toHaveBeenCalledWith({
      method: "google",
      role: "user",
    });
  });

  test("signs in a returning user with a current receipt without writing or firing signup analytics", async () => {
    const { session, write, signupSucceeded } = createSessionHarness({
      u1: {
        email: "a@example.com",
        displayName: "A",
        role: "user",
        legalConsent: {
          ...CURRENT_LEGAL_CONSENT,
          acceptedAt: "earlier",
        },
      },
    });
    session.start();

    const result = await session.signInWithGoogle(CURRENT_LEGAL_CONSENT);
    await flushPromises();

    expect(result).toEqual({ profileCreated: false });
    expect(session.getState().status).toBe("signed-in");
    expect(write).not.toHaveBeenCalled();
    expect(signupSucceeded).not.toHaveBeenCalled();
  });

  test("cleans up session and rejects when profile write fails during Google sign-in", async () => {
    const { session, write, signOut, googleClear, signupSucceeded } = createSessionHarness();
    write.mockRejectedValueOnce(new Error("permission-denied"));
    session.start();

    await expect(session.signInWithGoogle(CURRENT_LEGAL_CONSENT)).rejects.toThrow(
      "permission-denied",
    );
    await flushPromises();

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(googleClear).toHaveBeenCalledTimes(1);
    expect(session.getState()).toEqual({
      status: "signed-out",
      user: null,
      profile: null,
    });
    expect(signupSucceeded).not.toHaveBeenCalled();
  });

  test("still resolves profileCreated: true when signupAnalytics.signupSucceeded throws", async () => {
    const { session, signupSucceeded } = createSessionHarness();
    signupSucceeded.mockImplementationOnce(() => {
      throw new Error("analytics sink failure");
    });
    session.start();

    await expect(session.signInWithGoogle(CURRENT_LEGAL_CONSENT)).resolves.toEqual({
      profileCreated: true,
    });
    expect(session.getState().status).toBe("signed-in");
  });

  test("rejects and never exchanges ID token when googleId.signIn rejects", async () => {
    const { session, googleSignIn, signInWithGoogleIdToken } = createSessionHarness();
    const cancelled = { code: "CANCELLED" };
    googleSignIn.mockRejectedValueOnce(cancelled);

    await expect(session.signInWithGoogle(CURRENT_LEGAL_CONSENT)).rejects.toBe(cancelled);
    expect(signInWithGoogleIdToken).not.toHaveBeenCalled();
  });

  test("logout signs out of Firebase, clears Google ID state, and publishes signed-out", async () => {
    const { session, signOut, googleClear } = createSessionHarness();
    await session.signInWithGoogle(CURRENT_LEGAL_CONSENT);
    expect(session.getState().status).toBe("signed-in");

    await session.logout();

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(googleClear).toHaveBeenCalledTimes(1);
    expect(session.getState()).toEqual({
      status: "signed-out",
      user: null,
      profile: null,
    });
  });

  test("deleteAccount rejects when signed out, stays signed in on API failure, and clears session on success", async () => {
    const {
      session,
      emitAuthUser,
      deleteAccountApi,
      signOut,
      googleClear,
    } = createSessionHarness({
      u1: {
        email: "a@example.com",
        displayName: "A",
        role: "user",
        legalConsent: { ...CURRENT_LEGAL_CONSENT, acceptedAt: "ts" },
      },
    });

    session.start();
    emitAuthUser(null);
    await flushPromises();

    await expect(session.deleteAccount()).rejects.toThrow("signed in");
    expect(deleteAccountApi).not.toHaveBeenCalled();

    emitAuthUser(REGISTERED_USER);
    await flushPromises();
    expect(session.getState().status).toBe("signed-in");

    deleteAccountApi.mockRejectedValueOnce(new Error("server unavailable"));
    await expect(session.deleteAccount()).rejects.toThrow("server unavailable");
    expect(session.getState().status).toBe("signed-in");
    expect(session.getState().user).toEqual(REGISTERED_USER);
    expect(signOut).not.toHaveBeenCalled();
    expect(googleClear).not.toHaveBeenCalled();

    await session.deleteAccount();
    expect(deleteAccountApi).toHaveBeenCalledTimes(2);
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(googleClear).toHaveBeenCalledTimes(1);
    expect(session.getState()).toEqual({
      status: "signed-out",
      user: null,
      profile: null,
    });
  });

  test("acceptCurrentLegalTerms writes receipt and refreshes profile, and re-reads before rethrowing on write failure", async () => {
    const { session, store, emitAuthUser, read, write } = createSessionHarness({
      u1: {
        email: "a@example.com",
        displayName: "A",
        role: "user",
        legalConsent: {
          termsVersion: "2026-11-06",
          privacyVersion: "2026-11-06",
          adultConfirmed: true,
          acceptedAt: "old",
        },
      },
    });

    session.start();
    emitAuthUser(REGISTERED_USER);
    await flushPromises();
    expect(session.getState().profile?.legalConsentCurrent).toBe(false);

    await session.acceptCurrentLegalTerms();
    expect(write).toHaveBeenCalledTimes(1);
    expect(session.getState().profile?.legalConsentCurrent).toBe(true);

    // Simulate a second surface having already accepted while a stale session retries:
    store.set("u1", {
      email: "a@example.com",
      displayName: "A",
      role: "user",
      legalConsent: {
        termsVersion: "2026-11-06",
        privacyVersion: "2026-11-06",
        adultConfirmed: true,
        acceptedAt: "old",
      },
    });
    await session.refreshProfile();
    expect(session.getState().profile?.legalConsentCurrent).toBe(false);

    // Another tab updates the receipt to current, causing rules to reject the duplicate write:
    store.set("u1", {
      email: "a@example.com",
      displayName: "A",
      role: "user",
      legalConsent: {
        ...CURRENT_LEGAL_CONSENT,
        acceptedAt: "other-surface",
      },
    });
    const readsBefore = read.mock.calls.length;
    write.mockRejectedValueOnce(new Error("firestore/permission-denied"));

    await expect(session.acceptCurrentLegalTerms()).rejects.toThrow(
      "firestore/permission-denied",
    );
    expect(read.mock.calls.length).toBe(readsBefore + 1);
    expect(session.getState().profile?.legalConsentCurrent).toBe(true);
  });

  test("ignores a slow profile read when a newer auth state has already been emitted", async () => {
    const { session, read, emitAuthUser } = createSessionHarness();

    let resolveSlowRead!: (value: Record<string, unknown> | null) => void;
    read.mockImplementationOnce(
      () =>
        new Promise<Record<string, unknown> | null>((resolve) => {
          resolveSlowRead = resolve;
        }),
    );

    session.start();
    emitAuthUser(REGISTERED_USER);
    await flushPromises();
    expect(session.getState().status).toBe("loading");

    emitAuthUser(null);
    await flushPromises();
    expect(session.getState()).toEqual({
      status: "signed-out",
      user: null,
      profile: null,
    });

    resolveSlowRead({
      email: "a@example.com",
      displayName: "A",
      role: "user",
      legalConsent: { ...CURRENT_LEGAL_CONSENT, acceptedAt: "ts" },
    });
    await flushPromises();

    expect(session.getState()).toEqual({
      status: "signed-out",
      user: null,
      profile: null,
    });
  });

  test("notifies subscribed listeners on state changes and stops after unsubscribe", async () => {
    const { session, emitAuthUser } = createSessionHarness();
    const listener = jest.fn();

    const unsubscribe = session.subscribe(listener);
    session.start();

    emitAuthUser(null);
    await flushPromises();
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();

    await session.signInWithGoogle(CURRENT_LEGAL_CONSENT);
    await flushPromises();
    expect(session.getState().status).toBe("signed-in");
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("AuthSession hardening", () => {
  const STALE_BUILDER = {
    email: "a@example.com",
    displayName: "A",
    role: "builder",
    legalConsent: { termsVersion: "2026-01-01", privacyVersion: "2026-01-01", adultConfirmed: true },
  };

  test("a failed re-read during acceptance keeps the known profile and the gate open", async () => {
    const { session, emitAuthUser, read, write } = createSessionHarness({ u1: STALE_BUILDER });
    session.start();
    emitAuthUser(REGISTERED_USER);
    await flushPromises();
    expect(session.getState().profile).toMatchObject({ role: "builder", legalConsentCurrent: false });

    write.mockRejectedValueOnce({ code: "firestore/unavailable" });
    read.mockRejectedValueOnce({ code: "firestore/unavailable" });

    await expect(session.acceptCurrentLegalTerms()).rejects.toEqual({ code: "firestore/unavailable" });
    expect(session.getState().profile).toMatchObject({ role: "builder", legalConsentCurrent: false });
  });

  test("refreshProfile waits for App Check before reading", async () => {
    let releaseAppCheck: () => void = () => undefined;
    const appCheckReady = new Promise<void>((resolve) => {
      releaseAppCheck = resolve;
    });
    const harness = createSessionHarness({ u1: { email: "a@example.com", role: "user" } });
    const session = new AuthSession({
      auth: {
        onUserChanged: (listener) => {
          listener(REGISTERED_USER);
          return () => undefined;
        },
        signInWithGoogleIdToken: harness.signInWithGoogleIdToken,
        signOut: harness.signOut,
      },
      docs: { read: harness.read, write: harness.write, serverTimestamp: () => SENTINEL },
      googleId: { signIn: harness.googleSignIn, clear: harness.googleClear },
      accountApi: { deleteAccount: harness.deleteAccountApi },
      analytics: { signupSucceeded: harness.signupSucceeded },
      appCheckReady,
    });
    session.start();
    const refresh = session.refreshProfile();
    await flushPromises();
    expect(harness.read).not.toHaveBeenCalled();

    releaseAppCheck();
    await refresh;
    expect(harness.read).toHaveBeenCalled();
    expect(session.getState().status).toBe("signed-in");
  });

  test("rejects a second sign-in while one is in flight", async () => {
    const { session, googleSignIn } = createSessionHarness();
    let finishGoogle: (value: { idToken: string }) => void = () => undefined;
    googleSignIn.mockImplementationOnce(
      () => new Promise((resolve) => {
        finishGoogle = resolve;
      }),
    );
    session.start();

    const first = session.signInWithGoogle(CURRENT_LEGAL_CONSENT);
    await expect(session.signInWithGoogle(CURRENT_LEGAL_CONSENT)).rejects.toThrow(
      SIGN_IN_IN_PROGRESS_MESSAGE,
    );

    finishGoogle({ idToken: "tok" });
    await expect(first).resolves.toEqual({ profileCreated: true });
  });

  test("a logout during sign-in signs Firebase out again instead of leaving a hidden session", async () => {
    const { session, signInWithGoogleIdToken, signOut, googleClear } = createSessionHarness();
    let finishToken: (user: SessionUser) => void = () => undefined;
    signInWithGoogleIdToken.mockImplementationOnce(
      () => new Promise((resolve) => {
        finishToken = resolve;
      }),
    );
    session.start();

    const signIn = session.signInWithGoogle(CURRENT_LEGAL_CONSENT);
    await flushPromises();
    await session.logout();
    finishToken(REGISTERED_USER);

    await expect(signIn).rejects.toThrow(SIGN_IN_INTERRUPTED_MESSAGE);
    expect(signOut).toHaveBeenCalledTimes(2);
    expect(googleClear).toHaveBeenCalledTimes(2);
    expect(session.getState().status).toBe("signed-out");
  });
});
