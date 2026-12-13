# RK FITNESS

Full-stack Gym Membership Management Website built with React.js (Vite + Tailwind CSS v3), Node.js, Express.js, MongoDB Atlas (Mongoose), and Razorpay.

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
- Razorpay account & test keys (required starting Phase 6)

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

The health response includes the live database state, e.g. `{"success":true,"status":"ok","database":"connected"}`. If `MONGO_URI` is missing or Atlas is unreachable, the server still starts but reports `"database":"disconnected"`.

**MongoDB Atlas (Phase 3, verified):**
- Set `MONGO_URI` in `rk-fitness/server/.env` — the key is `MONGO_URI` (not `MONGODB_URI`), database name `rk_fitness`.
- The connecting machine's public IP must be in Atlas → **Network Access**. A missing entry fails with a TLS alert (`tlsv1 alert internal error`), not a timeout; a wrong password fails with `bad auth : authentication failed`.
- Seed the default plans (idempotent, safe to re-run):

```powershell
cd "rk-fitness/server"
node utils/seedPlans.js
```

- `utils/seedAdmin.js` (Phase 4) creates the admin account from `ADMIN_EMAIL`/`ADMIN_PASSWORD` at startup, idempotently. It is not run as a standalone script.
- `utils/verifySignature.js` and `config/razorpay.js` (Phase 6, Stage 1) hold the Razorpay signature verification and client config. They are signature libraries; the webhook route (Stage 5) is what calls them. Tests: `npm exec -- node --test tests/verifySignature.test.js` (15 tests, no database or network).
- `utils/paymentConfirmation.js` (Phase 6, Stage 4) — `confirmPayment()` is the **only** function allowed to turn a verified payment into an Active membership, and it enforces capture state, ownership, amount/currency and idempotency. `POST /api/payments/verify` calls it, and the Stage 5 webhook calls the same function with `expectedUserId` and `provenance: 'webhook'`. It is not called from anywhere else in the codebase. Covered directly by `tests/paymentVerify.test.js`.
- `POST /api/payments/create-order` (Phase 6, Stage 2, requires auth) creates a Razorpay order for a plan at the **database** price, records a `Pending` membership and a `Created` payment, and returns `{ order: { id, amount, currency, keyId, planName, membershipId } }`. It refuses with `503` unless the configured key is a `rzp_test_` key, so it cannot take a live payment. The Key Secret is never returned. It does **not** create the Phase 5 purchase — `POST /api/memberships/purchase` is unchanged. Tests: `npm exec -- node --test tests/payments.test.js` (10 tests, gateway stubbed).
- `POST /api/payments/webhook` (Phase 6, Stage 5, **public**, rate-limited) is Razorpay's server-to-server notification. There is no JWT: the request is authenticated by `X-Razorpay-Signature`, an HMAC over the exact raw bytes checked against `RAZORPAY_WEBHOOK_SECRET`. `server.js` keeps the raw body (`express.json({ verify })`), so the rest of the API still parses JSON normally. The webhook router is mounted on `/api/payments` **before** the JWT-protected router, so it is never auth-gated. Unset secret `500`; bad signature `400`; neither touches the database.
  - The payload is **never** trusted for state or amount. `payment.captured` re-fetches the payment from Razorpay and only activates if it really is captured, through the same `confirmPayment` as `/verify`. `amount` is compared in exact integer paise (Razorpay's contract: an integer in currency subunits, e.g. ₹1 = 100); a one-paise difference, a missing/non-integer/zero/negative amount, a rupee reading or a different currency all refuse the payment.
  - `payment.failed` moves a `Created`/`Pending` payment to `Failed` and never overwrites a captured one. `refund.processed` (and any `refund.*` event, which reads its amount from `payload.refund.entity`) and unknown events are recorded as audit-only and change nothing — refunding does **not** revoke an Active membership (open business question).
  - Every delivery is recorded in the `WebhookEvent` audit collection with a unique `eventId` index, so a duplicate delivery is acknowledged and not reworked. A temporary failure (gateway down, 5xx) is stored as `Failed` + `retryable` and the next delivery reclaims it; a definitive refusal (wrong amount/currency, `409`) is final, stored non-retryable, and is acknowledged without rework. `claimAuditRow` is the only gate before the gateway, so of two simultaneous retries exactly one calls `payments.fetch` and processes; the other answers `500 "Retry"`.
  - Retention is automatic: a **TTL index** on `receivedAt` expires rows after 180 days (`RETENTION_DAYS`). MongoDB's TTL monitor runs about once a minute, so deletion is asynchronous — a row can outlive the window by up to that interval and is never deleted early. `deleteStale()` exists for one-off manual cleanup; nothing schedules it.
  - Two different secrets, both server-only and never sent to the client: `RAZORPAY_KEY_SECRET` signs checkout verification (`razorpay_order_id|razorpay_payment_id`), while `RAZORPAY_WEBHOOK_SECRET` verifies the webhook's raw body.
  - **Manual setup, not done in code:** in the Razorpay Dashboard (test mode) register `https://<your-host>/api/payments/webhook` and subscribe to `payment.captured`, `payment.failed` and `refund.processed`, configured with the same secret as `RAZORPAY_WEBHOOK_SECRET`. No real Razorpay delivery has been verified yet; the tests stub the gateway. Tests: `npm exec -- node --test --test-force-exit tests/paymentWebhook.test.js` (27 tests).
- `POST /api/payments/verify` (Phase 6, Stage 4, requires auth) — body `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }`. Verifies the checkout HMAC with the server-only key secret, then asks Razorpay for the payment and requires it to be **captured** before activating the Pending membership. Idempotent: a repeat of an Active membership returns `200` with `activated: false` and changes no dates; an uncaptured payment returns `409` and activates nothing. A renewal starts at the current Active membership's `endDate` (early renewals are allowed). A replay of a captured payment whose membership is still `Pending` (the process died mid-confirmation) completes the activation instead of reporting nothing. Tests: `npm exec -- node --test tests/paymentVerify.test.js` (25 tests, gateway stubbed).
- Plans page (Phase 6, Stages 3-4.1): "Choose Plan" requests an order and opens Razorpay Checkout (`client/src/utils/razorpayCheckout.js` loads the script on demand). After Checkout the page sends the three ids to `POST /api/payments/verify` and claims activation **only** when the server answers with an Active membership. A failed confirmation keeps the details on the page and offers "Retry confirmation" — it never starts a second payment. Tests: `npm test` in `client/` (9 tests, vitest + jsdom, network mocked; config in `client/vitest.config.js`).

---

## Membership API (Phase 5, code complete — DB tests pass)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/api/plans` | public | Active plans only, sorted by duration |
| GET | `/api/plans/:id` | public | Single active plan (400 bad id, 404 unknown/inactive) |
| POST | `/api/memberships/purchase` | Bearer JWT | Records a **Pending** purchase; body is `{ planId }` only |
| GET | `/api/memberships/my-membership` | Bearer JWT | Current Active membership, else the Pending one |
| GET | `/api/memberships/history` | Bearer JWT | Caller's own memberships |

Prices and durations are always read from MongoDB; any `price`, `status` or `startDate` in the request body is ignored. A purchase stays `Pending` with null dates until a verified payment (Phase 6) activates it. Each user may hold only one Pending purchase — enforced by the `one_pending_per_user` partial unique index and surfaced as `409`.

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

Uses Node's built-in test runner against an isolated `rk_fitness_test` database derived from `MONGO_URI`, and deletes the `test.*@example.test` users it creates. It never writes to the application database.

Latest Phase 6 automated audit (2026-12-11): **128 backend tests across 10 test files** (`auth`, `membershipDates`, `memberships`, `models`, `paymentVerify`, `paymentWebhook`, `payments`, `plans`, `seedPlans`, `verifySignature`) and **9 frontend tests** (`npm test` in `client/`) — **137 automated checks**, all passing, plus a successful production build (`npm run build` in `client/`). Phase 6 remains open: real duplicate webhook delivery is not yet verified.

`JWT_SECRET` must be set in `server/.env` for the running app; without it token generation throws rather than falling back to a default.

**Admin account:** created automatically at startup from `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `server/.env` if it does not already exist, and skipped on later startups. It is never created from hardcoded credentials.

---

## Environment Variables

- **Client (`rk-fitness/client/.env.example`):**
  - `VITE_API_URL` — Backend API base URL (e.g. `http://localhost:5000/api`)
  - `VITE_RAZORPAY_KEY_ID` — Public Razorpay Key ID (never store secret keys in frontend)
- **Server (`rk-fitness/server/.env.example`):**
  - `PORT`, `NODE_ENV`, `CLIENT_URL`
  - `MONGO_URI`
  - `JWT_SECRET` (required — token generation throws if it is missing, with no fallback), `JWT_EXPIRES_IN`
  - `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PHONE`, `ADMIN_PASSWORD` (admin bootstrap at startup)
  - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
