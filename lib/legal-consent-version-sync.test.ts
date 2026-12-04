import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CURRENT_LEGAL_CONSENT, formatLegalVersionDate, isValidCurrentLegalConsent, LEGAL_EFFECTIVE_DATE } from "./legal-consent";

/**
 * A legal re-date touches several files that do not import the version. When one is
 * missed, signups fail against the rules or the pages show a different version than the
 * receipt, so this checks them all against `CURRENT_LEGAL_CONSENT` without the emulator.
 */
const read = (path: string) => readFileSync(resolve(path), "utf8");

describe("legal consent version", () => {
  const { termsVersion, privacyVersion } = CURRENT_LEGAL_CONSENT;

  it("requires fresh acceptance for a receipt from the December 3 pilot rehearsal", () => {
    expect(isValidCurrentLegalConsent({ termsVersion: "2026-12-03", privacyVersion: "2026-12-03", adultConfirmed: true })).toBe(false);
  });

  it("keeps the Terms and Privacy versions together", () => {
    expect(privacyVersion).toBe(termsVersion);
  });

  it("is the version the Firestore rules accept as current", () => {
    const rules = read("firestore.rules");
    expect(rules).toContain(`consent.termsVersion == "${termsVersion}"`);
    expect(rules).toContain(`consent.privacyVersion == "${privacyVersion}"`);
    expect(rules).toContain(`legalConsent.termsVersion != "${termsVersion}"`);
  });

  it("is the version the signup smoke test records", () => {
    expect(read("scripts/firebase-signup-smoke.mjs")).toContain(`const legalConsentVersion = "${termsVersion}";`);
  });

  it.each(["app/terms/page.tsx", "app/privacy/page.tsx"])("is the version and date %s shows", (page) => {
    expect(read(page)).toContain(`Effective ${LEGAL_EFFECTIVE_DATE} · Version ${termsVersion}"`);
  });
});

describe("formatLegalVersionDate", () => {
  it.each([
    ["2026-12-03", "December 3, 2026"],
    ["2027-01-15", "January 15, 2027"],
    ["2028-02-29", "February 29, 2028"],
  ])("formats %s as %s", (version, expected) => {
    expect(formatLegalVersionDate(version)).toBe(expected);
  });

  it.each(["2026-13-01", "2026-02-00", "2026-02-29", "2026-02-31", "2026-04-31", "Dec 3", ""])("rejects %s", (version) => {
    expect(() => formatLegalVersionDate(version)).toThrow();
  });
});
