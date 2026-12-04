# GreatBuildz referral partnership

**Status:** Proposed rollout Monday, December 7, 2026. Built behind a flag. Launch waits on the signed pilot agreement and the coordinated test.
**Terms:** the pilot agreement as Jon accepted it by email on 2026-12-02 (summarized below), which builds on
GreatBuildz's email of 2026-11-09. The signed agreement governs; it sets the consent design (Exhibit A), the
reporting fields (Exhibit B), the relay times and the consent-record retention described here.
**Code:** `lib/partner-referrals.ts`, `lib/server/partner-referrals.ts`,
`app/api/partners/referral/route.ts`, `components/studio/BuilderLeadPanel.tsx`
**Legal:** `/privacy` Sections 1, 5 and 6 and `/terms` Section 7 name GreatBuildz from version 2026-12-07.

Merging this ships the legal version bump and the named clauses even with the flag off, so merge on launch day
and re-date the version to that day if it has moved.

## Pilot terms (agreed 2026-12-02)

- **Handoff:** an introduction email to the GreatBuildz team inbox, Jon on Cc, the homeowner copied. Their team
  replies all on first contact, so LotFoundry sees each lead land.
- **Coverage:** all ten counties below, no exclusions inside them. Architecture-only requests are welcome.
  Sacramento is out.
- **Screening:** GreatBuildz suggested $100K as an optional ADU budget filter. LotFoundry offers the option
  when the top of the Studio's $25k build band reaches it; this estimate is not a confirmed homeowner budget.
- **Fee:** 1% of the signed contract price on construction contracts, and on design contracts that move forward.
  Excludes permit and government fees and taxes; change orders adjust it.
- **Attribution:** 12 months from the intro. A homeowner GreatBuildz talked to about the same project in the 90
  days before the intro doesn't count; earliest source wins; GreatBuildz flags duplicates.
- **Payment:** in installments as GreatBuildz is paid, within 30 days after month end. Paid by GreatBuildz Inc.
  to VeriShare LLC (dba Lot Foundry) by ACH from the shared sheet; no invoice. Jon (Co-CEO) is the billing
  contact. After signing, LotFoundry sends the W-9 and ACH details through a secure link, never as an email
  attachment, before the first payment. For cancellations or nonpayment, fees apply only to what GreatBuildz
  receives. Jon will confirm contract price in writing on request.
- **Tracking:** a GreatBuildz-hosted Google Sheet, one row per LFR number, shared with support@lotfoundry.net
  once both sides have signed. Monthly reconciliation. GreatBuildz reports the share of its own project fee
  received to date as a percentage, not a dollar amount (agreement § 7.3, Exhibit B item 11).
- **Licensing (§ 5.2):** before an introduction GreatBuildz checks a contractor's CSLB license and required
  insurance; a designer needs a license only where the law requires one (§ 5.2(b)). Its representation that its
  contractor fee arrangements comply with California law is "to its knowledge" (§ 5.2(c)). These are
  GreatBuildz's promises to LotFoundry. LotFoundry copy still says it doesn't screen or vet anyone.
- **Contractor-work claims (§ 12.1(b)):** GreatBuildz covers claims against LotFoundry over a matched
  contractor's or designer's work, within the liability cap. LotFoundry notifies GreatBuildz right away when one
  arrives; GreatBuildz handles it, including with the contractor's insurance.
- **Liability exceptions (Sections 13.3 and 13.4):** Section 13.3 covers fees owed and fraud, gross negligence or
  willful misconduct. Section 13.4 excludes the specified homeowner-communications and consent indemnities and
  Section 8 breaches from the cap.
- **Pilot:** two months from the coordinated test, no volume cap, then a joint review.

## What the homeowner sees

The Studio's "Connect with local builders" panel (desktop and mobile share `BuilderLeadPanel`) offers
GreatBuildz when all of these hold:

1. `NEXT_PUBLIC_GREATBUILDZ_REFERRAL=true` was set at build time.
2. The parcel resolved to a county in GreatBuildz coverage: Los Angeles, Orange, Ventura, San Bernardino,
   Riverside, San Diego, Alameda, Contra Costa, Santa Clara or San Mateo, CA (`GREATBUILDZ.counties`). Preset and
   estimated lots never qualify.
3. The build band's top is at least `GREATBUILDZ.minBuildBandHigh` ($100,000).

