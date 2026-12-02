# EnterpriseX – Integrated Finance, Procurement, Inventory & Sales ERP

EnterpriseX is a modular, transactional ERP platform uniting Purchasing, Vendor Management, Goods Receipt, Inventory (Weighted Average Cost), Sales Orders, Three-Way Invoice Matching, Double-Entry General Ledger Accounting, Approvals, and Analytics.

## Technology Stack & Architecture Trade-Offs
- **Frontend**: Next.js 14 App Router, TypeScript, Tailwind CSS, TanStack Query, Redux Toolkit, React Hook Form + Zod, Recharts.
- **Backend API (System Owner)**: Node.js, Express.js, TypeScript, Prisma ORM, PostgreSQL 16, Redis 7, BullMQ. Express owns all authoritative mutations to avoid split-brain writes.
- **Analytics & Finance Processing**: Python 3.11, FastAPI, Pydantic v2, `asyncpg` (read-only), Pandas, Pytest, HTTPX. Separated to run deterministic Decimal validations and analytics without blocking Node.js event loops.
- **Infrastructure**: Docker, Docker Compose, Nginx Reverse Proxy, Prometheus, GitHub Actions CI/CD.

## Quick Start (Docker)
```bash
cp .env.example .env
docker compose up --build -d
docker compose exec backend npx prisma migrate deploy
docker compose exec backend npm run db:seed
```

## Local Development Setup
```bash
# Backend
cd backend && npm install && npx prisma generate && npx prisma migrate deploy && npm run db:seed && npm run dev

# Frontend
cd frontend && npm install --legacy-peer-deps && npm run dev

# Python Analytics
cd analytics-service && pip install -r requirements.txt && uvicorn app.main:app --reload --port 8000
```

## Service URLs
- Frontend Web App: `http://localhost:3000`
- Express Backend API: `http://localhost:4000/api/v1`
- Express Swagger UI: `http://localhost:4000/api/v1/docs`
- FastAPI Analytics Docs: `http://localhost:8000/docs`
- Healthcheck: `http://localhost:4000/health`

## Seed Accounts (Synthetic Data Only)
| Role | Email | Password |
|---|---|---|
| ERP Admin | `admin@enterprisex.com` | `Admin@123456` |
| Finance Officer | `finance@enterprisex.com` | `Finance@1234` |
| Procurement Officer | `procurement@enterprisex.com` | `Procure@1234` |
| Warehouse Operator | `warehouse@enterprisex.com` | `Warehouse@12` |
| Sales User | `sales@enterprisex.com` | `Sales@123456` |
| Department Manager | `manager@enterprisex.com` | `Manager@1234` |

## Testing Commands
```bash
cd backend && npm test && npm run test:db
cd frontend && npm test && npm run test:e2e
cd analytics-service && pytest tests/ -v
```
