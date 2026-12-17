# RK FITNESS — Development Tasks Checklist

Maintained per PRD Section 13 Rule 13 (`prd.md`) and `IMPLEMENTATION_PLAN.md`.

---

## Phase 1: Project Setup & Stitch UI Integration
- [x] Inspect existing root directory (`prd.md`, `design-preference/`, `IMPLEMENTATION_PLAN.md`)
- [x] Create `rk-fitness/client` and `rk-fitness/server` directory structure matching PRD Section 9
- [x] Initialize React frontend with Vite (`vite`, `@vitejs/plugin-react`, `react`, `react-dom`, `react-router-dom@^7.18.7`, `axios`)
- [x] Configure Tailwind CSS v3, PostCSS, and `@tailwindcss/forms`
- [x] Configure Stitch *Athletic Noir* design tokens (colors, fonts, spacing, border radii, motion) in `client/tailwind.config.js`
- [x] Configure Google Fonts (`Sofia Sans Extra Condensed`, `Alata`, `Source Code Pro`) and `Material Symbols Outlined` in `client/index.html` and global styles in `client/src/index.css`
- [x] Initialize Node.js + Express backend with `/api/health` endpoint, Helmet, and CORS
- [x] Create `rk-fitness/client/.env.example`, `rk-fitness/server/.env.example`, and `.gitignore`
- [x] Create root `README.md` with setup instructions
- [x] Verify frontend & backend dependency installation, Tailwind CSS compilation, Vite dev server, and Express health-check server

## Post-Phase 1 Audit & Corrections (Completed)
- [x] Upgrade `rk-fitness/client` `react-router-dom` to `^7.18.7` (`7.18.7` installed; compatible with `react@18.3.1` & `vite@6.4.6`; `npm audit` = **0 vulnerabilities**)
- [x] Sync `IMPLEMENTATION_PLAN.md` with Vite setup (`client/index.html`, `vite.config.js`, `VITE_*` env vars)
- [x] Confirm `rk-fitness/server` production dependencies (`npm audit --omit=dev`) have **0 vulnerabilities**
- [ ] Track dev-only backend audit finding (accepted for local dev): `nodemon` (`devDependencies`) pulls `minimatch` (`7.0.0 - 11.0.7`, 2 moderate advisories `GHSA-g3hv-75wg-m249`, `GHSA-c859-jr93-m5j4`; not bundled or executed in production)

## Phase 3: Express Backend & MongoDB Connection (Verified 2026-12-10)
- [x] `config/db.js` — Mongoose 8 Atlas connection (`MONGO_URI`), `serverSelectionTimeoutMS: 10000`, `getDbState()`; **verified live connection to `rk_fitness` on `cluster0.e9u9nwv.mongodb.net` in 1213 ms**
- [x] `config/cors.js` — origin allowlist from `CLIENT_URL`; verified allows configured origin, rejects unknown origin
- [x] `middleware/errorMiddleware.js` — `notFound` + `errorHandler` (ValidationError/CastError/11000 mapping, no prod stack leaks); unknown route returns standardized 404 JSON (tested)
- [x] `middleware/validateMiddleware.js` — `validateBody`, `sanitizeBody` (blocks `role` mass-assignment), `validateObjectId`
- [x] Models `User`, `Plan`, `Membership`, `Payment` — **23/23 model validation & index assertions pass**
- [x] `Membership` rejects `Active`/`Expired` without dates and `endDate <= startDate`; allows `Pending` without dates (tested)
- [x] `Payment` `razorpayPaymentId` uses partial unique index (`$type: 'string'`), field defaults to `undefined` not `null` (tested)
- [x] `models/User.js` `passwordHash` has `select: false` (tested)
- [x] `utils/seedPlans.js` — idempotent `$setOnInsert` upsert; **run twice against Atlas: run 1 inserted 3, run 2 inserted 0; 16/16 assertions pass**
- [x] Atlas contains exactly 3 plans: Monthly ₹999/1mo, Half Yearly ₹4,999/6mo, Yearly ₹8,999/12mo, all active with expected benefits
- [x] Atlas indexes created on `plans`: `name_1` UNIQUE, `isActive_1_durationInMonths_1`; duplicate name rejected with code 11000 (tested)
- [x] `GET /api/health` returns `200` with `"database":"connected"` when connected (tested)
- [x] `utils/seedAdmin.js` — deferred at Phase 3 (needed `bcrypt`); **executed in Phase 4 and verified idempotent** (see below).
- [ ] Startup waits for Atlas (~1–11 s) before `listen`; `/api/health` is unavailable until then. Revisit in Phase 10.