Where LotFoundry builders also serve the lot, a **Builder network** choice appears with **LotFoundry builders**
as the default. Where none do, GreatBuildz is the only option and replaces the "No builders are registered"
message. Each network has its own explanation and consent sentence. Switching networks clears the consent box,
so consent always names whoever receives the details. GreatBuildz gets two boxes (pilot agreement Exhibit A):

- **Required** (`partnerConsentText`): lists what is sent, lets a GreatBuildz advisor contact the homeowner by
  phone or email, says GreatBuildz shares the project only with contractors or architects the homeowner agrees
  to be matched with and reports status and contract price back, links the GreatBuildz privacy policy and terms,
  discloses the referral fee, and says LotFoundry doesn't screen anyone.
- **Optional** (`partnerSmsConsentText`): calls and texts from GreatBuildz Inc., including automated, at the
  number given, with "Message frequency varies", "Message and data rates may apply", "Reply HELP for help" and
  "Reply STOP to opt out" (the wording Jon accepted on 2-Dec, pinned by a unit test). **Offered only while
  `NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION=true`**, so every opt-in is for a number proven by SMS code; with the
  flag off the box never appears and the route drops any `smsConsent` a request carries. When offered, it shows
  once a phone number is typed, is never required, and clears on a network switch like the required box. It
  names GreatBuildz only: contractors and architects get no consent from our form, so GreatBuildz collects any
  it needs after the intake call.

The intro email's "Texts and automated calls" line tells GreatBuildz which case applies, and its "Phone" line
marks any number that wasn't verified ("entered by the homeowner, not verified"). LotFoundry copy never calls
the network "screened" or "vetted".

## Handoff

`POST /api/partners/referral` (signed-in accounts with a verified email only, 5 per account per hour on the
shared Firestore-backed limiter, 404 while the flag is off):

1. Re-validates the body from known fields only, and re-checks the consent version, county coverage and the
   $100K minimum (`validatePartnerReferralRequest`). The homeowner email sent on is the account's verified
   email, never the one in the request body; the Studio shows it read-only, and an unverified account can send
   itself a verification email from the form. The property's county is re-checked against the Census
   geocoder (a mismatch is refused with 422), and with phone verification on, text consent needs a fresh
   phone-check proof for exactly that number (403 otherwise). See Known limitations.
2. Creates the ledger row **before** anything leaves LotFoundry, with the consent text and version accepted.
   Two submits racing for the same row resolve to one referral; the second gets the duplicate answer.
3. Emails the introduction through Resend from `support@lotfoundry.net`:
   - **To:** `GREATBUILDZ_REFERRAL_EMAIL` (the team inbox).
   - **Cc:** `GREATBUILDZ_REFERRAL_CC` (Jon) and the homeowner.
   - **No Reply-To**, so the team's reply-all reaches support@ as well as the homeowner and Jon.
   - **Subject:** "Introducing you to GreatBuildz Contractor Matching Service (LFR-XXXXXXXX)".
   - Idempotency key `partner-referral/<referralId>`; `X-Entity-Ref-ID` header.
4. Records the delivery outcome. With a missing Resend key, team inbox or partner Cc, or on a provider
   error, the row stays `queued` and ops sends the same email by hand (same recipients, same subject). Each
   queued referral logs `[partner-referral] LFR-XXXXXXXX queued for manual handoff` at error severity; search
   Cloud Logging for it. The Studio tells the homeowner the request was received, not that it was sent. If the
   email went out but the ledger update after it failed, the homeowner still sees "sent" and the log line
   `ledger update failed after delivery` names the LFR number and Resend id: set the row's status by hand.

A second submit for the same homeowner, partner and address returns the existing referral (`duplicate: true`)
and sends nothing, including when the existing row is `queued` or `closed_lost`. A new project at the same
address goes to Jon by email. The Studio words each outcome: a sent referral says the homeowner is copied; a
queued one shows a pending introduction; a duplicate says it was already sent or already received.

Before enabling referrals, designate a support@ operator to check queued rows each business day and after
reported delivery failures. Inspect the Resend delivery record before a manual send (a timeout can leave
acceptance uncertain), use the existing LFR number, and record the handoff outcome. Resubmitting the form is
not a retry mechanism.

