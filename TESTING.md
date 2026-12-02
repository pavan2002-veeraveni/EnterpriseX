# EnterpriseX – Testing Strategy & Test Execution Guide

## Test Architecture
- **Backend Tests**: Jest + Supertest (`backend/tests`)
  - Unit tests for password security, JWT, double-entry balance.
  - Integration tests for Purchase-to-Pay, Order-to-Cash, and Idempotency.
  - Incident simulation regression tests.
- **Python Tests**: Pytest + HTTPX (`analytics-service/tests`)
  - Journal balance validation, tax calculation, health check.
- **Frontend Tests**: React Testing Library & Vitest.

## Run Tests
```bash
# Backend
cd backend && npm test

# Python Analytics
cd analytics-service && pytest -v
```
