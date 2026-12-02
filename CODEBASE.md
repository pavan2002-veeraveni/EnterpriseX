# EnterpriseX – Codebase Reference

## Project Overview
EnterpriseX is an enterprise-grade, modular ERP system covering Finance, Procurement, Inventory, and Sales. It is built as a **monorepo** with four independently managed service directories.

| Service | Technology | Port |
|---------|-----------|------|
| `frontend` | Next.js 14 App Router + TypeScript | 3000 |
| `backend` | Node.js + Express + TypeScript | 4000 |
| `analytics-service` | Python 3.11 + FastAPI | 8000 |
| `postgres` | PostgreSQL 16 | 5432 |
| `redis` | Redis 7 | 6379 |

---

## Folder Structure
```
EnterpriseX/
├── frontend/           Next.js App Router SPA
│   └── src/
│       ├── app/        Pages (file-system routing)
│       ├── components/ Shared UI components
│       ├── features/   Domain feature slices
│       ├── hooks/      Custom React hooks
│       ├── lib/        Utility libraries
│       ├── services/   API client functions
│       ├── store/      Redux Toolkit slices
│       ├── types/      TypeScript type definitions
│       └── utils/      Helper utilities
├── backend/            Express REST API
│   └── src/
│       ├── config/     App configuration
│       ├── modules/    Domain modules (auth, vendors, …)
│       ├── middleware/ Express middleware
│       ├── common/     Shared utilities
│       ├── database/   Prisma client
│       ├── jobs/       BullMQ job definitions
│       └── events/     Domain event handlers
│   └── prisma/         Prisma schema + migrations + seed
├── analytics-service/  FastAPI analytics & finance processing
│   └── app/
│       ├── api/        Routers
│       ├── core/       Config, logging, security
│       ├── schemas/    Pydantic models
│       ├── services/   Business logic
│       └── calculations/ Financial calculation engine
├── infrastructure/     Nginx, monitoring, backup scripts
├── docs/               Architecture, API, workflow docs
├── postman/            Postman collection
└── .github/            GitHub Actions workflows
```

---

## Frontend Architecture
- **Framework**: Next.js 14 App Router with TypeScript
- **State**: Redux Toolkit (global) + TanStack Query (server state)
- **Forms**: React Hook Form + Zod
- **UI**: Shadcn/UI + Tailwind CSS
- **Charts**: Recharts
- **Icons**: Lucide React

### Route Groups
- `(auth)/` – Login, password reset
- `(dashboard)/` – Main ERP layout with sidebar
- `finance/` – GL, journals, accounts, reports
- `procurement/` – Requisitions, POs, GRNs
- `inventory/` – Products, stock, transfers
- `sales/` – Orders, customers, fulfillment
- `vendors/` – Vendor master
- `reports/` – Executive dashboards
- `approvals/` – Approval workflows
- `admin/` – Users, roles, organization

---

## Backend Architecture
- **Framework**: Express.js with TypeScript
- **ORM**: Prisma (PostgreSQL)
- **Auth**: JWT (access + refresh) with rotation and revocation
- **Queue**: BullMQ + Redis
- **Validation**: Zod

Each domain module contains: `router.ts`, `controller.ts`, `service.ts`, `schema.ts`, `types.ts`.

---

## FastAPI Architecture
- **Framework**: FastAPI (Python 3.11)
- **Validation**: Pydantic v2
- **HTTP Client**: HTTPX (service-to-service calls)
- **Data Processing**: Pandas
- **Testing**: Pytest + HTTPX

Responsibility: analytics aggregation, financial validation (journal balance check, tax calculation, reconciliation). Does NOT write directly to the authoritative database.

---

## Authentication Flow
1. `POST /api/v1/auth/login` → returns `accessToken` (15 min) + `refreshToken` (7 days, httpOnly cookie)
2. `POST /api/v1/auth/refresh` → rotates refresh token
3. `POST /api/v1/auth/logout` → revokes refresh token in DB
4. Frontend stores accessToken in memory; Axios interceptor auto-refreshes on 401.

## Authorization Flow
- JWT middleware extracts user + organization context
- RBAC middleware checks `user_roles` → `role_permissions`
- Resource guards check organization/branch/warehouse boundaries
- Approval limit checks run inside service layer

---

## Development Commands
```bash
# Start all services
docker compose up --build

# Frontend only
cd frontend && npm install && npm run dev

# Backend only
cd backend && npm install && npx prisma migrate dev && npm run dev

# Analytics service
cd analytics-service && pip install -r requirements.txt && uvicorn app.main:app --reload --port 8000

# Run all tests
docker compose -f docker-compose.test.yml up --abort-on-container-exit
```

## Environment Variables
See `.env.example` for the full list. Key variables:
- `DATABASE_URL` – PostgreSQL connection string
- `REDIS_URL` – Redis connection string
- `JWT_SECRET` – JWT signing secret
- `JWT_REFRESH_SECRET` – Refresh token signing secret
- `ANALYTICS_SERVICE_URL` – FastAPI service URL
- `FRONTEND_URL` – CORS origin

---