In the Studio, consent counts only for the network it was given for. If the choice collapses after the box
was ticked (a guest signs in, or the builder check finds no LotFoundry builders), the box clears and the form
says the project now goes to GreatBuildz.

**Sent to GreatBuildz:** name, email, optional phone and message, exact address, city, county, state, ZIP, lot
size, existing building footprint (when confirmed), reported zoning, fire hazard zone, backyard home size,
dimensions, roof, finish, modeled bedrooms, build-cost band ($25k bands), zoning screen, whether the homeowner
opted in to texts, and the LFR number.
**Never sent:** exact cost and rent figures, the certificate, photos, saved scenarios, account ids, payment data,
analytics.

## Internal tracking: `partnerReferrals`

Server-only collection. `firestore.rules` denies every client read and write; only the Admin SDK touches it.
The doc id is a hash of uid, partner and address, so it cannot be guessed and does not repeat.

| Field | Meaning |
|---|---|
| `referralId` | `LFR-XXXXXXXX`. The key on every row of the shared sheet. |
| `partnerId` | `greatbuildz` |
| `ownerUid` | Homeowner account. Removed on account deletion. |
| `status` | See lifecycle below. |
| `handoff` | Exactly what was sent. Removed on account deletion. |
| `consent` | `{ version, text, smsConsent, smsText, phone, phoneVerifiedAt, acceptedAt, retainUntil }` (`phoneVerifiedAt` only for a texts opt-in). Kept after account deletion until `retainUntil` (four years, agreement § 9.4). |
| `delivery` | `{ channel: "email", outcome, resendId?, error?, attemptedAt }` |
| `attribution` | `{ source, state, county, aduSqft }`. Kept for fee reconciliation. |
| `history` | `[{ status, at, note? }]`, append-only. |
| `ownerDeleted` | `true` after the homeowner deleted their account. |

**Status lifecycle** (`PartnerReferralStatus`): `queued` → `sent` (set by the API) → `introduced` (team replied
all) → `engaged` (intake call) → `contracted`; or `duplicate` (GreatBuildz had prior contact within 90 days) or
`closed_lost` at any point after `sent`. Ops sets the later statuses from the sheet, appending to `history` with
a note naming the sheet row.

**Shared sheet columns** (GreatBuildz hosts it): LFR number; intro date; county and ZIP; homeowner last name (no
other contact details); status; earlier-contact date if duplicate; contract type (design or construction);
contract signed date; contract price excluding permits, government fees and taxes; change orders; share of
GreatBuildz's own project fee received to date, as a percentage (Exhibit B item 11); fee due (1%); fee paid
date; notes.

**Monthly reconciliation:** after each month end, match the sheet to `partnerReferrals` by LFR number, update
statuses, check fee due against amounts received, and record payments (due within 30 days after month end).
Analytics event `partner_referral_submitted` is directional only; the ledger is the source of truth.

**Sheet security and retention** (agreement § 7.2): named @greatbuildz.com and @lotfoundry.net accounts with 2FA
only, link sharing off, no downloads to unmanaged devices. GreatBuildz clears a row's last name within 90 days
after the 12-month window ends (no contract) or after the final fee installment (contract).

**Account deletion and export:** `/api/account/delete` strips `ownerUid` and `handoff` but keeps the referral
number, partner, county, size, status and the `consent` record. `/api/account/export` includes the homeowner's
referrals. **Consent records:** once a row's `consent.retainUntil` has passed, the purge removes the
whole consent block and stamps `consentPurgedAt` (daily when switched on, or by the ops script; see Known
limitations).

**Stop-contact and deletion relay** (agreement § 8.2): a request either company receives goes to the other by
email, quoting the LFR number, within **2 business days** to stop calls, texts or emails and **5 business days**
for anything else. GreatBuildz's addresses are jon@greatbuildz.com and team@mail.greatbuildz.com; ours is
support@lotfoundry.net. GreatBuildz clears the homeowner from the sheet.

## Test setup

**Test identity:** "Andrew Test (LotFoundry)", `support+gbtest@lotfoundry.net`, (419) 669-6663 (the business
line), on a residential Los Angeles County lot where the Studio shows "Los Angeles" and an estimate of $100K or
more. Put "Test referral, please don't schedule a consultation" in the message.

