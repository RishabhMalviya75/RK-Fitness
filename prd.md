# RK FITNESS
## Product Requirements Document (PRD)

**Project Name:** RK Fitness  
**Product Type:** Full-stack Gym Membership Management Website  
**Version:** 1.0  
**Status:** Development Ready

---

# 1. PROJECT OVERVIEW

RK Fitness is a modern gym website that allows visitors to explore gym facilities, view membership plans, register accounts, purchase memberships online and manage their fitness memberships.

The platform will also provide an Admin Dashboard through which the gym administrator can manage users, memberships, pricing plans and payments.

The primary objective is to digitize gym membership registration and payment management.

# 2. TECHNOLOGY STACK

Frontend:
- React.js
- React Router
- Axios
- CSS / Tailwind CSS (as appropriate to the approved UI design)

Backend:
- Node.js
- Express.js
- REST API architecture

Database:
- MongoDB Atlas
- Mongoose ODM

Authentication:
- JWT
- bcrypt password hashing

Payment:
- Razorpay Payment Gateway

Development Tools:
- Google Stitch for UI design
- Google Antigravity for AI-assisted development
- Git and GitHub for version control

# 3. USER ROLES

The application must support two roles:

## 3.1 Normal User
A normal user can:
- Register an account.
- Log in and log out.
- View gym information.
- Explore membership plans.
- Purchase a membership.
- Complete online payments using Razorpay.
- View current membership status.
- View membership start and expiry dates.
- View payment history.
- Manage profile information.

## 3.2 Admin
An admin can:
- Log in through a protected admin interface.
- View dashboard analytics.
- View all registered users.
- Search and manage users.
- View active and expired memberships.
- Create and update membership plans.
- Activate or deactivate plans.
- View payment records.
- View revenue statistics.
- Manage membership records.

Admin privileges must be verified on the backend, not just hidden in the frontend.

# 4. WEBSITE MODULES

## 4.1 Home Page

The homepage must contain:

- RK Fitness logo and navigation bar.
- Hero section with professional gym imagery.
- Brand tagline: "Train Hard. Stay Strong."
- Join Now button.
- Explore Membership button.
- About Us section.
- Gym facilities and equipment section.
- Trainers section.
- Membership pricing preview.
- Customer testimonials.
- Contact information.
- Footer with social media links.

## 4.2 Authentication Module

Registration fields:
- Full Name
- Email Address
- Phone Number
- Password
- Confirm Password

Login fields:
- Email Address
- Password

Requirements:
- Validate all inputs.
- Check whether email is already registered.
- Hash passwords using bcrypt.
- Never store plain-text passwords.
- Authenticate users using secure JWT-based authentication.
- Implement protected routes.
- Implement role-based authorization.
- Provide logout functionality.
- Provide appropriate error messages.

Password reset and email verification can be implemented in a later release.

## 4.3 Membership Module

The platform must initially provide three membership plans.

### Monthly Membership
- Duration: 1 month
- Sample price: ₹999

### Half-Yearly Membership
- Duration: 6 months
- Sample price: ₹4,999

### Yearly Membership
- Duration: 12 months
- Sample price: ₹8,999

Prices must be configurable by the administrator.

Each membership plan should contain:
- Plan Name
- Duration in Months
- Price
- Description
- Benefits
- Active/Inactive Status

Membership business rules:

1. A user must be authenticated before purchasing a membership.
2. Membership begins only after verified successful payment.
3. Membership expiry must be calculated by the backend.
4. Store membership start date and expiry date.
5. Membership status can be Active, Expired, or Pending.
6. Expired memberships must not provide active-member privileges.
7. Users can renew or purchase another membership.
8. The system must handle an existing active membership according to a defined renewal policy.
9. A user must not receive duplicate memberships because of repeated payment callbacks.

Initial renewal policy:
A new membership purchased while an existing membership is active should begin after the existing membership's expiry date, rather than shortening the existing membership.

## 4.4 Payment Module – Razorpay

Integrate Razorpay Checkout.

Payment workflow:

1. User selects a membership plan.
2. Frontend sends the selected plan ID to the backend.
3. Backend retrieves the actual price from MongoDB.
4. Backend creates a Razorpay order.
5. Frontend opens Razorpay Checkout.
6. User completes payment.
7. Backend verifies the Razorpay payment signature.
8. Backend confirms the payment status.
9. Membership is activated only after trusted payment verification.
10. Payment details are stored in MongoDB.

Security requirements:
- Razorpay Key Secret must never be exposed to the frontend.
- Never trust payment amounts sent by the frontend.
- Verify payment signatures on the backend.
- Implement Razorpay webhooks for payment event reconciliation.
- Verify webhook signatures.
- Handle duplicate webhook events idempotently.
- Maintain payment records for successful and failed transactions.

Payment statuses:
- Created
- Pending
- Captured
- Failed
- Refunded

Do not activate memberships based only on a frontend success response.

## 4.5 User Dashboard

After successful login, the user should see:

- Welcome message.
- Profile details.
- Current membership plan.
- Membership status.
- Membership start date.
- Membership expiry date.
- Remaining membership days.
- Purchase Membership button.
- Payment history.
- Logout option.

If the user does not have an active membership, show a clear option to explore and purchase plans.

## 4.6 Admin Dashboard

The admin dashboard must display:

Analytics:
- Total registered users.
- Total active members.
- Total expired memberships.
- Total successful payments.
- Revenue statistics.

Management:
- User management.
- Membership plan management.
- Membership management.
- Payment history.
- Search and filter functionality.

Admin must be able to create, edit and deactivate membership plans.

# 5. DATABASE DESIGN

Create the following MongoDB collections.

## Users

