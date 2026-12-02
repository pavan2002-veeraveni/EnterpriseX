# EnterpriseX – Complete Project Documentation

**EnterpriseX – Integrated Finance, Procurement, Inventory & Sales ERP**  
Version `1.0.0` | Repository: `https://github.com/pavan2002-veeraveni/EnterpriseX.git`  
Live Deployment: `https://enterprisex-xi.vercel.app` (Vercel Services Beta + Neon Postgres)

---

## 1. Project Overview

EnterpriseX is a full-stack, transactional Enterprise Resource Planning (ERP) platform designed to connect purchasing, vendor management, goods receipt, warehouse inventory, sales orders, three-way invoice matching, double-entry General Ledger (GL) accounting, multi-step approvals, and financial analytics under a single consistent data model.

### Core Business Modules
- **Authentication & User Access:** Registration (`/signup`), login (`/login`), JWT + rotating refresh tokens, DB-backed RBAC (`resource:action`), branch/warehouse scoping, and monetary approval limits (`UserApprovalLimit`).
- **Organization & Master Data:** Multi-tenant Organizations, Branches, Departments, Warehouses, Vendors, Customers, Product Categories, and Products.
- **Procurement:** Purchase Requisitions (PR) → PR Approval → PR-to-PO Conversion → Purchase Orders (PO) → Approval → Send to Vendor → Goods Receipts (GRN).
- **Inventory & Warehouse Control:** Real-time `StockBalance` with optimistic `version` concurrency, Weighted Average Cost (WAC), `StockReservation` for approved Sales Orders, inter-warehouse `StockTransfer`, and immutable `StockMovement` ledger.
- **Sales & Fulfillment:** Sales Orders (SO) → Stock Availability & Reservation → Order Fulfillment (`SALE_OUT`) → Automated Sales Invoice & COGS GL Journal Posting.
- **Finance & General Ledger:** Chart of Accounts, Financial Periods (`OPEN`/`CLOSED`), Tax Configurations, Double-Entry Journal Entries (`POST`/`REVERSE` with DB immutability triggers), Vendor & Customer Invoices with Three-Way Matching (`PO ↔ GRN ↔ Invoice`), `IdempotencyRecord` duplicate prevention, Payment Allocations, Trial Balance, and Profit & Loss.
- **Integrations, Analytics & Audit Trail:** HMAC-SHA256 Vendor Webhooks, Multer document uploads, BullMQ notifications (`email-notifications`), balanced accounting batch import, immutable `AuditLog` / `LoginAudit` trail, and a dedicated Python FastAPI analytics/reconciliation microservice.

> **Domain Scope Note:** EnterpriseX is scoped to Finance, Procurement, Inventory, and Sales. HR modules such as Payroll, Leave Management, and Attendance tracking are outside this project scope and absent from the database schema.

---

## 2. Technology Stack & Service Boundaries

| Layer | Technology | Responsibility & Boundaries |
|---|---|---|
| **Frontend (`frontend/`)** | Next.js 14 App Router, React 18, TypeScript, Tailwind CSS, TanStack Query, Redux Toolkit, React Hook Form + Zod, Recharts, Lucide React | User interface, client/server state, form validation, permission-filtered navigation, light/dark mode, and dashboard charts. Calls Express via `/api/v1` (same-origin on Vercel, `:4000` locally). |
| **Core Backend (`backend/`)** | Node.js 20+, Express.js, TypeScript, Prisma ORM, Zod, `bcryptjs`, `jsonwebtoken`, Multer, Winston, BullMQ | **Authoritative business owner.** Executes all writes, state transitions, RBAC checks, decimal financial math (`Prisma.Decimal`), atomic `$transaction` blocks, GL posting, and audit logging. |
| **Analytics Service (`analytics-service/`)** | Python 3.11+, FastAPI, Pydantic v2, `asyncpg`, Pandas, `structlog` | **Read-only analytics & deterministic finance validation.** Computes journal balance validation (`Decimal`), exclusive/inclusive/stacked taxes, Trial Balance, P&L, KPI dashboards, CSV/JSON exports, and period reconciliation without mutating transactional ERP tables. |
| **Primary Database** | PostgreSQL 16/18 (Local / Docker) & Neon Postgres (Vercel) | Single system of record using UUID primary keys, `NUMERIC(18,4)` monetary precision, `CHECK` constraints, and PostgreSQL immutability triggers. |
| **Cache & Async Queues** | Redis 7 + BullMQ (`notifications`, `reports`, `integrations`, `alerts`) | Asynchronous job queueing with exponential backoff (`5` attempts) in Docker/local Redis setups. Gracefully skipped when Redis is unconfigured in local dev or serverless environments. |
| **Edge, Proxy & CI/CD** | Vercel Services (Beta), Docker / Docker Compose, Nginx, Prometheus, GitHub Actions | Multi-container local/VM deployment via Docker + Nginx, live serverless hosting via `vercel.json`, and 5-job automated CI + tag-triggered CD. |