1. **Dry run (internal):** use an access-restricted nonproduction deployment with a separate test Firebase
   project/ledger. Keep the production flag unset. Set `GREATBUILDZ_REFERRAL_EMAIL=support+gbteam@lotfoundry.net`
   and `GREATBUILDZ_REFERRAL_CC=support+gbjon@lotfoundry.net`, and build the test deployment with the flag on.
   Submit as the test identity. Check the consent receipt, LFR number, and ledger status `sent`. In Gmail's
   "Show original", check From support@, To the team alias, Cc the Jon alias and homeowner, and no Reply-To.
   Simulate a provider failure in the test environment: the row must stay `queued` and the Studio must say
   the introduction is pending, without claiming the homeowner was copied. A repeat submit must reuse the
   LFR number without sending again. Mark the successful test row `closed_lost` with note "internal dry run".
2. **Coordinated test with GreatBuildz:** agree a time and test contact with Jon. In the restricted test
   deployment, set `GREATBUILDZ_REFERRAL_EMAIL=team@mail.greatbuildz.com` and
   `GREATBUILDZ_REFERRAL_CC=jon@greatbuildz.com`, then redeploy. Use a different test account or property from
   the internal dry run, or a separate test ledger; changing a row to `closed_lost` does not remove duplicate
   suppression. Verify homeowner receipt, the team's reply-all reaching support@, advisor routing, the LFR
   row on the shared sheet, and a sample status/fee reconciliation. Record `introduced` and mark it as a test
   on both sides.
3. **Start the pilot clock:** record the agreed start and review dates with Jon (two months from the coordinated
   test under this runbook). Enable the production build only after approvals and both tests pass, with the
   confirmed team/Jon destinations. Verify the live deployment and retain the flag-off redeploy as rollback.

## Go-live checklist

- [ ] Pilot agreement signed by GreatBuildz Inc. and VeriShare LLC, with the 2-Dec edits (§ 5.2(b) and (c),
      § 7.3 and Exhibit B item 11, § 12.1(b) under the cap, Sections 13.3 and 13.4) and the 4-Dec Section 9.1(b)
      change (text box offered only for a number verified by code) in the signed copy. Fee structure: Andrew
      reports GreatBuildz's counsel cleared it (2026-12-04).
- [ ] Counsel reviews `partnerConsentText`, `partnerSmsConsentText`, `/privacy` Sections 1, 5 and 6 and
      `/terms` Section 7, and the four-year consent-record retention.
- [x] Jon confirmed on November 30 that GreatBuildz will text only after Box 2 or its own later consent.
- [ ] Verify Section 10 in the signed copy before naming GreatBuildz in plain text in the Studio and legal pages.
- [ ] Play Console: submit the Data safety update in `docs/play-declarations.md` (design summary now shared) and
      Publish it on launch day. No new Android build is needed.
- [ ] W-9 and ACH details for VeriShare LLC to Jon through a secure link, before the first payment.
- [ ] GreatBuildz shares the tracking sheet with support@lotfoundry.net after both sign.
- [x] Wire `GREATBUILDZ_REFERRAL_EMAIL` and `GREATBUILDZ_REFERRAL_CC` into the Functions environment and
      `NEXT_PUBLIC_GREATBUILDZ_REFERRAL` into the deploy build in `.github/workflows/ci.yml`.
- [ ] Configure repository variables: `GREATBUILDZ_REFERRAL_EMAIL=team@mail.greatbuildz.com` and
      `GREATBUILDZ_REFERRAL_CC=jon@greatbuildz.com`. Leave `NEXT_PUBLIC_GREATBUILDZ_REFERRAL` unset until launch.
      Verify the existing runtime `RESEND_API_KEY` binding and sender delivery in the controlled test.
- [ ] Confirm shared-sheet access and name the operator for queued handoffs and coordinated deletion requests.
- [ ] Merge on launch day. If that differs from 2026-12-07, re-date the legal version to that day in
      `lib/legal-consent.ts`, `firestore.rules` (current and transition rules, plus the previous-version list),
      `firestore.rules.test.ts`, `scripts/firebase-signup-smoke.mjs`, the `/terms` and `/privacy` kickers,
      `app/sitemap.ts`, and the fixtures in `CertificatePanel.test.tsx` and `e2e/stripe-checkout.spec.ts`;
      re-date `PARTNER_REFERRAL_CONSENT_VERSION` too. Both `LegalReacceptGate` dialogs take their date from
      `lib/legal-consent.ts`. `lib/legal-consent-version-sync.test.ts` fails if the rules, smoke script or the
      page kickers' version or date are missed. Also
      re-merge master first if another legal version landed in the meantime. The bump asks signed-in users to
      accept again. Rules and app deploy together.
