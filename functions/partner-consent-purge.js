const { FieldValue } = require("firebase-admin/firestore");

const PARTNER_REFERRALS = "partnerReferrals";
const MAX_BATCH_WRITES = 400;

/**
 * Remove expired `consent` blocks from `partnerReferrals` rows after the
 * agreement § 9.4 four-year retention window (`consent.retainUntil`), leaving
 * fee reconciliation, attribution, status, and history intact.
 *
 * @param {import("firebase-admin/firestore").Firestore} db
 * @param {{ now?: Date, dryRun?: boolean, limit?: number, fieldValue?: typeof FieldValue }} [options]
 *   Pass `fieldValue` from the same firebase-admin copy that created `db`; a
 *   sentinel from another copy is rejected by Firestore.
 * @returns {Promise<{ matched: number, purged: number, referralIds: string[] }>}
 */
async function purgeExpiredPartnerConsent(
  db,
  { now = new Date(), dryRun = false, limit = 200, fieldValue = FieldValue } = {},
) {
  const cutoff = (now instanceof Date ? now : new Date(now)).toISOString();
  const boundedLimit = Math.max(1, Math.floor(Number(limit) || 200));

  const snapshot = await db
    .collection(PARTNER_REFERRALS)
    .where("consent.retainUntil", "<=", cutoff)
    .limit(boundedLimit)
    .get();

  const docs = snapshot.docs;
  const referralIds = docs.map((doc) => {
    const data = typeof doc.data === "function" ? doc.data() : undefined;
    return typeof data?.referralId === "string" && data.referralId
      ? data.referralId
      : doc.id;
  });

  if (dryRun || docs.length === 0) {
    return { matched: docs.length, purged: 0, referralIds };
  }

  let purged = 0;
  for (let offset = 0; offset < docs.length; offset += MAX_BATCH_WRITES) {
    const chunk = docs.slice(offset, offset + MAX_BATCH_WRITES);
    const batch = db.batch();
    for (const doc of chunk) {
      batch.update(doc.ref, {
        consent: fieldValue.delete(),
        consentPurgedAt: fieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
    purged += chunk.length;
  }

  return { matched: docs.length, purged, referralIds };
}

module.exports = {
  PARTNER_REFERRALS,
  MAX_BATCH_WRITES,
  purgeExpiredPartnerConsent,
};
