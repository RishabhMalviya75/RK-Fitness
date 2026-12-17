# RK FITNESS

Full-stack Gym Membership Management Website built with React.js (Vite + Tailwind CSS v3), Node.js, Express.js, MongoDB Atlas (Mongoose), and an optional Razorpay Test Mode integration. Payments are simulation-first: the default `DEMO` provider simulates the full checkout/activation/failure lifecycle without contacting Razorpay or charging money, and production fails closed instead of simulating payments.

- **Requirements:** [prd.md](prd.md)
- **Design Reference:** [design-preference/](design-preference) & [design-preference.md](design-preference.md)
- **Implementation Plan:** [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)
- **Task Checklist:** [TASKS.md](TASKS.md)

---

## Project Structure

```text
rk-fitness/
├── client/     # React.js SPA (Vite + Tailwind CSS v3 + React Router + Axios)
└── server/     # Node.js + Express.js REST API
```

---

## Prerequisites

- Node.js `v18+` (verified with `v24.21.0`)
- npm `v9+` (verified with `11.19.0`)
- MongoDB Atlas cluster (required starting Phase 3)
- Razorpay account & test keys — **optional**, only for isolated Razorpay Test Mode; Demo Mode needs no Razorpay credentials and never accepts live keys

---

## Local Setup

### 1. Frontend (`rk-fitness/client`)

```powershell
cd "rk-fitness/client"
Copy-Item .env.example .env
npm install
npm run dev
```

Frontend runs at `http://localhost:5173`.

### 2. Backend (`rk-fitness/server`)

```powershell
cd "rk-fitness/server"
Copy-Item .env.example .env
npm install
npm run dev
```

Backend runs at `http://localhost:5000` (health check: `GET http://localhost:5000/api/health`).

The health response includes the live database state and safe, non-secret payment-provider state, e.g. `{"success":true,"status":"ok","database":"connected","payments":{"provider":"DEMO","enabled":true,"simulated":true,"production":false,"reason":null}}`. If `MONGO_URI` is missing or Atlas is unreachable, the server still starts but reports `"database":"disconnected"`.

