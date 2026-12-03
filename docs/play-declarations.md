# Google Play Console inputs — LotFoundry Android TWA

Use these values for the Android app only. Do not enter signing passwords, a
keystore, or a service-account key in Play Console or this repository.

## Create app

| Play Console field | Value |
|---|---|
| App name | `LotFoundry` |
| Default language | `English (United States)` |
| App or game | `App` |
| Free or paid | `Free` |
| Package name | `com.lotfoundry.app` |
| App category | `House & Home` |
| Contact email | `support@lotfoundry.net` |
| Privacy policy URL | `https://lotfoundry.net/privacy` |
| Account deletion URL | `https://lotfoundry.net/delete-account` |
| Developer Program Policies declaration | `Acknowledge` |
| US export laws declaration | `Acknowledge` |

### Contact address

Use `support@lotfoundry.net`. It is the canonical support address on the
implemented help, privacy, terms, and account-deletion surfaces. The Console
listing must stay aligned with those user-facing routes.

## App integrity

Enroll in **Play App Signing**. Upload the AAB built by the `Android release
bundle` GitHub Actions workflow. The upload certificate must be:

`A8:AC:42:8E:E2:C1:FE:38:D9:45:BB:A7:44:F5:7A:D4:43:BD:43:69:91:34:DB:EE:F8:F6:B3:38:67:04:26:BD`

Play Console activated this upload certificate on 2026-09-03, with a mandatory
post-reset delay. Do not upload version code 7 before 2026-09-06 02:33:32 UTC
(2026-09-05 19:33:32 America/Los_Angeles); Console rejects the certificate
before that exact time.

The Play App Signing certificate that Console displays must remain in the live
Digital Asset Links statement. The currently served value is:

`03:12:00:71:08:87:DD:21:17:EA:42:D1:E2:25:76:B8:BF:C4:DD:94:56:08:C8:BE:2F:DD:AB:9B:EA:AD:5A:CE`

## Store listing

| Field | Value |
|---|---|
| App name | `LotFoundry` |
| Short description | `See what your backyard can earn.` |
| Full description | `Check your address for ADU rent, build cost, and payback estimates before you spend money on plans. Explore lot fit, compare assumptions, and save or share an early feasibility study. Estimates only; local review is still required before design, permitting, financing, or investment decisions.` |
| Category | `House & Home` |
| Email | `support@lotfoundry.net` |
| Privacy policy | `https://lotfoundry.net/privacy` |

Upload current phone and tablet screenshots from the release candidate. Do not
reuse the web-manifest screenshots as store-listing assets without reviewing
them in Play Console's required dimensions.

## App content & Developer account declarations

| Play Console question | Answer |
|---|---|
| Ads | `No` |
| Target age | `18 and over` |
| App access | `Some or all functionality is restricted` — provide an active, non-personal reviewer account in the Console form. The demo-lot path works without sign-in. |
| Account creation | `Yes` |
| Account deletion | `Users can request deletion in-app and at https://lotfoundry.net/delete-account` |
| Financial features | `None of the above` |
| Health apps | `No` |
| Government app | `No` |
| News app | `No` |
| COVID-19 contact tracing/status | `No` |
| Trader status (Nov 2026 rollout; mandatory by Feb 1, 2027) | `Non-trader` while distributed exclusively in the United States (no EEA/Brazil/Japan distribution); if EEA/Brazil/Japan distribution is enabled, declare `Trader` under `VeriShare LLC`, `1150 E St, Unit 202, San Diego, CA 92101`, `(419) 669-6663`, `support@lotfoundry.net`. |
| Play Age Signals (`com.google.android.play:age-signals`) | Target audience is `18 and over` (`app/privacy/page.tsx` §8 honors platform age signals). Before Jan 1, 2027 (CA AB 1043), wire or verify the Play Age Signals runtime check in the Android wrapper if required for 18+ apps. |

## Data safety

| Data type | Collected | Shared | Purpose | Required |
|---|---|---|---|---|
| Name | Yes | Yes, after a homeowner submits a builder connection request | Account management, app functionality | No |
| Email address | Yes | Yes, after a homeowner submits a builder connection request | Account management, app functionality, developer communications (optional emailed 3D lot link and optional permit/fee update opt-in) | No |
| Phone number | Yes | Yes, after a homeowner submits a builder connection request | App functionality | No |
| Address | Yes | Yes, after a homeowner submits a builder connection request | App functionality | No |
| Precise location | Yes, from a user-entered property address geocoded server-side | No | App functionality | No |
| Photos | Yes, only when the user submits an optional style-match photo | No | App functionality | No |
| Purchase history | Yes | No | App functionality | No |
| Other user-generated content (saved studies and feedback) | Yes | Yes, the backyard home design summary and $25k build-cost range, after a homeowner submits a builder connection or GreatBuildz referral request | App functionality | No |
| App interactions | Yes | No | Analytics | Yes |
| Device or other IDs | Yes | No | Security and fraud prevention | Yes |

