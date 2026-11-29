# MashaHub Ghana — Mobile-First Data Bundle Reselling Platform

A modern, mobile-first data bundle reselling platform for Ghana built entirely with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and **PostgreSQL via Prisma** (100% JavaScript/TypeScript — zero Python). Ready to deploy directly to Vercel with zero extra configuration.

Supports Ghana's three primary telecommunication networks:
- **MTN Ghana** (🟡 Brand Yellow)
- **Telecel Ghana** (🔴 Brand Red - formerly Vodafone)
- **AT Ghana** (🔵 Brand Blue - AirtelTigo)

---

## 📁 1. Project Structure

```text
c:\bundle\
│── package.json                 # Next.js scripts (postinstall: prisma generate, build)
│── tsconfig.json                # Strict TypeScript configuration
│── next.config.js               # Next.js build config (zero extra Vercel config)
│── tailwind.config.js           # Ghana telco colors & responsive breakpoints
│── postcss.config.js            # PostCSS configuration
│── .env.example                 # Environment template for production & local dev
│── .env                         # Local configuration
│── README.md                    # Complete documentation & test checklist
│
├── prisma/
│   ├── schema.prisma            # PostgreSQL schema (Network, Bundle, Order, AuditLog)
│   └── seed.js                  # Database seeder for Ghana networks and bundles
│
├── public/
│   ├── manifest.json            # PWA web app manifest for Ghanaian mobile users
│   └── icon.svg                 # Vector app icon
│
└── src/
    ├── app/
    │   ├── globals.css          # Mobile-first CSS, tap highlights & custom telco tabs
    │   ├── layout.tsx           # Mobile shell, viewport config & sticky navigation
    │   ├── page.tsx             # Interactive Home page (prefix detection, bundles, MoMo sheet)
    │   ├── order/
    │   │   └── [ref]/
    │   │       └── page.tsx     # Real-time order tracking & 4-step progress stepper
    │   ├── admin/
    │   │   ├── page.tsx         # Protected admin order dashboard & telco retry
    │   │   └── login/
    │   │       └── page.tsx     # Admin authentication portal
    │   └── api/
    │       ├── networks/
    │       │   └── route.ts     # GET active networks
    │       ├── bundles/
    │       │   └── route.ts     # GET bundles & live prices from endpoint
    │       ├── checkout/
    │       │   └── route.ts     # POST order with sliding-window rate limiter
    │       ├── orders/
    │       │   └── [ref]/
    │       │       └── route.ts # GET live order status & audit trail
    │       ├── webhooks/
    │       │   └── paystack/
    │       │       └── route.ts # POST HMAC-verified payment webhook
    │       └── admin/
    │           ├── login/
    │           │   └── route.ts # POST sets secure HttpOnly session cookie
    │           ├── logout/
    │           │   └── route.ts # POST clears session cookie
    │           └── orders/
    │               └── route.ts # GET/POST protected order management & retry
    │
    └── lib/
        ├── db.ts                # PrismaClient singleton
        ├── phone.ts             # Ghana mobile prefix detection & validation
        ├── format.ts            # Currency (GH₵) and data volume formatters
        ├── ref.ts               # Human-friendly order reference generator
        ├── rate-limit.ts        # In-memory sliding-window checkout rate limiter
        ├── admin-auth.ts        # Cryptographic session cookie signer & validator
        ├── order-service.ts     # Checkout, payment confirmation & fulfillment pipeline
        │
        ├── providers/           # Swappable Data Fulfillment Modules
        │   ├── types.ts         # DataProvider interface & ProviderResult
        │   ├── mock.ts          # Mock telco fulfillment simulation
        │   ├── hubtel.ts        # Hubtel Ghana Data Topup API
        │   ├── generic.ts       # Generic REST API provider adapter
        │   └── index.ts         # Factory pattern based on DATA_PROVIDER
        │
        └── gateways/            # Swappable Payment Gateway Modules
            ├── types.ts         # PaymentGateway interface & GatewayResult
            ├── mock.ts          # Mock MoMo USSD prompt push
            ├── paystack.ts      # Paystack Ghana Mobile Money & Card
            ├── hubtel.ts        # Hubtel Merchant checkout & direct debit
            └── index.ts         # Factory pattern based on PAYMENT_GATEWAY
```

