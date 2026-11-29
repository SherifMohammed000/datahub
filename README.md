# DataHub Ghana — Mobile-First Data Bundle Reselling Platform

A production-ready, mobile-first data bundle reselling platform for Ghana built with **Python Flask**, **SQLite (PostgreSQL-ready with SQLAlchemy)**, **HTML5 + Tailwind CSS**, and **minimal vanilla JavaScript**.

Supports the three major Ghanaian telecommunication networks:
- **MTN Ghana** (🟡 Brand Yellow)
- **Telecel Ghana** (🔴 Brand Red - formerly Vodafone)
- **AT Ghana** (🔵 Brand Blue - AirtelTigo)

Both **Data Fulfillment Providers** and **Payment Gateways** are built with modular abstractions (`providers/` and `gateways/`) so either can be swapped via configuration without touching business logic.

---

## 📁 Project Structure

```text
c:\bundle\
│── app.py                    # Flask application factory, web routes, and API endpoints
│── config.py                 # App configuration (SQLite / PostgreSQL, provider/gateway selection)
│── models.py                 # SQLAlchemy models (Network, Bundle, Order, AuditLog)
│── extensions.py             # Shared extensions (SQLAlchemy instance)
│── seeds.py                  # Database seeder for Ghana telcos & initial bundle catalogue
│── requirements.txt          # Python dependencies
│── .env.example              # Environment variables template
│── .env                      # Local environment configuration
│── test_app.py               # Automated test suite (7 tests: models, endpoints, modules)
│
├── providers/                # Pluggable Data Fulfillment Providers
│   ├── __init__.py           # Factory returning configured provider (Mock, Hubtel, Generic)
│   ├── base.py               # Abstract BaseDataProvider interface & ProviderResult dataclass
│   ├── mock_provider.py      # Simulated Ghana telco fulfillment (MTN, Telecel, AT)
│   ├── hubtel_provider.py    # Hubtel Ghana Data Topup API integration
│   └── generic_provider.py   # Generic REST JSON bundle provider adapter
│
├── gateways/                 # Pluggable Payment Gateways (Ghana MoMo & Cards)
│   ├── __init__.py           # Factory returning configured gateway (Mock, Paystack, Hubtel)
│   ├── base.py               # Abstract BasePaymentGateway interface & GatewayResult dataclasses
│   ├── mock_gateway.py       # Simulated MoMo USSD push prompt & auto-approval
│   ├── paystack_gateway.py   # Paystack Ghana MoMo & Card gateway (GHS / pesewas)
│   └── hubtel_gateway.py     # Hubtel Merchant checkout & direct debit gateway
│
├── services/
│   ├── __init__.py
│   └── order_service.py      # Business coordinator (phone validation, orders, payments, dispatch)
│
├── static/
│   ├── css/
│   │   └── style.css         # Mobile-first tap highlights, brand glows, bottom sheet drawer
│   └── js/
│       └── app.js            # Minimal vanilla JS: prefix detection, dynamic prices, checkout modal
│
└── templates/
    ├── base.html             # Mobile-first base layout (viewport tags, Tailwind, navbar)
    ├── index.html            # Home page: network selector, dynamic bundle list, checkout modal
    ├── order_status.html     # Real-time order tracking & 4-step delivery progress stepper
    └── admin.html            # Mobile-friendly transaction inspection dashboard
```

---

## 🚀 Setup & Quickstart

### 1. Prerequisites
- Python 3.10+ (Tested on Python 3.15)
- Git (optional)

### 2. Install Dependencies
```bash
cd c:\bundle
pip install -r requirements.txt
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
Default `.env` settings come pre-configured for local testing using SQLite, Mock Payment Gateway, and Mock Data Provider.

### 4. Initialize Database & Seed Ghana Telcos
```bash
python seeds.py
```
This automatically sets up `datahub.db` and populates MTN Ghana, Telecel Ghana, and AT bundles.

### 5. Run the Application
```bash
python app.py
```
Open your mobile browser or desktop browser in responsive mobile mode at:
```text
http://127.0.0.1:5000
```

---

## 🗄️ Database: Switching to PostgreSQL

The database layer is built using SQLAlchemy ORM with portable types. Switching from SQLite to PostgreSQL takes only two steps:

1. Install the PostgreSQL driver:
   ```bash
   pip install psycopg2-binary
   ```
2. Update `DATABASE_URL` in your `.env` file:
   ```ini
   DATABASE_URL=postgresql://username:password@localhost:5432/datahub_ghana
   ```
   *Note: If hosted on Heroku, Render, or Railway, URLs starting with `postgres://` are automatically normalized to `postgresql://` in `config.py`.*

---

## 🔌 Swapping Providers & Payment Gateways

The system follows a strict Strategy / Factory pattern. You can switch either module at any time by updating the `.env` file without changing code:

