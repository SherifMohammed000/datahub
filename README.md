# MashaHub Ghana — Mobile Data Bundle Reselling Platform

A mobile-first data bundle reselling platform for Ghana. Customers buy MTN, Telecel, and AirtelTigo data bundles paid via Mobile Money (Paystack), and bundles are fulfilled automatically through the DataFlowGH provider rail. Built entirely with **Next.js 14 (App Router)**, **TypeScript**, **Tailwind CSS**, and **Firebase Firestore** (via `firebase-admin`) — zero Python, zero Prisma.

Designed for **Vercel serverless deployment** with no extra build configuration.

---

## 1. Tech Stack

| Layer | Technology |
| :--- | :--- |
| Framework | Next.js 14 (App Router, serverless API routes) |
| Language | TypeScript (strict mode) |
| Styling | Tailwind CSS 3 + custom telco brand colors |
| Database | **Firebase Cloud Firestore** (`firebase-admin` SDK) |
| Payments | **Paystack** (Ghana Mobile Money + Card, GHS) — mock gateway for dev |
| Fulfillment | **DataFlowGH** (`dataflowgh.app` API) — mock/generic providers for dev |
| SMS | **mNotify Ghana v2** — purchase, delivery, and password-reset OTP SMS |
| Auth | Custom: `scrypt` password hashing + HMAC-SHA256 signed `HttpOnly` session cookies |
| Hosting | Vercel (`vercel.json`, zero-config Next.js preset) |

> **Note:** This project previously used PostgreSQL/Prisma and the Hubtel gateway/provider. Both have been fully removed — Firestore is now the only database and Paystack the only real payment gateway.

---

## 2. What the System Does

### Customer storefront (`(store)` route group)
- **Guest checkout** — buy data without an account; Paystack Mobile Money prompt pushed to the payer's phone.
- **Optional accounts** — email/password signup, sign-in, dashboard with purchase history, stats (total orders, spend, delivered), search, reorder, and live order tracking.
- **Smart Ghana phone detection** — typing a recipient number auto-detects the telco family from prefixes (MTN `024/025/053/054/055/059`, Telecel `020/050`, AT `026/027/056/057`) and switches the network tab.
- **5 provider networks** — `YELLO` (MTN), `mtn_xpress` (MTN XPRESS), `AT_PREMIUM` (AirtelTigo iShare), `AT_BIGTIME` (AirtelTigo Bigtime), `TELECEL` (Telecel). Only `YELLO`, `AT_PREMIUM`, and `TELECEL` are active by default; the other two are seeded inactive and can be enabled in Firestore.
- **Order tracking page** (`/order/[ref]`) — public per-order status page polling every 5s while pending, with a 4-step progress timeline, transaction details, refund request, and support reporting.
- **Support** — floating WhatsApp widget, click-to-call, per-order "Report Bundle Not Received" flow, and SMS OTP password reset.

### Admin console (`/admin`)
Single-page console with three tabs, protected by an HMAC-signed admin session cookie:

- **Orders & Fulfillment** — live order list (last 150) with network/status/support filters, order inspector with full audit timeline, and actions: **Approve Refund**, **Mark Refunded** (manual MoMo), **Check Status** (provider poll), **Retry Delivery**, **Resolve Support**, **Resend Purchase/Delivery SMS**.
- **Bundles & Margins** — full CRUD for catalog bundles with cost price, selling price, margin (GH₵ and %) display, popularity and active toggles.
- **Provider Tools** — DataFlowGH wallet balance (live `GET /balance` + low-balance alerting), provider status/endpoints, masked API key, catalog sync from `GET /products`, rate-limit usage meters, masked provider call logs, orders needing attention, and complete **mNotify SMS controls** (pause/resume, Sender ID override + approval check, test SMS).