---

## 🗄️ 2. Prisma Schema (`prisma/schema.prisma`)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model Network {
  id           Int      @id @default(autoincrement())
  code         String   @unique            // "mtn" | "telecel" | "at"
  name         String                       // "MTN Ghana"
  tagline      String   @default("")
  primaryColor String   @default("#FFCC00") @map("primary_color")
  prefixes     String   @default("")        // "024,054,055,059"
  displayOrder Int      @default(0)         @map("display_order")
  isActive     Boolean  @default(true)      @map("is_active")
  createdAt    DateTime @default(now())     @map("created_at")
  bundles      Bundle[]
  orders       Order[]

  @@map("networks")
}

model Bundle {
  id           Int      @id @default(autoincrement())
  networkId    Int      @map("network_id")
  code         String                       // "MTN-1GB-NOEXP"
  name         String                       // "1.0 GB Non-Expiry"
  dataAmountMb Int      @map("data_amount_mb")
  validity     String   @default("Non-Expiry")
  priceGhs     Decimal  @db.Decimal(10, 2) @map("price_ghs")
  costGhs      Decimal? @db.Decimal(10, 2) @map("cost_ghs")
  isPopular    Boolean  @default(false)     @map("is_popular")
  isActive     Boolean  @default(true)      @map("is_active")
  displayOrder Int      @default(0)         @map("display_order")
  createdAt    DateTime @default(now())     @map("created_at")

  network Network @relation(fields: [networkId], references: [id], onDelete: Cascade)
  orders  Order[]

  @@unique([networkId, code])
  @@map("bundles")
}

model Order {
  id                String    @id @default(cuid())
  reference         String    @unique @default(cuid())
  customerPhone     String    @map("customer_phone")
  recipientPhone    String    @map("recipient_phone")
  networkId         Int       @map("network_id")
  bundleId          Int       @map("bundle_id")
  amountGhs         Decimal   @db.Decimal(10, 2) @map("amount_ghs")
  status            String    @default("PENDING")   // PENDING | PAID | PROCESSING | COMPLETED | FAILED
  paymentGateway    String    @default("mock")       @map("payment_gateway")
  gatewayReference  String?   @map("gateway_reference")
  paidAt            DateTime? @map("paid_at")
  dataProvider      String    @default("mock")       @map("data_provider")
  providerReference String?   @map("provider_reference")
  fulfilledAt       DateTime? @map("fulfilled_at")
  failureReason     String?   @map("failure_reason")
  createdAt         DateTime  @default(now())        @map("created_at")
  updatedAt         DateTime  @updatedAt             @map("updated_at")

  network Network @relation(fields: [networkId], references: [id])
  bundle  Bundle  @relation(fields: [bundleId], references: [id])
  logs    AuditLog[]

  @@index([status])
  @@index([createdAt])
  @@map("orders")
}

model AuditLog {
  id        Int      @id @default(autoincrement())
  orderId   String   @map("order_id")
  event     String
  details   String?
  createdAt DateTime @default(now()) @map("created_at")

  order Order @relation(fields: [orderId], references: [id], onDelete: Cascade)

  @@index([orderId])
  @@map("audit_logs")
}
```

---

## ⚙️ 3. Environment Configuration (`.env.example`)

```ini
# App Branding
NEXT_PUBLIC_BRAND_NAME=MashaHub
NEXT_PUBLIC_BRAND_SUPPORT_PHONE=+233540000000

# Database: PostgreSQL (Vercel Postgres, Neon, Supabase, or AWS RDS)
DATABASE_URL=postgresql://user:password@host:5432/mashahub?sslmode=require

