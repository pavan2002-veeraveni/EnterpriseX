# EnterpriseX – Testing Strategy & Test Execution Guide

## Test Architecture
- **Backend Unit & API Tests**: Jest + Supertest (`backend/tests/unit`)
  - Unit tests for password security, JWT, double-entry balance, Decimal precision, and HMAC webhook signature validation.
- **Backend Database Integration Tests**: Jest + Supertest + Prisma against live PostgreSQL (`backend/tests/db-integration/erp-workflows.db.test.ts`)
  - Purchase-to-Pay (PR -> PO -> GRN -> 3-Way Match Invoice -> Payment), Order-to-Cash (SO -> Shipment -> Invoice -> Payment), duplicate invoice/idempotency prevention, warehouse-scoped & RBAC authorization, failed transaction rollback recovery, balanced accounting import, and financial reconciliation.
- **Python Service Tests**: Pytest + HTTPX (`analytics-service/tests`)
  - Journal balance validation, single/stacked tax calculation, KPI/report generation, 1,000-line batch benchmark (< 250 ms), and live PostgreSQL financial report + CSV export (`RUN_DB_TESTS=1`).
- **Frontend Unit & E2E Tests**: Vitest + React Testing Library (`frontend/tests/*.test.tsx`) & Playwright (`frontend/tests/e2e/erp-flow.spec.ts`).

## Run Tests
```bash
# Backend unit & API tests
cd backend && npm test

# Backend live PostgreSQL workflow & security tests (requires PostgreSQL & migrated DB)
cd backend && npm run test:db

# Python Analytics (add RUN_DB_TESTS=1 when PostgreSQL is available)
cd analytics-service && python -m pytest tests/ -v

# Frontend component unit tests
cd frontend && npm test

# Frontend Playwright E2E tests (requires running frontend + backend)
cd frontend && npm run test:e2e
```
