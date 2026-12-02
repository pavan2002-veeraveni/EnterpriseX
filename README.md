# EnterpriseX – Integrated Finance, Procurement, Inventory & Sales ERP

EnterpriseX is an enterprise-grade ERP system built with clean domain separation, double-entry financial accounting, three-way matching procurement, weighted average inventory valuation, and deterministic analytics.

## Technology Stack
- **Frontend**: Next.js 14 App Router, TypeScript, Tailwind CSS, TanStack Query, Redux Toolkit, Recharts.
- **Backend API**: Node.js, Express.js, TypeScript, Prisma ORM, PostgreSQL 16, BullMQ, Redis.
- **Analytics Service**: Python 3.11, FastAPI, Pydantic, Pytest, Pandas.
- **Infrastructure**: Docker, Docker Compose, Nginx Reverse Proxy.

## Quick Start
```bash
# 1. Start all containers (Postgres, Redis, Backend, Analytics, Frontend, Nginx)
docker compose up --build

# 2. Run Database Migrations & Seed Data
docker compose exec backend npx prisma migrate deploy
docker compose exec backend npm run db:seed
```

## System URLs
- Frontend Web App: `http://localhost:3000`
- Express Backend API: `http://localhost:4000/api/v1`
- FastAPI Analytics Docs: `http://localhost:8000/docs`
- Healthcheck: `http://localhost:4000/health`

## Default Credentials
| Role | Email | Password |
|---|---|---|
| ERP Admin | admin@enterprisex.com | Admin@123456 |
| Finance Officer | finance@enterprisex.com | Finance@123 |
| Procurement Officer | procurement@enterprisex.com | Procure@123 |
| Warehouse Operator | warehouse@enterprisex.com | Warehouse@1 |
| Sales User | sales@enterprisex.com | Sales@12345 |
