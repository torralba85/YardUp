import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { LegalConsent } from "../../../lib/legal-consent";
import type { AuthSession, GoogleSignInResult, SessionState } from "./session";

export interface AuthContextValue extends SessionState {
  signInWithGoogle(legalConsent: LegalConsent | undefined): Promise<GoogleSignInResult>;
  logout(): Promise<void>;
  deleteAccount(): Promise<void>;
  acceptCurrentLegalTerms(): Promise<void>;
  refreshProfile(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/** Provides an {@link AuthSession}'s state and actions to the screens below it. */
export function AuthProvider({ session, children }: { session: AuthSession; children: ReactNode }) {
  useEffect(() => {
    session.start();
    return () => session.stop();
  }, [session]);

  const state = useSyncExternalStore(session.subscribe, session.getState);

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      signInWithGoogle: (legalConsent) => session.signInWithGoogle(legalConsent),
      logout: () => session.logout(),
      deleteAccount: () => session.deleteAccount(),
      acceptCurrentLegalTerms: () => session.acceptCurrentLegalTerms(),
      refreshProfile: () => session.refreshProfile(),
    }),
    [session, state],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within an AuthProvider");
  return value;
}
