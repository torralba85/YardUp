export const CURRENT_LEGAL_CONSENT = {
  termsVersion: "2026-12-07",
  privacyVersion: "2026-12-07",
  adultConfirmed: true,
} as const;

export type LegalConsent = typeof CURRENT_LEGAL_CONSENT;

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

/**
 * "2026-12-07" as "December 7, 2026". Parsed by hand, not with `Date`, so the
 * day never shifts with the reader's time zone.
 */
export function formatLegalVersionDate(version: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(version);
  const month = match ? MONTHS[Number(match[2]) - 1] : undefined;
  const day = match ? Number(match[3]) : 0;
  // Day 0 rolls back a month, so this also rejects February 31 and a 29th outside leap years.
  const daysInMonth = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).getUTCDate() : 0;
  if (!match || !month || day < 1 || day > daysInMonth) throw new Error(`Not a legal version date: ${version}`);
  return `${month} ${day}, ${match[1]}`;
}

/** The effective date the re-acceptance dialogs show, from the current version. */
export const LEGAL_EFFECTIVE_DATE = formatLegalVersionDate(CURRENT_LEGAL_CONSENT.termsVersion);

/**
 * Validate that an untrusted payload matches the active legal consent receipt.
 */
export function isValidCurrentLegalConsent(value: unknown): value is LegalConsent {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Partial<LegalConsent>;
  return (
    candidate.termsVersion === CURRENT_LEGAL_CONSENT.termsVersion &&
    candidate.privacyVersion === CURRENT_LEGAL_CONSENT.privacyVersion &&
    candidate.adultConfirmed === true
  );
}