### Payments
- **Paystack** initialize → redirect checkout (`mobile_money` + `card` channels, GHS) → `charge.success` webhook (HMAC-SHA512 verified) or return-callback verification.
- Amount/currency mismatch protection: underpaid or non-GHS payments are flagged `FAILED` + `needsAdminAttention` instead of fulfilling.
- **Refunds** are two-track: customer refunds go through Paystack `POST /refund` (or manual MoMo mark) **only after admin approval** of a customer request on a paid FAILED order; provider-side failures are auto-refunded to the DataflowGH wallet by the provider.

### Fulfillment pipeline
- Orders move through `PENDING_PAYMENT → PAID → QUEUED → DELIVERING → DELIVERED` (or `FAILED` / `CANCELLED`).
- **Idempotent dispatch** — a Firestore transaction (`claimOrderForDelivery`) guarantees exactly-once delivery attempts; every dispatch carries an `idempotencyKey` so provider retries never double-buy data.
- **Automatic queueing** — provider `429`/`503` responses park orders in `QUEUED` for the sweeper; timeouts/ambiguous errors are flagged for admin with safe same-key retry.
- **Reconciliation** — `reconcilePreviousOrders()` runs on admin/order/user API reads: verifies stale pending Paystack payments, polls in-flight `DELIVERING` orders, expires unpaid orders (15 min Paystack / 5 min mock), re-dispatches paid orders that never reached the provider, and restores orders wrongly marked failed.
- **Stuck-order flagging** — orders pending with the provider > 30 minutes are flagged `isStuck` + `needsAdminAttention`.

### Notifications (mNotify)
- Purchase-confirmation and delivery-confirmation SMS per order, idempotent via atomic SMS claims.
- Sender ID is admin-editable (max 11 chars) with live approval-status check; SMS can be paused/resumed globally; HTTP 419 (fraud/deactivated) auto-pauses SMS and raises a provider alert.
- Password resets for both customers and admin use 6-digit SMS OTPs (15-min TTL, 5 attempts, 60s resend cooldown).

---

## 3. Project Structure