The example `.env` selects `PAYMENT_PROVIDER=DEMO` with `DEMO_PAYMENTS_ENABLED=true` and `NODE_ENV=development`, so the simulated Demo flow works locally with no Razorpay keys. Demo Mode is refused unless `DEMO_PAYMENTS_ENABLED=true` and is **always refused when `NODE_ENV=production`** (fail closed). Provider selection is server-side only; the client cannot switch providers. See [Demo Mode](#demo-mode-simulation-first) and [Environment Variables](#environment-variables).

**MongoDB Atlas (Phase 3, verified):**
- Set `MONGO_URI` in `rk-fitness/server/.env` — the key is `MONGO_URI` (not `MONGODB_URI`), database name `rk_fitness`.
- The connecting machine's public IP must be in Atlas → **Network Access**. A missing entry fails with a TLS alert (`tlsv1 alert internal error`), not a timeout; a wrong password fails with `bad auth : authentication failed`.
- Seed the default plans (idempotent, safe to re-run):

```powershell
cd "rk-fitness/server"
node utils/seedPlans.js
```

- **Admin provisioning (Phase 4):** an initial admin is never created automatically by Vercel or from hardcoded credentials. The explicit one-time command from `rk-fitness/server` is `npm run seed:admin` (`scripts/seedAdmin.js`), which requires `MONGO_URI`, `ADMIN_EMAIL` and `ADMIN_PASSWORD`, creates the account only when that email does not exist, and never modifies an existing admin. A standalone server start (`npm start` / Render startup block in `server.js`) also runs optional `maybeSeedAdmin()`: it seeds only when **both** `ADMIN_EMAIL` and `ADMIN_PASSWORD` are present, skips with a log message when neither or only one is set, and never stops or fails the HTTP server if seeding fails. `ADMIN_NAME` and `ADMIN_PHONE` set the created profile.
- `config/payments.js` selects the payment provider from server environment variables only: `PAYMENT_PROVIDER` defaults to `DEMO` when unset; `DEMO` requires `DEMO_PAYMENTS_ENABLED=true` and is refused when `NODE_ENV=production`; `RAZORPAY` is optional and requires a `rzp_test_` key id plus a non-empty key secret. Invalid or disabled configurations fail closed (`503`) with a safe reason. `/api/health` exposes only `{ provider, enabled, simulated, production, reason }`, never a key or secret.
- `utils/startCheckout.js` is the single checkout-start path for both `POST /api/payments/create-order` and the legacy `POST /api/memberships/purchase` alias. It reads the plan price from MongoDB in integer paise, snapshots the purchase-time plan (`planSnapshot`) and creates one `Pending` membership (one per user enforced by `one_pending_per_user`). Under `DEMO` it creates a synthetic `demo_order_<hex>` order and a `Created` `Payment` row marked `provider: 'DEMO', simulated: true`, with no Razorpay id, key id, signature or gateway call. Under `RAZORPAY` it creates a Test Mode order through the gateway as before and rolls back the `Pending` membership if the gateway or payment write fails.

## Demo Mode (simulation-first)

Demo Mode is a first-class simulated provider for this demonstration project; it never represents real money and never impersonates Razorpay.

- **Server config required:** `PAYMENT_PROVIDER=DEMO` (or unset, which defaults to `DEMO`) **and** `DEMO_PAYMENTS_ENABLED=true`, with `NODE_ENV` not equal to `production`. Otherwise checkout/demo endpoints answer `503` (fail closed), including on `NODE_ENV=production`. No Razorpay credentials are needed; Demo Mode works even when Razorpay is unconfigured or unavailable.
- **Synthetic records:** Demo `Payment` rows carry `provider: 'DEMO'`, `simulated: true`, a synthetic `demoOrderId` (`demo_order_…`), and after confirmation a synthetic `demoPaymentId` (`demo_pay_…`) with `confirmedVia: 'demo'`. They never carry `razorpayOrderId`, `razorpayPaymentId`, a Razorpay signature or a Razorpay key id.
- **Server-controlled lifecycle:** `POST /api/payments/demo/confirm` (authenticated, owner-only) takes only `{ orderId }`. Client-supplied `success`, `status`, `provider`, `simulated`, `amount`, `demoPaymentId` or Razorpay fields are ignored. The server claims `Created`/`Pending` → `Captured` inside a transaction with a concurrent-replay check and activates through the shared `activateMembership` idempotency path (at most one activation; replays return `activated: false` and move no dates). `POST /api/payments/demo/fail` marks an unpaid Demo order `Failed`, closes the pending checkout (releasing the single-pending slot), records no synthetic payment id and never activates a membership. Cancelled/expired checkouts cannot be confirmed (`410`); captured orders cannot be failed (`409`); unknown/malformed ids are `404`/`400`. All endpoints are `503` when the server is in Razorpay mode.
- **Strict provider isolation:** Razorpay-only `POST /api/payments/verify` refuses Demo Mode with `503`; even a correctly signed Razorpay verify request naming a Demo order finds no Razorpay `Payment` row (`404`). A Razorpay webhook naming a Demo order or payment is audited as `Ignored` and changes nothing; Demo endpoints refuse when Razorpay is selected. Provider cannot be chosen per request.
- **Index migration:** `config/paymentIndexes.js` (`ensurePaymentIndexes`) drops the legacy non-partial unique `razorpayOrderId_1` index and creates partial unique indexes (`razorpayOrderId`, `razorpayPaymentId`, `demoOrderId`, `demoPaymentId`) so multiple Demo rows (which intentionally have no Razorpay ids) coexist. It is idempotent, index-only, and never modifies or deletes payment/user/membership documents. It runs on standalone startup, the serverless cold-connection middleware and the test harness.
- **Member/admin UI:** the member checkout never calls `openCheckout` or Razorpay for a Demo order; it opens an in-page **Simulated Demo Checkout** panel with “Confirm simulated payment”, “Simulate failed payment” and cancel controls, and claims simulated activation only after the server returns an Active membership with `provider: 'DEMO', simulated: true`. Member payment history, recent transactions and admin payments list show explicit `Demo (Simulated)` vs `Razorpay` labels and provider-specific synthetic references. Admin dashboard captured totals include all Captured rows and add a **Payment Provider Breakdown** (`simulatedCapturedPayments` / `simulatedGrossCapturedRevenue` subset vs non-simulated remainder) so simulated Demo values are never conflated with real Razorpay collections. Legacy payment rows without `provider`/`simulated` serialize as non-simulated `RAZORPAY`.
- **Limitations:** Demo Mode is a simulation, not a payment processor or receipt system. Hosted Preview currently runs with `NODE_ENV=production` on Render, so Demo Mode is intentionally disabled there until the owner approves a separate non-production preview service/architecture; production is not enabled to simulate payments or take real payments. Synthetic fixtures for tests/demos live in `rk-fitness/server/fixtures/synthetic.js` and use only invented names and reserved `example.test` emails.

## Payment API and Razorpay Test Mode

`utils/verifySignature.js` and `config/razorpay.js` hold the Razorpay signature verification and client config. They are signature libraries; the webhook route is what calls them. Tests: `npm exec -- node --test tests/verifySignature.test.js` (no database or network).

- `utils/paymentConfirmation.js` — `confirmPayment()` is the **only** function allowed to turn verified Razorpay payment capture into an Active membership; it enforces capture state, ownership, amount/currency and idempotency. `POST /api/payments/verify` calls it, and the webhook calls the same function with `expectedUserId` and `provenance: 'webhook'`. `confirmDemoPayment()` is the separate Demo-path function; it also activates through the shared `activateMembership` transaction/idempotency path. Neither path trusts client-side success flags. Covered by `tests/paymentVerify.test.js`, `tests/paymentWebhook.test.js`, `tests/demoPayments.test.js` and `tests/paymentsConfig.test.js`.
- `POST /api/payments/create-order` (requires auth) creates the server-selected order for a plan at the **database** price, records a `Pending` membership and a `Created` payment, and returns `{ order: { id, amount, currency, planName, membershipId, provider, simulated, ...(Razorpay ? { keyId } : {}) } }`. The payment stores a purchase-time `planSnapshot`; later plan edits cannot change what was bought. In Razorpay mode it refuses with `503` unless `PAYMENT_PROVIDER=razorpay` and the configured key is a `rzp_test_` Test Mode key with a key secret; live keys are refused before any network call. The key secret is never returned. In Demo mode it returns a `demo_order_...` order and never contacts Razorpay.
- `POST /api/payments/webhook` (**public**, rate-limited) is Razorpay's server-to-server notification and stays provider-isolated. There is no JWT: the request is authenticated by `X-Razorpay-Signature`, an HMAC over the exact raw bytes checked against `RAZORPAY_WEBHOOK_SECRET`. `server.js` keeps the raw body (`express.json({ verify })`), so the rest of the API still parses JSON normally. The webhook router is mounted on `/api/payments` **before** the JWT-protected router, so it is never auth-gated. Unset secret `500`; bad signature `400`; neither touches the database.
  - The payload is **never** trusted for state or amount. `payment.captured` re-fetches the payment from Razorpay and only activates if it really is captured, through the same `confirmPayment` as `/verify`. `amount` is compared in exact integer paise (Razorpay's contract: an integer in currency subunits, e.g. ₹1 = 100); a one-paise difference, a missing/non-integer/zero/negative amount, a rupee reading or a different currency all refuse the payment.
  - `payment.failed` moves a `Created`/`Pending` payment to `Failed` and never overwrites a captured one. `refund.processed` (and any `refund.*` event, which reads its amount from `payload.refund.entity`) and unknown events are recorded as audit-only and change nothing — refunding does **not** revoke an Active membership (open business question).
  - Every delivery is recorded in the `WebhookEvent` audit collection with a unique `eventId` index, so a duplicate delivery is acknowledged and not reworked. A temporary failure (gateway down, 5xx) is stored as `Failed` + `retryable` and the next delivery reclaims it; a definitive refusal (wrong amount/currency, `409`) is final, stored non-retryable, and is acknowledged without rework. `claimAuditRow` is the only gate before the gateway, so of two simultaneous retries exactly one calls `payments.fetch` and processes; the other answers `500 "Retry"`.
  - Retention is automatic: a **TTL index** on `receivedAt` expires rows after 180 days (`RETENTION_DAYS`). MongoDB's TTL monitor runs about once a minute, so deletion is asynchronous — a row can outlive the window by up to that interval and is never deleted early. `deleteStale()` exists for one-off manual cleanup; nothing schedules it.
  - Two different secrets, both server-only and never sent to the client: `RAZORPAY_KEY_SECRET` signs checkout verification (`razorpay_order_id|razorpay_payment_id`), while `RAZORPAY_WEBHOOK_SECRET` verifies the webhook's raw body.
  - **Manual setup, not done in code:** in the Razorpay Dashboard (test mode) register `https://<your-host>/api/payments/webhook` and subscribe to `payment.captured`, `payment.failed` and `refund.processed`, configured with the same secret as `RAZORPAY_WEBHOOK_SECRET`. No real Razorpay delivery has been verified yet; the tests stub the gateway.
- `POST /api/payments/verify` (Razorpay mode only, requires auth) — body `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }`. In Demo mode it refuses with `503`. In Razorpay mode it verifies the checkout HMAC with the server-only key secret, then asks Razorpay for the payment and requires it to be **captured** before activating the Pending membership. Activation uses the payment's purchase-time `planSnapshot` duration, so a later plan edit or deletion cannot change the granted term. Idempotent: a repeat of an Active membership returns `200` with `activated: false` and changes no dates; an uncaptured payment returns `409` and activates nothing. A renewal starts at the current Active membership's `endDate` (early renewals are allowed). A replay of a captured payment whose membership is still `Pending` (the process died mid-confirmation) completes the activation instead of reporting nothing.
- Plans page: "Choose Plan" requests an order from the server-selected provider. For a Razorpay order (`provider: 'RAZORPAY'`) it opens Razorpay Checkout (`client/src/utils/razorpayCheckout.js` loads the script on demand), then sends the three ids to `POST /api/payments/verify` and claims activation **only** when the server answers with an Active membership. A failed confirmation keeps the details on the page and offers "Retry confirmation" — never a second payment. For a Demo order (`provider: 'DEMO'`, `simulated: true`) it opens the in-page simulated Demo panel, sends only the synthetic order id to the Demo endpoints, never loads Razorpay, and still requires an Active server response with explicit Demo/simulated markers before claiming simulated activation. Tests: `client/src/pages/MembershipPlansPage.test.jsx` (vitest + jsdom, network mocked; config in `client/vitest.config.js`).

---

## Membership API (Phase 5, code complete — DB tests pass)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/api/plans` | public | Active plans only, sorted by duration |
| GET | `/api/plans/:id` | public | Single active plan (400 bad id, 404 unknown/inactive) |
| POST | `/api/memberships/purchase` | Bearer JWT | Legacy alias of the payment-order flow; server-selected provider creates a `Pending` purchase + payable order; body is `{ planId }` only |
| GET | `/api/memberships/my-membership` | Bearer JWT | Date-derived `current`, `scheduled`, `pending`, `expired`, `overlapping` views plus `totalRemainingDays` |
| GET | `/api/memberships/history` | Bearer JWT | Caller's own memberships, with a date-derived `state` per row |

Prices and durations are always read from MongoDB; any `price`, `status`, `startDate`, `provider`, `simulated` or `amount` in the request body is ignored. `POST /api/memberships/purchase` delegates to the shared `startCheckout` path, so its order follows the server-selected provider (Demo synthetic order or Razorpay Test Mode order) and never creates a `Pending` membership without a payable order. A purchase stays `Pending` with null dates until a verified Razorpay payment activates it (or, under Demo Mode only, a server-controlled simulated confirmation). Each user may hold only one Pending purchase — enforced by the `one_pending_per_user` partial unique index and surfaced as `409`; failed/cancelled/expired checkouts release that slot while leaving the Payment audit row intact.

`my-membership` decides state from real dates, never status alone: `current` requires `startDate <= now < endDate`, `scheduled` is an Active paid renewal with `startDate > now`, and only dated records count as `expired` (closed unpaid checkouts have null dates). The backward-compatible `membership` field is the current term, else pending, else the latest expired term — never a future scheduled renewal.

`totalRemainingDays` is the union of all dated Active periods from now onward, so overlapping current/scheduled periods are counted once; adjacent periods keep their full combined length, and gaps are not counted. Valid data has one current term. If invalid stored data has several Active terms covering today, `current` is the earliest-starting (then longest) term and every term sharing time with another is returned in `overlapping` with `hasOverlappingMemberships: true`. Overlaps are read-only diagnostic state: the endpoint never rewrites, merges or deletes membership records. Activation queues a new term after the furthest existing `endDate`, so sequential activation adds no overlap; it also never edits existing terms.

**Legacy payment fallback:** payments created before the snapshot existed have no `planSnapshot`. On verification/webhook they fall back to the live Plan's current duration; if that Plan has also been deleted, activation is refused with `409` rather than inventing a duration. Purchase history uses the snapshot when present and the populated Plan for legacy rows, so a deleted legacy plan still serializes as `plan: null`.

## Authentication API (Phase 4, backend verified)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | public (rate limited) | Create account, returns JWT |
| POST | `/api/auth/login` | public (rate limited) | Returns JWT |
| GET | `/api/auth/me` | Bearer JWT | Current user |
| GET | `/api/users/profile` | Bearer JWT | Profile |
| PUT | `/api/users/profile` | Bearer JWT | Update name and phone only |

Send the token as `Authorization: Bearer <token>`. Roles are enforced server-side from the database record, never from the token payload.

**Frontend:** `client/src/context/AuthContext.jsx` holds the session, rehydrates it from the stored token on load (survives refresh), and exposes `login`/`register`/`logout`. "Remember Me" stores the token in `localStorage`; unchecked stores it in `sessionStorage`. A 401 from any authenticated request clears both and signs the user out. `ProtectedRoute` guards `/dashboard`; `AdminRoute` guards `/admin`.

### Running the backend tests

```powershell
cd "rk-fitness/server"
npm test
```

Uses Node's built-in test runner. Each test file derives its own isolated test database (`<base>_test_<suite>`, e.g. `rk_fitness_test_demo_payments`) from `MONGO_URI` / `TEST_MONGO_URI`; it never writes to the application database. Teardown removes only suite-owned records (its test users, plans, memberships, payments, webhook events and fixture-owned ids/emails), never broad users/admins. The harness sets `NODE_ENV=test` and a test-only `JWT_SECRET` when unset so tests never depend on production secrets. Synthetic-only fixtures live in `rk-fitness/server/fixtures/synthetic.js` (member/admin auth payloads, active/pending/scheduled/expired/closed memberships, Demo captured/failed payments, refund audit fixture) and use invented names plus reserved `example.test` emails; `tests/syntheticFixtures.test.js` verifies fixtures are synthetic-only and that cleanup removes only fixture-owned records.

Latest audit (2026-12-15): **321 backend tests across 24 test files** and **88 frontend tests across 7 test files** — **409 automated checks, all passing** — plus a successful production build (`npm run build` in `client/`: 378.59 kB JS / 112.16 kB gzip, 29.32 kB CSS). `npm audit --omit=dev` reports **0 vulnerabilities** in both packages. The new coverage includes server-only Demo Mode configuration (`tests/paymentsConfig.test.js`, 10 tests), the simulated Demo checkout/confirm/fail/legacy-purchase/webhook-isolation flow (`tests/demoPayments.test.js`, 12 tests), partial index reconciliation (`tests/paymentIndexes.test.js`, 1 test), synthetic fixture validation and scoped cleanup (`tests/syntheticFixtures.test.js`, 2 tests), and client Demo checkout/payment-service coverage.

The backend suite connects to MongoDB Atlas. If Atlas connectivity or network access is interrupted, whole test files fail with `MongoNetworkError` / `tlsv1 alert internal error` instead of assertion failures; confirm Atlas connectivity and re-run. Running dozens of suites simultaneously can transiently overload a shared Atlas cluster (`SystemOverloadedError` / TLS handshake alerts); a controlled-concurrency run (`node --test --test-concurrency=4 --test-force-exit tests/*.test.js` from `rk-fitness/server`) avoids that without changing any test behavior. See `TASKS.md` Phase 9 for the earlier note about stale `node.exe` processes causing hangs.

**Browser E2E (Playwright 1.66.0, added 2026-12-15):** `npm run test:e2e` in `client/` runs 15 tests on two projects (Desktop Chrome + Pixel 7 mobile viewport) — last run **29 passed, 1 skipped** (mobile-only test skipped on desktop). Requires the Vite dev server (started automatically by Playwright) and the local API on `http://localhost:5000`; public journeys hit the real API (`/api/plans`), authenticated journeys seed the token and stub `/api/auth/me` plus membership/payment-history endpoints. No real payment checkout is exercised.

Run a single suite: `npm exec -- node --test --test-force-exit tests/<name>.test.js` (run from `rk-fitness/server`). The concurrency proof is `tests/paymentConcurrency.test.js`; it requires a MongoDB deployment that supports transactions (Atlas does).

**Known limitations and security notes:**
- Demo Mode is simulation-only: no real money is charged and no real receipt exists. It requires explicit `DEMO_PAYMENTS_ENABLED=true` on a non-production server and is refused when `NODE_ENV=production`; provider selection is per-process environment configuration, not a runtime admin setting. Hosted Preview currently runs with `NODE_ENV=production`, so Demo Mode fails closed there until the owner approves a separate non-production preview service/environment.
- Razorpay is optional and Test Mode only: live keys are refused before any gateway call, and no real Razorpay Test Mode checkout/payment/webhook has been completed because Razorpay returns `400 BAD_REQUEST_ERROR` (`Access Denied`) for the configured Test Mode keys (external blocker; do not bypass).
- JWT storage is client-side: "Remember Me" uses `localStorage`, unchecked uses `sessionStorage`. Both are readable by JavaScript, so an XSS would expose the token; there is no HttpOnly cookie session. Mitigations: React escapes output by default (no `dangerouslySetInnerHTML`), Helmet headers and exact-origin CORS are enabled, and roles are re-checked from the database server-side on every protected request.
- Rate limiting for auth and webhook routes uses `express-rate-limit`'s default in-memory store. Limits are per running process, reset on restart, and are not shared across multiple instances or serverless invocations.
- Real Razorpay webhook delivery has not been verified (tests stub the gateway); browser E2E covers public pages, route guards and stubbed guarded dashboards, not a real checkout.
- `refund.processed` (and other `refund.*` events) is audit-only and does not revoke an Active membership (open business question). The synthetic fixture records this expected unchanged-membership behavior only as an audit event.
- `app.set('trust proxy', 1)` trusts exactly one reverse proxy hop (Render). Changing hosting topology requires revisiting this setting; trusting all hops would let clients spoof `X-Forwarded-For` and evade rate limiting.
- The Vercel project currently holds backend-only environment variables that the frontend does not use (see Blocked / unverified); removing them requires owner dashboard access and was not changed by this work.

### Verification status (2026-12-15 audit)

**Verified in repository-controlled checks:**
- Backend: 321/321 tests across 24 files (auth, admin RBAC/analytics, plans, memberships, pending purchase lifecycle, Demo Mode provider configuration/activation/isolation, Razorpay Test Mode order creation/verification/webhook stubs, partial index reconciliation, idempotency, concurrency, error handling, admin seeding, synthetic fixture scoping, proxy config). A controlled-concurrency run (`node --test --test-concurrency=4 --test-force-exit tests/*.test.js`) completed 321/321.
- Frontend: 88/88 tests across 7 files (Vitest + jsdom): API URL handling, formatters, admin service, payment service Demo endpoints, membership plans Razorpay and Demo checkout/verification with mocked network, member dashboard (including provider labels and the admin-access redirect notice and dismissal), admin dashboard RBAC/loading/error/retry/CRUD, simulated-vs-Razorpay overview breakdown and provider labels, and request-race handling; production build succeeds.
- Preview deployment checks previously performed on commit `bfbc63a`: Render `/api/health` reports `database: "connected"`; `/api/plans` returns the 3 active seeded plans; exact-origin CORS preflight succeeds and unknown origins are rejected; the Vercel Preview serves the built SPA against the Render API URL and no backend secret names/values appear in the bundle; registration/login/session refresh/logout, route guards, the member-to-dashboard admin redirect and sanitized gateway errors work. That Preview pass also found the admin-access notice was not rendered after redirect; the fix and dismissal behavior are now covered by the local frontend tests but are not redeployed yet. Live admin API RBAC (unauthenticated 401, member token 403, admin 200 without `passwordHash`) passes.

**Blocked / unverified (external or owner action):**
- Real Razorpay Test Mode checkout and payment flow: both the Render backend and a local direct Razorpay API call are rejected by Razorpay with `400 BAD_REQUEST_ERROR` (`description: "Access Denied"`, `reason: "NA"`). Real order/checkout, verification of a live captured payment, membership activation via paid checkout, failed/cancelled checkout behavior, and real webhook delivery/idempotency remain unverified. The backend returns a sanitized 502 to the client and logs only safe Razorpay fields (never keys or raw SDK objects). Razorpay webhook registration with a matching secret remains an owner dashboard action.
- Hosted Demo Mode Preview/Production: the current Render backend uses `NODE_ENV=production`, where Demo Mode is intentionally refused/fail-closed. Enabling a hosted Demo preview needs an owner-approved non-production Render service/environment (for example `NODE_ENV=development`, `PAYMENT_PROVIDER=DEMO`, `DEMO_PAYMENTS_ENABLED=true`, no Razorpay keys needed, and the Vercel Preview origin in `CLIENT_URL`). No Render/Vercel/dashboard settings or deployments were changed by this repository work; the Demo provider and UI are verified locally through automated tests.
- Live admin UI login with real admin credentials was not performed in the final browser pass (no admin account was created, reset or modified). Admin API RBAC was verified live; admin UI behavior is covered by automated tests and mocked Preview flows.
- The Vercel project currently has backend-only environment variables configured for preview/production (`PORT`, `NODE_ENV`, `MONGO_URI`, `JWT_SECRET`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`). They are not referenced by the frontend build, but should be removed by the owner for secret hygiene; no dashboard settings were changed by this audit.

`JWT_SECRET` must be set in `server/.env` for the running app; without it token generation throws rather than falling back to a default.

**Admin account:** created explicitly with `npm run seed:admin` from `rk-fitness/server` (requires `MONGO_URI`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`). The command is create-only: an existing admin with that email is reported and left unchanged, and a non-admin account with that email is refused rather than modified. A standalone server start (`npm start` / Render) also calls the optional startup check, which seeds only when both `ADMIN_EMAIL` and `ADMIN_PASSWORD` are set, skips with a log otherwise, and never fails the API. Vercel does not run the startup block and never seeds admins. It is never created from hardcoded credentials.

---

## Deployment Architecture (Render + Vercel)

- **Backend — Render Web Service** (`rk-fitness/server`, root directory `rk-fitness/server/`): Express API listening on Render's `PORT` (default `5000` locally). Health check: `GET /api/health` returns `{"success":true,"status":"ok","database":"connected"|"disconnected","payments":{"provider":"DEMO"|"RAZORPAY"|null,"enabled":boolean,"simulated":boolean,"production":boolean,"reason":string|null}}`; it is mounted before the DB-ensure middleware so it still answers when MongoDB is unreachable. The `payments` object never contains keys or secrets. Render terminates TLS at one proxy, so `server.js` sets `app.set('trust proxy', 1)` to keep rate limiting keyed on the real client IP. The standalone startup block connects to MongoDB, reconciles Payment indexes (`ensurePaymentIndexes`), runs optional admin seeding, then listens.
- **Preview/demo vs Production:** provider configuration is evaluated on the backend only. Demo Mode requires `NODE_ENV` not equal to `production` plus `DEMO_PAYMENTS_ENABLED=true`; production sets `NODE_ENV=production`, so Demo Mode fails closed there. To host a Demo preview, the owner must approve a separate non-production backend environment (e.g. a Render service with `NODE_ENV=development` or `preview`, `PAYMENT_PROVIDER=DEMO`, `DEMO_PAYMENTS_ENABLED=true`); no such dashboard change was made here. Optional Razorpay Test Mode uses `PAYMENT_PROVIDER=razorpay` with `rzp_test_` keys on the backend; live keys and Live Mode are not supported.
- **Frontend — Vercel** (project root `rk-fitness/client`): static Vite SPA build (`npm ci`, `npm run build`, output `dist`). Vercel serves the browser app only; it never imports backend code and must not hold backend secrets. Vite inlines `VITE_*` variables into the public bundle at build time. Only `VITE_API_URL` is required per environment; the frontend never holds `PAYMENT_PROVIDER`, `DEMO_PAYMENTS_ENABLED`, or any Razorpay secret and cannot switch providers.
- **CORS:** `CLIENT_URL` on the backend is a comma-separated allowlist of exact frontend origins (for example local dev plus the Vercel Preview origin). No wildcard is used; unknown origins are rejected.
- **Razorpay webhook (optional):** register `https://<backend-host>/api/payments/webhook` in the Razorpay Dashboard (Test Mode) for `payment.captured`, `payment.failed` and `refund.processed`, with a webhook secret matching `RAZORPAY_WEBHOOK_SECRET` on the backend. Checkout order creation refuses any key that is not a Test Mode key (`rzp_test_`), so a live key cannot be used accidentally. No real registration or delivery was performed by this work.

---

## Environment Variables

- **Frontend (`rk-fitness/client/.env.example` → local `.env` or Vercel):**
  - `VITE_API_URL` — required backend API base URL including `/api` (e.g. `http://localhost:5000/api` locally, `https://<backend-host>/api` on Vercel Preview/Production). A production build throws a clear error if it is missing instead of falling back to localhost.
  - `VITE_RAZORPAY_KEY_ID` — listed in the example file only as an empty/legacy placeholder; the current checkout flow does not read it. The server selects the provider and `POST /api/payments/create-order` returns the Test Mode `keyId` only for a Razorpay order. Demo Mode needs no key and never loads Razorpay Checkout. Never put secret keys or provider flags in frontend variables.
- **Backend (`rk-fitness/server/.env.example` → local `.env` or Render):**
  - `PORT` (default `5000`; Render supplies its own), `NODE_ENV` (keep `production` on Production; Demo Mode is refused when `NODE_ENV=production`), `CLIENT_URL` (comma-separated exact allowed origins; defaults to `http://localhost:5173` when unset)
  - `MONGO_URI` (required; the host's public IP must be allowed in Atlas Network Access)
  - `JWT_SECRET` (required — token generation throws if missing, with no fallback), `JWT_EXPIRES_IN` (default `7d`)
  - `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PHONE`, `ADMIN_PASSWORD` — optional admin provisioning; `ADMIN_EMAIL` + `ADMIN_PASSWORD` are required by `npm run seed:admin`, and startup seeding runs only when both are set. Do not expose these to the frontend.
  - `PAYMENT_PROVIDER` — server-only provider: `DEMO` (default when unset) or `RAZORPAY`. Any other non-empty value fails closed. The client cannot override it.
  - `DEMO_PAYMENTS_ENABLED` — must be exactly `true` (case-insensitive) for Demo Mode; omitted/false fails closed. Demo Mode is additionally refused when `NODE_ENV=production`.
  - `RAZORPAY_KEY_ID` (optional; required only when `PAYMENT_PROVIDER=razorpay` and must start with `rzp_test_`; live keys are refused), `RAZORPAY_KEY_SECRET` (server-only; required for Razorpay mode; verifies checkout signatures), `RAZORPAY_WEBHOOK_SECRET` (server-only; verifies webhook raw-body signatures; required for the webhook to accept deliveries). None are needed for Demo Mode.
