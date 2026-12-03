import {
  isValidCurrentLegalConsent,
  type LegalConsent,
} from "../../../lib/legal-consent";
import {
  ensureProfile,
  recordCurrentLegalConsent,
  type ProfileDocs,
  type UserProfile,
} from "./profile";

/** The Firebase Auth user fields the session needs. */
export interface SessionUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  isAnonymous: boolean;
}

export interface AuthPort {
  /** Subscribe to Firebase Auth state. Fires once with the restored user (or null). */
  onUserChanged(listener: (user: SessionUser | null) => void): () => void;
  signInWithGoogleIdToken(idToken: string): Promise<SessionUser>;
  signOut(): Promise<void>;
}

export interface GoogleIdPort {
  signIn(): Promise<{ idToken: string }>;
  clear(): Promise<void>;
}

export interface AccountApiPort {
  /** `POST /api/account/delete` with the signed-in user's ID token. */
  deleteAccount(): Promise<void>;
}

export interface SignupSucceededEvent {
  method: "google";
  role: "user";
}

export interface SignupAnalyticsPort {
  /**
   * Called once per newly created profile, never for a returning sign-in.
   * The sink decides whether analytics consent allows sending it (D6).
   */
  signupSucceeded(event: SignupSucceededEvent): void;
}

export interface SessionDeps {
  auth: AuthPort;
  docs: ProfileDocs;
  googleId: GoogleIdPort;
  accountApi: AccountApiPort;
  analytics: SignupAnalyticsPort;
  /** Resolves once App Check can mint tokens; Firestore and Auth enforce it. */
  appCheckReady: Promise<unknown>;
}

export type SessionStatus = "loading" | "signed-out" | "signed-in";

export interface SessionState {
  status: SessionStatus;
  user: SessionUser | null;
  profile: UserProfile | null;
}

export interface GoogleSignInResult {
  /** True when this sign-in created the account's first profile (a registration). */
  profileCreated: boolean;
}

export const CONSENT_REQUIRED_MESSAGE =
  "Confirm that you are 18 or older and accept the Terms and Privacy Policy.";
export const SIGN_IN_IN_PROGRESS_MESSAGE = "Sign-in is already in progress.";
export const SIGN_IN_INTERRUPTED_MESSAGE = "Sign-in was interrupted. Please try again.";

const INITIAL_STATE: SessionState = { status: "loading", user: null, profile: null };

/**
 * Native account session: Firebase Auth state plus the `users/{uid}` profile.
 *
 * Mirrors web `AuthProvider`: a registration owns publication until its role
 * and consent receipt are stored, anonymous users are never members, and a
 * registration whose receipt cannot be stored is signed out again.
 */
export class AuthSession {
  private state: SessionState = INITIAL_STATE;
  private readonly listeners = new Set<() => void>();
  private unsubscribeAuth: (() => void) | null = null;
  /** Bumped on every auth event and action so a slow profile read cannot overwrite newer state. */
  private generation = 0;
  private registering = false;
  private signInInFlight = false;

  constructor(private readonly deps: SessionDeps) {}

  getState = (): SessionState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  start(): void {
    if (this.unsubscribeAuth) return;
    this.unsubscribeAuth = this.deps.auth.onUserChanged((user) => {
      // A registration publishes its own result once its receipt is stored.
      if (user && this.registering) return;
      void this.handleAuthUser(user);
    });
  }

  stop(): void {
    this.unsubscribeAuth?.();
    this.unsubscribeAuth = null;
    this.generation += 1;
  }

  async signInWithGoogle(legalConsent: LegalConsent | undefined): Promise<GoogleSignInResult> {
    if (!isValidCurrentLegalConsent(legalConsent)) {
      throw new Error(CONSENT_REQUIRED_MESSAGE);
    }
    // One registration at a time: a second would clear `registering` early and
    // let the auth listener race the first one's consent write.
    if (this.signInInFlight) throw new Error(SIGN_IN_IN_PROGRESS_MESSAGE);
    this.signInInFlight = true;
    try {
      return await this.runGoogleSignIn(legalConsent);
    } finally {
      this.signInInFlight = false;
    }
  }

