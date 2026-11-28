# LotFoundry API Contract Index (`app/api`)

Authoritative overview of LotFoundry's 26 Next.js App Router API routes (`runtime = "nodejs"`).

## Cross-Cutting Conventions

- **Error envelope:** Keep top-level `error: string` for backward compatibility. New or updated routes should use [`apiError()`](../../lib/server/api-response.ts), which additively includes a machine-readable `code` (`ApiErrorCode`) alongside `error`.
- **Boundary validation:** Validate all external inputs at route handlers (`lib/server/request-validation.ts`: `parseCoordinateParams`, `isSafeDocumentId`, `parseOptionalCoordinate`). Never trust third-party API JSON without checking shape and bounds.
- **Idempotency:** All payment, credit, certificate, and webhook fulfilment paths use deterministic Firestore document IDs with `create()` / transactions or caller-supplied `checkoutAttemptId` keys. Never generate `randomUUID()` or `Date.now()` fallback keys on retries.
- **Backward compatibility (Hyrum's Law):** Do not rename live paths in place — web clients, Android TWA (`store/purchases/verify`), Stripe webhooks, and Google Play Pub/Sub (`store/rtdn/google`) depend on them. Prefer additive optional fields and plural-noun paths for new endpoints.
- **Google Cloud runtime OAuth:** Shared by `address-validate` and `suggest` via [`lib/server/google-runtime-oauth.ts`](../../lib/server/google-runtime-oauth.ts).

## Endpoint Inventory

| Route | Method | Auth | Rate Limit | Idempotency / Notes |
|---|---|---|---|---|
| `/api/account/delete` | `POST` | Required | 5/min uid | Retryable via `deletionPending` tombstone before Auth deletion |
| `/api/account/export` | `GET` | Required | 10/min uid | Read-only portable JSON export (`no-store`) |
| `/api/address-validate` | `POST` | Public | 60/min IP | Read-only; Google Places/Address Validation + heuristic fallback |
| `/api/aerial` | `GET` | Public | 120/min IP | Read-only; raster magic-byte verification (Google Static → Esri → SVG) |
| `/api/ai/adu-concept` | `POST` | Required | 10/min, 15/day uid | Requires `consent=true`; magic-byte check; allowlisted parcel & config |
| `/api/ai/project-brief` | `POST` | Required (anon w/ cert) | 8/min, 30/day uid | 64 KB body cap (`413`); runtime output validation (`502`); tiered preview/full |
| `/api/builders/active` | `GET` | Required | 30/min uid | Read-only; optional cursor pagination (`?limit=1..100&cursor=<id>`) |
| `/api/certificates/claim` | `POST` | Req + verified email | 10/min uid | Atomic `certificateTransfers` ledger prevents resurrecting recovered grants |
| `/api/certificates/property-records` | `POST` | Req (anon w/ paid cert) | 15/min uid | Read-only; requires verified paid grant (excludes demo and agent passes) |
| `/api/certificates/redeem` | `POST` | Required | 10/min IP + 10/min uid | Atomic transaction; returns `{ status: "granted", alreadyGranted }` |
| `/api/feedback` | `POST` | Optional | Firestore RL | Honeypot-filtered intake into server-only `feedback` collection |
| `/api/geocode` | `GET` | Optional | 10/min guest, 30/min | Keyless providers for guests; paid Google/ATTOM for verified members only |
| `/api/lead/unlock-credit` | `POST` | Required | 30/min uid | Atomic tx; idempotent `200` retry (`alreadyUnlocked: true`) even at `0` balance |
| `/api/marketplace/match` | `POST` | Required | 30/min uid | Server-side active builder matching; bounded location fields |
| `/api/marketplace/report-lead` | `POST` | Required | 15/min uid | Atomic tx (`leadUnlocks` + `leadReports`); allowlisted reasons; 2,000-char notes cap |
| `/api/parcel` | `GET` | Optional | 10/min guest, 60/min | Keyless GIS chain for guests; Regrid/ATTOM for verified members only |
| `/api/parcel-terrain` | `POST` | Public | 10/min IP | 50 KB UTF-8 body cap (`413`); read-only elevation grid |
| `/api/store/purchases/verify` | `POST` | Required | 20/min uid | Atomic `purchaseGrants` tx; rejects demo preset `certKey`; `503` if unconfigured |
| `/api/store/rtdn/google` | `POST` | `?token=` secret | Pub/Sub | Atomic `rtdnEvents` + `voidedAt`; floor-at-zero clawback + shortfall recording |
| `/api/stripe/checkout` | `POST` | Required | 20/min uid | `activeCheckoutSessions` reservation + Stripe idempotency key + `create()` |
| `/api/stripe/checkout-certificate` | `POST` | Req (anon + consent) | 20/min IP/uid | Preset `certKey` guard; reservation + Stripe idempotency key + tx |
| `/api/stripe/checkout-credits` | `POST` | Required | 20/min uid | Requires `checkoutAttemptId` (`400` if missing); deterministic demo ledger idempotency |
| `/api/stripe/webhook` | `POST` | Stripe signature | Stripe | Raw-body HMAC check + `hasExpectedPayment()` catalog guard + deterministic doc IDs |
| `/api/studio/email-scenario-link` | `POST` | Origin + App Check | Firestore RL | 100 KB byte cap; server-reconstructed share URL; Firestore-first persistence |
| `/api/studio/scenario-link/[token]` | `GET` | Bearer token | 60/min IP | Read-only public design projection (never returns email or consent data) |
| `/api/suggest` | `GET` | Public | 120/min IP | Read-only; Places Autocomplete (New) via runtime OAuth |
