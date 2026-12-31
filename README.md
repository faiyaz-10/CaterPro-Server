# CaterPro Backend

<div align="center">

**A role-based catering service API for packages, bookings, payments, dashboards, reviews, and notifications.**

[![Node.js](https://img.shields.io/badge/Node.js-22+-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4.21-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-6.12-47A248?logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Better Auth](https://img.shields.io/badge/Better_Auth-1.3-111827)](https://better-auth.com/)
[![Zod](https://img.shields.io/badge/Zod-3.24-3068B7)](https://zod.dev/)

**Repository:** [github.com/faiyaz-10/CaterPro-Server](https://github.com/faiyaz-10/CaterPro-Server)

</div>

## Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [Technology Stack](#technology-stack)
- [Project Architecture](#project-architecture)
- [Installation and Setup](#installation-and-setup)
- [Environment Variables](#environment-variables)
- [API Documentation](#api-documentation)
- [Authentication and Authorization](#authentication-and-authorization)
- [Payment Integration](#payment-integration)
- [Database Structure](#database-structure)
- [Available Scripts](#available-scripts)
- [Error Handling and Security](#error-handling-and-security)
- [Deployment](#deployment)
- [Future Improvements](#future-improvements)
- [Author and Project Information](#author-and-project-information)

## Overview

CaterPro Backend is the API server for the CaterPro catering service management platform. It provides the server-side data and workflow that support the CaterPro frontend: package discovery, role-based dashboards, booking requests, event progress, payment checkout, reviews, issue reports, notifications, and administration.

The backend uses Express.js and MongoDB, with Better Auth for account and session operations and JWT verification for protected REST API routes. It also integrates Google OAuth when credentials are configured, SSLCommerz for hosted payments, and optional Gemini-powered package assistance.

The backend is responsible for:

- MongoDB persistence and index setup.
- Email/password and Google authentication.
- JWT verification and role authorization.
- Server-calculated booking totals.
- Package and category management.
- Booking lifecycle and issue reporting.
- SSLCommerz session creation and server-side payment validation.
- Dashboard statistics and transaction summaries.
- In-app notifications and the CaterPro Assistant.

## Key Features

### Authentication and Accounts

- Email/password authentication through Better Auth.
- Optional Google OAuth providers.
- HTTP-only production cookie configuration through Better Auth.
- JWT issuance through Better Auth and EdDSA/ES256/RS256 verification with remote JWKS.
- Current-user profile retrieval and updates.
- Active-account checks on protected requests.
- Customer, manager, and admin roles.
- Immediate role and account-status reloading from MongoDB.

### Packages and Categories

- Public published-package catalogue with search, category, price filters, sorting, and pagination.
- Featured package endpoint.
- Package detail and associated manager information.
- Manager-owned package listing and package CRUD.
- Admin package listing and visibility control.
- Package archiving instead of deletion when booking history exists.
- Admin category CRUD with active-category and linked-package safeguards.

### Bookings and Event Workflow

- Customer booking creation from a published package.
- Server-calculated fixed per-person totals.
- Minimum guest, future date, and Zod package/booking validation.
- Customer, manager, and admin booking views.
- Booking filters for admin users.
- Customer cancellation only while a booking is pending.
- Manager confirmation or rejection.
- Strict progress flow:

```text
pending -> confirmed -> preparation -> in_progress -> completed
```

- Package and customer notifications for booking and progress changes.

### Reviews and Reports

- Reviews can only be submitted after a completed and paid booking.
- One review per booking.
- Public featured reviews.
- Customer-owned reviews.
- Customer and manager booking issue reports.
- Admin issue review and resolution workflow.
- Admin notifications when an issue is reported.

### Payments

- SSLCommerz hosted checkout.
- Bangladesh mobile-number validation.
- Completed-booking and payment-status eligibility checks.
- Support for sandbox and production gateway roots.
- Server-to-server gateway transaction validation.
- Transaction ID, store ID, amount, currency, booking, and risk-level verification.
- Idempotent browser callback and IPN processing.
- Payment hold behavior for high-risk transactions.
- Customer and manager payment notifications.

### Dashboards and Notifications

- Customer dashboard statistics and recent bookings.
- Manager package, booking, revenue, monthly revenue, popular package, and awaiting-payment statistics.
- Admin platform role, package, booking, revenue, status, and awaiting-payment statistics.
- In-app notification list and unread count.
- Individual and mark-all-as-read operations.

### Assistant and Contact

- Authenticated CaterPro Assistant endpoint.
- Live published-package catalogue context.
- Basic deterministic catalogue matching when no Gemini key is configured.
- Optional Gemini-generated responses when `GEMINI_API_KEY` is configured.
- Public contact form with Zod validation and MongoDB message storage.

## Technology Stack

### Runtime and Framework

| Technology | Version | Purpose |
|---|---:|---|
| Node.js | 22+ recommended | JavaScript runtime |
| Express | `^4.21.2` | HTTP API server |
| ES modules | — | Source modules use `import` and `export` |

### Database

| Technology | Version | Purpose |
|---|---:|---|
| MongoDB | Driver `^6.12.0` | Primary application database |
| MongoDB Native Driver | `^6.12.0` | Direct collection queries and aggregation |

MongoDB indexes are created through `ensureIndexes()`. The local server initializes them before listening; on Vercel, the first API request (or health check) initializes them. The MongoDB client and index promise are cached per warm process, so later calls reuse the connection and do not recreate indexes.

### Authentication and Security

| Technology | Version | Purpose |
|---|---:|---|
| Better Auth | `^1.3.4` | Authentication and MongoDB adapter integration |
| Better Auth MongoDB Adapter | `^1.3.4` | Better Auth persistence |
| Better Auth JWT plugin | Included | JWT issuance |
| `jose` | `^6.0.11` | Remote JWKS JWT verification |
| Zod | `^3.24.2` | Package, booking, review, and contact validation |
| Helmet | `^8.0.0` | HTTP security headers |
| CORS | `^2.8.5` | Browser origin controls |
| express-rate-limit | `^7.5.0` | In-memory API rate limiting |

### Payment and AI

| Technology | Version | Purpose |
|---|---:|---|
| SSLCommerz | Hosted gateway | Payment initiation and transaction callbacks |
| Google Gen AI SDK | `^1.34.0` | Optional Gemini assistant responses |

### Supporting Libraries

| Technology | Version | Purpose |
|---|---:|---|
| `dotenv` | `^16.4.7` | Environment loading |

## Project Architecture

```text
server/
├── .env.example
├── .gitignore
├── package.json
└── src/
    ├── index.js
    ├── config/
    │   └── database.js
    ├── lib/
    │   └── auth.js
    ├── middleware/
    │   ├── auth.js
    │   └── errors.js
    ├── routes/
    │   ├── assistant.js
    │   ├── bookings.js
    │   ├── categories.js
    │   ├── contact.js
    │   ├── dashboard.js
    │   ├── notifications.js
    │   ├── packages.js
    │   ├── payments.js
    │   ├── reviews.js
    │   └── users.js
    ├── scripts/
    │   └── seed.js
    └── utils/
        ├── ids.js
        ├── notifications.js
        ├── user-query.js
        └── validation.js
```

### Important Files

| Path | Responsibility |
|---|---|
| `src/index.js` | Loads environment variables, starts Express, installs middleware, mounts routes, and ensures database indexes |
| `src/config/database.js` | Creates the MongoDB client, database handle, and collection indexes |
| `src/lib/auth.js` | Configures Better Auth, MongoDB persistence, Google OAuth, cookies, and JWT support |
| `src/middleware/auth.js` | Verifies Bearer JWTs, reloads user status, and checks role permissions |
| `src/middleware/errors.js` | Handles 404 and application error responses |
| `src/routes/*.js` | Feature-specific Express route handlers |
| `src/utils/validation.js` | Zod schemas and validation error conversion |
| `src/utils/notifications.js` | Creates non-blocking in-app notifications |
| `src/scripts/seed.js` | Seeds categories, demo packages, and optional demo manager/admin accounts |

## Installation and Setup

### Prerequisites

- Node.js 22 or later.
- npm.
- MongoDB running locally or a reachable MongoDB instance.
- A CaterPro frontend if you want to exercise browser-facing features.
- Optional Google OAuth credentials.
- Optional SSLCommerz sandbox credentials.
- Optional Gemini API key.

### Clone and Install

```powershell
git clone https://github.com/faiyaz-10/CaterPro-Server.git
cd CaterPro-Server
npm install
```

### Configure MongoDB and Environment

Copy the environment example:

```powershell
Copy-Item .env.example .env
```

Set at minimum:

- `MONGODB_URI`
- `MONGODB_DB_NAME`
- `BETTER_AUTH_SECRET`
- `BETTER_AUTH_URL`
- `CLIENT_URL`

`BETTER_AUTH_SECRET` must contain at least 32 characters.

### Seed the Database

```powershell
npm run seed
```

The seed script:

- Creates five sample categories if they do not exist.
- Creates an optional demo manager account.
- Creates six published sample packages.
- Creates an optional demo administrator account.

Seed credentials are controlled by `SEED_*` environment variables.

### Start Development

```powershell
npm run dev
```

The development script runs `node --watch src/index.js`.

### Start Production

```powershell
npm run start
```

The production script runs `node src/index.js`.

The default local API URL is:

```text
http://localhost:5000
```

Health check:

```text
GET http://localhost:5000/api/health
```

## Environment Variables

| Variable | Required | Purpose |
|---|---:|---|
| `NODE_ENV` | No | Uses production cookie settings and hides internal 500 debug details in production |
| `PORT` | No | Express listening port; defaults to `5000` |
| `CLIENT_URL` | No | Frontend origin allowed by CORS and used for payment redirects; defaults to `http://localhost:3000` |
| `BETTER_AUTH_URL` | No | Better Auth public origin and JWKS base URL; defaults to `http://localhost:5000` |
| `BETTER_AUTH_SECRET` | Yes | Better Auth secret; must be at least 32 characters |
| `MONGODB_URI` | Yes | MongoDB connection URI |
| `MONGODB_DB_NAME` | No | MongoDB database name |
| `GOOGLE_CLIENT_ID` | No | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | No | Google OAuth client secret |
| `SSLCOMMERZ_STORE_ID` | For payments | SSLCommerz merchant/store ID |
| `SSLCOMMERZ_STORE_PASSWORD` | For payments | SSLCommerz merchant/store password |
| `SSLCOMMERZ_SANDBOX` | No | Set to `false` for the production gateway; otherwise uses sandbox |
| `GEMINI_API_KEY` | No | Enables Gemini-generated assistant replies; without it, a local catalogue matcher is used |
| `GEMINI_MODEL` | No | Gemini model name; defaults to `gemini-2.5-flash` |
| `SEED_ADMIN_EMAIL` | For seed admin | Email used to provision or find the seed admin |
| `SEED_ADMIN_PASSWORD` | For seed admin | Password used when provisioning the seed admin |
| `SEED_MANAGER_EMAIL` | For seed manager | Email used to provision or find the seed manager |
| `SEED_MANAGER_PASSWORD` | For seed manager | Password used when provisioning the seed manager |

### Safe `.env.example`

```dotenv
NODE_ENV=development
PORT=5000
CLIENT_URL=http://localhost:3000
BETTER_AUTH_URL=http://localhost:5000
BETTER_AUTH_SECRET=replace-with-a-random-secret-at-least-32-characters
MONGODB_URI=mongodb://127.0.0.1:27017/caterpro
MONGODB_DB_NAME=caterpro
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
SSLCOMMERZ_STORE_ID=
SSLCOMMERZ_STORE_PASSWORD=
SSLCOMMERZ_SANDBOX=true
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash
SEED_ADMIN_EMAIL=admin@example.com
SEED_ADMIN_PASSWORD=replace-with-a-strong-password
SEED_MANAGER_EMAIL=manager@example.com
SEED_MANAGER_PASSWORD=replace-with-a-strong-password
```

Do not commit real credentials, MongoDB URIs containing passwords, OAuth secrets, SSLCommerz passwords, Gemini keys, or seed passwords.

## API Documentation

Unless stated otherwise, protected endpoints require:

```http
Authorization: Bearer <jwt>
```

The JWT is obtained through the Better Auth JWT integration. Protected routes re-read the MongoDB user record and role on each request.

### Health

| Method | Endpoint | Description | Authentication |
|---|---|---|---|
| `GET` | `/api/health` | API status and timestamp | No |

### Authentication

Better Auth owns the `/api/auth/*` route namespace. Email/password, Google OAuth, session, and JWKS operations are handled by Better Auth; the API does not define custom authentication route handlers.

| Method | Endpoint | Description | Authentication |
|---|---|---|---|
| `ALL` | `/api/auth/*` | Better Auth email/password, OAuth, session, and JWT routes | Depends on Better Auth operation |

### Users

| Method | Endpoint | Description | Role |
|---|---|---|---|
| `GET` | `/api/users/me` | Get the current authenticated profile | Any authenticated role |
| `PATCH` | `/api/users/me` | Update allowed profile fields | Any authenticated role |
| `GET` | `/api/users/admin` | List and optionally filter users | Admin |
| `PATCH` | `/api/users/admin/:id/role` | Change a user's platform role | Admin |
| `PATCH` | `/api/users/admin/:id/active` | Activate or deactivate a user | Admin |

### Packages

| Method | Endpoint | Description | Role |
|---|---|---|---|
| `GET` | `/api/packages` | Search, filter, sort, and paginate published packages | Public |
| `GET` | `/api/packages/featured` | Get the featured published package list | Public |
| `GET` | `/api/packages/mine` | Get manager-owned packages | Manager |
| `GET` | `/api/packages/all` | Search all packages | Admin |
| `GET` | `/api/packages/:id` | Get a published package and manager profile | Public |
| `POST` | `/api/packages` | Create a package | Manager |
| `PATCH` | `/api/packages/:id` | Update a package | Owner manager or admin |
| `DELETE` | `/api/packages/:id` | Delete or archive a package | Owner manager or admin |
| `PATCH` | `/api/packages/:id/visibility` | Publish or hide a package | Admin |

Example package-list query:

```text
GET /api/packages?page=1&limit=9&sort=featured&category=<categoryId>&minPrice=500&maxPrice=1500
```

Example package response:

```json
{
  "items": [
    {
      "id": "64f000000000000000000001",
      "name": "The Garden Table",
      "categoryId": "64f000000000000000000002",
      "categoryName": "Outdoor Events",
      "pricePerPerson": 850,
      "minGuests": 40,
      "status": "published",
      "featured": true
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 9,
    "total": 6,
    "pages": 1
  }
}
```

The response is simplified; `cleanDoc()` also preserves package fields such as description, image, menu items, and manager details.

### Categories

| Method | Endpoint | Description | Role |
|---|---|---|---|
| `GET` | `/api/categories` | List active categories | Public |
| `GET` | `/api/categories/all` | List all categories | Admin |
| `POST` | `/api/categories` | Create a category | Admin |
| `PATCH` | `/api/categories/:id` | Update or activate/deactivate a category | Admin |
| `DELETE` | `/api/categories/:id` | Delete an unused category | Admin |

### Bookings

| Method | Endpoint | Description | Role |
|---|---|---|---|
| `POST` | `/api/bookings` | Create a booking request | Customer |
| `GET` | `/api/bookings/mine` | List customer bookings | Customer |
| `GET` | `/api/bookings/manager` | List manager bookings | Manager |
| `GET` | `/api/bookings/all` | List all and filter admin bookings | Admin |
| `GET` | `/api/bookings/:id` | Get booking details | Involved customer/manager or admin |
| `PATCH` | `/api/bookings/:id/cancel` | Cancel a pending booking | Customer |
| `PATCH` | `/api/bookings/:id/decision` | Confirm or reject a pending request | Manager |
| `PATCH` | `/api/bookings/:id/progress` | Advance event progress | Manager |
| `POST` | `/api/bookings/:id/report` | Report a booking issue | Involved customer or manager |
| `GET` | `/api/bookings/reports/all` | List reported issues | Admin |
| `PATCH` | `/api/bookings/reports/:reportId` | Mark an issue as in review or resolved | Admin |

Example booking request:

```json
{
  "packageId": "64f000000000000000000001",
  "eventType": "Wedding",
  "eventDate": "2027-01-15T12:00:00.000Z",
  "location": "GEC Convention Hall, Chattogram",
  "guestCount": 150,
  "specialInstructions": "Please include a vegetarian main dish."
}
```

Example booking response:

```json
{
  "item": {
    "id": "64f000000000000000000003",
    "status": "pending",
    "paymentStatus": "pending",
    "guestCount": 150,
    "totalAmount": 217500
  },
  "message": "Your event request has been sent to the catering manager."
}
```

The exact package rate is read from MongoDB at booking creation time, so the client cannot set the booking total.

### Payments

| Method | Endpoint | Description | Role |
|---|---|---|---|
| `POST` | `/api/payments/checkout/:bookingId` | Create an SSLCommerz hosted checkout session | Customer |
| `GET` | `/api/payments/mine` | Get role-scoped transactions and summary | Authenticated |
| `GET` | `/api/payments/all` | Get all transactions and awaiting bookings | Admin |
| `POST` | `/api/payments/ipn` | SSLCommerz IPN callback | Gateway |
| `POST` | `/api/payments/success` | SSLCommerz browser success callback | Gateway |
| `POST` | `/api/payments/fail` | SSLCommerz browser failure callback | Gateway |
| `POST` | `/api/payments/cancel` | SSLCommerz browser cancellation callback | Gateway |

### Dashboards

| Method | Endpoint | Description | Role |
|---|---|---|---|
| `GET` | `/api/dashboard/customer` | Customer booking and payment statistics | Customer |
| `GET` | `/api/dashboard/manager` | Manager package, booking, revenue, and awaiting-payment statistics | Manager |
| `GET` | `/api/dashboard/admin` | Platform role, package, booking, revenue, and status statistics | Admin |

### Reviews

| Method | Endpoint | Description | Role |
|---|---|---|---|
| `GET` | `/api/reviews/featured` | Get published featured reviews | Public |
| `GET` | `/api/reviews/mine` | Get the customer's reviews | Customer |
| `POST` | `/api/reviews` | Create a review for a completed and paid booking | Customer |
| `GET` | `/api/reviews/all` | List all reviews | Admin |

### Notifications

| Method | Endpoint | Description | Role |
|---|---|---|---|
| `GET` | `/api/notifications/mine` | Get recent notifications and unread count | Authenticated |
| `PATCH` | `/api/notifications/read-all` | Mark all unread notifications as read | Authenticated |
| `PATCH` | `/api/notifications/:id/read` | Mark one notification as read | Owner |

### Assistant and Contact

| Method | Endpoint | Description | Role |
|---|---|---|---|
| `POST` | `/api/assistant` | Ask a package and event-planning question | Authenticated |
| `POST` | `/api/contact` | Submit a contact message | Public |

Example assistant request:

```json
{
  "message": "Recommend a wedding menu for 150 guests under 150000 BDT",
  "history": []
}
```

## Authentication and Authorization

### Authentication Flow

1. Better Auth handles account registration, sign-in, sessions, Google OAuth, and JWT issuance.
2. The frontend requests a JWT from the Better Auth JWT plugin.
3. Protected API requests send the JWT as `Authorization: Bearer <token>`.
4. `authenticate()` fetches the remote JWKS document and verifies the JWT.
5. The middleware re-reads the MongoDB `user` record.
6. Deactivated accounts are rejected.
7. The authenticated user object is attached to `req.user`.

Supported JWT verification algorithms in the middleware are `EdDSA`, `ES256`, and `RS256`. Expired and invalid tokens receive `401` responses.

### Google Authentication

Google OAuth is enabled only when both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are configured. If either value is missing, no Google social provider is registered.

The frontend is responsible for initiating the OAuth browser flow and sending users to the backend/Better Auth callback path. Trusted origins include `CLIENT_URL` and `http://localhost:3000`.

### Role Enforcement

`allowRoles(...roles)` checks `req.user.role` after authentication and returns `403` for unauthorized roles.

Additional ownership checks are implemented for:

- Manager package edits and deletion.
- Customer and manager booking detail access.
- Customer cancellation.
- Manager booking decisions and progress updates.
- Manager and customer issue reports.
- Payment checkout and transaction ownership.
- Notification reads.

## Payment Integration

CaterPro uses SSLCommerz hosted checkout.

### Checkout Flow

1. A customer requests checkout for their own booking.
2. The backend verifies SSLCommerz configuration.
3. The booking must be `completed`.
4. The customer must have a valid Bangladesh mobile number.
5. The booking total must be from ৳10 to ৳500,000.
6. The backend creates or reuses a transaction record.
7. The backend submits an HTTPS session request to SSLCommerz.
8. The gateway URL must use a recognized SSLCommerz sandbox or production host.
9. The customer is redirected to the returned hosted gateway URL.

### Server-Side Verification

Browser success, fail, cancel, and IPN callbacks are not treated as proof of payment. Success and IPN delivery use server-to-server gateway validation and verify:

- SSLCommerz validation status.
- Store ID.
- Transaction ID.
- Stored transaction amount.
- BDT currency.
- Booking completion and ownership.
- Match against the booking total.
- Val-ID reuse.
- Gateway risk level.

A risk level of `1` holds the transaction for manual review. Repeat callbacks are handled through compare-and-set updates and duplicate delivery checks.

### Callback and Sandbox Behavior

Gateway callback paths are exempted from credentialed CORS origin enforcement because SSLCommerz posts browser callbacks directly to the backend.

Set `SSLCOMMERZ_SANDBOX=false` for the production gateway root:

```text
https://securepay.sslcommerz.com
```

All other configurations use the sandbox gateway root:

```text
https://sandbox.sslcommerz.com
```

Private Store ID and Store Password values must remain in the backend environment.

## Database Structure

The backend uses MongoDB with the native driver.

No Mongoose or separate schema model classes are used. Data is stored directly through MongoDB collection APIs.

### Known Collections

| Collection | Main data |
|---|---|
| `packages` | Package menus, fixed price, minimum guests, status, manager, category, booking count |
| `categories` | Category name, slug, description, image, active status |
| `bookings` | Customer, manager, package snapshot, event details, status history, amounts, payment status |
| `transactions` | SSLCommerz transaction state, amount, gateway result, validation ID, risk status |
| `reviews` | Booking-linked customer reviews and publication status |
| `notifications` | User notification content, booking reference, read state |
| `bookingReports` | Issue category, reporter, resolution status, and admin review notes |
| `contactMessages` | Public contact submissions |
| `user` | Better Auth and CaterPro profile fields used by middleware |

Better Auth adapter-managed collections may also exist for authentication entities and sessions. The backend directly re-reads the `user` collection for authorization and profile data.

### Relationships

The implementation uses string identifiers rather than MongoDB foreign-key constraints:

- Package `managerId` references a user.
- Package `categoryId` references a category.
- Booking `customerId` and `managerId` reference users.
- Booking `packageId` references a package.
- Booking `packageSnapshot` preserves package display data.
- Transaction `bookingId` references a booking.
- Review `bookingId`, `customerId`, and `managerId` reference related records.
- Notification `userId` and optional `bookingId` reference users and bookings.
- Booking report `reporterId` and `bookingId` reference users and bookings.

## Available Scripts

| Script | Command | Purpose |
|---|---|---|
| `npm run dev` | `node --watch src/index.js` | Start the API with Node.js watch mode |
| `npm run start` | `node src/index.js` | Start the API normally |
| `npm run seed` | `node src/scripts/seed.js` | Seed categories and optional demo accounts/packages |
| `npm run check` | Runs syntax checks for `src/index.js` and all `src/**/*.js` files | JavaScript syntax validation |

The `check` script uses Unix `find` and `xargs` commands. On native Windows PowerShell, use Git Bash or WSL for that script, or run direct Node syntax checks instead.

## Error Handling and Security

### Validation

- Zod validates package creation and updates, booking creation, reviews, and contact forms.
- Category fields are checked manually.
- Booking report categories and message lengths are checked manually.
- Search and pagination values are bounded or sanitized.
- Regex searches escape user input.
- Package deletion and category deletion enforce referential safety conditions.

### Authentication and Authorization

- Protected REST endpoints require a verified Bearer JWT.
- Account active status and current role are re-read from MongoDB.
- Role middleware enforces customer, manager, and admin permissions.
- Manager and customer routes include ownership checks.
- An admin cannot remove their own admin role or deactivate their own account.

### Security Headers and Transport

- Helmet sets HTTP security headers.
- CORS allows `CLIENT_URL` and local frontend development origin.
- Credentials are enabled for allowed CORS origins.
- Express rate limiting applies 180 requests per 60 seconds per IP to `/api/*`.
- Production Better Auth cookies use `SameSite=None` and `Secure=true`.
- Development cookies use `SameSite=Lax`.

### Error Responses

- The 404 middleware returns JSON with method and URL.
- Zod and manual validation errors return `400` JSON responses.
- Authentication failures return `401`.
- Role or ownership failures return `403`.
- Missing resources usually return `404`.
- Conflicting workflow states return `409`.
- Unavailable SSLCommerz configuration returns `503`.
- Internal server errors return `500`.
- Internal 500 debug text is included only outside production.

The backend stores payment secrets only in environment variables and validates all payment callbacks server-side.

## Deployment

### Vercel

Import the repository as a Vercel project with `server/` as its **Root Directory** and the **Express** Framework Preset. Vercel natively detects the Express app exported from `src/app.js`; do not add an `api/index.js` wrapper or a catch-all rewrite. The app's `/api/...` paths are routed directly to Express. `src/index.js` remains the local `npm start` entrypoint.

Leave the Build Command, Install Command, and Output Directory at their Vercel defaults. `package.json` sets the supported Node.js minimum to 22. Set the environment variables below in the Vercel project (Production, Preview, and Development as appropriate).

Required for a production API:

- `NODE_ENV=production`
- `CLIENT_URL` = exact frontend HTTPS origin; comma-separate additional allowed origins, with no trailing slash.
- `BETTER_AUTH_URL` = public backend HTTPS origin, with no trailing slash.
- `BETTER_AUTH_SECRET` = private random secret of at least 32 characters.
- `MONGODB_URI` = private MongoDB connection string.
- `MONGODB_DB_NAME` = database name (recommended; defaults to the URI's database if omitted).

Optional integrations:

- Google sign-in requires both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`; register `https://<backend-domain>/api/auth/callback/google` as an authorized redirect URI.
- SSLCommerz payments require `SSLCOMMERZ_STORE_ID` and `SSLCOMMERZ_STORE_PASSWORD`; set `SSLCOMMERZ_SANDBOX=true` until live access is approved. Its success, fail, cancel, and IPN endpoints are under `/api/payments/`.
- `GEMINI_API_KEY` enables Gemini replies. Without it, the assistant uses its existing fallback matcher. `GEMINI_MODEL` is optional.

Configure the separate frontend project's `NEXT_PUBLIC_API_URL` as `https://<backend-domain>/api`. `NEXT_PUBLIC_SITE_URL` is currently not read by the frontend. Never put private server secrets in the frontend project or expose them through `NEXT_PUBLIC_` variables.

MongoDB calls to `ensureIndexes()` are safe to repeat within a warm instance: the cached promise shares the initial index creation, and clears after failure so a later request can retry. In Vercel, normal API requests and the health handler both ensure initialization before continuing.

### Other Node.js hosts

Deploy the backend as a Node.js ES-module service.

Before deployment:

1. Set `NODE_ENV=production`.
2. Set `PORT` using the hosting provider, or provide a provider-supported port.
3. Set `MONGODB_URI` and `MONGODB_DB_NAME`.
4. Set `BETTER_AUTH_SECRET` to a strong random value of at least 32 characters.
5. Set `BETTER_AUTH_URL` to the public backend HTTPS origin.
6. Set `CLIENT_URL` to the public frontend HTTPS origin.
7. Add the backend and frontend origins to the hosting and CORS configuration.
8. Configure HTTPS and trusted Better Auth origins.
9. Configure Google OAuth only if Google credentials are available.
10. For live SSLCommerz, set `SSLCOMMERZ_SANDBOX=false` and real merchant credentials.
11. Register the public IPN URL with SSLCommerz:

```text
https://<backend-domain>/api/payments/ipn
```

The backend also uses this public callback base for success, failure, cancellation, and IPN URLs:

```text
<BETTER_AUTH_URL>/api/payments
```

There is no deployment URL committed in this repository. Use hosting-provider environment variables instead of committing `.env`.

For MongoDB, configure appropriate network access, strong credentials, replica-set features if required, and backup/retention policies.

## Future Improvements

The following items are not currently implemented:

- Redis-backed distributed rate limiting.
- Dedicated API tests and CI coverage.
- OpenAPI or Swagger documentation generation.
- Structured application logging and log retention.
- Refund workflow implementation.
- Separate payment reconciliation admin actions.
- Background jobs and retry queues for notifications or gateway callbacks.
- API request tracing and metrics.
- Automated database migrations.
- Input output schemas for every response.
- Centralized secrets management and key rotation.

These are proposed improvements, not implemented features.

## Author and Project Information

- **Project:** CaterPro
- **Component:** CaterPro Backend
- **Assignment:** Assignment 10
- **Author:** [faiyaz-10](https://github.com/faiyaz-10)
- **Repository:** [CaterPro-Server](https://github.com/faiyaz-10/CaterPro-Server)