Notes for the form:
- Firebase, Resend, ATTOM, TypeSafe, OpenAI, and Stripe act as service providers
  (processing on the developer's behalf), which Play does not count as "sharing."
- The homeowner's email, phone (if provided), and lot address ARE shared with
  a third party — matched builders — once the homeowner submits a connect
  request (`app/privacy/page.tsx` §5, `lib/marketplace.ts`).
  Declare these under the Shared column, purpose "App functionality," basis
  "User provided."
- GreatBuildz referrals (launch-gated by `NEXT_PUBLIC_GREATBUILDZ_REFERRAL`):
  when a homeowner checks the required GreatBuildz box and submits, the name,
  email, phone (if given), message, property address, design summary and
  $25k cost range are emailed to GreatBuildz Inc., an independent business,
  not a service provider (`lib/server/partner-referrals.ts`). Play's
  user-initiated/consent exception arguably covers this, but declare it as
  shared like the builder marketplace: same rows, purpose "App functionality".
  Data GreatBuildz reports back (status, contract price, payments) arrives by a
  shared sheet, not through the app, so it adds no Data safety row. Submit this
  update before launch and Publish it on launch day (managed publishing); the
  app itself needs no new AAB because the TWA loads the referral flow from
  lotfoundry.net.
- The homeowner's name is shared on the same trigger as the email, phone, and
  address: `OwnerContact` in `lib/marketplace-types.ts` carries `name`
  alongside them, and the whole record is revealed to a builder when a lead is
  unlocked. This row previously read `Shared: No`, which the code does not
  support — and a Data safety form that disagrees with the shipped app is
  among the most common causes of Play enforcement.
- In `/studio`, a user or guest can also enter an email address in
  `EmailScenarioLinkCard` (`/api/studio/email-scenario-link`) to receive a
  one-time 3D lot link delivered via Resend and optionally check
  `marketingOptIn` for California/San Diego ADU permit and fee updates. Both are
  optional (`Required: No`), and deleting the account with a verified email
  purges matching `studioScenarioLeads` records (`app/api/account/delete/route.ts`).
- No device location permission is requested, but the typed address is
  geocoded server-side to latitude/longitude and sent to `/api/parcel`
  (`lib/parcel-api.ts`) for the feasibility lookup — declare this under
  Location → Precise location in addition to Personal info → Address. Signed-in
  address searches also query ATTOM (`/api/geocode and /api/parcel`, `lib/server/attom.ts`)
  with the searched street address, city, state, and ZIP code (without user name,
  email, or account ID) to cross-check property location.
- For paid certificate records, the server sends Realie the property street
  address, state, and optional unit. A buyer requesting nearby comparable sales
  also triggers a lookup using the matched coordinates. Optional live rent
  lookups send RentCast parcel coordinates. Review both flows under Address and
  Precise location against the applicable provider agreements.
- The 3D viewer fetches Cesium assets and may fetch tiles through Cesium ion.
  Certificate pages may fetch Google Fonts. These browser requests convey the
  IP address and resource requested. HUD rent tables are read within the app.
- The optional AI style-match feature uploads an EXIF-stripped home photo and
  non-identifying parcel/config context (without street address or coordinates) to
  `/api/ai/adu-concept`, which forwards it to OpenAI for analysis and image
  generation — declare Photos as collected. The original uploaded photo is not
  stored on our servers (processed and discarded), while saving a scenario to an
  account stores the generated AI concept rendering with that saved scenario,
  matching `app/privacy/page.tsx`.
- The AI Project Brief ("property notes") forwards the property street
  address, city, state and ZIP, lot and existing-home size, setbacks, zoning,
  the ADU configuration, and the cost, rent and payback estimates to OpenAI via
  `/api/ai/project-brief` (`lib/ai-project-brief.ts`). Signed-in users get a
  preview before purchase, so declare Address under the OpenAI service-provider
  flow even for users who never buy. No name, email or account ID is sent.
  OpenAI acts as a service provider processing on our behalf under commercial
  API terms (no model training on API inputs), matching `app/privacy/page.tsx`.
- Web guest checkout signs the visitor in anonymously and stores the email
  Stripe Checkout collected (`buyerEmail`) with the purchase so the buyer can
  recover the Certificate by signing in with that verified email. The Email
  address and Purchase history rows already cover this.
- Real estate agent passes (`?pass=CODE`, `/api/certificates/redeem`) record
  `agentPasses/{CODE}/redemptions/{uid}`. Nothing is sent to the agent, so this
  adds no sharing.
- Deleting an account moves its purchase records to random-id documents
  without the email, property address, coordinates or parcel data
  (`lib/server/deleted-account-purchases.ts`), matching `app/privacy/page.tsx` §6.
- The address disambiguation and zoning shadow feature forwards candidate
  address strings and zoning district labels to TypeSafe to pick the best match
  and evaluate zoning classifications (`app/privacy/page.tsx` §3). Neither query
  transmits user names, emails, account IDs, or street addresses on zoning checks.
  TypeSafe processes data strictly as a service provider on our behalf under
  contract; under Play policy, this does not constitute third-party sharing.
- No crash/analytics SDK ships in the app bundle, so **Crash logs** and
  **Diagnostics** under App info and performance stay undeclared.
- **App activity -> App interactions** must be declared: Collected, Not shared,
  **Required**, purpose Analytics. Since PR #448 (2026-11-25), GA4 loads for
  every visitor with storage denied and sends cookieless page views before a
  choice and after Decline (`lib/analytics/initialize.ts`). These record page
  paths, referrer, device/browser type, and an approximate location derived
  from a truncated IP. A user cannot turn that collection off, so it is not
  optional in Play's sense. GA4 and Ads cookies, custom product events and the
  Ads destination still wait for Accept.
- Do not declare in-app advertising: Play Console "App content -> Ads" is `No`
  (the app contains no third-party advertisements or ad display SDKs).
- Google Ads conversion measurement operates under the same consent gate as GA4:
  `ad_storage` and `ad_user_data` are granted only after affirmative user opt-in
  via the cookie banner to measure purchase conversion values, while
  `ad_personalization` remains permanently `denied`.
- Nothing user-identifying is sent to Google Ads in the conversion event — no address, email, saved
  scenario, or feasibility result — so this adds no PII category.

For every collected data type: `Encrypted in transit: Yes`. Do not declare ads
or third-party advertising. Firebase, Google Maps/Places/Geocoding,
OpenStreetMap (Nominatim/OSM tiles), Esri World Imagery, Regrid, ATTOM, the US
Census geocoder, USGS 3DEP, public county/state parcel GIS services (including
CAL FIRE), USA Structures, OpenAI, TypeSafe, Resend, Cloudflare Web Analytics,
Stripe, and store billing support the flows described above; the builder marketplace
and GreatBuildz referral disclosures above are the only third-party sharing claims. Also review Realie,
RentCast, Cesium (including ion), and Google Fonts for the release build. Check
provider agreements before applying a service-provider exception to store disclosures.

## Content rating

| IARC question | Answer |
|---|---|
| Violence, sexual content, language, controlled substances, gambling | `No` to each |
| Users interact or exchange content | `No` |
| Shares user location with other users | `No` — the app does not transmit the user's current device location to other people |
| Purchases digital goods | `Yes` |

The IARC answer is `No`: the app does not transmit a user's current device
location to other people. A homeowner can voluntarily share a property address
with a builder through a connection request; Data safety separately discloses
that address and conservatively declares precise location because an address can
identify a physical place below the precise-location threshold. The app does not
request a device-location permission. Keep these answers aligned with the
marketplace-sharing rows above.

## Release upload

| Field | Value |
|---|---|
| Artifact | `native/android/app/build/outputs/bundle/release/app-release.aab` (or the GitHub Actions artifact `lotfoundry-android-release-aab`) |
| Version name | Current semantic version (defined in `native/android/app/build.gradle` or release reservation) |
| Version code | Monotonically incremented integer (must exceed highest code across all Play tracks) |
| Release notes | `Updates LotFoundry for the latest feasibility studio experience and current Google Play Billing support.` |

Before upload, confirm in Play Console that the version code is strictly greater
than the highest accepted version code across all release tracks (production,
open, closed, or internal test); Play rejects a duplicate or lower code. After
upload, test on a physical device that the app opens full-screen without Chrome
browser controls.