  private async runGoogleSignIn(legalConsent: LegalConsent): Promise<GoogleSignInResult> {
    const google = await this.deps.googleId.signIn();
    // Identity Toolkit enforces App Check, so the token exchange waits for it too.
    await this.deps.appCheckReady;
    this.registering = true;
    const generation = ++this.generation;
    try {
      const user = await this.deps.auth.signInWithGoogleIdToken(google.idToken);
      let result;
      try {
        result = await ensureProfile(this.deps.docs, user, { role: "user", legalConsent });
      } catch (error) {
        await this.deps.auth.signOut().catch(() => undefined);
        await this.deps.googleId.clear();
        this.publish(generation, { status: "signed-out", user: null, profile: null });
        throw error;
      }
      if (generation !== this.generation) {
        // A sign-out ran while this sign-in was finishing. Honour it, or
        // Firebase would stay signed in behind a signed-out screen.
        await this.deps.auth.signOut().catch(() => undefined);
        await this.deps.googleId.clear();
        throw new Error(SIGN_IN_INTERRUPTED_MESSAGE);
      }
      this.publish(generation, { status: "signed-in", user, profile: result.profile });
      if (result.created) {
        try {
          this.deps.analytics.signupSucceeded({ method: "google", role: "user" });
        } catch {
          // Analytics must never turn a completed registration into an error.
        }
      }
      return { profileCreated: result.created };
    } finally {
      this.registering = false;
    }
  }

  async logout(): Promise<void> {
    await this.deps.auth.signOut();
    await this.deps.googleId.clear();
    this.publish(++this.generation, { status: "signed-out", user: null, profile: null });
  }

  /**
   * Permanently delete the account through the server, which removes saved
   * scenarios, the profile and the Auth identity (the rules forbid a client
   * delete of `users/{uid}`), then end the local session.
   */
  async deleteAccount(): Promise<void> {
    if (!this.state.user) throw new Error("You must be signed in to delete your account.");
    await this.deps.accountApi.deleteAccount();
    await this.deps.auth.signOut().catch(() => undefined);
    await this.deps.googleId.clear();
    this.publish(++this.generation, { status: "signed-out", user: null, profile: null });
  }

  async acceptCurrentLegalTerms(): Promise<void> {
    const user = this.state.user;
    if (!user) throw new Error("You must be signed in.");
    try {
      await recordCurrentLegalConsent(this.deps.docs, user.uid);
    } catch (error) {
      // The rules reject rewriting a receipt that is already current (accepted
      // elsewhere); re-read so the gate closes instead of failing forever.
      await this.refreshProfile();
      throw error;
    }
    await this.refreshProfile();
  }

  async refreshProfile(): Promise<void> {
    const user = this.state.user;
    if (!user) return;
    const generation = ++this.generation;
    await this.deps.appCheckReady;
    const { profile, fromFallback } = await ensureProfile(this.deps.docs, user);
    const known = this.state.profile;
    // A failed re-read must not replace what we know: the fallback has no
    // receipt status (it would close the re-acceptance gate) and the default role.
    if (fromFallback && known?.uid === user.uid) {
      this.publish(generation, { status: "signed-in", user, profile: known });
      return;
    }
    this.publish(generation, { status: "signed-in", user, profile });
  }

  private async handleAuthUser(user: SessionUser | null): Promise<void> {
    const generation = ++this.generation;
    if (!user || user.isAnonymous) {
      // Anonymous sessions are checkout identities, never members (web parity).
      this.publish(generation, { status: "signed-out", user: null, profile: null });
      return;
    }
    this.publish(generation, { status: "loading", user, profile: null });
    await this.deps.appCheckReady;
    const { profile } = await ensureProfile(this.deps.docs, user);
    this.publish(generation, { status: "signed-in", user, profile });
  }

  private publish(generation: number, next: SessionState): void {
    if (generation !== this.generation) return;
    this.state = next;
    for (const listener of this.listeners) listener();
  }
}