```text
c:\datahub\
│── package.json               # next dev / build / start / lint
│── tsconfig.json              # Strict TS; "@/*" → "./src/*"
│── next.config.js             # Default Next.js config (Vercel zero-config)
│── tailwind.config.js         # Telco colors: mtn/telecel/at/brand
│── postcss.config.js
│── vercel.json                # { "framework": "nextjs" }
│── firestore.rules            # Deny ALL direct client SDK access — API routes only
│── .env.example / .env        # Environment configuration
│── public/
│   ├── manifest.json          # PWA manifest
│   └── icon.svg               # App icon
│
└── src/
    ├── app/
    │   ├── layout.tsx         # Root layout, metadata, PWA viewport
    │   ├── globals.css        # Tap targets, telco tab active states, bundle cards
    │   │
    │   ├── (store)/           # Customer storefront
    │   │   ├── layout.tsx     # Navbar (guest only), footer, WhatsApp widget
    │   │   ├── page.tsx       # Home: hero + BundleStore (guest + logged-in)
    │   │   ├── buy/page.tsx   # Buy flow (requires login)
    │   │   ├── dashboard/page.tsx      # Account stats + purchase history
    │   │   ├── order/[ref]/page.tsx    # Public order tracking + refund/support
    │   │   ├── login/page.tsx          # Sign in (customers AND admin)
    │   │   ├── signup/page.tsx         # Optional account creation
    │   │   └── forgot-password/page.tsx# SMS OTP reset flow
    │   │
    │   ├── admin/
    │   │   ├── layout.tsx    # Admin topbar
    │   │   └── page.tsx      # Console: Orders / Bundles / Provider Tools
    │   │
    │   └── api/
    │       ├── health/route.ts               # GET Firestore connectivity check
    │       ├── networks/route.ts             # GET active networks
    │       ├── bundles/route.ts              # GET bundles for a network (no costPrice)
    │       ├── checkout/route.ts             # POST create order + init payment (rate-limited)
    │       ├── sweeper/route.ts              # GET/POST token-auth queue drain + reconciliation
    │       ├── webhooks/paystack/route.ts    # POST HMAC-verified payment/refund webhook
    │       │
    │       ├── auth/
    │       │   ├── register/route.ts         # POST customer signup
    │       │   ├── login/route.ts            # POST customer OR admin sign-in
    │       │   ├── logout/route.ts           # POST clear user session
    │       │   ├── forgot-password/route.ts  # POST send SMS OTP (customer or admin)
    │       │   ├── reset-password/route.ts   # POST verify OTP + set new password
    │       │   └── change-password/route.ts  # POST change customer password (session)
    │       │
    │       ├── user/
    │       │   ├── me/route.ts               # GET current customer session
    │       │   └── orders/route.ts           # GET purchase history (session)
    │       │
    │       ├── orders/[ref]/
    │       │   ├── route.ts                  # GET public order status (triggers reconcile)
    │       │   ├── refund/route.ts           # POST customer refund request (rate-limited)
    │       │   └── support/route.ts          # POST customer support report (rate-limited)
    │       │
    │       └── admin/
    │           ├── orders/route.ts           # GET orders; POST actions (refund/mark/check/retry/resolve/sms)
    │           ├── bundles/route.ts          # GET/POST/PATCH/DELETE bundle CRUD
    │           ├── provider/route.ts         # GET provider tools data; POST balance/sync/sms actions
    │           ├── change-password/route.ts  # GET/POST admin password + recovery phone
    │           └── logout/route.ts           # POST clear admin session
    │
    └── lib/
        ├── catalog.ts            # NetworkRecord/BundleRecord types + DEFAULT_NETWORKS seed
        ├── firestore.ts          # Firestore access layer, seeding, order CRUD, claims, logs
        ├── order-service.ts      # Checkout, payment sync, fulfillment, refunds, reconcile, support
        ├── phone.ts              # Ghana prefix detection, validation, masking
        ├── format.ts             # GH₵/volume labels, Africa/Accra timestamp formatting
        ├── ref.ts                # Order ref generator (ORD-GH-XXXXXXXX)
        ├── rate-limit.ts         # In-memory sliding-window limiter (checkout/refund/support)
        ├── rate-limit-provider.ts# Firestore-backed DataflowGH API rate limiter
        ├── user-auth.ts          # scrypt hashing + user session cookie (30 days)
        ├── admin-auth.ts         # Admin session cookie (24h, __mh_admin)
        ├── password-reset.ts     # Admin creds resolution + SMS OTP issue/verify
        ├── support.ts            # WhatsApp/tel support URL builders
        │
        ├── providers/            # Swappable data fulfillment rail
        │   ├── types.ts          # DataProvider interface + result/error types
        │   ├── index.ts          # Factory: DATA_PROVIDER → mock | dataflowgh | generic
        │   ├── dataflowgh.ts     # DataFlowGH API client (products/balance/orders/status)
        │   ├── generic.ts        # Generic REST provider adapter
        │   └── mock.ts           # Simulated fulfillment for dev/test
        │
        ├── gateways/             # Swappable payment gateways
        │   ├── types.ts          # PaymentGateway interface
        │   ├── index.ts          # Factory: PAYMENT_GATEWAY → mock | paystack
        │   ├── paystack.ts       # Paystack initialize/verify/refund (GHS, MoMo+card)
        │   └── mock.ts           # Simulated MoMo auto-confirm for dev/test
        │
        └── notifications/
            └── mnotify.ts        # mNotify v2 SMS: order alerts, OTP, sender controls
```

---

## 4. Data Model (Firestore)

All collections are **server-only** — `firestore.rules` denies every direct client read/write. The Next.js API routes are the only access path (via `firebase-admin`).