## Phase 4: User Authentication & Authorization (Backend verified 2026-12-10)
- [x] `models/User.js` — `passwordHash` `select: false`, email unique, `role` enum (Phase 3, re-verified)
- [x] `utils/generateToken.js` — JWT signed with `JWT_SECRET`, `JWT_EXPIRES_IN` expiry; throws if secret missing
- [x] `middleware/authMiddleware.js` — `protect` (Bearer JWT, re-loads user from DB) + `authorize(...roles)`; role read from DB, not token claim
- [x] `middleware/rateLimiter.js` — `express-rate-limit` 20 req / 15 min on auth routes; **tested directly: requests 1–20 → 200, request 21 → 429, standardised JSON body**
- [x] `controllers/authController.js` — register (bcrypt cost 12), login, `getMe`
- [x] `controllers/userController.js` — `GET`/`PUT /api/users/profile` (name and phone only)
- [x] `routes/authRoutes.js`, `routes/userRoutes.js` — mounted in `server.js`
- [x] `POST /api/auth/register` returns 201 + JWT; duplicate email 409; mismatched confirm 400; weak password 400; **`role` mass-assignment ignored (tested)**
- [x] `POST /api/auth/login` returns 200 + JWT; wrong password and unknown email both 401 with an identical message (no user enumeration) — tested
- [x] Protected routes reject missing/invalid/expired tokens with 401; forged token rejected — tested
- [x] `authorize('admin')` returns 403 for members and 200 for admins — tested
- [x] `utils/seedAdmin.js` — **executed: first run created the admin, second run skipped; password stored as bcrypt; exactly one admin doc**
- [x] **Phase 4 suite: 31/31 (API on real Atlas) + 14/14 (authMiddleware and rateLimiter in isolation) assertions pass**; Phase 3 suite still 23/23; frontend build unchanged (225.71 kB, no regression)
- [x] Frontend auth wiring **done**: `services/api.js`, `services/authService.js`, `context/AuthContext.jsx`, `ProtectedRoute`, `AdminRoute`; `LoginPage`/`RegisterPage` call the real API (no preview notices remain); `/dashboard` and `/admin` are guarded. **Frontend build: exit 0, 291.45 kB.**
- [x] Admin login (`/admin/login`) rejects a member account with "This account does not have admin access."
- [x] **Persistent test suite** at `server/tests/` (`npm test`) — `node --test tests/*.test.js`, isolated `rk_fitness_test` DB: **17/17 pass, 0 fail** (verified 2026-12-10).
- [x] **JWT fail-safety: 9/9** — throws `JWT_SECRET is not configured` when absent, no ephemeral fallback in the app; issues and verifies tokens with the configured secret; token rejected under a different secret.
- [x] **Live integration against the running backend: 21/21** — health `database: connected`; CORS preflight allowed for `http://localhost:5173`, rejected for an unknown origin; register 201, login 200, wrong password 401, duplicate 409, untokened `/auth/me` 401, tampered token 401; response shape `{ success, token, user }` with `id/name/email/phone/role`; no `passwordHash` leak.
- [x] **Logout control** added to `Navbar.jsx` (desktop + mobile), shown only when signed in; clears `localStorage` and `sessionStorage` tokens via `AuthContext.logout` and redirects to `/login`.
- [ ] **Browser testing NOT performed** — no Playwright/Puppeteer installed in either package. Route guards, refresh persistence and logout redirect are verified by code path and API, not by a real browser.
- [x] **Admin account seeded on the app database** — `ADMIN_EMAIL`/`ADMIN_PASSWORD`/`ADMIN_NAME`/`ADMIN_PHONE` set in `server/.env`; `seedAdmin()` executed against `rk_fitness`: first run `created: true`, immediate second run `created: false` (idempotent).