Fields:
- `_id`
- `name`
- `email` (unique)
- `phone`
- `passwordHash`
- `role` (`user`/`admin`)
- `createdAt`
- `updatedAt`

## Plans

Fields:
- `_id`
- `name`
- `durationInMonths`
- `price`
- `description`
- `benefits`
- `isActive`
- `createdAt`
- `updatedAt`

## Memberships

Fields:
- `_id`
- `userId` (reference to Users)
- `planId` (reference to Plans)
- `startDate`
- `endDate`
- `status`
- `createdAt`
- `updatedAt`

## Payments

Fields:
- `_id`
- `userId`
- `membershipId`
- `planId`
- `razorpayOrderId`
- `razorpayPaymentId`
- `amount`
- `currency`
- `status`
- `createdAt`
- `updatedAt`

Use appropriate MongoDB indexes and schema validation.

Do not store card details or sensitive payment credentials.

# 6. API REQUIREMENTS

Authentication APIs:
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`

User APIs:
- `GET /api/users/profile`
- `PUT /api/users/profile`

Membership Plan APIs:
- `GET /api/plans`
- `GET /api/plans/:id`

Membership APIs:
- `POST /api/memberships/purchase`
- `GET /api/memberships/my-membership`
- `GET /api/memberships/history`

Payment APIs:
- `POST /api/payments/create-order`
- `POST /api/payments/verify`
- `POST /api/payments/webhook`

Admin APIs:
- `GET /api/admin/dashboard`
- `GET /api/admin/users`
- `GET /api/admin/memberships`
- `GET /api/admin/payments`
- `POST /api/admin/plans`
- `PUT /api/admin/plans/:id`
- `PATCH /api/admin/plans/:id/status`

All admin APIs must require authenticated admin authorization.

# 7. UI/UX REQUIREMENTS

Design direction:

- Premium fitness brand.
- Dark black background.
- Orange and white accent colors.
- Modern typography.
- Professional gym photography.
- Clean spacing.
- Smooth hover effects.
- Consistent buttons and cards.
- Fully responsive design.

Use Google Stitch designs as the primary UI reference.

Do not independently redesign pages when a Stitch reference already exists.

The website must work on:
- Desktop
- Laptop
- Tablet
- Mobile

# 8. SECURITY REQUIREMENTS

- Hash passwords using bcrypt.
- Protect private APIs using authentication middleware.
- Enforce role-based access control.
- Validate and sanitize inputs.
- Use Helmet and appropriate CORS configuration.
- Apply rate limiting to authentication endpoints.
- Store secrets in environment variables.
- Never expose MongoDB credentials or Razorpay secrets.
- Verify all payment signatures on the backend.
- Implement webhook signature verification.
- Prevent unauthorized membership activation.
- Handle errors without exposing internal server details.

# 9. PROJECT STRUCTURE

Create two independent folders:

```text
rk-fitness/
  client/
    src/
      assets/
      components/
      pages/
      context/
      services/
      routes/
      App.jsx
      index.js

  server/
    config/
    controllers/
    middleware/
    models/
    routes/
    utils/
    server.js
    .env.example
```

Use clean separation between controllers, routes, models, middleware and configuration.

# 10. TESTING REQUIREMENTS

Test the following scenarios:

Authentication:
- Successful registration.
- Duplicate email registration.
- Correct login.
- Incorrect password.
- Unauthorized API access.
- Admin versus user access.

Membership:
- Purchase monthly plan.
- Purchase six-month plan.
- Purchase yearly plan.
- Membership expiry calculation.
- Renewal of an active membership.
- Expired membership handling.

Payment:
- Successful Razorpay payment.
- Failed payment.
- Invalid signature.
- Duplicate verification request.
- Duplicate webhook event.
- Payment amount mismatch.

Admin:
- View users.
- Manage plans.
- View memberships.
- View payments.
- Reject non-admin access.

# 11. DEVELOPMENT PHASES

Phase 1: Project setup and Stitch UI integration.

Phase 2: Frontend development.

Phase 3: Express backend and MongoDB connection.

Phase 4: User authentication and authorization.

Phase 5: Membership plan management.

Phase 6: Razorpay payment integration.

Phase 7: User dashboard.

Phase 8: Admin dashboard.

Phase 9: Testing, security and bug fixing.

Phase 10: Production deployment.

# 12. ACCEPTANCE CRITERIA

The project is considered complete when:

- Users can register and log in successfully.
- Users can browse membership plans.
- Users can purchase all three membership types.
- Razorpay payments are verified securely.
- Successful payments create valid membership records.
- Membership start and expiry dates are correct.
- Users can view their membership and payment history.
- Admin can manage users, memberships and plans.
- Unauthorized users cannot access protected admin APIs.
- The application is responsive.
- No secrets are exposed in frontend code.
- The application works in a production environment.

# 13. INSTRUCTIONS TO AI CODING AGENT

You are acting as a senior full-stack developer.

Build RK Fitness according to this PRD.

Important development rules:

1. Read and understand the entire PRD before coding.
2. Inspect the existing project before creating or modifying files.
3. Follow the approved Stitch design.
4. Develop one phase at a time.
5. Do not generate the entire application in one response.
6. Explain the purpose of important files and modules.
7. Use reusable components and maintainable code.
8. Test every module before proceeding.
9. Never hardcode secrets or credentials.
10. Never fake payment success.
11. Do not skip backend validation or authorization.
12. Maintain a working README with setup instructions.
13. Maintain a checklist of completed and pending requirements.
14. Ask before making major architectural changes.

First task:

Analyze this PRD and produce:
- A detailed technical implementation plan.
- Final project folder structure.
- Database schema plan.
- API implementation plan.
- Development task checklist.

Do not start implementing the entire application immediately.

Wait for approval before beginning Phase 1.