| Collection | Purpose |
| :--- | :--- |
| `networks` | Provider networks (seeded from `DEFAULT_NETWORKS`, never bundle data) |
| `bundles` | Sellable bundles: `networkKey`, `capacity` (GB), `costPrice`, `sellingPrice`, `active`, `isPopular` |
| `orders` | One doc per order, keyed by reference (`ORD-GH-XXXXXXXX`) |
| `users` | Customer accounts (`passwordHash` = `salt:hex` scrypt) |
| `users/{id}/purchases` | Mirror of each user's orders for fast history |
| `admin_config/credentials` | Optional Firestore override for admin email/password/recovery phone |
| `admin_config/sms` | SMS settings: `senderId` override, `enabled` pause flag |
| `password_reset_tokens` | HMAC-hashed OTPs (scope, targetId, attempts, expiresAt) |
| `provider_state/dataflowgh` | Wallet balance snapshot, last update, provider alert |
| `provider_call_logs` | Masked audit log of every provider + SMS API call |
| `provider_rate_limits` | Minute/hour/day buckets enforcing DataflowGH API limits |

### Order lifecycle

```
PENDING_PAYMENT ──payment confirmed──▶ PAID ──▶ QUEUED ──▶ DELIVERING ──▶ DELIVERED
      │                                                        │
      └── expired/failed payment ──▶ FAILED / CANCELLED ◀──────┘
```

- `QUEUED`: provider rate-limited or transiently unavailable; drained by `/api/sweeper`.
- `DELIVERING`: accepted by provider, awaiting `GET /orders/{ref}` confirmation.
- `FAILED` / `CANCELLED`: terminal; eligible for customer refund request (paid orders only).
- Customer-facing status is simplified to **Pending / Delivered / Failed**; internal stages stay hidden.

Key order fields include `providerReference` / `providerOrderNumber` (provider-side IDs), `providerIdempotencyKey`, `deliveryAttempts`, `customerRefundStatus` (`NONE|REQUESTED|PENDING|REFUNDED|FAILED`), `providerRefundStatus`, `needsAdminAttention`, `isStuck`, `flagReason`, `customerMessage`, `logs[]` (full audit trail), and SMS-sent timestamps.

---

## 5. Core Flows

### Checkout (`POST /api/checkout`)
1. In-memory rate limit: **10 requests/min per IP** → `429` + `Retry-After: 60`.
2. Validate Ghana phones (`customerPhone` = payer wallet, `recipientPhone` = data recipient; both normalized to 10-digit `0…` format).
3. Resolve bundle + network from Firestore.
4. **Pre-payment availability check** — `provider.checkAvailability()` matches the bundle against live DataflowGH `/products` (60s cache). Unavailable → friendly error, no charge.
5. Create order `PENDING_PAYMENT` (guest or linked `userId`), initialize payment.
6. Paystack: returns `paymentUrl` → customer redirected to secure checkout (`charge.success` webhook or callback verify confirms). Mock gateway: auto-confirms immediately.

### Payment confirmation
- **Webhook** `POST /api/webhooks/paystack`: verifies `x-paystack-signature` (HMAC-SHA512 of raw body), handles `charge.success` and `refund.processed`/`refund.failed`.
- **Callback fallback**: `/order/[ref]` GET and `/api/user/orders` trigger `verifyAndSyncOrderPayment()` for stale pending orders.
- On confirmed payment → `processPaymentSuccess()` → status `PAID` → `fulfillOrder()` → purchase SMS (best-effort, never blocks delivery).

### Fulfillment (`fulfillOrder`)
1. Atomic Firestore claim (`deliveryDispatched`, `deliveryAttempts++`) — duplicate webhooks/retries cannot double-dispatch.
2. `provider.fulfillBundle()` → DataflowGH `POST /orders` with `productCode`, `recipientPhone`, `idempotencyKey`, `expectedPrice`.
3. Result mapping:
   - `COMPLETED` → `DELIVERED` + delivery SMS.
   - `processing`/`needs_review` → `DELIVERING` (+ admin flag on `needs_review`).
   - `RATE_LIMIT` / transient `SERVER_ERROR` → `QUEUED` (retried by sweeper under managed attempt-scoped idempotency keys).
   - `UNVERIFIED_RECIPIENT` → `FAILED` + automatic customer refund via gateway.
   - `TIMEOUT`/`NETWORK`/exhausted `SERVER_ERROR` → `FAILED` + `FULFILLMENT_AMBIGUOUS_ERROR` (safe retry with same key).
   - `AUTH`/`INSUFFICIENT_BALANCE`/`BAD_REQUEST`/`NOT_FOUND` → `FAILED` + admin flag with categorized reason.