### Phase 4 — Admin & RBAC Audit (2026-12-10)
- [x] **Admin account exists in MongoDB `rk_fitness` with `role: "admin"`** — 1 admin document; name and phone match the configured env values; `passwordHash` is bcrypt cost 12, 60 chars, verifies with `bcrypt.compare` and rejects a wrong password.
- [x] **Admin login verified** — `POST /api/auth/login` → 200 with a JWT and `user.role: "admin"`; `GET /api/auth/me` → 200, role `admin`. No password or token was printed during verification.
- [x] **RBAC middleware (`authorize`) verified by unit tests** — `tests/auth.test.js:127-143` asserts 403 for a member and 200 for an admin.
- [x] **Full route inventory from the live Express router stack**: `GET /api/health` (public), `POST /api/auth/register` (public), `POST /api/auth/login` (public), `GET /api/auth/me` (`protect`), `GET /api/users/profile` (`protect`), `PUT /api/users/profile` (`protect`).
- [ ] **No admin API routes currently exist.** `routes/` holds only `authRoutes.js` and `userRoutes.js`; `server.js:34-35` mounts only those two. The sole import of `authorize` outside its definition is `tests/auth.test.js:129`.
- [x] Admin reaches every protected route it should: `/api/auth/me` 200 and `/api/users/profile` 200 with an admin token; both return 401 without a token.
- [ ] **Normal-user 403 is verified by unit tests only, not by live admin-route integration** — there is no mounted admin-only endpoint to hit. A temporary `/api/admin/probe` route existed solely inside a scratch script and returned **404** against the real app; it was never part of the codebase (and was not added).
- **Mandatory convention when admin APIs are implemented:** mount `router.use(protect, authorize('admin'))` at the top of the admin router so no endpoint can be added unprotected.

## Phase 5: Membership Management (Code complete; DB tests PASS 2026-12-10)
- [x] `utils/membershipDates.js` — UTC calendar-month arithmetic with month-end clamping (`addCalendarMonths`, `computeMembershipStart`, `computeMembershipWindow`, `remainingDays`, `isExpired`). **16/16 tests pass** (`tests/membershipDates.test.js`), including Jan 31 → Feb 28 and Jan 31 → Feb 29 (leap).
- [x] `controllers/planController.js` + `routes/planRoutes.js` — `GET /api/plans` (active only, sorted by duration) and `GET /api/plans/:id` (400 malformed, 404 unknown **or inactive**). Mounted at `server.js:37`.
- [x] `controllers/membershipController.js` + `routes/membershipRoutes.js` — `POST /purchase`, `GET /my-membership`, `GET /history`; `router.use(protect)` guards all three. Mounted at `server.js:38`.
- [x] Purchase stores **only** `userId`, `planId`, `status: 'Pending'`, and null dates. Price and duration are re-read from MongoDB; client-supplied `price`, `status` and `startDate` are ignored (verified).
- [x] `membershipController.js` maps MongoDB duplicate-key `11000` to **HTTP 409**.
- [x] `models/Membership.js` — partial unique index `one_pending_per_user` on `{ userId }` filtered to `status: 'Pending'`, so a user cannot hold two unpaid purchases; paid queued renewals are unaffected.
- [x] `models/Plan.js` gained `isRecommended` (default `false`); `utils/seedPlans.js` marks **only Yearly** recommended and back-fills rows created before the field existed, without touching price, duration or benefits.
- [x] **Controller behaviour verified directly, 24/24 assertions** (stubbed models, no DB): plans serialization, malformed-id 400, inactive 404, tampered price/status/date rejected, Pending-only persistence, 11000 → 409, my-membership preferring Active over Pending, `remainingDays`.
- [x] Frontend: `services/planService.js`, `services/membershipService.js`, `MembershipPlansPage` (live fetch, skeleton, error + retry, empty state, login gate, pending banner), `pages/DashboardPage.jsx` membership summary, `/dashboard` route rewired. `npm run build` **passes** (133 modules, 297.92 kB).
- [x] **`tests/plans.test.js` and `tests/memberships.test.js` now run against the test database and pass.** Full backend suite: **47/47 pass, 0 fail** (`npm test`, stable across three consecutive runs). Purchase, duplicate-409, tampered-price rejection and cross-user isolation are proven against a real MongoDB.
  - Root cause of the earlier 401s: `register()` in `memberships.test.js` re-used one email across tests, so later calls got `409 Email is already registered` and the test then sent `Bearer undefined` (`Not authorized, token failed`). Middleware and secrets were correct and were not changed.
  - Each test now registers its own user; the register helper asserts its status instead of discarding it. The 409 test creates its own first Pending row (the guard is per-user, `membershipController.js:42`).
  - `npm test` runs test files in parallel processes and `auth.test.js` calls `cleanupUsers()`, which deletes every `test.*` user mid-run. `memberships.test.js` therefore re-creates its user and re-mints the token at request time; the token only carries the user id, so this does not exercise auth logic.
  - Test-data isolation: this file's after-hook cleans only its own users and plans, and no longer calls the suite-wide `cleanupUsers()`; its before-hook clears leftover `Membership` rows.
