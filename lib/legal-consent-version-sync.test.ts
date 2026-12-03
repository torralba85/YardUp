import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CURRENT_LEGAL_CONSENT } from "./legal-consent";

/**
 * A legal re-date touches several files that do not import the version. When one is
 * missed, signups fail against the rules or the pages show a different version than the
 * receipt, so this checks them all against `CURRENT_LEGAL_CONSENT` without the emulator.
 */
const read = (path: string) => readFileSync(resolve(path), "utf8");

describe("legal consent version", () => {
  const { termsVersion, privacyVersion } = CURRENT_LEGAL_CONSENT;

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

  it.each(["app/terms/page.tsx", "app/privacy/page.tsx"])("is the version %s shows", (page) => {
    expect(read(page)).toContain(`Version ${termsVersion}"`);
  });
});
