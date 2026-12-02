# EnterpriseX – System Design

## 1. System Overview
EnterpriseX is a multi-module enterprise resource planning (ERP) platform. It is designed for organizations that need integrated procurement, inventory, sales, finance, and reporting with strong audit controls and approval workflows.

## 2. Architectural Principles
- **Domain separation**: each business domain owns its database models, service layer, and API surface
- **Backend authority**: all authoritative business operations run in the Express API
- **Double-entry accounting**: every financial transaction produces balanced journal entries
- **Immutability of posted records**: posted journals and invoices are never modified; corrections use reversal entries
- **Idempotency**: all state-changing APIs accept idempotency keys to prevent duplicate processing
- **Audit by default**: every significant event produces an audit log entry

## 3. High-Level Architecture

```
Browser ──HTTPS──▶ Nginx (reverse proxy)
                      │
          ┌───────────┼───────────────┐
          ▼           ▼               ▼
       Frontend    Backend API    Analytics API
       (Next.js)   (Express)      (FastAPI)
          │           │               │
          │           ▼               │
          │       PostgreSQL ◀─────────┘  (read-only)
          │           │
          │         Redis
          │           │
          │        BullMQ Workers
          └─────────────────────────────▶ (via API)
```

## 4. Frontend Design
- Next.js App Router with React Server Components where appropriate
- Client components for interactive UI (forms, tables with real-time state)
- Tanstack Query for server state management, caching, and optimistic updates
- Redux Toolkit for cross-cutting global state (auth session, notifications, theme)
- Route-level code splitting; lazy loading for heavy chart components
- Permission-aware navigation: sidebar items rendered based on user roles

## 5. Backend Design
- Express modular router structure mounted at `/api/v1`
- Each module: Router → Controller → Service → Repository (via Prisma)
- Middleware pipeline: `cors → helmet → rateLimiter → requestId → authenticate → authorize → validate → handler`
- Centralized error handler converts domain errors to RFC 7807 Problem+JSON responses
- BullMQ queues for async: notifications, report generation, integration sync

## 6. Database Design
- PostgreSQL 16 as single source of truth
- Prisma ORM with TypeScript-safe query builder
- UUID v4 primary keys throughout
- `NUMERIC(18,4)` for all financial values (never `FLOAT`)
- Soft deletes via `deletedAt` only on entities where history matters
- Composite unique indexes prevent duplicate business records
- Row-level locking for concurrent stock updates

## 7. Service Boundaries

| Boundary | Owner |
|----------|-------|
| Auth tokens | Express `auth` module |
| Business rules | Express service layer |
| Financial analytics | FastAPI `analytics-service` |
| Async notifications | BullMQ worker |
| Primary data store | PostgreSQL |
| Cache / queues | Redis |

## 8. Authentication Architecture
- bcrypt password hashing (cost factor 12)
- RS256 JWT access tokens (15-min TTL) — stateless verification
- Refresh tokens stored hashed in `refresh_tokens` table; rotated on each use
- Revocation: deletion from `refresh_tokens` table
- Session invalidation on role change or password change

## 9. Authorization Architecture
- Roles: `ERP_ADMIN | FINANCE_OFFICER | PROCUREMENT_OFFICER | WAREHOUSE_OPERATOR | SALES_USER | DEPARTMENT_MANAGER`
- Permissions: `resource:action` pairs (e.g., `purchase_orders:approve`)
- Organization boundary: users can only access data belonging to their organization
- Approval limits: per-user monetary limits stored in `user_approval_limits`

## 10. Cross-Module Workflow Architecture

### Purchase-to-Pay
PR → PO (approval gated) → GRN → Three-way match → Invoice → Journal → Payment → AP reconciliation

### Order-to-Cash
Sales Order (stock reserve) → Approval → Fulfill → Stock deduct → Invoice → Journal → Payment → AR reconciliation

Both workflows use database transactions spanning multiple tables. Partial failures trigger compensating operations (stock reservation release, approval status reset).

## 11. Transaction Management
- Prisma `$transaction([...])` for atomic multi-model writes
- Serializable isolation for concurrent stock updates
- Optimistic concurrency on `StockBalance` via `version` field

## 12. Event and Background Job Architecture
- Transactional outbox pattern: events written to `outbox` table inside same DB transaction as the triggering business operation
- BullMQ worker polls outbox and publishes jobs to Redis queues
- Queues: `notifications`, `reports`, `integrations`, `alerts`
- Retry: exponential backoff, max 5 attempts; dead-letter queue after exhaustion

## 13. Error Handling
- Domain errors extend `AppError` base class with HTTP status + error code
- Validation errors return 400 with field-level detail
- Authorization errors return 401/403 with no internal detail
- 500 errors log full stack but return generic message to client

## 14. Security Architecture
- Helmet.js for secure HTTP headers
- CORS restricted to `FRONTEND_URL`
- Rate limiting: 100 req/min general, 10 req/min on auth endpoints
- SQL injection: prevented by Prisma parameterized queries
- XSS: React escapes output; CSP header set by Nginx
- CSRF: stateless JWT + SameSite cookie for refresh token

## 15. Scalability Considerations
- Stateless Express API: horizontal scaling behind load balancer
- Redis for distributed caching and session coordination
- BullMQ workers scale independently
- Read replicas supportable via Prisma datasource configuration
- FastAPI analytics offloads heavy computation from main API

## 16. Deployment Architecture
- Docker Compose for local/staging
- Nginx reverse proxy terminates TLS and routes to containers
- Persistent volumes for PostgreSQL and Redis
- Health check endpoints on all services
- GitHub Actions CI/CD: lint → test → build → push → deploy

---