### Architecture Diagram

```mermaid
flowchart LR
  User["Browser / Client"] -->|"HTTPS / HTTP"| Edge["Nginx (Docker/VM) or Vercel Services"]
  Edge -->|"/*"| FE["Next.js 14 Frontend (:3000)"]
  Edge -->|"/api/* & /health"| BE["Express API (:4000)"]
  Edge -->|"/analytics/*"| PY["FastAPI Analytics (:8000)"]
  BE -->|"Prisma ORM (Read/Write)"| PG["PostgreSQL / Neon DB"]
  PY -->|"asyncpg (Read-Only)"| PG
  BE -->|"BullMQ Enqueue"| RD["Redis 7 (:6379)"]
  RD -->|"Consume Jobs"| WK["BullMQ Worker (worker.ts)"]
```

---

## 3. Repository Structure

```text
EnterpriseX/
├── frontend/                     # Next.js 14 App Router web application
│   ├── src/
│   │   ├── app/(auth)/           # Public auth pages (/login, /signup)
│   │   ├── app/(dashboard)/      # Protected ERP pages (dashboard, finance, procurement, inventory, sales, vendors, invoices, approvals, reports, admin)
│   │   ├── components/           # Sidebar, TopBar, Toaster, shared UI primitives
│   │   ├── features/             # Auth (LoginForm, SignupForm, auth.slice) & Dashboard (DashboardContent)
│   │   ├── lib/api.ts            # Axios client with automatic refresh-token rotation
│   │   └── store/                # Redux Toolkit store (auth, ui theme/sidebar)
│   └── tests/                    # Vitest + RTL unit tests & Playwright E2E (tests/e2e/erp-flow.spec.ts)
├── backend/                      # Express.js REST API & Prisma schema
│   ├── prisma/
│   │   ├── schema.prisma         # 48 Prisma models with Neon/Docker binaryTargets
│   │   ├── migrations/           # init + integrity_constraints (CHECKs & triggers)
│   │   └── seed.ts               # Idempotent synthetic data & full 6-role RBAC permission matrix
│   ├── src/
│   │   ├── index.ts              # Vercel Serverless Express default export entrypoint
│   │   ├── server.ts             # Standalone HTTP server + BullMQ bootstrap (Docker / Local)
│   │   ├── app.ts                # Express app factory & /api/v1 router mounting (25 modules)
│   │   ├── config/               # Zod env config, Winston logger, OpenAPI 3.0 swagger.ts
│   │   ├── common/               # decimal.ts, accounting.ts, audit.ts, errors.ts, response.ts, pagination.ts
│   │   ├── middleware/           # authenticate, authorize, validate, rateLimiter, errorHandler, requestId
│   │   ├── jobs/                 # BullMQ queues & worker.ts
│   │   └── modules/              # auth, users, organizations, branches, departments, warehouses, vendors, customers, products, procurement, inventory, sales, invoices, payments, finance, approvals, reporting, audit, integrations
│   └── tests/                    # Jest unit, Supertest API contract, incident & PostgreSQL DB integration suites
├── analytics-service/            # Python FastAPI analytics & validation microservice
│   ├── app/
│   │   ├── main.py               # FastAPI app + CORS + timing/request-ID middleware
│   │   ├── api/                  # health, finance_processing, finance_reports, procurement_reports, inventory_reports, sales_reports, kpi_reports
│   │   ├── calculations/         # Decimal journal_validator & tax_calculator (single + stacked)
│   │   ├── core/                 # Pydantic config, asyncpg fetch_all, constant-time X-API-Key guard
│   │   └── schemas/              # Pydantic v2 input/output contracts
│   └── tests/                    # Pytest unit, API, 1,000-line <250ms benchmark, and live DB report tests
├── infrastructure/               # Nginx HTTP/TLS configs, dev cert generator, pg_dump backups, Prometheus config
├── docs/                         # ER diagram, analytics metric definitions, incident simulations
├── postman/                      # 7-folder Postman collection (EnterpriseX.postman_collection.json)
├── .github/workflows/            # ci.yml (5-job pipeline) & cd.yml (v* release artifacts)
├── docker-compose.yml            # Local/dev multi-service stack
├── docker-compose.prod.yml       # Production overlay (closes direct DB/Redis ports, adds TLS Nginx & Prometheus)
└── vercel.json                   # Vercel Services multi-runtime configuration (frontend + backend + analytics)
```

