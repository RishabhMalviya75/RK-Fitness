# RK FITNESS — Comprehensive Implementation Plan

**Project:** RK Fitness (Full-Stack Gym Membership Management Website)  
**Primary Requirements Source:** [`prd.md`](file:///d:/RK%20fitness/prd.md) (v1.0 — complete lines 1–511 audited)  
**UI & Design Reference:** [`design-preference/`](file:///d:/RK%20fitness/design-preference) & [`design-preference.md`](file:///d:/RK%20fitness/design-preference.md) (*RK FITNESS — Athletic Noir*)  
**Tasks Checklist:** `TASKS.md` will be created in Phase 1 and updated after each phase per PRD Section 13 Rule 13.  

---

## 1. Project Architecture & Folder Structure

RK FITNESS uses a decoupled client–server REST architecture housed in `rk-fitness/` with independent `client/` (React SPA) and `server/` (Node.js/Express REST API) directories, preserving the existing root-level PRD and Stitch design artifacts.

```text
d:\RK fitness\
├── prd.md                          # Primary requirements (unmodified)
├── design-preference.md            # Consolidated design spec & screen index
├── design-preference\              # Exported Google Stitch HTML & design system (unmodified)
├── IMPLEMENTATION_PLAN.md          # This architectural & phase plan
├── TASKS.md                        # Live checklist of completed & pending requirements (Phase 1+)
├── README.md                       # Root project setup, env & run instructions
└── rk-fitness\
    ├── client\                     # React.js SPA (Vite)
    │   ├── index.html              # Vite root HTML: Google Fonts, Material Symbols, Razorpay checkout script
    │   ├── src\
    │   │   ├── assets\             # Brand assets & gym imagery
    │   │   ├── components\
    │   │   │   ├── common\         # Navbar, Footer, ProtectedRoute, AdminRoute, StatusBadge, Modal, Loader, AlertBanner, FormField
    │   │   │   ├── home\           # HeroSection, AboutSection, FacilitiesSection, TrainersSection, PricingPreviewSection, TestimonialsSection, ContactSection
    │   │   │   ├── dashboard\      # DashboardShell, MembershipStatusCard, MembershipDetailsCard, ProfileCard, PaymentHistoryTable
    │   │   │   └── admin\          # AdminKpiGrid, RevenueAnalytics, PlanDistribution, MemberManagementTable, PlanCard, PlanFormModal, PaymentsTable
    │   │   ├── context\
    │   │   │   └── AuthContext.jsx # Auth state, JWT persistence, login/register/logout, role helpers
    │   │   ├── pages\
    │   │   │   ├── HomePage.jsx
    │   │   │   ├── MembershipPlansPage.jsx
    │   │   │   ├── LoginPage.jsx
    │   │   │   ├── RegisterPage.jsx
    │   │   │   ├── UserDashboardPage.jsx
    │   │   │   ├── AdminDashboardPage.jsx
    │   │   │   └── NotFoundPage.jsx
    │   │   ├── routes\
    │   │   │   └── AppRoutes.jsx   # Public, authenticated user, and admin route guards
    │   │   ├── services\
    │   │   │   ├── api.js          # Axios instance + Authorization header & 401 interceptors
    │   │   │   ├── authService.js
    │   │   │   ├── userService.js
    │   │   │   ├── planService.js
    │   │   │   ├── membershipService.js
    │   │   │   ├── paymentService.js
    │   │   │   └── adminService.js
    │   │   ├── utils\
    │   │   │   ├── formatters.js   # INR currency (₹), date formatting, remaining days helper
    │   │   │   └── razorpayCheckout.js # Loads/invokes window.Razorpay with Key ID only
    │   │   ├── App.jsx
    │   │   ├── index.js
    │   │   └── index.css           # Tailwind directives & base Athletic Noir styles
    │   ├── vite.config.js          # Vite + @vitejs/plugin-react configuration
    │   ├── tailwind.config.js      # Exact tokens from Stitch HTML exports
    │   ├── postcss.config.js
    │   ├── .env.example
    │   └── package.json
    └── server\                     # Node.js + Express REST API
        ├── config\
        │   ├── db.js               # MongoDB Atlas connection via Mongoose
        │   ├── razorpay.js         # Razorpay SDK instance (env-driven)
        │   └── cors.js             # Strict origin allowlist configuration
        ├── controllers\
        │   ├── authController.js
        │   ├── userController.js
        │   ├── planController.js
        │   ├── membershipController.js
        │   ├── paymentController.js
        │   └── adminController.js
        ├── middleware\
        │   ├── authMiddleware.js   # protect (JWT verification) + authorize(...roles)
        │   ├── rateLimiter.js      # Rate limiting for /api/auth/*
        │   ├── validateMiddleware.js # Request payload validation & sanitization
        │   └── errorMiddleware.js  # notFound + safe errorHandler (no stack leaks in prod)
        ├── models\
        │   ├── User.js
        │   ├── Plan.js
        │   ├── Membership.js
        │   └── Payment.js
        ├── routes\
        │   ├── authRoutes.js
        │   ├── userRoutes.js
        │   ├── planRoutes.js
        │   ├── membershipRoutes.js
        │   ├── paymentRoutes.js
        │   └── adminRoutes.js
        ├── utils\
        │   ├── generateToken.js    # JWT signing helper
        │   ├── membershipDates.js  # Server-side startDate / endDate & renewal chaining
        │   ├── verifyRazorpay.js   # Payment & webhook HMAC-SHA256 verification
        │   ├── seedPlans.js        # Seeds Monthly (₹999), Half-Yearly (₹4,999), Yearly (₹8,999)
        │   └── seedAdmin.js        # Idempotent admin bootstrap from env vars (no hardcoded secrets)
        ├── tests\                  # Automated API & business-logic integration tests
        ├── server.js               # Express entry point (webhook raw body mounted before express.json)
        ├── .env.example
        └── package.json
```

---

## 2. Cross-Cutting Technical Specifications

### 2.1 Frontend Setup & Stitch Design System Fidelity
- **Tailwind CSS v3 (`tailwind.config.js`):** Mirror the exact `tailwind.config` from the Stitch exports (pinned to Tailwind v3 + PostCSS with `@tailwindcss/forms` to match the Stitch CDN plugin behavior in our Vite + `src/index.js` setup):
  - **Colors:** `primary: #FF6B00`, `primary-hover: #FF8533`, `on-primary: #080808`, `primary-container: #351000`, `on-primary-container: #FFDBCC`, `surface: #080808`, `surface-container-low: #101010`, `surface-container: #151515`, `surface-container-high: #1F1F1F`, `on-surface: #FFFFFF`, `on-surface-variant: #A0A0A0`, `outline: #2A2A2A`, `outline-variant: #3D3D3D`, `success: #22C55E`, `warning: #F59E0B`, `error: #DC2626`.
  - **Typography:** `Sofia Sans Extra Condensed` (`display`, `headline`), `Alata` (`title`, `body`, `label`), `Source Code Pro` (`mono` with `tabular-nums`), plus `Material Symbols Outlined` icons loaded in `client/index.html`.
  - **Spacing, Radii & Motion:** Exact Stitch spacing tokens (`gutter-xs` through `gutter-xl`, `section`, `page-margin`), border radii (`sm`, `DEFAULT`, `md`, `lg`, `xl`, `full`), and transition timings (`150ms` state-change, `250ms` surface-enter).
- **Stitch Image & Placeholder Alignment:**
  - Store fallback/local gym photography in `client/src/assets/` so pages do not break if external Stitch preview URLs expire.
  - Stitch UI elements outside v1.0 backend scope (e.g., Homepage "Book a Free Gym Tour" form, Login "Forgot Password?" link, Member Dashboard decorative details like Locker Number/Freeze Balance, Admin sidebar "Settings") are handled without inventing unrequested backend collections or endpoints: the tour form validates and shows inline confirmation; "Forgot Password?" notes future release per PRD 4.2; Member Dashboard details render real PRD membership/profile fields.
- **Environment Variables (`client/.env.example`):**
  - `VITE_API_URL` (backend base URL)
  - `VITE_RAZORPAY_KEY_ID` (public Razorpay Key ID only; **never** store `RAZORPAY_KEY_SECRET` in frontend).

### 2.2 MongoDB Schemas & Relationships (`server/models/`)

1. **`User` (`Users` collection)**
   - `name`: `String`, required, trimmed
   - `email`: `String`, required, lowercase, trimmed, unique index
   - `phone`: `String`, required, trimmed, validated phone format
   - `passwordHash`: `String`, required (`select: false`)
   - `role`: `String`, enum `['user', 'admin']`, default `'user'`
   - `timestamps: true` (`createdAt`, `updatedAt`)

2. **`Plan` (`Plans` collection)**
   - `name`: `String`, required, trimmed, unique
   - `durationInMonths`: `Number`, required, min `1`
   - `price`: `Number`, required, min `0` (INR)
   - `description`: `String`, required, trimmed
   - `benefits`: `[String]`, default `[]`
   - `isActive`: `Boolean`, default `true`
   - `timestamps: true`
   - Indexes: `{ isActive: 1, durationInMonths: 1 }`

3. **`Membership` (`Memberships` collection)**
   - `userId`: `ObjectId` ref `'User'`, required
   - `planId`: `ObjectId` ref `'Plan'`, required
   - `startDate`: `Date` (optional while `Pending`; required once `Active`/`Expired`)
   - `endDate`: `Date` (optional while `Pending`; required once `Active`/`Expired`, validated `endDate > startDate`)
   - `status`: `String`, enum `['Pending', 'Active', 'Expired']`, default `'Pending'`
   - `timestamps: true`
   - Indexes: `{ userId: 1, status: 1, endDate: -1 }`, `{ status: 1, endDate: 1 }`

4. **`Payment` (`Payments` collection)**
   - `userId`: `ObjectId` ref `'User'`, required
   - `membershipId`: `ObjectId` ref `'Membership'`, required
   - `planId`: `ObjectId` ref `'Plan'`, required
   - `razorpayOrderId`: `String`, required, unique index
   - `razorpayPaymentId`: `String` (omitted until captured/attempted; indexed with `unique: true` + `partialFilterExpression: { razorpayPaymentId: { $type: 'string' } }` to prevent duplicate payment processing without `null` key collisions)
   - `amount`: `Number`, required (stored in INR matching plan price; Razorpay receives `Math.round(amount * 100)` paise)
   - `currency`: `String`, default `'INR'`
   - `status`: `String`, enum `['Created', 'Pending', 'Captured', 'Failed', 'Refunded']`, default `'Created'`
   - `timestamps: true`
   - Indexes: `{ userId: 1, createdAt: -1 }`, `{ status: 1, createdAt: -1 }`
   - **Rule:** Never store card numbers, CVV, UPI PINs, or gateway secrets.

### 2.3 API Endpoints Summary (`prd.md` Section 6)

- **Auth:** `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- **User:** `GET /api/users/profile`, `PUT /api/users/profile`
- **Plans:** `GET /api/plans`, `GET /api/plans/:id`
- **Memberships:** `POST /api/memberships/purchase`, `GET /api/memberships/my-membership`, `GET /api/memberships/history` (joins associated payment metadata for user payment history display; optionally complemented by user-scoped `GET /api/payments/history` if needed without altering PRD endpoints)
- **Payments:** `POST /api/payments/create-order`, `POST /api/payments/verify`, `POST /api/payments/webhook`
- **Admin (`protect` + `authorize('admin')`):** `GET /api/admin/dashboard`, `GET /api/admin/users`, `GET /api/admin/memberships`, `GET /api/admin/payments`, `POST /api/admin/plans`, `PUT /api/admin/plans/:id`, `PATCH /api/admin/plans/:id/status`

### 2.4 Membership, Renewal & Razorpay Verification Logic

- **Price Authority & Purchase Initiation Contract:**
  - Both `POST /api/payments/create-order` and `POST /api/memberships/purchase` share one backend order-initiation helper (`initiateMembershipOrder`). It accepts `{ planId }` only, verifies `plan.isActive === true`, reads `plan.price` from MongoDB, creates **one** `Membership` (`status: 'Pending'`), **one** `Payment` (`status: 'Created'`), and **one** Razorpay order (`Math.round(plan.price * 100)` paise, `currency: 'INR'`). Any client-supplied price/amount is ignored. The frontend invokes this initiation flow once per checkout attempt to avoid orphan `Pending` records.
- **Membership Activation & Renewal Policy:**
  - Membership is **never** activated from a frontend success response without backend signature/webhook verification.
  - On `POST /api/payments/verify` or `POST /api/payments/webhook` (`payment.captured`):
    1. Verify HMAC-SHA256 signature (`razorpay_order_id + '|' + razorpay_payment_id` against `RAZORPAY_KEY_SECRET` for checkout verify; raw body against `RAZORPAY_WEBHOOK_SECRET` for webhook).
    2. Verify `Payment` record exists, `currency === 'INR'`, and Razorpay order/payment amount matches `Math.round(payment.amount * 100)`.
    3. Atomically transition `Payment` (`status: { $in: ['Created', 'Pending'] }` → `'Captured'`, setting `razorpayPaymentId`). If already `'Captured'` (e.g., webhook arrived before `/verify`, or duplicate callback/webhook), return idempotent success without creating or extending another membership.
    4. Compute membership window in `utils/membershipDates.js`:
       - Query user's `Active` memberships with `endDate > now` (sorted descending by `endDate`).
       - If an active membership exists, `startDate = latestActiveMembership.endDate` (queued renewal); otherwise `startDate = now`.
       - `endDate = addMonths(startDate, plan.durationInMonths)` (preserving calendar month boundaries cleanly).
       - Update the `Pending` membership to `status: 'Active'`, `startDate`, `endDate`.
    5. When returning `GET /api/memberships/my-membership`, return the currently active membership (`startDate <= now && endDate > now`), any upcoming queued active renewals (`startDate > now`), total remaining days across active + queued periods, or the latest `Expired` membership if none are active.
  - **Failed / Refunded Handling & Expiry Sync:**
    - On checkout dismissal/failure (`rzp.on('payment.failed')`) or webhook `payment.failed`, record `Payment.status = 'Failed'` (if not already `Captured`) and keep `Membership` non-active. On webhook `refund.processed`, mark `Payment.status = 'Refunded'` idempotently.
    - On read (`my-membership`, `history`, `admin/dashboard`, `admin/memberships`), sync any `Active` memberships whose `endDate <= now` to `Expired`, ensuring expired records never grant active-member privileges.

### 2.5 Security, Validation & Error Handling
- `helmet()` security headers, strict `cors()` origin config, `express-rate-limit` on `/api/auth/register` and `/api/auth/login`.
- `bcrypt` password hashing (cost factor `10`–`12`), JWT signed with `JWT_SECRET` and bounded expiration (`JWT_EXPIRES_IN`).
- Input validation & sanitization (reject invalid ObjectIds, negative prices/durations, mismatched `confirmPassword`, and mass-assignment of `role` on registration or profile updates).
- Centralized error handler returning clean JSON (`{ success: false, message }`) without leaking MongoDB URIs, secrets, or stack traces in production.

---

## 3. Phased Development Plan

### Phase 1: Project Setup & Stitch UI Integration
- **What needs to be implemented:**
  - Scaffold independent `rk-fitness/client` (React.js + Vite + Tailwind CSS v3) and `rk-fitness/server` (Node.js/Express skeleton) folders.
  - Configure Tailwind CSS in `client/tailwind.config.js` using exact color, typography, spacing, border-radius, and motion tokens from `design-preference/rk_fitness_design_system.md` and the Stitch HTML files.
  - Load Google Fonts (`Sofia Sans Extra Condensed`, `Alata`, `Source Code Pro`) and `Material Symbols Outlined` in `client/index.html`.
  - Create `.env.example` templates for both `client` and `server`, `.gitignore`, root `README.md`, and `TASKS.md` (tracking completed/pending requirements per PRD Section 13 Rule 13).
- **Files / Folders Created or Modified:**
  - `README.md`, `TASKS.md`
  - `rk-fitness/client/package.json`, `vite.config.js`, `tailwind.config.js`, `postcss.config.js`, `index.html`, `src/index.css`, `src/index.js`, `src/App.jsx`, `.env.example`
  - `rk-fitness/server/package.json`, `server.js`, `.env.example`
- **Dependencies on Previous Phases:** None (Initial phase; relies on `prd.md` and `design-preference/`).
- **Expected Output:** Running React dev shell styled with Athletic Noir dark background (`#080808`), orange/white accents, Stitch fonts, and clean folder scaffolding.
- **Testing Requirements:** Verify React app compiles cleanly and Tailwind custom tokens (`bg-surface`, `text-primary`, `font-headline`, `font-mono`) render as expected in browser.
- **Completion Criteria:** Folder structure matches Section 1, `.env.example` files exist with zero real secrets, and `README.md` documents initial setup.

---

### Phase 2: Frontend Development (Reusable Components & Public Pages)
- **What needs to be implemented:**
  - Build reusable UI components (`Navbar`, `Footer`, `Button`, `StatusBadge`, `PlanCard`, `Modal`, `FormInput`, `PasswordInput`, `AlertBanner`, `Loader`) matching Stitch components.
  - Implement public pages faithfully from the Stitch HTML exports:
    - `HomePage.jsx` (`rk_fitness_homepage/code.html`): Sticky Navbar, Hero (`"Train Hard. Stay Strong."`, `Join Now`, `Explore Membership`), About Us, Facilities & Equipment, Trainers, Membership Pricing Preview, Testimonials, Contact & Map section, Footer with social links.
    - `MembershipPlansPage.jsx` (`rk_fitness_membership_plans/code.html`): Page header, 3 plan cards (Monthly ₹999, Half-Yearly ₹4,999, Yearly ₹8,999 highlighted), Trust bar.
    - `LoginPage.jsx` (`rk_fitness_member_login/code.html`) and `RegisterPage.jsx` (`rk_fitness_user_registration/code.html`) with client-side validation and password visibility toggles.
  - Configure `AppRoutes.jsx` with React Router (including route placeholders for `/dashboard`, `/admin/login`, and `/admin`).
- **Files / Folders Created or Modified:**
  - `client/src/components/common/*`
  - `client/src/components/home/*`
  - `client/src/pages/HomePage.jsx`, `MembershipPlansPage.jsx`, `LoginPage.jsx`, `RegisterPage.jsx`, `NotFoundPage.jsx`
  - `client/src/routes/AppRoutes.jsx`, `client/src/utils/formatters.js`
- **Dependencies on Previous Phases:** Phase 1.
- **Expected Output:** Fully responsive (mobile, tablet, laptop, desktop) public pages and auth forms visually matching Google Stitch designs.
- **Testing Requirements:** Manual responsive checks at 375px, 768px, 1024px, and 1440px; verify mobile menu drawer, password toggle, and client-side form error states.
- **Completion Criteria:** All PRD Section 4.1 & 4.2 UI fields/sections implemented accurately with zero console errors.

---

### Phase 3: Express Backend & MongoDB Connection

> **Status: VERIFIED (2026-12-10).** Live Atlas connection to `rk_fitness` succeeded; seed run twice with no duplicates; 16/16 seed/index assertions and 23/23 model assertions passed; `/api/health` reports `database: connected`. Outstanding: `seedAdmin.js` not executed (needs `bcrypt`, Phase 4).
- **What needs to be implemented:**
  - Configure Express application in `server/server.js` with `helmet`, CORS (`config/cors.js`), request logging/JSON parsing (reserving raw body parsing for `/api/payments/webhook`), health-check endpoint (`GET /api/health`), and centralized `notFound` / `errorHandler` middleware.
  - Implement MongoDB Atlas connection (`config/db.js`).
  - Define all 4 Mongoose schemas with validation and indexes: `User.js`, `Plan.js`, `Membership.js`, `Payment.js`.
  - Create idempotent seed scripts:
    - `utils/seedPlans.js` for initial Monthly (1 mo, ₹999), Half-Yearly (6 mo, ₹4,999), and Yearly (12 mo, ₹8,999) plans.
    - `utils/seedAdmin.js` to bootstrap an initial admin account using `ADMIN_EMAIL` / `ADMIN_PASSWORD` environment variables (never hardcoded).
- **Files / Folders Created or Modified:**
  - `server/config/db.js`, `server/config/cors.js`
  - `server/models/User.js`, `Plan.js`, `Membership.js`, `Payment.js`
  - `server/middleware/errorMiddleware.js`
  - `server/utils/seedPlans.js`, `server/utils/seedAdmin.js`
  - `server/server.js`
- **Dependencies on Previous Phases:** Phase 1.
- **Expected Output:** Backend connects to MongoDB Atlas, enforces schema validation/indexes, seeds the 3 default plans, and responds on `/api/health`.
- **Testing Requirements:** Verify DB connection failure/success handling, run seed script twice to confirm idempotency, verify `/api/health` returns `200 OK` and unknown routes return standardized `404` JSON.
- **Completion Criteria:** All 4 collections, indexes, and validations verified in MongoDB Atlas without hardcoded credentials.

---

### Phase 4: User Authentication & Authorization

> **Status: VERIFIED (2026-12-10), except browser testing.** `npm test` 17/17; JWT fail-safety 9/9; live integration against the running backend 21/21 (health `connected`, CORS allow/reject, register/login/401/409, `/auth/me`, response-shape parity); frontend build exit 0 (291.45 kB); Logout control in `Navbar.jsx`. **Not tested:** real-browser journeys — no Playwright/Puppeteer installed. `userService.js` was not created; its single profile call lives in `authService.js`. No admin account exists until `ADMIN_*` is set in `server/.env`.

> **Admin & RBAC audit (2026-12-10).** Admin account **seeded in MongoDB `rk_fitness`** with `role: "admin"` (bcrypt cost 12, verifies against the configured password; seeder idempotent — second run `created: false`). **Admin login verified** (200, `user.role: "admin"`; `/auth/me` 200). **RBAC middleware verified by unit tests** (`tests/auth.test.js:127-143`: 403 member / 200 admin). **No admin API routes currently exist** — `routes/` contains only `authRoutes.js` and `userRoutes.js`, mounted at `server.js:34-35`, and `authorize` is imported only by the test file. Admin tokens reach every protected route that exists (`/auth/me` 200, `/users/profile` 200), but **normal-user 403 is verified by unit tests, not by live admin-route integration**, because there is no admin-only endpoint to call. **When admin APIs are implemented, protection is mandatory:** mount `router.use(protect, authorize('admin'))` at the top of the admin router.
- **What needs to be implemented:**
  - **Backend:**
    - `authController.js` & `authRoutes.js`: `POST /api/auth/register` (validate name, email, phone, password === confirmPassword; check duplicate email; hash with `bcrypt`; force `role: 'user'`), `POST /api/auth/login` (verify credentials; return JWT), `GET /api/auth/me`.
    - `userController.js` & `userRoutes.js`: `GET /api/users/profile`, `PUT /api/users/profile` (allow updating `name`, `phone` only).
    - `authMiddleware.js`: `protect` (verify Bearer JWT, attach `req.user`) and `authorize(...roles)` (enforce `403` for non-admin).
    - `rateLimiter.js` on `/api/auth/*` and `validateMiddleware.js` for input validation.
  - **Frontend:**
    - `services/api.js` (Axios instance with token attachment and 401 handling), `authService.js`, `userService.js`.
    - `context/AuthContext.jsx` managing user state, login, register, logout, and initial `/api/auth/me` hydration.
    - `ProtectedRoute.jsx` and `AdminRoute.jsx` route wrappers connected to `LoginPage.jsx` (`/login`), a protected admin login entry (`/admin/login` using the Stitch login UI that verifies `role === 'admin'` before entering `/admin`), and `RegisterPage.jsx` (`/register`).
    - Handle Stitch Login UI "Remember Me" (`localStorage` vs `sessionStorage`) and "Forgot Password?" (informational notice referencing future release per PRD 4.2).
- **Files / Folders Created or Modified:**
  - `server/controllers/authController.js`, `userController.js`
  - `server/routes/authRoutes.js`, `userRoutes.js`
  - `server/middleware/authMiddleware.js`, `rateLimiter.js`, `validateMiddleware.js`
  - `server/utils/generateToken.js`
  - `client/src/context/AuthContext.jsx`, `client/src/services/api.js`, `authService.js`, `userService.js`
  - `client/src/components/common/ProtectedRoute.jsx`, `AdminRoute.jsx`
  - `client/src/pages/LoginPage.jsx`, `RegisterPage.jsx`
- **Dependencies on Previous Phases:** Phases 2 & 3.
- **Expected Output:** Working registration, login, logout, profile fetch/update, JWT route protection, and strict backend RBAC.
- **Testing Requirements (PRD Section 10):**
  - Successful registration, duplicate email rejection (`409`/`400`), correct login, incorrect password rejection (`401`), unauthorized access rejection (`401`), non-admin rejected from admin routes (`403`), rate limit check.
- **Completion Criteria:** Users can register/login/logout end-to-end; plain-text passwords never stored or returned; role escalation blocked.

---

### Phase 5: Membership Plan Management & Core Membership APIs
- **Status (2026-12-10): CODE COMPLETE; database integration tests PASS (full backend suite 47/47).**
  - Implemented: `utils/membershipDates.js`, `controllers/planController.js`, `controllers/membershipController.js`, `routes/planRoutes.js`, `routes/membershipRoutes.js`, mounted at `server.js:37-38`; frontend `services/planService.js`, `services/membershipService.js`, `pages/DashboardPage.jsx`, rewired `MembershipPlansPage`.
  - Schema: `Plan.isRecommended`; `Membership` partial unique index `one_pending_per_user`.
  - Evidence: `tests/membershipDates.test.js` **16/16 pass**; direct controller assertions **24/24 pass**; `npm run build` passes (133 modules, 297.92 kB).
  - **Not verified:** `tests/plans.test.js` and `tests/memberships.test.js` fail in the `before` hook with `MongooseServerSelectionError` (Atlas IP allowlist). Purchase, 409 duplicate handling and cross-user isolation are unproven against a live database.
  - Activation remains a Phase 6 responsibility.
- **What needs to be implemented:**
  - **Backend:**
    - `planController.js` & `planRoutes.js`: `GET /api/plans` (public active plans), `GET /api/plans/:id`.
    - Admin plan endpoints in `adminController.js` & `adminRoutes.js`: `POST /api/admin/plans`, `PUT /api/admin/plans/:id`, `PATCH /api/admin/plans/:id/status` (activate/deactivate).
    - `membershipController.js` & `membershipRoutes.js`: `GET /api/memberships/my-membership` (syncs expired memberships, computes remaining days), `GET /api/memberships/history`, `POST /api/memberships/purchase` (creates `Pending` membership linked to order creation flow — never sets `Active`).
    - `utils/membershipDates.js` implementing backend expiry calculation and active-membership renewal chaining.
  - **Frontend:**
    - `planService.js` and `membershipService.js`.
    - Connect `HomePage.jsx` pricing preview and `MembershipPlansPage.jsx` to live `GET /api/plans` data.
- **Files / Folders Created or Modified:**
  - `server/controllers/planController.js`, `membershipController.js`, `adminController.js` (plan actions)
  - `server/routes/planRoutes.js`, `membershipRoutes.js`, `adminRoutes.js`
  - `server/utils/membershipDates.js`
  - `client/src/services/planService.js`, `membershipService.js`
  - `client/src/pages/HomePage.jsx`, `MembershipPlansPage.jsx`
- **Dependencies on Previous Phases:** Phases 3 & 4.
- **Expected Output:** Dynamic plans loaded from MongoDB; backend enforces plan status, pricing, and date/renewal calculation rules.
- **Testing Requirements:** Unit & integration tests for `membershipDates.js` (1, 6, 12 month durations, active renewal chaining after existing `endDate`, expired membership handling) and admin plan CRUD RBAC.
- **Completion Criteria:** Plans displayed dynamically on frontend; inactive plans cannot be purchased; date math verified.

---

### Phase 6: Razorpay Payment Integration (Checkout + Verification + Webhooks)
- **Status (2026-12-11): STAGES 1-5 COMPLETE; awaiting approval before Stage 6.**
  - Approved decisions: D1 Option 2 (early renewal chains onto the Active `endDate` via the unchanged `computeMembershipWindow`); D2 Option 1 (verify endpoint + webhook through one shared idempotent activation); D3 Option 1 (separate webhook audit collection, event-id dedupe, minimal payload, retention policy).
  - Stage 1 shipped: `config/razorpay.js` (env reads, `toMinorUnits`, `isTestMode`) and `utils/verifySignature.js` — note this replaces the filename `utils/verifyRazorpay.js` named below; it holds the two separate signature seams and uses `crypto.timingSafeEqual`. `tests/verifySignature.test.js`: 15/15 pass, no DB or network. No new npm packages (built-in `crypto` is sufficient for signing and verification).
  - Stage 2 shipped: official `razorpay` SDK (2.9.8); `config/razorpay.js` `getClient`/`setClient`; `controllers/paymentController.js` + `routes/paymentRoutes.js` (`POST /api/payments/create-order`, protected, mounted at `server.js:40`). DB price only, paise conversion, Pending row rolled back if the gateway fails, 503 for non-test keys. `tests/payments.test.js`: 10/10 pass with a stubbed gateway. Phase 5's `POST /api/memberships/purchase` is unchanged.
  - Stage 3 shipped: `client/src/utils/razorpayCheckout.js` (lazy script injection, single-outcome `openCheckout`), `client/src/services/paymentService.js` (`createOrder`, plan id only), and `MembershipPlansPage.jsx` (`handleSelect` opens Checkout; in-flight and disabled states). The Checkout callback is **not** treated as verified: the page says the payment is submitted and activates only after server verification, which is Stage 4. A fake-DOM behaviour check passes 22/22; `npm run build` passes. No backend file changed.
  - Stage 4 shipped: `utils/paymentConfirmation.js` (`confirmPayment`, the single activation pathway for this endpoint and Stage 5's webhook) and `POST /api/payments/verify`. Verifies the checkout HMAC, then asks Razorpay `payments.fetch` and requires `status: 'captured'` before anything activates. Ownership, amount and currency come from the stored records, never the body. Idempotency and concurrency rest on two conditional atomic updates (Payment claim, then Membership flip); replays return `activated: false` and write nothing; a failed activation rolls the Payment back to `Pending`. (Superseded for captured payments by the Stage 4 review fix below.) Renewal stacking reuses the unchanged `computeMembershipWindow`. `tests/paymentVerify.test.js`: 19/19 pass; regression 41/41.
  - Stage 4 review fix (2026-12-11): replay of an already-`Captured` payment now re-checks captured status and consistency, then re-runs `activateMembership`, so a crash between the claim and activation completes on the next valid verification instead of returning `activated: false` forever. Still two conditional atomic updates, no transaction. `tests/paymentVerify.test.js`: 25/25 pass; regression 57/57.
  - Stage 4.1 shipped: `verifyPayment()` in `client/src/services/paymentService.js` (the three ids only, authenticated client); `MembershipPlansPage` confirms with the server after Checkout, claims activation only on an Active membership, keeps the payment details with a "Retry confirmation" button on failure, and never opens a second Checkout. First frontend test runner (vitest + jsdom + Testing Library, `npm test` in `client/`): 9/9 pass. `npm run build` passes.
  - Stage 5 shipped: `POST /api/payments/webhook` (public, rate-limited, mounted on `/api/payments` before the JWT router so it is never auth-gated). The raw body is captured by the `express.json({ verify })` hook in `server.js` and verified against `X-Razorpay-Signature` with `RAZORPAY_WEBHOOK_SECRET`. D3 Option 1 audit collection `models/WebhookEvent.js`: unique partial index on `eventId`, minimal payload, and automatic 180-day retention via a MongoDB TTL index on `receivedAt` (`expireAfterSeconds` = 180 days; TTL deletion is asynchronous, Mongo's monitor runs about once a minute). Amount is compared in exact integer paise against the stored Payment, per Razorpay's fetch-payment contract; there is no rupee alternative reading. The body is **never** trusted for state or amount: `payment.captured` always re-fetches from Razorpay and then calls the same `confirmPayment` with `expectedUserId` and `provenance: 'webhook'`. `payment.failed` only moves Created/Pending -> Failed (guarded, never overwrites Captured); `refund.processed` and unknown events are audit-only. `tests/paymentWebhook.test.js`: 23/23 pass; regression 82/82. No real Razorpay delivery has been verified.
- **What needs to be implemented:**
  - **Backend:**
      - `POST /api/payments/create-order`: Authenticated user sends `planId` -> backend loads active `Plan` price -> creates Razorpay order -> stores `Membership` (`Pending`) and `Payment` (`Created`).
      - `POST /api/payments/verify`: Verifies HMAC signature & amount -> atomically transitions `Payment` to `Captured` (idempotent if already `Captured`) -> activates linked `Membership` using renewal chaining; marks `Failed` on invalid/failed verification without activating.
      - `POST /api/payments/webhook` (shipped): not `express.raw` — the shared `express.json({ verify })` hook keeps `req.rawBody` for this route; verifies `X-Razorpay-Signature` with `RAZORPAY_WEBHOOK_SECRET` -> idempotently reconciles `payment.captured`, `payment.failed`, `refund.processed`.
  - **Frontend:**
    - `client/index.html` includes `https://checkout.razorpay.com/v1/checkout.js`.
    - `services/paymentService.js` & `utils/razorpayCheckout.js`.
    - Clicking "Join Membership" / "Renew Membership" (when authenticated; redirects to `/login` if unauthenticated) initiates order creation, opens Razorpay Checkout, sends signature payload to `/api/payments/verify`, and navigates/updates dashboard on verified confirmation.
- **Files / Folders Created or Modified:**
  - `server/config/razorpay.js`, `server/utils/verifyRazorpay.js`
  - `server/controllers/paymentController.js`, `server/routes/paymentRoutes.js`
  - `server/server.js` (raw body capture + webhook router mounted before the JWT router)
  - `server/models/WebhookEvent.js`, `server/controllers/webhookController.js`, `server/routes/webhookRoutes.js`, `server/tests/paymentWebhook.test.js` (Stage 5)
  - `client/index.html`, `client/src/services/paymentService.js`, `client/src/utils/razorpayCheckout.js`, `client/src/pages/MembershipPlansPage.jsx`
- **Dependencies on Previous Phases:** Phases 4 & 5.
- **Expected Output:** End-to-end Razorpay test-mode payment flow where memberships activate exclusively after backend signature/webhook verification.
- **Testing Requirements (PRD Section 10):**
  - Successful monthly/6-month/yearly payment, failed payment recording, invalid signature rejection (`400`), duplicate `/verify` call idempotency (only 1 membership activated), duplicate webhook event idempotency, amount mismatch rejection, webhook invalid signature rejection.
- **Completion Criteria:** Zero Razorpay secrets in client bundle; frontend cannot alter amount or activate memberships directly.

---

### Phase 7: User Dashboard
- **What needs to be implemented:**
  - Implement `UserDashboardPage.jsx` and dashboard components matching `design-preference/rk_fitness_member_dashboard/code.html`:
    - Responsive sidebar navigation (`Overview`, `My Membership`, `Membership Plans`, `Payment History`, `My Profile`, `Logout`) with mobile drawer.
    - Header welcome message (`Welcome back, <Name>`).
    - Dynamic membership status card covering all states: **Active** (plan, price, start date, expiry date, remaining days, `Renew Membership` button), **Expired** (`Expired` badge, dates, `0 Days`, `Renew Membership` CTA), **Pending**, and **No Membership** (`Explore Plans` CTA).
    - `ProfileCard.jsx`: Profile Information (`Full Name`, `Email`, `Phone`, `Member Since`) with edit capability wired to `PUT /api/users/profile`.
    - `MembershipDetailsCard.jsx`: Displays PRD-backed membership metadata (Plan, Status, Start/Expiry Dates, Queued Renewals if present) matching the Stitch 2-column grid without fabricating unrequested backend fields.
    - `PaymentHistoryTable.jsx` & Membership History section populated from `GET /api/memberships/history` (including linked payment status, Razorpay ID/receipt reference, date, plan, and amount).
- **Files / Folders Created or Modified:**
  - `client/src/components/dashboard/DashboardShell.jsx`, `MembershipStatusCard.jsx`, `MembershipDetailsCard.jsx`, `ProfileCard.jsx`, `PaymentHistoryTable.jsx`
  - `client/src/pages/UserDashboardPage.jsx`
  - `server/controllers/membershipController.js` (populate plan & linked payment fields in `GET /api/memberships/history`, plus user-scoped `GET /api/payments/history` if needed without altering PRD Section 6 endpoints)
- **Dependencies on Previous Phases:** Phases 4, 5 & 6.
- **Expected Output:** Authenticated members see real-time membership state, remaining days, profile management, and payment history in the Stitch dashboard layout.
- **Testing Requirements:** Verify Active, Expired, Pending, and No-Membership UI states; test profile edit persistence; test renewal flow directly from dashboard.
- **Completion Criteria:** All PRD Section 4.5 items functional and responsive across all breakpoints.

---

### Phase 8: Admin Dashboard
- **What needs to be implemented:**
  - **Backend (`adminController.js` & `adminRoutes.js`, protected by `protect` + `authorize('admin')`):**
    - `GET /api/admin/dashboard`: Aggregations for total registered users, total active members, total expired memberships, total successful payments, total & monthly revenue statistics, plan distribution, recent registrations, and recent transactions.
    - `GET /api/admin/users`: Search/filter registered users.
    - `GET /api/admin/memberships`: Search/filter memberships by status (`Active`, `Expired`, `Pending`) and member search; support administrative status/record management if needed.
    - `GET /api/admin/payments`: Search/filter payment records by status (`Created`, `Pending`, `Captured`, `Failed`, `Refunded`).
    - Plan management endpoints (`POST`, `PUT`, `PATCH /status`) integrated from Phase 5.
  - **Frontend (`AdminDashboardPage.jsx` matching `design-preference/rk_fitness_admin_dashboard/code.html`):**
    - Admin sidebar (`Analytics`, `Users`, `Memberships`, `Plans`, `Payments`, `Logout`) + top bar with `Add Plan` CTA.
    - 4 KPI cards (`Total Members` / registered users, `Active Members`, `Expired Members`, `Total Revenue`) plus `Total Successful Payments` metric so all 5 PRD Section 4.6 analytics metrics are displayed cleanly.
    - Monthly Revenue bar visualization & Membership Distribution progress bars driven by live backend analytics.
    - Recent Registrations & Recent Transactions panels.
    - Searchable & filterable User/Member Management table and Payment History table.
    - Membership Plan Management grid with `Add / Edit Plan` modal (extending Stitch's `Plan Name`, `Price`, `Duration` inputs to include PRD-required `Description` and `Benefits` fields) and `Activate / Deactivate` status toggle.
- **Files / Folders Created or Modified:**
  - `server/controllers/adminController.js`, `server/routes/adminRoutes.js`
  - `client/src/services/adminService.js`
  - `client/src/components/admin/*`
  - `client/src/pages/AdminDashboardPage.jsx`
- **Dependencies on Previous Phases:** Phases 4, 5 & 6.
- **Expected Output:** Complete Admin Portal protected on both frontend and backend, displaying real MongoDB analytics and full management controls.
- **Testing Requirements (PRD Section 10):**
  - Admin views users, memberships, payments, and revenue; creates, updates, activates/deactivates plans; normal user and unauthenticated requests are rejected with `401`/`403`.
- **Completion Criteria:** All PRD Section 4.6 & 6 admin requirements working and verified.

---

### Phase 9: Testing, Security Audit & Bug Fixing
- **What needs to be implemented:**
  - Automated backend test suite covering every scenario in PRD Section 10:
    - **Authentication (6):** register success, duplicate email, valid login, invalid password, unauthorized access, admin vs. user RBAC.
    - **Membership (6):** monthly/6-month/yearly purchase, expiry calculation, active renewal chaining, expired membership restriction.
    - **Payment (6):** Razorpay success, failed payment, invalid signature, duplicate verify request, duplicate webhook event, amount mismatch.
    - **Admin (5):** view users, manage plans, view memberships, view payments, reject non-admin access.
  - End-to-end UI testing across desktop, laptop, tablet, and mobile viewports.
  - Security audit: inspect client production bundle for zero leaked secrets, verify Helmet/CORS/rate-limiter headers, verify input validation and error sanitization.
- **Files / Folders Created or Modified:**
  - `server/tests/*.test.js` (e.g., `auth.test.js`, `membership.test.js`, `payment.test.js`, `admin.test.js`)
  - Targeted bug fixes across `client/` and `server/` discovered during QA.
- **Dependencies on Previous Phases:** Phases 1–8.
- **Expected Output:** Passing automated test suite and verified security checklist.
- **Testing Requirements:** All 23 PRD Section 10 scenarios pass cleanly after final code edits; production build (`npm run build`) succeeds with zero warnings/errors.
- **Completion Criteria:** Every test case in PRD Section 10 passes and no security or responsiveness defects remain.
- **Status (2026-12-15, Mini-stage 9.8):** Backend 273/273 (15 files), frontend 67/67, production build exit 0, `npm audit --omit=dev` 0 vulnerabilities both packages. Transaction concurrency proof in `tests/paymentConcurrency.test.js`. Browser E2E suite added 2026-12-15: Playwright 1.66.0, `client/e2e/`, `npm run test:e2e`, 15 tests x 2 projects (Desktop Chrome, Pixel 7) = 29 passed / 1 skipped; covers public pages, route guards, stubbed member/admin dashboards, live `/api/plans`. Remaining: real Razorpay webhook delivery (tests stub the gateway), real payment checkout in a browser, `refund.processed` revocation policy. Phase 9 closed with these documented limitations.

---

### Phase 10: Production Deployment (not started)
- **What needs to be implemented:**
  - Prepare production build scripts and environment checklists (`README.md` updated with deployment steps).
  - Configure MongoDB Atlas network access & production database user, backend host environment variables (`NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET`, `CLIENT_URL`, Razorpay keys + `RAZORPAY_WEBHOOK_SECRET`), and frontend `VITE_API_URL` + `VITE_RAZORPAY_KEY_ID`.
  - Register live/production webhook URL (`https://<api-domain>/api/payments/webhook`) in Razorpay Dashboard for `payment.captured`, `payment.failed`, and `refund.processed`.
  - Run post-deployment smoke tests (homepage, registration/login, plans fetch, Razorpay checkout flow, user & admin dashboards, webhook verification).
- **Files / Folders Created or Modified:**
  - `README.md` (deployment & production verification section)
  - Deployment config files if required by chosen host (after user confirmation).
- **Dependencies on Previous Phases:** Phase 9.
- **Expected Output:** Live, HTTPS-secured RK FITNESS frontend and backend connected to MongoDB Atlas and Razorpay.
- **Testing Requirements:** Production smoke test across all PRD Section 12 Acceptance Criteria.
- **Completion Criteria:** All 12 items in PRD Section 12 Acceptance Criteria verified in production.

---

## 4. Acceptance Traceability Matrix

| PRD Section | Requirement Group | Covered In Phase(s) |
| :--- | :--- | :--- |
| 4.1 & 7 | Homepage & Google Stitch Athletic Noir UI | Phases 1, 2 |
| 4.2 & 8 | Auth, JWT, bcrypt, RBAC, Rate Limit, Helmet, CORS | Phases 3, 4, 9 |
| 4.3 & 5 | Plans, Memberships, Expiry & Active Renewal Policy | Phases 3, 5, 9 |
| 4.4 & 8 | Razorpay Orders, HMAC Verification & Idempotent Webhooks | Phases 6, 9 |
| 4.5 | User Dashboard (Active/Expired/None states, Profile, History) | Phase 7 |
| 4.6 & 6 | Admin Dashboard Analytics, Search/Filter & Plan CRUD | Phases 5, 8 |
| 10 & 12 | Full QA Suite, Responsiveness & Production Deployment | Phases 9, 10 |