# Admin Authentication
ADMIN_USERNAME=admin
ADMIN_PASSWORD=change_me_in_production
ADMIN_SESSION_SECRET=e7b41b9d7f4547b7a66b8d2ef071e21b8c09a34191bbbbfa4e99f06e6761f712

# Swappable Providers: mock | hubtel | generic
DATA_PROVIDER=mock

# Hubtel Provider Credentials (when DATA_PROVIDER=hubtel)
HUBTEL_CLIENT_ID=
HUBTEL_CLIENT_SECRET=
HUBTEL_MERCHANT_ACCOUNT=

# Generic Provider Credentials (when DATA_PROVIDER=generic)
GENERIC_PROVIDER_URL=https://api.yourprovider.com/v1
GENERIC_PROVIDER_API_KEY=your_key

# Swappable Payment Gateways: mock | paystack | hubtel
PAYMENT_GATEWAY=mock

# Paystack Gateway Credentials (when PAYMENT_GATEWAY=paystack)
PAYSTACK_SECRET_KEY=sk_test_xxxxxxxxxxxxxxxxxxxxxxxx
PAYSTACK_PUBLIC_KEY=pk_test_xxxxxxxxxxxxxxxxxxxxxxxx
```

---

## 🚀 4. Vercel Zero-Config Deployment Steps

Deploying to Vercel requires zero custom scripts or configuration files:

1. **Push your repository to GitHub / GitLab / Bitbucket**:
   ```bash
   git add .
   git commit -m "feat: complete MashaHub Next.js Ghana platform"
   git push origin main
   ```

2. **Import Project into Vercel**:
   - Go to [vercel.com/new](https://vercel.com/new).
   - Select your Git repository.
   - Framework Preset will automatically detect **Next.js**.
   - Build Command: `prisma generate && next build` (already configured in `package.json`).
   - Output Directory: `.next` (default).

3. **Set Environment Variables in Vercel**:
   In the Vercel project settings, add:
   - `DATABASE_URL`: Your PostgreSQL connection string (or click **Storage → Create Database → Postgres** in Vercel for 1-click Vercel Postgres).
   - `ADMIN_USERNAME`: Your admin username.
   - `ADMIN_PASSWORD`: Your admin password.
   - `ADMIN_SESSION_SECRET`: A 64-character random string.
   - `DATA_PROVIDER`: `mock` (or `hubtel`).
   - `PAYMENT_GATEWAY`: `mock` (or `paystack`).
   - `PAYSTACK_SECRET_KEY` / `PAYSTACK_PUBLIC_KEY` (if using Paystack).

4. **Seed the Production Database**:
   From your local terminal connected to the production database:
   ```bash
   npx prisma db push
   node prisma/seed.js
   ```

5. **Deploy**:
   Click **Deploy**. Vercel will run `npm install`, execute `prisma generate`, and build your serverless Next.js bundle automatically.

---

## 🔒 5. Key Architecture Features

### A. Rate-Limiting Checkout
- Implemented via `src/lib/rate-limit.ts` and enforced in `POST /api/checkout`.
- Tracks IP addresses (`x-forwarded-for` / `x-real-ip`) over a sliding 60-second window.
- Limits users to 10 checkout requests per minute, returning **HTTP 429 Too Many Requests** with `Retry-After: 60` header when exceeded.

### B. Swappable Provider & Gateway Architecture
- **Data Providers (`src/lib/providers/`)**:
  - Implements `DataProvider` interface (`fetchBundles`, `fulfillBundle`, `checkStatus`).
  - Switching between `mock`, `hubtel`, or `generic` is handled by changing `DATA_PROVIDER` in `.env`.
- **Payment Gateways (`src/lib/gateways/`)**:
  - Implements `PaymentGateway` interface (`initializePayment`, `verifyPayment`).
  - Switching between `mock`, `paystack`, or `hubtel` is handled by changing `PAYMENT_GATEWAY` in `.env`.

### C. Admin Auth with Secure Session Cookies
- Admin routes (`/admin`) and endpoints (`/api/admin/orders`) are protected by `src/lib/admin-auth.ts`.
- Uses an encrypted HMAC-SHA256 signature over a base64 session payload.
- Stored in a strict **`HttpOnly`**, **`SameSite=Lax`**, **`Secure`** (in production), and `Path=/` cookie (`__mh_admin`).
- Allows operators to view orders, filter by status, and trigger 1-click manual telco fulfillments.

---

## 📱 6. Mobile Testing Checklist (320px / 360px / 390px / 768px / 1280px)

Use this checklist across all device breakpoints to verify styling, responsiveness, touch usability, and payment flows:

### Breakpoint Verification Matrix

| Test Item | 320px (iPhone SE 1st Gen) | 360px (Standard Ghana Android) | 390px (iPhone 12/13/14/15) | 768px (iPad / Tablet) | 1280px (Desktop / Laptop) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **No Horizontal Scroll** | No overflow; all content fits within viewport | Zero horizontal scroll | Zero horizontal scroll | Centered shell (`max-w-xl`) | Centered shell (`max-w-xl`) |
| **Header Branding** | Logo, "MashaHub", and "GH 🇬🇭" badge visible | Fully aligned | Fully aligned | Balanced spacing | Centered top bar |
| **Network Tabs** | 3 buttons side-by-side without label truncation | Spaced cleanly | Spaced cleanly | Crisp touch targets | Fits max container |
| **Bundle Cards Grid** | 2-column grid; price & volume legible | 2-column grid | 2-column grid | 2-column grid | 2-column grid |
| **Sticky Summary Bar** | Fixes to bottom, above touch area | Floating cleanly | Clears home bar | Centered at bottom | Centered at bottom |
| **Checkout Modal** | Bottom sheet opens at full width | Full-width sheet | Rounded sheet | Centered dialog | Centered dialog |

### Functional & Flow Checklist

1. **Touch Targets & Input Sizing:**
   - [ ] Inputs have `font-size: 16px` to prevent unwanted iOS Safari auto-zoom on focus.
   - [ ] All network tabs, bundle cards, and checkout buttons meet the minimum touch target requirement of $\ge 48 \times 48\text{px}$.
   - [ ] Active tab states display distinct branding glows: MTN (Yellow), Telecel (Red), and AT (Blue).

2. **Ghana Telco Prefix Auto-Detection:**
   - [ ] Typing `024...`, `054...`, `055...`, or `059...` automatically switches to MTN and displays the detection pill.
   - [ ] Typing `020...` or `050...` switches to Telecel Ghana.
   - [ ] Typing `027...`, `026...`, `056...`, or `057...` switches to AT Ghana.
   - [ ] Strips non-digit characters and normalizes international numbers (e.g. `+233 24 412 3456` → `0244123456`).

3. **Rate-Limiting Verification:**
   - [ ] Submitting more than 10 checkout attempts within 60 seconds triggers HTTP 429 with error message: *"Too many checkout attempts. Please wait a minute before trying again."*

4. **MoMo Payment & Tracking Pipeline:**
   - [ ] Tapping "Buy Bundle" opens the bottom sheet with prefilled recipient and MoMo prompt reminder.
   - [ ] Toggling "MoMo wallet is the same as recipient number" allows specifying an alternate payment phone.
   - [ ] In `mock` gateway mode, payment auto-confirms and redirects to `/order/[reference]`.
   - [ ] The order status page updates live via background polling through the 4-step stepper (*Initiated → Payment Confirmed → Telco Delivery → Active*).

5. **Admin Security:**
   - [ ] Accessing `/admin` while unauthenticated immediately redirects to `/admin/login`.
   - [ ] Entering valid admin credentials sets the secure `HttpOnly` session cookie.
   - [ ] Admin dashboard displays live orders and allows retrying any failed order with 1 click.