---

## 4. Database Architecture & Integrity Guarantees

PostgreSQL stores all authoritative state via [schema.prisma](file:///c:/Users/chinn/Downloads/EnterpriseX/backend/prisma/schema.prisma) and two SQL migrations ([20261202000000_init](file:///c:/Users/chinn/Downloads/EnterpriseX/backend/prisma/migrations/20261202000000_init/migration.sql) and [20261202000001_integrity_constraints](file:///c:/Users/chinn/Downloads/EnterpriseX/backend/prisma/migrations/20261202000001_integrity_constraints/migration.sql)). Full table relationships are charted in [er_diagram.md](file:///c:/Users/chinn/Downloads/EnterpriseX/docs/database/er_diagram.md).

### Key Data Models by Domain
- **Organization & RBAC:** `Organization`, `Branch`, `Department`, `Warehouse`, `User`, `Role`, `Permission`, `UserRole`, `RolePermission`, `UserApprovalLimit`, `RefreshToken`, `LoginAudit`.
- **Master Data & Inventory:** `Vendor`, `VendorContact`, `VendorAddress`, `VendorDocument`, `Customer`, `ProductCategory`, `Product`, `StockBalance`, `StockMovement`, `StockReservation`, `StockTransfer`, `StockTransferItem`.
- **Procurement & Sales:** `PurchaseRequisition`, `PurchaseRequisitionItem`, `PurchaseOrder`, `PurchaseOrderItem`, `GoodsReceipt`, `GoodsReceiptItem`, `SalesOrder`, `SalesOrderItem`.
- **Finance & Governance:** `Invoice`, `InvoiceItem`, `Payment`, `PaymentAllocation`, `ChartOfAccount`, `FinancialPeriod`, `JournalEntry`, `JournalEntryLine`, `TaxConfiguration`, `ApprovalWorkflow`, `ApprovalWorkflowStep`, `ApprovalRequest`, `ApprovalAction`, `AuditLog`, `IdempotencyRecord`, `IntegrationLog`, `BackgroundJobRecord`.

### Database-Level Enforcement (`20261202000001_integrity_constraints`)
- **Stock Non-Negativity:** `CHECK ("quantityOnHand" >= 0)` and `CHECK ("quantityReserved" >= 0)` on `stock_balances`.
- **Journal Line Sanity:** `CHECK` constraints ensuring `debitAmount >= 0`, `creditAmount >= 0`, and no line carries both positive debit and credit simultaneously.
- **Immutability Triggers (`BEFORE UPDATE OR DELETE`):** PostgreSQL trigger functions reject any attempt to mutate or delete a posted `journal_entries` record or any `stock_movements` ledger row directly in SQL.

---

## 5. Authentication, Signup & Security Controls

### Self-Service Registration & Login
- **Signup Page (`/signup` -> `POST /api/v1/auth/register`):**
  - Validates `firstName`, `lastName`, lowercase `email`, strong `password` (`>= 8` characters with uppercase, lowercase, and numeric digit), and `confirmPassword` match on both client (`SignupForm.tsx`) and server (`registerSchema`).
  - Checks email uniqueness (`409 Conflict` if registered).
  - Creates the user inside an atomic `prisma.$transaction`, links them to the active organization (`EX-CORP`) and default branch (`HQ`), and strictly assigns the least-privilege `SALES_USER` role on the server (ignoring any client-supplied roles or organization IDs).
  - Records `LoginAudit` and `AuditLog` (`action: 'SIGNUP'`), issues JWT access + refresh tokens (`201 Created`), and navigates to `/dashboard`.
- **Login & Token Lifecycle (`POST /api/v1/auth/login`, `/refresh`, `/logout`):**
  - Verifies bcrypt password hash (`BCRYPT_ROUNDS`, default `12`; seeded users hashed at `10`).
  - Signs short-lived `15m` HS256 JWT access tokens (`JWT_SECRET`) and `7d` SHA-256 hashed refresh tokens stored in `refresh_tokens` with single-use rotation and server-side revocation on `/logout` or `/change-password`.

### Authorization & Defense in Depth
- **DB-Verified RBAC (`authorize(...permissions)`):** Queries active `UserRole` and `RolePermission` records in PostgreSQL per request (`ERP_ADMIN` role grants full access within the user's organization).
- **Multi-Tenant Isolation:** Every query scopes by `req.user!.orgId`; cross-organization requests return `403 Forbidden` or `404 Not Found`.
- **Monetary Approval Limits (`enforceApprovalLimit`):** Enforces per-user monetary thresholds (`user_approval_limits`, e.g., `$50,000` for `DEPARTMENT_MANAGER` on POs), blocking excess approvals with `422 APPROVAL_LIMIT_EXCEEDED`.
- **Warehouse / Branch Scoping (`enforceWarehouseBranchScope`):** Verifies branch ownership before inventory adjustments, goods receipts, stock transfers, or order fulfillment.
- **Webhook & Service Security:** Vendor webhooks (`/api/v1/integrations/webhooks/vendor`) validate HMAC-SHA256 signatures using length-checked `crypto.timingSafeEqual` (`401` on invalid signatures). FastAPI endpoints enforce constant-time `X-API-Key` comparison (`app/core/security.py`). Audit logging automatically redacts sensitive fields (`password`, `token`, `secret`).
- **Residual Production Hardening Tracked in [SECURITY_AUDIT.md](file:///c:/Users/chinn/Downloads/EnterpriseX/SECURITY_AUDIT.md):** Refresh tokens currently persist in browser `localStorage` to support cross-port local development (`SEC-09`); moving to `httpOnly; Secure; SameSite=Strict` cookies and adding a Redis `jti` blocklist for instant <15m access token revocation (`SEC-13`) are documented for production hardening.

### Seeded Roles & Demo Accounts
All synthetic accounts are created by [seed.ts](file:///c:/Users/chinn/Downloads/EnterpriseX/backend/prisma/seed.ts):

| Role | Email | Password | Primary Scope |
|---|---|---|---|
| `ERP_ADMIN` | `admin@enterprisex.com` | `Admin@123456` | Full ERP + User/Org Admin |
| `FINANCE_OFFICER` | `finance@enterprisex.com` | `Finance@1234` | Accounts, Journals, Invoices, Payments, Reports |
| `PROCUREMENT_OFFICER` | `procurement@enterprisex.com` | `Procure@1234` | Vendors, PRs, POs, GRNs |
| `WAREHOUSE_OPERATOR` | `warehouse@enterprisex.com` | `Warehouse@12` | Inventory, Stock Transfers, GRN Verification |
| `SALES_USER` | `sales@enterprisex.com` | `Sales@123456` | Customers, Sales Orders, Inventory Read, Reports (also assigned on `/signup`) |
| `DEPARTMENT_MANAGER` | `manager@enterprisex.com` | `Manager@1234` | Approvals (`$50,000` PO limit), Reports |

---

## 6. Core Business Workflows

1. **Purchase-to-Pay & Three-Way Matching:**
   `PurchaseRequisition (DRAFT -> PENDING_APPROVAL -> APPROVED)` → `/convert-to-po` → `PurchaseOrder (APPROVED -> SENT_TO_VENDOR)` → `POST /goods-receipts` (guards against over-receipt, updates `StockBalance` weighted average cost, creates `PURCHASE_IN` `StockMovement`, and posts Inventory Debit / GRNI Credit GL journal) → `POST /invoices` (`PURCHASE` type enforces **Three-Way Match** linking `threeWayMatchId: "3WM-..."` against PO and GRN quantities, rejecting unreceived or over-invoiced lines with `422`) → `POST /invoices/:id/post` (GL posting) → `POST /payments` (clears AP).
2. **Order-to-Cash & Stock Reservation:**
   `SalesOrder (DRAFT -> PENDING_APPROVAL -> APPROVED)` creates `ACTIVE` `StockReservation` rows inside a transaction → `POST /sales-orders/:id/fulfill` verifies stock availability, consumes reservations, deducts `StockBalance` (`SALE_OUT`), creates a posted Sales `Invoice`, and generates both Revenue/AR and COGS/Inventory double-entry GL journals atomically.
3. **Double-Entry GL Accounting & Reversals:**
   `POST /journals` verifies `totalDebits == totalCredits` using `Prisma.Decimal` tolerance checks (`422` if unbalanced). `POST /journals/:id/post` enforces open `FinancialPeriod` status and locks the entry; corrections use `POST /journals/:id/reverse` to generate an inverse posted journal.
4. **Duplicate Invoice Idempotency & Rollback Recovery:**
   `POST /invoices` and `POST /purchase-orders` support `X-Idempotency-Key` persisted in `idempotency_records` (returning the original record on replay) plus composite uniqueness `(organizationId, invoiceNumber)`. Failed multi-step operations (`POST /integrations/accounting/import` with unbalanced lines, negative stock, or DB trigger violations) roll back cleanly via `prisma.$transaction`.

---

## 7. Frontend Routes & API Endpoints

### Frontend App Router Pages (21 Build Routes)
- **Public Auth:** `/login`, `/signup`
- **Dashboard & Finance:** `/dashboard`, `/finance`, `/invoices`, `/reports`, `/approvals`
- **Procurement & Vendors:** `/procurement` (POs), `/procurement/requisitions` (PRs), `/procurement/goods-receipts` (GRNs), `/vendors`
- **Inventory & Sales:** `/inventory` (balances & adjustments), `/inventory/ledger` (stock movements), `/sales` (orders), `/sales/customers`
- **Administration:** `/admin` (users & audit trail), `/admin/organization` (org, branches, departments, warehouses)

### Express API (`/api/v1`) & Swagger
Interactive Swagger UI is served at `/api/v1/docs` (spec at `/api/v1/docs/openapi.json`), alongside [API_DOCUMENTATION.md](file:///c:/Users/chinn/Downloads/EnterpriseX/API_DOCUMENTATION.md) and the 7-folder Postman collection at [EnterpriseX.postman_collection.json](file:///c:/Users/chinn/Downloads/EnterpriseX/postman/EnterpriseX.postman_collection.json).
- **Auth:** `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/profile`, `PATCH /auth/change-password`
- **Master & Admin:** `/users`, `/users/roles`, `/organizations`, `/branches`, `/departments`, `/warehouses`, `/vendors`, `/customers`, `/products`, `/products/categories`, `/audit-logs`
- **Transactions:** `/purchase-requisitions`, `/purchase-orders`, `/goods-receipts`, `/inventory/balances`, `/inventory/alerts/low-stock`, `/inventory/adjust`, `/stock-ledger`, `/stock-transfers`, `/sales-orders`, `/invoices`, `/payments`, `/accounts`, `/accounts/taxes`, `/journals`, `/financial-periods`, `/approvals`
- **Reporting & Integrations:** `/reports/dashboard|trial-balance|profit-loss|export/:type`, `/integrations/logs`, `/integrations/notifications/email`, `/integrations/documents`, `/integrations/vendors/sync-po/:poId`, `/integrations/webhooks/vendor`, `/integrations/accounting/import`

### Python FastAPI Analytics (`/analytics/api/v1` on Vercel / `:8000` locally)
Interactive OpenAPI docs at `/docs` (`X-API-Key` required on `/api/v1/*`):
- **Finance Processing:** `POST /api/v1/finance/validate-journal`, `POST /api/v1/finance/calculate-tax`, `POST /api/v1/finance/reconcile` (in-memory batch or live Postgres `journal_entries` query), `POST /api/v1/finance/export` (`csv`/`json`)
- **Live PostgreSQL Reports:** `GET /api/v1/reports/finance/trial-balance`, `/finance/profit-loss`, `/procurement/summary`, `/inventory/valuation`, `/sales/summary`, `/kpi/executive-dashboard`

---

## 8. Running & Deploying EnterpriseX

### A. Live Vercel Production Environment
- **URL:** `https://enterprisex-xi.vercel.app` (configured via [vercel.json](file:///c:/Users/chinn/Downloads/EnterpriseX/vercel.json) & [.vercelignore](file:///c:/Users/chinn/Downloads/EnterpriseX/.vercelignore)).
- **Database:** Vercel Marketplace **Neon Postgres** (`enterprisex-db`) with `DATABASE_URL` / `DATABASE_URL_UNPOOLED` injected into `production`, `preview`, and `development`.
- **Required App Env Vars (configured on Vercel):** `JWT_SECRET`, `JWT_REFRESH_SECRET`, `ANALYTICS_API_KEY`, `FRONTEND_URL`.

### B. Local Development (Node + Python + PostgreSQL)
1. Provision PostgreSQL (`enterprisex`) and copy [.env.example](file:///c:/Users/chinn/Downloads/EnterpriseX/.env.example) to `.env`, `backend/.env`, and `analytics-service/.env` with valid credentials and `>= 32`-character JWT secrets.
2. Migrate & seed the database:
   ```powershell
   cd backend
   npx prisma generate
   npx prisma migrate deploy
   npm run db:seed
   ```
3. Run the 3 services:
   - **Backend (`:4000`):** `cd backend && npm run build && node dist/server.js` (or `npm run dev`)
   - **Analytics (`:8000`):** `cd analytics-service && python -m uvicorn app.main:app --host 127.0.0.1 --port 8000`
   - **Frontend (`:3000`):** `cd frontend && npm run dev` (or `node .next/standalone/server.js` after `npm run build` and copying `.next/static` & `public`)

### C. Docker Compose (Local Full Stack & Production Overlay)
- **Development Stack:** `Copy-Item .env.example .env && docker compose up -d --build` (runs PostgreSQL 16, Redis 7, Express API, BullMQ Worker, FastAPI Analytics, Next.js Frontend, and Nginx).
- **Production Overlay:** [docker-compose.prod.yml](file:///c:/Users/chinn/Downloads/EnterpriseX/docker-compose.prod.yml) closes direct DB/Redis host ports, wires TLS Nginx ([ssl.conf.template](file:///c:/Users/chinn/Downloads/EnterpriseX/infrastructure/nginx/conf.d/ssl.conf.template) + [generate-dev-certs.sh](file:///c:/Users/chinn/Downloads/EnterpriseX/infrastructure/nginx/generate-dev-certs.sh)), Prometheus ([prometheus.yml](file:///c:/Users/chinn/Downloads/EnterpriseX/infrastructure/monitoring/prometheus.yml)), and `pg_dump` backup/restore scripts ([backup.sh](file:///c:/Users/chinn/Downloads/EnterpriseX/infrastructure/backups/backup.sh), [restore.sh](file:///c:/Users/chinn/Downloads/EnterpriseX/infrastructure/backups/restore.sh)).

---

## 9. Testing, CI/CD & Independent Assessment Evidence

### Automated Test Suites & Latest Observed Results
| Suite | Command | Latest Observed Result |
|---|---|---|
| **Backend Lint, Type-Check & Build** | `cd backend && npm run lint && npm run type-check && npm run build` | **Passed** (`0` ESLint errors, `tsc` exit `0`) |
| **Backend Unit & API Contract** | `cd backend && npm test` | **Passed** (`7/7` suites, `21/21` tests incl. `/auth/register` validation & HMAC webhook verification) |
| **Backend PostgreSQL Workflows** | `cd backend && npm run test:db` | **Passed** (`6/6` E2E DB workflows: Auth/RBAC, P2P + 3-Way Match + Idempotency, O2C + COGS, GL Immutability, Stock/Audit, Self-Service Signup) |
| **Frontend Type-Check, Vitest & Build** | `cd frontend && npm run type-check && npm test && npm run build` | **Passed** (`4/4` test files, `7/7` tests incl. `SignupForm.test.tsx`; `21` Next.js routes built) |
| **Playwright Chromium E2E** | `cd frontend && npm run test:e2e` | **Passed** (`1/1` live browser login → dashboard → finance → procurement `PO-SEED-001` in GitHub CI) |
| **Python Analytics & DB Reports** | `cd analytics-service && pytest tests/ -v` (`RUN_DB_TESTS=1` in CI) | **Passed** (`11 passed, 1 skipped` locally; `12/12` in CI against Postgres 16 incl. 1,000-line <250ms benchmark) |
| **GitHub Actions CI (`#46813559885`)** | [.github/workflows/ci.yml](file:///c:/Users/chinn/Downloads/EnterpriseX/.github/workflows/ci.yml) (`5a08ac5`) | **Passed (`5/5` jobs):** `backend-checks`, `python-analytics`, `frontend-e2e`, `docker-build`, `security-scan` |
| **GitHub Actions CD (`#46806254597`)** | [.github/workflows/cd.yml](file:///c:/Users/chinn/Downloads/EnterpriseX/.github/workflows/cd.yml) (`v1.0.0`) | **Passed:** `Build & Verify Release Artifacts` |

### Independent Audit & Scorecard Summary
Evaluated in [TECHNICAL_AUDIT.md](file:///c:/Users/chinn/Downloads/EnterpriseX/TECHNICAL_AUDIT.md), [ASSESSMENT_SCORECARD.md](file:///c:/Users/chinn/Downloads/EnterpriseX/ASSESSMENT_SCORECARD.md), [SECURITY_AUDIT.md](file:///c:/Users/chinn/Downloads/EnterpriseX/SECURITY_AUDIT.md), and [ASSESSMENT_TRACKER.md](file:///c:/Users/chinn/Downloads/EnterpriseX/ASSESSMENT_TRACKER.md):
- **Scorecard Baseline (Commit `4b0aed1` / CI Run `#46805329532`):** **`1,350 / 1,500` (`90.0%`)** across all 15 Orion LMS assessments (with deductions explicitly retained for external cloud VM/DNS/CA certs, Redis-backed BullMQ worker runtime & rate-limiter store, `httpOnly` cookie proxy session storage, transactional outbox, and Express→FastAPI dashboard delegation).
- **Post-Audit Additions Verified (`5a08ac5`):** Self-service `/signup` + `POST /api/v1/auth/register` (`6/6` Postgres integration tests) and live **Vercel Services + Neon Postgres** production deployment at `https://enterprisex-xi.vercel.app`.