### Data Providers (`DATA_PROVIDER`)
- **`mock`** (Default): Local testing without incurring telco airtime costs. Numbers ending in `0000` trigger simulated failures.
- **`hubtel`**: Hubtel Ghana Topup API. Requires:
  ```ini
  DATA_PROVIDER=hubtel
  HUBTEL_CLIENT_ID=your_client_id
  HUBTEL_CLIENT_SECRET=your_client_secret
  HUBTEL_MERCHANT_ACCOUNT_NUMBER=your_account_number
  ```
- **`generic`**: Any custom third-party REST API reseller. Requires:
  ```ini
  DATA_PROVIDER=generic
  GENERIC_PROVIDER_URL=https://api.yourprovider.com/v1
  GENERIC_PROVIDER_API_KEY=your_key
  ```

### Payment Gateways (`PAYMENT_GATEWAY`)
- **`mock`** (Default): Simulates MoMo USSD prompt push with instant verification.
- **`paystack`**: Paystack Ghana Mobile Money & Card gateway. Requires:
  ```ini
  PAYMENT_GATEWAY=paystack
  PAYSTACK_SECRET_KEY=sk_live_xxxx...
  PAYSTACK_PUBLIC_KEY=pk_live_xxxx...
  ```
- **`hubtel`**: Hubtel Online Checkout & Direct Receive Mobile Money. Requires:
  ```ini
  PAYMENT_GATEWAY=hubtel
  HUBTEL_CLIENT_ID=your_client_id
  HUBTEL_CLIENT_SECRET=your_client_secret
  HUBTEL_MERCHANT_ACCOUNT_NUMBER=your_account_number
  ```

---

## 🧪 Running Automated Tests

Run the full automated test suite (7 unit & integration tests):
```bash
python test_app.py
```
Tests cover:
- Ghana phone number prefix detection (`024` -> MTN, `020` -> Telecel, `027` -> AT)
- Phone validation and sanitation
- REST API endpoints (`/api/networks`, `/api/bundles`, `/api/order/create`, `/api/order/status/<ref>`)
- Order state transition pipeline (Pending -> Paid -> Processing -> Completed)
- Provider and Gateway interface compliance

---

## 📱 Mobile Testing Checklist

Use this checklist to verify mobile responsiveness, UX, and payment flows before deploying:

### 1. Viewport & Touch Optimization
- [ ] **Viewport Meta Tag:** Verify `<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">` is present.
- [ ] **No Horizontal Scroll:** Check that page width never exceeds screen width on 320px (iPhone SE), 375px (iPhone 12/13), 390px, and 412px (Samsung Galaxy).
- [ ] **Touch Target Sizing:** Ensure all interactive elements (network tabs, bundle cards, buttons) have a minimum tap area of 48×48px.
- [ ] **Font Zoom Prevention:** Verify input font sizes are at least 16px to prevent iOS Safari from auto-zooming when focusing on the phone number field.
- [ ] **Safe Area Insets:** Check home indicator safe area padding (`viewport-fit=cover`, bottom padding) on modern iPhones and Android edge-to-edge screens.

### 2. Network Selection & Auto-Prefix Detection
- [ ] **Manual Tab Switching:** Tapping MTN (Yellow), Telecel (Red), or AT (Blue) loads the corresponding bundles dynamically from `/api/bundles?network=...`.
- [ ] **Auto-Detection for MTN:** Typing `024...`, `054...`, `055...`, or `059...` automatically selects MTN and updates the detection badge.
- [ ] **Auto-Detection for Telecel:** Typing `020...` or `050...` automatically switches to Telecel Ghana.
- [ ] **Auto-Detection for AT:** Typing `027...`, `057...`, `026...`, or `056...` automatically switches to AT Ghana.
- [ ] **Sanitization:** Entering phone numbers with spaces (e.g. `024 412 3456`) or international prefix `+233244123456` properly normalizes to `0244123456`.

### 3. Performance & Network Simulation
- [ ] **Fast 3G / Slow 4G Throttling:** Test using Chrome DevTools "Network Throttling" at Slow 3G / Fast 3G:
  - Bundle list shows sleek loading spinner without UI layout shifts.
  - Minimal JS (< 10 KB) loads and executes within 300ms.
- [ ] **Client Caching:** Bundles for already visited tabs are cached in memory so re-clicking MTN/Telecel/AT is instantaneous without redundant network trips.

### 4. Mobile Money (MoMo) Checkout Flow
- [ ] **Bundle Selection Bar:** Tapping any bundle displays the sticky bottom summary bar with bundle volume and price.
- [ ] **Validation Check:** Tapping "Buy Bundle" without a 10-digit phone highlights the input field in red.
- [ ] **Modal / Bottom Sheet:** Displays recipient, total payable amount in GH₵, and clear USSD approval instructions.
- [ ] **Recipient vs Payer Wallet:** Toggling off "Same as recipient" exposes the payer phone field for third-party gifts.
- [ ] **Live Status Tracking:** Polling updates order status from `PENDING` -> `PAID` -> `PROCESSING` -> `COMPLETED` without manual page reload.