- [ ] `utils/seedPlans.js` has **not** been re-run against `rk_fitness`, so the live `Yearly` row may still lack `isRecommended`.
- [ ] Membership activation is deliberately absent: `membershipController.js` exports a Phase 6 stub `buildVerifiedWindow` that throws. Nothing in Phase 5 sets `startDate`/`endDate` or `Active`.

## Phase 6: Razorpay Payment Integration (Decisions approved 2026-12-11)
Approved product decisions: **D1 Option 2** (early renewals allowed; a paid membership starts after the Active membership's `endDate`, reusing `computeMembershipWindow` unchanged), **D2 Option 1** (both `POST /api/payments/verify` and webhooks, through one shared idempotent activation function), **D3 Option 1** (separate webhook audit collection with event-id dedupe, minimal payload, retention policy).

### Stage 1 — Foundation (complete)
- [x] `utils/verifySignature.js` — the two signature seams, deliberately separate: `verifyCheckoutSignature` = HMAC-SHA256(`${order_id}|${payment_id}`, `RAZORPAY_KEY_SECRET`); `verifyWebhookSignature` = HMAC-SHA256(raw body, `RAZORPAY_WEBHOOK_SECRET`) vs `X-Razorpay-Signature`. Both use `crypto.timingSafeEqual`; a missing secret throws instead of verifying against `undefined`. Also exports `signCheckoutMessage`/`signWebhookBody` for building test fixtures.
- [x] `config/razorpay.js` — env reads only: `getKeyId`, `toMinorUnits` (major → paise, rejects negative/non-numeric), `isTestMode` (true only for `rzp_test_` key ids), INR default.
- [x] `tests/verifySignature.test.js` — **15/15 pass**, no database and no network. Covers valid signature, tampered payment id, cross-secret rejection in both directions, missing/empty fields, wrong-length signature, the raw-body re-serialization trap, env fallback, missing-secret throw, paise conversion and test-mode detection.
- [x] Dependency check: **no new packages.** Node's built-in `crypto` covers HMAC; the `razorpay` SDK is not needed for signing/verification and was not installed. `config/razorpay.js` performs env reads only, so it is unit-testable without credentials.

### Stage 2 — Backend order creation (complete)
Approved: official `razorpay` SDK, a new `POST /api/payments/create-order` endpoint, and no change to Phase 5's `POST /api/memberships/purchase`.
- [x] `razorpay` npm package installed (**2.9.8**). `config/razorpay.js` gained a lazy `getClient()` (built only when an order is requested, so importing a controller needs no credentials) and `setClient()` so tests inject a stub instead of mocking SDK internals. `getKeyId` is exported; the Key Secret is never returned to the client.
- [x] `controllers/paymentController.js` + `routes/paymentRoutes.js` — `POST /api/payments/create-order`, mounted at `server.js:40` behind `router.use(protect)`.
- [x] Order flow: validate `planId` (400) → active plan from MongoDB (404) → existing Pending membership (409) → price → paise via `toMinorUnits` (400 if invalid or zero) → **refuse when the key is not `rzp_test_` (503, before any network call)** → create Pending Membership → create Razorpay order → create `Payment` row. If the gateway call fails the Pending row is **rolled back** (502) so the user can retry; a duplicate `razorpayOrderId` maps to 409.
- [x] Never trusts the client: a request body containing `amount`, `price` and `currency` is ignored; assertions confirm Razorpay receives the DB price (`999` → `99900` paise) and `INR`.
- [x] D1 early renewal preserved: an existing **Active** membership does not block a purchase (only a Pending one does), and the new row stays Pending with null dates so activation can chain onto the Active `endDate` in Stage 4. `computeMembershipWindow` was not modified.
- [x] `tests/payments.test.js` — **10/10 pass**, Razorpay stubbed, no real gateway request. Covers 401, malformed plan 400, inactive/unknown 404, successful creation with correct paise + Payment/Membership persistence, client-supplied price ignored, duplicate 409 (no second gateway call), simultaneous requests → exactly one order, gateway failure 502 with rollback and successful retry, non-test key 503 with no gateway call, early renewal with an Active plan, and a zero-price plan rejected.
- [x] Phase 5 regression check: `tests/memberships.test.js` + `tests/verifySignature.test.js` → **24/24 pass**.
- Bug found and fixed by these tests: `getKeyId` was missing from `config/razorpay.js` exports, which made the success path answer 500.
- Not done in this stage (as instructed): frontend Checkout, payment verification, webhooks, audit collection.

### Stage 3 — Frontend Checkout (complete)
- [x] `client/src/utils/razorpayCheckout.js` — injects `https://checkout.razorpay.com/v1/checkout.js` on demand (not in `index.html`, so pages that never pay load no third-party script), resolves the already-loaded `window.Razorpay` without re-injecting, and clears its cache after a failed load so a retry works. `openCheckout` resolves **once** with `submitted` / `failed` / `dismissed`; first outcome wins, so a late `handler` cannot flip a failure into a success.
- [x] `client/src/services/paymentService.js` — `createOrder(planId)` posts **only** the plan id to `/payments/create-order` over the existing axios instance (bearer token attached by its interceptor). Exercised through Vite's SSR loader against a stubbed axios adapter: **12/12 pass** — posts to the right path with POST, body keys are exactly `["planId"]` with no amount/price/currency, returns the order, and surfaces the server message for 409/503/502/401 plus the network fallback.
- [x] `MembershipPlansPage.jsx` — `handleSelect` now requests an order and opens Checkout instead of calling the Phase 5 purchase endpoint. Disabled/loading states: the in-flight card reads "Opening payment..." and every card is disabled while a submission is in flight; a re-entrant click is ignored.
- [x] **Honest payment state (Stage 4 not built):** the Checkout callback is never treated as proof. On `submitted` the page says the payment is submitted and activates only after **server** verification, "which is not enabled yet"; nothing is marked Active and no success/activation claim is shown. On `failed` it shows Razorpay's reason with "No membership was activated". On dismissal it says the purchase is still pending.
- [x] The `submitted` result keeps `razorpay_order_id`, `razorpay_payment_id` and `razorpay_signature` in `result.payment` for Stage 4 to verify.
- [x] Behaviour check: `node checkout-check.mjs` in the scratch folder exercises the module with a fake DOM and fake `window.Razorpay` — **22/22 pass** (one, two, three... "injects a single script", load error rejects, a failed load does not stick, reuse of an already-loaded script, order id/amount/key/currency/plan/prefill/brand colour passed to Checkout, handler → `submitted` and not `verified`, payload and signature preserved, dismissal → `dismissed` + `onDismiss`, `payment.failed` → `failed` with reason, first outcome wins, browser-only guard). Not a committed test file: the client has no test runner.
- [x] `npm run build` passes (135 modules, 299.74 kB).
- [x] No backend file changed; `POST /api/memberships/purchase` and all order-creation logic untouched.
- Known limits: **no committed frontend test suite** (no runner in `client/package.json`), so the above check lives outside the repo and will not run in CI. Responsive layout was preserved (unchanged Tailwind classes) but **not visually verified** — no browser run was performed.

### Stage 4 — Backend verification & activation (complete)
- [x] `utils/paymentConfirmation.js` — `confirmPayment()`, the **single** activation pathway. POST /api/payments/verify calls it now; Stage 5's webhook must call the same function. `ConfirmationError` carries the HTTP status.
- [x] `POST /api/payments/verify` (protected, `routes/paymentRoutes.js`) — body `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }`; returns `200 { success, activated, payment, membership }` or 400/404/409/502. Missing fields 400; bad signature 400 (before any gateway call); unknown or **another user's** order both 404 (existence is not revealed); amount/currency/order mismatch 409; **`authorized` (uncaptured) payments are 409 and never activate**; gateway failure 502 with no internal detail leaked.
- [x] Capture is judged from Razorpay's own record: `getClient().payments.fetch(payment_id)` must return `status: 'captured'`. Only `captured` is accepted — the checkout signature proves the pair was issued for our order, not that money was taken.
- [x] Idempotency/concurrency: the Payment is claimed with one conditional `findOneAndUpdate` (`status: { $in: ['Created','Pending'] }` + payment-id guard), so only one caller can move it to `Captured`; the membership flip is a second conditional update on `status: 'Pending'`. Replays return `200 { activated: false }` and write nothing; a different payment id for the same order is 409. Verified with 4 simultaneous requests → exactly one `activated: true` and one Pending row flipped.
- [x] Rollback: if activation fails after the claim, the Payment is returned to `Pending` with the payment id unset, so a retry can succeed instead of leaving a Captured payment with nothing granted.
- [x] Renewal stacking preserved: `activateMembership` calls the unchanged `computeMembershipWindow` with the latest Active row's `endDate` (or `null` when none), so a renewal starts exactly at the Active term's end and the existing row is never written. `buildVerifiedWindow` no longer throws — it now delegates to `computeMembershipWindow` and is explicitly not a second pathway.
- [x] `tests/paymentVerify.test.js` — **20/20 pass**, gateway stubbed. The 19 required cases (401, missing fields, invalid signature with no gateway call, happy path, other user's payment, wrong order id, missing membership, amount mismatch, currency mismatch, uncaptured, correct-row activation, no double activation, dates not extended, conflicting payment id, renewal start date, existing Active unchanged, concurrent requests, gateway failure, database failure with rollback and successful retry), plus a direct 20th test of the shared `confirmPayment`/`ConfirmationError` contract that Stage 5 will call.
- [x] Regression: `payments.test.js` + `memberships.test.js` + `verifySignature.test.js` + `models.test.js` → **41/41 pass**.
- [x] MongoDB transactions are supported on this cluster (probed read-only), but the implementation uses conditional atomic updates instead: a transaction would still serialise on the same documents and adds a session failure mode for no extra guarantee.
- Pending for later stages: webhook handling + audit collection (Stage 5), failure/refund reconciliation (Stage 6). The frontend now calls `/verify` (Stage 4.1 below).

- [x] Self-healing replay (Stage 4 review fix): a replay of an already-`Captured` payment re-checks captured status and consistency against the gateway, then re-runs `activateMembership`. The membership flip is still a conditional update on `status: 'Pending'`, so a recovered membership activates exactly once and never gets new dates. A crash between the claim and activation therefore completes on the next valid verification instead of returning `activated: false` forever. No transactions.
- [x] `tests/paymentVerify.test.js` — **25/25 pass**. Tests 21-25 cover the crash window, recovery on replay, replays not moving dates, four concurrent recoveries yielding one activation, and invalid/conflicting/uncaptured/foreign/underpaid details never triggering recovery.

### Stage 5 — webhook receiver (complete)
- [x] `POST /api/payments/webhook` — public route (`routes/webhookRoutes.js`, rate-limited), mounted on `/api/payments` **before** the JWT-protected router in `server/server.js`, so it is never auth-gated. Signature checked against `RAZORPAY_WEBHOOK_SECRET` over the exact raw bytes.
- [x] Raw body: no separate `express.raw` mount — `server.js` uses `express.json({ verify })` and keeps `req.rawBody`, so the rest of the API parses JSON normally. An unset secret is `500` (not configured); a bad signature is `400`; neither touches the database.
- [x] `models/WebhookEvent.js` — audit collection (D3 Option 1): unique **partial** index on `eventId` (dedupe), `eventType`, `status` (Processing/Processed/Ignored/Failed), order/payment ids, `paymentStatus`, `activated`, `error`, `receivedAt`, `startedAt`, `retryable`, `completedAt`. Retention is automatic: a **TTL index** on `receivedAt` (`expireAfterSeconds` = 180 days, index `retention_180_days`) runs alongside the unique event-id index. `receivedAt` is required with a default, so every row carries it. TTL deletion is asynchronous (Mongo's monitor runs about once a minute): a row can outlive 180 days by up to that interval and is never deleted early. `RETENTION_DAYS`/`deleteStale()` remain for one-off manual cleanup only — no scheduler is needed or used.
- [x] The gateway body is **never** trusted for state or amount. `payment.captured` always re-fetches via `payments.fetch` and only then calls `confirmPayment({ expectedUserId, provenance: 'webhook' })` — the same Stage 4 pathway, so activation rules, renewal stacking and idempotency are identical.
- [x] `payment.failed` only moves a `Created`/`Pending` payment to `Failed` (guarded: a `Captured` payment is never overwritten). `refund.processed` and unknown events are recorded as audit-only (`Ignored`) — **no membership revocation**, which remains an open business question (see below).
- [x] Retry state machine: one atomic `findOneAndUpdate` claims work only from `{Failed, retryable}`, `{Processing, startedAt: null}` or a stale `Processing` row (2-minute window). `Processed`, `Ignored` and final `Failed` rows are acknowledged with `200` and never reworked. A `ConfirmationError` (409) is a final refusal -> `Failed`, `retryable: false`; any other error -> `500`, `retryable: true`, `startedAt: null` so the redelivery can reclaim. A live `Processing` claim or a lost race -> `500 "Retry"`.
- [x] Amount contract: Razorpay's fetch-payment API returns `amount` as an **integer in currency subunits** (paise for INR) — official docs and the installed SDK 2.9.8 typings (`dist/types/payments.d.ts`). `sameMinorAmount` compares gateway paise to stored paise exactly: a one-paise difference, a non-integer, a string, a missing/null/zero/negative value and the rupee reading all fail. A currency mismatch fails too.
- [x] Concurrency contract: `claimAuditRow` is the only gate before the gateway, so one claim == one `payments.fetch`. Of two simultaneous retries of a retryable failure, exactly one fetches and processes; the loser gets `500 "Retry"` without fetching. One audit row, one Captured payment, one Active membership.
- [x] `tests/paymentWebhook.test.js` — **26/26 pass**, gateway stubbed (invalid/missing signature, duplicate delivery, captured activates once, failed/replay, refund audit-only, unknown event, temporary failure then immediate reclaim, final refusal not re-processed, concurrent retries with a snapshot counter, exact-paise amount table of 10 cases, currency mismatch, TTL index inspection, aged-row cleanup).
- [x] Regression: `paymentVerify` 25/25, `payments` 10/10, `memberships` 9/9, `verifySignature` 15/15, `models` 7/7, `membershipDates` 16/16 -> **82/82 pass**.
- **Manual setup, not done in code:** the endpoint must be registered in the Razorpay Dashboard (test mode) pointing at `https://<host>/api/payments/webhook` with `payment.captured`, `payment.failed` and `refund.processed`, and configured with the same secret as `RAZORPAY_WEBHOOK_SECRET`. **No real Razorpay delivery was ever verified**; every test uses a stubbed gateway. Retention needs no scheduler: the TTL index is created by Mongoose auto-index on connect.
- Open business question (documented, nothing acts on it): whether `refund.processed` should revoke an Active membership.

### Stage 4.1 — frontend verification
- [x] `verifyPayment()` in `client/src/services/paymentService.js` sends only the three ids; the authenticated `api` client adds the bearer token. No amount, price, currency, user id or status is sent.
- [x] `MembershipPlansPage` calls it on `submitted`, shows activation only when the server answers `membership.status === 'Active'`, and otherwise says confirmation is pending or needs support — never a false activation.
- [x] A failed confirmation keeps the payment details and offers **Retry confirmation**, which reuses the same ids and never opens a second Checkout. A `verifyingRef` guard blocks repeated requests. Dismissal and failure behaviour is unchanged.
- [x] `client/src/pages/MembershipPlansPage.test.jsx` — **9/9 pass** (`npm test` in `client`, vitest + jsdom + Testing Library).

### Known issue — intermittent full-suite instability (documented, not root-caused)
Observed in this project across repeated `npm test` runs: sometimes all files pass, sometimes a test file fails wholesale (8 then 13 tests), and one run hung past 550s. The user separately reports six consecutive 51/51 runs, which this has not reproduced or contradicted with evidence. Identified and fixed along the way: a 409 test that counted `Pending` rows globally instead of per user, racing other files. Ruled out: cross-process connection teardown (each file runs in its own process). Not ruled out: shared test database with `cleanupUsers()` deleting `test.*` users mid-run. **Update 2026-12-11 (Stage 2): a likely cause of the hangs was found.** Killed/timed-out test runs leave orphaned `node.exe` processes alive; 13 had accumulated, each holding an Atlas connection and an HTTP listener. A suite run that hung past 300s completed in 13s immediately after killing them. Before investigating a hang, check for and clear stale `node.exe` processes. Treat suite-wide green counts as provisional until this is investigated; do not chase it with repeated full-suite runs.

## Phase 9: Testing, Security Audit & Bug Fixing (2026-12-15)
- [x] 9.1 Read-only test infrastructure inventory
- [x] 9.2 Test infrastructure stabilization: per-suite test database isolation, safer server teardown, test lifecycle corrections
- [x] 9.3 API error handling: malformed JSON, oversized requests, correct HTTP error mapping (`tests/errorHandling.test.js`)
- [x] 9.4 Pending checkout and purchase lifecycle corrections (`utils/pendingPurchase.js`, `utils/startCheckout.js`)
- [x] 9.5 Membership state correctness and purchase-time `planSnapshot` duration
- [x] 9.6 PRD coverage, E2E and responsive testing work (`tests/prdScenarios.test.js`)
- [x] 9.7 Security and dependency remediation: Mongoose upgraded to 9.13.4, MongoDB driver 7.9.1, `npm audit --omit=dev` 0 vulnerabilities in both packages (commit `1159984`)
- [x] Transaction reliability: `confirmPayment` now returns the committed transaction result instead of throwing a stray 409 after commit (`utils/paymentConfirmation.js`); `success` path verified by `paymentVerify` 31/31
- [x] Distinct-purchase concurrency proof: `tests/paymentConcurrency.test.js` (1/1) — two different purchases for the same user confirmed concurrently land sequentially via the `membershipActivationVersion` write-conflict retry; fixture corrected in 9.8 to respect the `one_pending_per_user` index (one open checkout, one closed `Expired` row)
- [x] Final regression (2026-12-15): backend 273/273 across 15 files; frontend 67/67 (vitest); production build exit 0
- [x] Follow-up audit (2026-12-15): render the admin-access redirect notice on the member dashboard, invalidate stale in-flight payments requests when a date range becomes invalid, correct README/`.env.example` for explicit admin provisioning (`npm run seed:admin` plus optional startup seed), Render/Vercel environment split and architecture, health endpoint, and Razorpay Test Mode/webhook setup. Final regression after changes: backend 293/293 (20 files), frontend 75/75 (6 files), production build exit 0, `npm audit --omit=dev` 0 vulnerabilities.
- [x] Simulation-first Demo Mode + provider isolation (2026-12-15): server-only `PAYMENT_PROVIDER` selection (`DEMO` default, fail-closed unless `DEMO_PAYMENTS_ENABLED=true`, refused in `NODE_ENV=production`); optional isolated Razorpay Test Mode; `POST /api/payments/demo/confirm` and `/demo/fail` use shared transaction/idempotent activation and synthetic `demo_order_`/`demo_pay_` ids; provider-aware Payment schema with partial unique indexes (`config/paymentIndexes.js`); Razorpay `/verify` and webhook refuse/ignore Demo records; member/admin UI labels simulated vs Razorpay and admin overview reports the simulated subset separately; `/api/health` reports safe provider state; synthetic fixtures in `server/fixtures/synthetic.js` with reserved `example.test` data and scoped cleanup. Regression: backend 321/321 (24 files, controlled concurrency 4), frontend 88/88 (7 files), production build exit 0, `npm audit --omit=dev` 0 vulnerabilities both packages, bundle secret scan clean.
- [ ] Hosted Demo Mode on Preview: current Render backend runs `NODE_ENV=production`, where Demo Mode intentionally fails closed; enabling a hosted demo needs owner approval for a separate non-production service/environment (`NODE_ENV` non-production, `PAYMENT_PROVIDER=DEMO`, `DEMO_PAYMENTS_ENABLED=true`, matching `CLIENT_URL`). No Render/Vercel settings or deployments were changed.
- [ ] Real Razorpay Test Mode checkout/payment/webhook end-to-end: blocked externally because Razorpay returns `400 BAD_REQUEST_ERROR` (`Access Denied`) for the configured Test Mode keys (both Render and local direct API); do not bypass. Webhook registration with matching secret remains an owner dashboard step.
- [ ] Real Razorpay webhook delivery not verified (tests stub the gateway)
- [x] Browser E2E suite added (`client/e2e/`, `client/playwright.config.js`): Playwright 1.66.0, `npm run test:e2e`; 15 tests x 2 projects (Desktop Chrome + Pixel 7) = 29 passed, 1 skipped (mobile-only test not applicable on desktop), 2026-12-15. Covers public pages, route guards, member/admin dashboards with stubbed `/api/auth/me` + dashboard endpoints, and live `/api/plans` fetch. No real payment/checkout run.
- [x] Release blocker resolution (2026-12-15): `client/src/pages/MembershipPlansPage.test.jsx` syntax errors (missing `(` on two regex matchers) repaired — file now collects and passes **21/21**; `server/tests/paymentIndexes.test.js` fixture made deterministic (test 2 clears rows created by test 1 before building the legacy unique index, which treated missing `razorpayOrderId` as duplicate null). Verified: backend **325/325** (24 files, `node --test --test-concurrency=1 tests/*.test.js`, 0 skipped), frontend **90/90** (7 files), production build exit 0 (378.60 kB js / 112.16 kB gzip), `npm audit --omit=dev` 0 vulnerabilities both packages, `git diff --check` clean.
- [ ] `refund.processed` does not revoke an Active membership (open business question)
- [ ] Deployment work (HTTPS, hosted env, production webhook registration) — Phase 10

## Upcoming Phases
- [ ] Phase 2: Frontend Development (Reusable Components & Public Pages)
- [x] Phase 4: User Authentication & Authorization (verified except browser testing; admin seeded, RBAC audited)
- [x] Phase 5: Membership Plan Management & Core Membership APIs
- [x] Phase 6: Razorpay Payment Integration (Stages 1-5 complete; real webhook delivery unverified)
- [x] Phase 7: User Dashboard
- [x] Phase 8: Admin Dashboard
- [~] Phase 9: Testing, Security Audit & Bug Fixing (9.8 final regression green; browser E2E suite added 2026-12-15; real webhook delivery remains unverified)
- [ ] Phase 10: Production Deployment
