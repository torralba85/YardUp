import type { SignupAnalyticsPort } from "./auth/session";

/**
 * Consent-gated analytics (decision D6): off by default, sent only after the
 * user opts in, never with PII. Phase 7 adds the in-app consent prompt and the
 * Firebase Analytics sink; until both exist every event is dropped here.
 */
export type AnalyticsSink = (name: string, params: Record<string, string>) => void;

let consentGranted = false;
let sink: AnalyticsSink | null = null;

export function setAnalyticsConsent(granted: boolean): void {
  consentGranted = granted;
}

export function setAnalyticsSink(next: AnalyticsSink | null): void {
  sink = next;
}

export function trackEvent(name: string, params: Record<string, string>): void {
  if (!consentGranted || !sink) return;
  sink(name, params);
}

/**
 * `sign_up` parity with web PR #478: one event per newly created profile,
 * none for a returning sign-in. `AuthSession` calls this only when its
 * profile write created the account, not on Firebase's `isNewUser`.
 */
export const signupAnalytics: SignupAnalyticsPort = {
  signupSucceeded(event) {
    trackEvent("sign_up", {
      method: event.method,
      app_surface: "android_app",
      auth_source: "direct_signup",
      role: event.role,
    });
  },
};
