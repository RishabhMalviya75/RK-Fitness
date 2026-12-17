# Security and Verification in RK Fitness

This document lists the security checks and verification that exist in this project.
It corrects the idea that the project has no security or verification.
The project is not fully hardened, but it is not unprotected either.

## What the project checks

### Accounts and login

- Passwords are hashed with `bcrypt` (cost 12) before they are stored. Plain passwords are never saved.
- Login returns a signed JWT. The server refuses to create a token if `JWT_SECRET` is missing.
- Every protected route checks the token in `server/middleware/authMiddleware.js`.
  A missing, bad or expired token gets `401`.
- The user record is reloaded from the database on each request.
  The role is read from the database, not from the token.
- Admin routes require role `admin` (`server/routes/adminRoutes.js`).
  A member token gets `403`.
- Register never accepts `role` from the request body. New accounts are always `user`.
- Register and login have input checks and a rate limit of 20 tries per 15 minutes (`server/middleware/rateLimiter.js`).

### Payments

- The payment provider is selected on the server only (`server/config/payments.js`).
  The client cannot switch providers.
- Demo Mode needs `DEMO_PAYMENTS_ENABLED=true` and is always refused when `NODE_ENV=production`.
- Razorpay mode accepts Test Mode keys only (`rzp_test_...`). Live keys are refused before any gateway call.
- Checkout and webhook signatures use HMAC-SHA256 with constant-time compare (`server/utils/verifySignature.js`).
  Checkout and webhook use two different secrets.
- The webhook route is public, so it is checked by its signature over the raw body.
  It has its own rate limit (300 requests per minute).
  Bad signature gets `400`. A missing webhook secret gets `500`.
- Payment activation (`server/utils/paymentConfirmation.js`) checks:
  - the payment belongs to the user and the order,
  - the amount in paise is exactly equal,
  - the currency is equal,
  - the payment status is `captured`,
  - activation happens at most once, inside a database transaction.
- A payment in Demo Mode can never be confirmed through the Razorpay path, and the opposite is also true.
- The server never trusts client flags such as `success`, `amount` or `status`.

### API and data exposure

- `helmet` sets common HTTP security headers.
- CORS allows only exact origins listed in `CLIENT_URL` (`server/config/cors.js`).
  Unknown origins are rejected.
- Request bodies are limited to 1 MB.
- Error responses use fixed, safe messages. Internal error text and request bodies are not sent to the client.
- Secrets are read from environment variables on the server only.
  They are never returned in API responses. `/api/health` returns only a safe payment status.
- `.env` files are ignored by git. Only `.env.example` files (no real values) are tracked.

## Automated tests

The repository has backend and frontend tests that exercise the checks above:

- `rk-fitness/server/tests/` — auth, admin role checks, plans, memberships, payment verification,
  webhook signatures, Demo Mode isolation, idempotency, concurrency, error handling.
- `rk-fitness/client/src/**/*.test.*` — page and service tests with mocked network.
- `rk-fitness/client` also has Playwright browser tests (`npm run test:e2e`).

Run the backend tests from `rk-fitness/server`:

```bash
npm test
```

Run the frontend tests from `rk-fitness/client`:

```bash
npm test
```

See `rk-fitness/README.md` for the latest test counts and the full list of checks.

## Gaps and limits

These points are known and are not fixed by the checks above:

- JWTs are stored in browser storage (`localStorage` or `sessionStorage`), which JavaScript can read.
  There is no HttpOnly cookie session.
- Rate limits use in-memory storage. They reset on restart and are not shared between server instances.
- Real Razorpay Test Mode checkout and webhook delivery are not verified. Tests use stubs,
  and the configured Razorpay Test Mode keys were rejected by Razorpay (`Access Denied`).
- Demo Mode is a simulation. It charges no real money and is disabled on production.
- Refunds are recorded as audit events only. They do not revoke an active membership.
- CORS allows requests with no `Origin` header (for example curl and health probes).

## Reporting a security problem

Please do not open a public issue for a security problem.
Contact the repository owner directly.