4. Every provider call is logged to `provider_call_logs` (masked phone + masked API key, HTTP status, duration, friendly + internal message) and updates the `provider_state` wallet balance.

### Sweeper (`/api/sweeper`)
External cron hits `GET` or `POST /api/sweeper` every minute with `Authorization: Bearer <SWEEPER_TOKEN>` (or `x-sweeper-token`). Each sweep:
1. Polls up to 20 `DELIVERING` orders via provider status check.
2. Flags orders stuck > 30 min.
3. Drains up to ~20 `QUEUED` orders (matching DataflowGH's 20 orders/min limit), stopping early on rate-limit.

> `vercel.json` declares no cron — point any external scheduler (cron-job.org, UptimeRobot, etc.) at the endpoint. `SWEEPER_TOKEN` must be set or the route returns 500.

### Refunds
- **Customer**: request via `POST /api/orders/[ref]/refund` on a paid `FAILED` order → `REQUESTED` → admin approves in console → `refundCustomerViaGateway()` (Paystack refund) or `markCustomerManuallyRefunded()` (manual MoMo). `PENDING_PAYMENT`/delivered orders can't be refunded.
- **Provider**: DataflowGH auto-refunds failed orders to your DataflowGH wallet (`autoRefundedToWallet` → `providerRefundStatus: REFUNDED`).

---

## 6. API Reference

### Public
| Method | Route | Description |
| :--- | :--- | :--- |
| GET | `/api/health` | Firestore connectivity, doc counts, active provider/gateway names |
| GET | `/api/networks` | Active networks for the storefront |
| GET | `/api/bundles?network=KEY` | Sellable bundles (wholesale `costPrice` never exposed) |
| POST | `/api/checkout` | Create order + initialize payment (10/min/IP) |
| GET | `/api/orders/[ref]` | Public order status; triggers payment verify + reconcile |
| POST | `/api/orders/[ref]/refund` | Customer refund request (rate-limited per IP+ref) |
| POST | `/api/orders/[ref]/support` | Customer support report (rate-limited per IP+ref) |
| POST | `/api/webhooks/paystack` | Paystack webhook (HMAC-SHA512 signature required) |
| GET/POST | `/api/sweeper` | Queue drain + reconciliation (Bearer `SWEEPER_TOKEN`) |

### Customer auth (`/api/auth/*`)
| Method | Route | Description |
| :--- | :--- | :--- |
| POST | `/register` | Create account (name, email, phone, password ≥6) |
| POST | `/login` | Sign in — checks **admin credentials first**, then customers; sets the right session cookie |
| POST | `/logout` | Clear user session |
| POST | `/forgot-password` | Send 6-digit SMS OTP (works for customer and admin emails) |
| POST | `/reset-password` | Verify OTP + set new password (admin ≥8 chars, customer ≥6) |
| POST | `/change-password` | Change password (requires session + current password) |
| GET | `/api/user/me` | Current customer session |
| GET | `/api/user/orders` | Purchase history (triggers reconcile for unresolved orders) |

### Admin (`/api/admin/*`, all require `__mh_admin` cookie)
| Method | Route | Description |
| :--- | :--- | :--- |
| GET/POST | `/orders` | List orders (+reconcile on read); POST actions: `refund_customer`, `mark_customer_refunded`, `check_status`, `retry_fulfillment`, `resolve_support`, `resend_purchase_sms`, `resend_delivery_sms` |
| GET/POST/PATCH/DELETE | `/bundles` | Bundle CRUD with margin computation |
| GET/POST | `/provider` | Provider tools payload; POST actions: `refresh_balance`, `sync_products`, `toggle_sms`, `save_sender_id`, `check_sender_status`, `test_sms` |
| GET/POST | `/change-password` | Admin password + recovery phone management |
| POST | `/logout` | Clear admin session |

---

## 7. Authentication & Security

- **Passwords**: `scrypt` (Node `crypto`) with per-user random salt, stored as `salt:hex`, compared with `timingSafeEqual`.
- **Sessions**: HMAC-SHA256-signed, base64 payload cookies — `__mh_user_session` (30 days) for customers, `__mh_admin` (24h) for admins. Both `HttpOnly`, `SameSite=Lax`, `Secure` in production.
- **Admin login**: there is no separate `/admin/login` page — admins sign in through the main `/login` form; `verifyAdminCredentials()` checks Firestore `admin_config/credentials` first (allows password changes without redeploy), falling back to `ADMIN_EMAIL`/`ADMIN_PASSWORD` env vars.
- **Admin recovery**: forgot-password on the admin email sends an SMS OTP to `ADMIN_RECOVERY_PHONE` (requires mNotify configured).
- **Webhooks**: Paystack signature verified with HMAC-SHA512 + `timingSafeEqual` on the raw body.
- **Rate limiting**: checkout/refund/support use an in-memory sliding window (10/min/IP — best-effort on serverless cold starts); DataflowGH calls use a **Firestore-backed** limiter matching the provider's real quotas (see `.env.example`).
- **Data hygiene**: phones and API keys are masked (`024****456`, `sk_819b***955`) in all provider call logs; wholesale `costPrice` is never exposed on public endpoints.
- **Firestore rules**: every collection denies client access — the API layer is the only door.

---

## 8. Environment Variables

Copy `.env.example` → `.env` and fill in values. Full reference:

```ini
# ── App ──────────────────────────────────────
NEXT_PUBLIC_BRAND_NAME=MashaHub
NEXT_PUBLIC_BRAND_SUPPORT_PHONE=0256833650   # Used for WhatsApp/tel support links

# ── Firebase Firestore (required) ────────────
# Firebase Console → Project Settings → Service Accounts → Generate private key
FIREBASE_PROJECT_ID=your-firebase-project-id
FIREBASE_CLIENT_EMAIL=firebase-adminsdk-xxxx@your-project.iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
# OR paste entire JSON (raw or base64):
# FIREBASE_SERVICE_ACCOUNT_JSON=

# ── Auth ─────────────────────────────────────
ADMIN_EMAIL=admin@mashahub.com          # Env fallback; Firestore override wins once set
ADMIN_PASSWORD=change_me_in_production  # Env fallback only
ADMIN_RECOVERY_PHONE=0244000000         # SMS OTP target for admin password reset
ADMIN_SESSION_SECRET=<64-char hex>      # Signs __mh_admin cookie
USER_SESSION_SECRET=<32+ char random>   # Signs __mh_user_session + OTP hashes

# ── Data Provider: mock | dataflowgh | generic ──
DATA_PROVIDER=dataflowgh
DATAFLOWGH_API_KEY=dfgh_live_...
DATAFLOWGH_BASE_URL=https://www.dataflowgh.app/api/v1
DATAFLOWGH_TIMEOUT_MS=15000
DATAFLOW_LOW_BALANCE_GHS=50             # Admin low-balance alert threshold

# Provider rate limits (match DataflowGH quotas; override if plan changes)
DATAFLOW_LIMIT_PER_MIN=200
DATAFLOW_LIMIT_PER_HOUR=5000
DATAFLOW_LIMIT_PER_DAY=50000
DATAFLOW_LIMIT_ORDERS_PER_MIN=20
DATAFLOW_LIMIT_STATUS_PER_MIN=120
DATAFLOW_LIMIT_PRODUCTS_PER_MIN=60
DATAFLOW_LIMIT_BALANCE_PER_MIN=60

# Sweeper cron auth
SWEEPER_TOKEN=<long-random-token>

# Generic REST provider (only if DATA_PROVIDER=generic)
GENERIC_PROVIDER_URL=
GENERIC_PROVIDER_API_KEY=

# ── Payment Gateway: mock | paystack ─────────
PAYMENT_GATEWAY=paystack
PAYSTACK_SECRET_KEY=sk_live_...   # or sk_test_...
PAYSTACK_PUBLIC_KEY=pk_live_...

# ── SMS: mNotify Ghana v2 ────────────────────
MNOTIFY_API_KEY=your_mnotify_v2_api_key
MNOTIFY_SENDER_ID=MashaHub          # Fallback; admin can override in console
MNOTIFY_BASE_URL=https://api.mnotify.com
MNOTIFY_TIMEOUT_MS=6000
```

**Dev mode**: `DATA_PROVIDER=mock` + `PAYMENT_GATEWAY=mock` gives instant simulated fulfillment and auto-confirmed payments (recipient phones ending in `0000` simulate a telco rejection). `DATA_PROVIDER=datahubgh` in old order records transparently routes to the configured provider.

---

## 9. Firestore Setup & Seeding

1. Create a Firebase project, enable **Cloud Firestore** (production mode).
2. Deploy `firestore.rules` (Firebase Console → Firestore → Rules, or `firebase deploy`).
3. On first API call, `ensureCatalogSeeded()` auto-creates the 5 `networks` docs — **it never seeds bundles** (prices are yours to set).
4. Add bundles via **Admin → Bundles & Margins**, or use **Admin → Provider Tools → Sync Products & Costs** to import the DataflowGH catalog (new items import inactive until you set selling prices; unmatched items auto-deactivate).

---

## 10. Deployment (Vercel)

1. Push to GitHub/GitLab/Bitbucket.
2. Import into [vercel.com/new](https://vercel.com/new) — framework auto-detected as Next.js; default build (`next build`) works as-is.
3. Add **all** environment variables from §8 in Project → Settings → Environment Variables.
4. Deploy, then verify:
   - `GET /api/health` → `{ "ok": true, "db": "firestore_connected", ... }`
   - Sign in at `/login` with admin credentials → `/admin`.
5. Point an external cron at `GET /api/sweeper` with the `SWEEPER_TOKEN` bearer header (every 1 minute recommended).
6. In the Paystack dashboard, set the webhook URL to `https://<your-domain>/api/webhooks/paystack`.

---

## 11. Local Development

```bash
npm install
cp .env.example .env   # fill in Firebase + provider/gateway keys
npm run dev            # http://localhost:3000
```

- `npm run build` / `npm start` for production build.
- `npm run lint` for Next.js lint.
- `/api/health` is the quickest smoke test for Firestore connectivity.

---

## 12. Mobile Testing Checklist

Primary audience is Ghanaian Android users on 320–390px screens:

- [ ] No horizontal scroll at 320/360/390/768/1280px; content fits viewport.
- [ ] All inputs use `font-size: 16px` (prevents iOS auto-zoom); tap targets ≥ 44px.
- [ ] Phone prefix auto-detection switches network tabs correctly (incl. family-preserving behavior for `mtn_xpress`/`AT_BIGTIME`).
- [ ] Checkout modal works as bottom-sheet on mobile; sticky summary bar clears the bottom nav.
- [ ] Guest purchase → Paystack redirect → return to `/order/[ref]` → live polling to DELIVERED.
- [ ] Logged-in `/buy` requires session; `/dashboard` shows history, refund request, support report, reorder.
- [ ] Admin console: filter orders, approve refund, retry delivery, sync provider balance, toggle SMS, test SMS.
- [ ] Sweeper drains `QUEUED` orders within ~1 minute of cron tick.