- [ ] Dry run, then the coordinated test, as above.
- [x] Firebase console (2026-12-04): SMS region policy set to **Allow: United States** only, then the **Phone**
      sign-in provider enabled; `lotfoundry.net`, `www` and `auth` were already authorized domains. Base quota is
      1,000 verification texts a day; each code is a billed SMS.
- [ ] Set the repository variable `NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION=true` so the launch build offers the
      text box with the code check, then test a code on the dry-run deployment. No IAM change is needed: the route
      checks the proof against Google's public keys and deletes the throwaway user with the `firebaseauth.users.delete`
      permission the `api` service account already has.
- [ ] Optional, for the automatic consent purge: enable the Cloud Scheduler API on `yardup-2026`, then set the
      repository variable `ENABLE_PARTNER_CONSENT_PURGE=true` and redeploy (CI then deploys
      `purgeExpiredPartnerConsent` too). Until then, run
      `node scripts/ops/purge-partner-consent.mjs` (dry run) and `--apply` by hand; the first records expire in
      2030.

**Rollback:** unset `NEXT_PUBLIC_GREATBUILDZ_REFERRAL` and redeploy. The option disappears and the API returns
404. Existing ledger rows are untouched. The named legal clauses stay until a new legal version removes them.

**Turning the purge off:** unsetting `ENABLE_PARTNER_CONSENT_PURGE` only stops CI deploying the function; one
already deployed keeps its daily schedule. Delete it with
`firebase functions:delete purgeExpiredPartnerConsent --region us-central1 --project yardup-2026` (this also
removes its Cloud Scheduler job), then check the job is gone under Cloud Scheduler in the console.

## Known limitations

- **County is re-checked; the budget is not.** The route re-resolves the property's county from its address with
  the US Census geocoder and refuses a mismatch (422). When Census has no match or times out, the referral goes
  through and the ledger records `attribution.locationCheck: "unverified"`, so a crafted request with an
  address Census can't place still gets through; the ledger shows which ones did. The $100K build band still comes
  from the Studio: it depends on cost assumptions the homeowner can change, which the server never sees.
  GreatBuildz can decline an under-minimum lead.
- **No texts opt-in without a proven number.** With `NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION=true`, ticking the
  text box asks for an SMS code. The code is checked by signing in to a separate, in-memory Firebase app
  (`getPhoneProofAuth`), so the number never touches the homeowner's LotFoundry account. That session's ID
  token is the proof: the route accepts it only when it is a phone-only sign-in, for exactly that number, at most
  30 minutes old (`lib/server/phone-proof.ts`). It stores the verified number and `consent.phoneVerifiedAt`
  (never the token), then deletes the throwaway phone-only user. With the flag off the text box isn't offered and the route forces
  `smsConsent` to false, so no consent record or introduction can claim a texts opt-in for a number nobody
  proved (TCPA exposure for both companies, uncapped under agreement Section 13.4). The typed number still goes
  along for email follow-up or a manually dialed call, marked "not verified"; GreatBuildz confirms it on first
  contact.
- **Phone-only users from abandoned checks.** A homeowner who confirms a code but never sends leaves a
  phone-only Firebase user holding no LotFoundry data (a used proof's user is deleted; a failed send keeps it so a
  retry can reuse the proof). With the Phone provider on, anyone can also create such a user through the Auth
  API, as anyone can already create an email account; the referral route still requires a verified email, so a
  phone-only session can't send an introduction. The US-only SMS region policy and App Check limit SMS abuse.
- **Consent purge needs switching on.** `functions/partner-consent-purge.js` removes the `consent` block after
  `retainUntil` and stamps `consentPurgedAt`. The daily job registers only with `ENABLE_PARTNER_CONSENT_PURGE=true`;
  otherwise use the ops script above. While the account exists, its `handoff` (including the phone and the
  text-consent flag sent at the time) stays, as Privacy § 6 allows for active accounts; account deletion
  removes it. A purged referral's old `handoff.smsConsent` is a record of what was sent, never permission for
  a new send. Two purges at once (scheduled and manual) write the same result, but each counts the row.
