#!/usr/bin/env node
/**
 * Ops CLI to purge expired partner consent records (agreement § 9.4).
 *
 * Uses Application Default Credentials against project `yardup-2026`.
 * Dry run by default; pass `--apply` to delete expired `consent` blocks and
 * stamp `consentPurgedAt`. Prints counts and referral IDs only (never PII).
 *
 * Usage:
 *   node scripts/ops/purge-partner-consent.mjs
 *   node scripts/ops/purge-partner-consent.mjs --apply
 *   node scripts/ops/purge-partner-consent.mjs --apply --limit 500
 */

import { createRequire } from "node:module";
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const PROJECT_ID = "yardup-2026";
const require = createRequire(import.meta.url);
const { purgeExpiredPartnerConsent } = require("../../functions/partner-consent-purge.js");

function parseArgs(argv) {
  let apply = false;
  let limit;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") {
      apply = true;
    } else if (arg === "--limit") {
      const parsed = Number(argv[i + 1]);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        throw new Error("--limit must be a positive integer");
      }
      limit = parsed;
      i += 1;
    } else if (arg.startsWith("--limit=")) {
      const parsed = Number(arg.slice("--limit=".length));
      if (!Number.isInteger(parsed) || parsed <= 0) {
        throw new Error("--limit must be a positive integer");
      }
      limit = parsed;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return { dryRun: !apply, ...(limit !== undefined ? { limit } : {}) };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (getApps().length === 0) {
    initializeApp({
      projectId: PROJECT_ID,
      credential: applicationDefault(),
    });
  }
  const db = getFirestore();
  // FieldValue from the same firebase-admin copy as `db`.
  const result = await purgeExpiredPartnerConsent(db, { ...options, fieldValue: FieldValue });
  console.log(
    JSON.stringify(
      {
        mode: options.dryRun ? "dry-run" : "apply",
        matched: result.matched,
        purged: result.purged,
        referralIds: result.referralIds,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error("[purge-partner-consent] failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
