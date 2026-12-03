import {
  CURRENT_LEGAL_CONSENT,
  type LegalConsent,
} from "../../../lib/legal-consent";

export type UserRole = "user" | "builder";

/** The app-level profile mirrored from `users/{uid}`; the same shape as web `lib/auth-context.tsx`. */
export interface UserProfile {
  uid: string;
  email: string;
  displayName: string | null;
  role: UserRole;
  createdAt: Date | null;
  /**
   * Whether the stored receipt matches the current Terms and Privacy versions
   * and confirms 18+. `undefined` when the profile could not be read, so the
   * re-acceptance gate stays closed instead of trapping an accepted account.
   */
  legalConsentCurrent?: boolean;
}

/** The identity fields `ensureProfile` reads from a Firebase Auth user. */
export interface ProfileIdentity {
  uid: string;
  email: string | null;
  displayName: string | null;
}

/**
 * Firestore access for `users/{uid}`. `write` merges, and `serverTimestamp`
 * returns the SDK sentinel, so the stored document is identical to the web's.
 */
export interface ProfileDocs {
  read(uid: string): Promise<Record<string, unknown> | null>;
  write(uid: string, data: Record<string, unknown>): Promise<void>;
  serverTimestamp(): unknown;
}

export interface EnsureProfileOptions {
  displayName?: string | null;
  email?: string | null;
  role?: UserRole;
  legalConsent?: LegalConsent;
}

export interface EnsureProfileResult {
  profile: UserProfile;
  /** True when this call wrote the first profile, which is what completes registration. */
  created: boolean;
  /** True when Firestore failed and `profile` is the in-memory fallback, not stored data. */
  fromFallback: boolean;
}

interface StoredConsent {
  termsVersion?: unknown;
  privacyVersion?: unknown;
  adultConfirmed?: unknown;
}

const VERSION_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isAtLeast(version: unknown, current: string): boolean {
  return typeof version === "string" && VERSION_DATE.test(version) && version >= current;
}

/**
 * Whether a stored receipt covers this build's Terms and Privacy versions.
 *
 * Unlike the web, which always runs the latest documents, an installed app can
 * be older than a receipt the user accepted on lotfoundry.net. Versions are
 * ISO dates, so a newer receipt counts as current here and is never rewritten
 * with this build's older versions (the rules would reject that downgrade and
 * fail the sign-in).
 */
export function isCurrentConsent(consent: StoredConsent | undefined | null): boolean {
  return Boolean(
    consent &&
      isAtLeast(consent.termsVersion, CURRENT_LEGAL_CONSENT.termsVersion) &&
      isAtLeast(consent.privacyVersion, CURRENT_LEGAL_CONSENT.privacyVersion) &&
      consent.adultConfirmed === true,
  );
}

function toDate(value: unknown): Date | null {
  if (value && typeof value === "object" && "toDate" in value) {
    const toDateFn = (value as { toDate?: unknown }).toDate;
    if (typeof toDateFn === "function") {
      const date = toDateFn.call(value);
      return date instanceof Date ? date : null;
    }
  }
  return null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

/**
 * Ensure `users/{uid}` exists, mirroring web `ensureProfile` field for field.
 *
 * A new profile gets `displayName`, `email`, `role`, the consent receipt (when
 * given) and server timestamps; `firestore.rules` `isValidUserProfile` accepts
 * exactly that shape. An existing profile keeps its role and only gets the
 * receipt when it is missing or stale. A read or write failure falls back to an
 * in-memory profile, except when a consent receipt was supplied: registration
 * fails closed if its receipt cannot be stored.
 */
export async function ensureProfile(
  docs: ProfileDocs,
  identity: ProfileIdentity,
  options: EnsureProfileOptions = {},
): Promise<EnsureProfileResult> {
  const email = options.email ?? identity.email ?? "";
  const displayName = options.displayName ?? identity.displayName ?? null;
  const role = options.role ?? "user";
  const fallback: UserProfile = {
    uid: identity.uid,
    email,
    displayName,
    role,
    createdAt: null,
    legalConsentCurrent: undefined,
  };

  try {
    const data = await docs.read(identity.uid);
    if (data) {
      const existingRole: UserRole = data.role === "builder" ? "builder" : "user";
      const nextDisplayName = displayName || asString(data.displayName);
      const nextEmail = email || asString(data.email) || "";
      const existingConsent = data.legalConsent as StoredConsent | undefined;
      // Record only a missing or older receipt; an equal or newer one stays as stored.
      const shouldRecordLegalConsent =
        Boolean(options.legalConsent) && !isCurrentConsent(existingConsent);

      // Social sign-in passes neither displayName nor email, so the write must
      // also run when only the receipt changed (the web's clickwrap fix).
      if (
        options.displayName !== undefined ||
        options.email !== undefined ||
        shouldRecordLegalConsent
      ) {
        await docs.write(identity.uid, {
          displayName: nextDisplayName,
          email: nextEmail,
          role: existingRole,
          ...(shouldRecordLegalConsent && options.legalConsent
            ? {
                legalConsent: {
                  ...options.legalConsent,
                  acceptedAt: docs.serverTimestamp(),
                },
              }
            : {}),
          updatedAt: docs.serverTimestamp(),
        });
      }

      const recordedConsent = shouldRecordLegalConsent && options.legalConsent
        ? options.legalConsent
        : existingConsent;
      return {
        created: false,
        fromFallback: false,
        profile: {
          uid: identity.uid,
          email: nextEmail,
          displayName: nextDisplayName,
          role: existingRole,
          createdAt: toDate(data.createdAt),
          legalConsentCurrent: isCurrentConsent(recordedConsent),
        },
      };
    }

    await docs.write(identity.uid, {
      displayName,
      email,
      role,
      ...(options.legalConsent
        ? {
            legalConsent: {
              ...options.legalConsent,
              acceptedAt: docs.serverTimestamp(),
            },
          }
        : {}),
      createdAt: docs.serverTimestamp(),
      updatedAt: docs.serverTimestamp(),
    });
    return {
      created: true,
      fromFallback: false,
      profile: { ...fallback, legalConsentCurrent: isCurrentConsent(options.legalConsent) },
    };
  } catch (error) {
    if (options.legalConsent) throw error;
    return { created: false, fromFallback: true, profile: fallback };
  }
}

/**
 * Record re-acceptance of the current Terms and Privacy Policy. Only the
 * receipt and `updatedAt` are written, so accepting never changes the stored
 * email, name or role.
 */
export async function recordCurrentLegalConsent(docs: ProfileDocs, uid: string): Promise<void> {
  await docs.write(uid, {
    legalConsent: {
      ...CURRENT_LEGAL_CONSENT,
      acceptedAt: docs.serverTimestamp(),
    },
    updatedAt: docs.serverTimestamp(),
  });
}
