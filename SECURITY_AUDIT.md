# EnterpriseX – Security Audit Report

**Audit Date:** 2026-12-02  
**Scope:** Authentication, RBAC/Authorization, Multi-Tenant Data Isolation, Input Validation, Data Exposure, API Surface, Frontend Token Handling, and Infrastructure/Deployment Security.

---

## 1. Vulnerability Summary

| Severity | Count | Key Themes |
|---|:---:|---|
| **CRITICAL** | 3 | Cross-organization IDORs on state/record mutations; `passwordHash` exposed in User API; `RolePermission` missing in seed breaking least-privilege RBAC |
| **HIGH** | 6 | Unvalidated mass assignment (`data: req.body`); unauthenticated Python analytics endpoints; JWT `ERP_ADMIN` bypass without DB check; missing `UserApprovalLimit` enforcement; missing `AuditLog` writes; refresh token stored in `localStorage` |
| **MEDIUM** | 5 | Exposed PostgreSQL/Redis ports & default credentials in `docker-compose.yml`; HTTP-only Nginx with commented-out TLS; missing CSP headers; missing token refresh flow in frontend; weak seed credentials / exposed demo passwords on login UI |
| **LOW** | 2 | Unrevoked access tokens on logout (15m window); permissive `allow_methods=["*"]` CORS on analytics service |

---

## 2. Detailed Findings

### [SEC-01] CRITICAL – Cross-Organization IDOR (Broken Object-Level Authorization)
Multiple endpoints query or mutate records by `id` (`req.params.id`) without verifying `organizationId === req.user.orgId`, allowing an authenticated user from Organization A to read or modify records in Organization B:
- `backend/src/modules/organizations/organization.router.ts` (`L16`, `L25`, `L48`): `GET /`, `GET /:id`, and `PATCH /:id` expose and allow modifying any organization.
- `backend/src/modules/branches/branch.router.ts` (`L57`): `PATCH /:id` updates `{ where: { id: req.params.id } }` without `organizationId`.
- `backend/src/modules/departments/department.router.ts` (`L15`, `L32`, `L40`): `GET /`, `POST /`, and `PATCH /:id` do not verify the branch belongs to `req.user.orgId`.
- `backend/src/modules/warehouses/warehouse.router.ts` (`L63`): `PATCH /:id` updates without `organizationId`.
- `backend/src/modules/vendors/vendor.router.ts` (`L125`): `PATCH /:id/deactivate` updates without `organizationId`.
- `backend/src/modules/products/product.router.ts` (`L89`): `PATCH /:id` updates without `organizationId`.
- `backend/src/modules/procurement/purchase-requisitions/pr.router.ts` (`L137`): `POST /:id/reject` updates without `organizationId` or prior status check.
- `backend/src/modules/procurement/purchase-orders/po.router.ts` (`L159`): `POST /:id/send` updates without `organizationId` or prior status check.
- `backend/src/modules/sales/sales-orders/so.router.ts` (`L116`, `L127`): `POST /:id/submit` and `POST /:id/approve` update without `organizationId` or status check.
- `backend/src/modules/finance/journals/journal.router.ts` (`L110`): `POST /:id/post` updates without `organizationId`, posted check, or open-period check.
- `backend/src/modules/finance/periods/period.router.ts` (`L38`): `PATCH /:id/close` updates without `organizationId`.
- `backend/src/modules/approvals/approval.router.ts` (`L41`): `POST /:id/action` fetches and updates `ApprovalRequest` without `organizationId`.
- `backend/src/modules/payments/payment.router.ts` (`L83`): `tx.invoice.findUnique({ where: { id: alloc.invoiceId } })` can allocate a payment to an invoice belonging to another organization.

**Remediation:** Enforce `organizationId: req.user!.orgId` in every `findFirst` / `updateMany` / transaction query, and apply `requireSameOrg` consistently.

---

### [SEC-02] CRITICAL – Password Hash Exposure in `UserService.getById`
- **Location:** `backend/src/modules/users/user.service.ts` (`L47–57`), called by `GET /api/v1/users/:id`.
- **Issue:** Unlike `UserService.list` (which uses explicit `select`), `getById` uses `include: { userRoles: ..., approvalLimits: true }` without `select`, causing Prisma to return `passwordHash` in the API JSON response.
- **Remediation:** Add an explicit `select` omitting `passwordHash` in `getById` (and strip `passwordHash` in a DTO mapper).

---

### [SEC-03] CRITICAL – Broken RBAC Permission Seeding (`RolePermission` Empty)
- **Location:** `backend/prisma/seed.ts` (`L78–161`).
- **Issue:** `seed.ts` creates `Permission` records and `Role` records, but never populates `role_permissions`. Consequently, all 5 non-admin roles (`FINANCE_OFFICER`, `PROCUREMENT_OFFICER`, `WAREHOUSE_OPERATOR`, `SALES_USER`, `DEPARTMENT_MANAGER`) have zero permissions in the DB and fail every `authorize(...)` middleware check with `403 Forbidden`.
- **Remediation:** Seed explicit `role_permissions` mappings per role and verify with Supertest tests across all 6 roles.

---

### [SEC-04] HIGH – Mass Assignment & Missing Request Validation
- **Locations:**
  - `organizations/organization.router.ts` (`L40`, `L50`): raw `req.body` in `POST` and `PATCH`.
  - `branches/branch.router.ts` (`L43`, `L59`): raw `req.body` in `POST` and `PATCH`.
  - `departments/department.router.ts` (`L30`, `L42`): raw `req.body` in `POST` and `PATCH`.
  - `warehouses/warehouse.router.ts` (`L49`, `L65`): raw `req.body` in `POST` and `PATCH`.
  - `vendors/vendor.router.ts` (`L117`): raw `req.body` in `PATCH` (can overwrite `organizationId`, `status`, `deletedAt`).
  - `customers/customer.router.ts` (`L58`, `L70`): raw `req.body` spread into `POST` and `PATCH`.
  - `products/product.router.ts` (`L91`): raw `req.body` in `PATCH`.
  - `users/user.controller.ts` (`L30`, `L48`): `update` and `assignRoles` lack Zod validation.
  - `approvals/approval.router.ts` (`L38`): `action` and `comments` not validated via Zod (`action` could be arbitrary).
  - `sales/sales-orders/so.router.ts` (`L139`): `warehouseId` not validated as UUID.
- **Remediation:** Apply strict Zod `.strict()` schemas on every `POST`/`PATCH` body using `validateBody(...)`.

---

### [SEC-05] HIGH – Unauthenticated Python Analytics Service
- **Locations:** `analytics-service/app/api/finance_processing.py`, `finance_reports.py`, `procurement_reports.py`, `inventory_reports.py`, `sales_reports.py`, `kpi_reports.py`; `infrastructure/nginx/conf.d/default.conf` (`L43–47`).
- **Issue:** None of the FastAPI routes enforce authentication or `ANALYTICS_API_KEY` verification, and Nginx publicly proxies `/analytics/` to `analytics-service:8000` without auth.
- **Remediation:** Add FastAPI dependency checking `X-API-Key` against `settings.ANALYTICS_API_KEY` (constant-time compare) and block direct public access to `/analytics/` in Nginx.

---

### [SEC-06] HIGH – Stale JWT `ERP_ADMIN` Bypass & Missing Hierarchical Scopes
- **Location:** `backend/src/middleware/authorize.ts` (`L17–20`).
- **Issue:** `if (req.user.roles.includes('ERP_ADMIN'))` immediately grants access based solely on the signed JWT claim, bypassing database role lookups even if an admin role was revoked before the 15-minute token expires. Additionally, branch, department, and warehouse boundaries are never enforced.
- **Remediation:** Query current active `userRoles` (or cache-invalidate on role change) and enforce branch/department/warehouse scoping for scoped roles.

---

### [SEC-07] HIGH – Approval Monetary Limits Never Enforced
- **Locations:** `po.router.ts` (`L134`), `pr.router.ts` (`L117`), `approvals/approval.router.ts` (`L36`).
- **Issue:** `UserApprovalLimit` is defined in `schema.prisma` and seeded, but no approval endpoint checks whether `approver` has a sufficient `limitAmount` for the document's `totalAmount`. Any user with `*:approve` can approve an arbitrary $100M PO.
- **Remediation:** Validate `UserApprovalLimit` inside the approval transaction before changing document status to `APPROVED`.

---

### [SEC-08] HIGH – Missing Immutable Audit Trail Writes
- **Location:** `backend/src/modules/audit/audit.router.ts` (read-only) & all mutation routers.
- **Issue:** `AuditLog` table exists, but zero controllers/services insert records into `audit_logs` on user creation, role changes, approvals, stock adjustments, invoice postings, or journal reversals.
- **Remediation:** Implement an `AuditService.log()` helper called inside Prisma transactions for all sensitive mutations.

---

### [SEC-09] HIGH – Refresh Token Stored in Browser `localStorage`
- **Locations:** `frontend/src/features/auth/components/LoginForm.tsx` (`L38`), `frontend/src/lib/api.ts`.
- **Issue:** Storing `refreshToken` in `localStorage` exposes long-lived 7-day credentials to any XSS payload, contrary to `CODEBASE.md` / `SYSTEM_DESIGN.md` which specify `httpOnly` cookies.
- **Remediation:** Issue refresh tokens via `httpOnly; Secure; SameSite=Strict` cookies from Express and remove `localStorage` token storage.

---

### [SEC-10] MEDIUM – Exposed Infrastructure Ports, Default Credentials, & Missing TLS
- **Locations:** `docker-compose.yml` (`L15–16`, `L33–34`, `L53–54`), `infrastructure/nginx/conf.d/default.conf` (`L14–18`), `infrastructure/nginx/nginx.conf`.
- **Issues:**
  1. PostgreSQL (`5432`) and Redis (`6379`) are bound to host ports in `docker-compose.yml` with hardcoded default credentials (`erp_user`/`erp_password`).
  2. Nginx listens only on port 80 (HTTP); HTTPS redirect and TLS configuration are commented out.
  3. Content-Security-Policy (CSP) is disabled in Helmet (`backend/src/app.ts` L43) and absent in `nginx.conf`.
- **Remediation:** Remove host port bindings for Postgres/Redis in production compose, require strong secrets from `.env`, configure TLS 1.2/1.3 certificates on port 443, and add a strict CSP header in Nginx.

---

### [SEC-11] MEDIUM – Weak Seed Passwords & Exposed Credentials in Login UI
- **Locations:** `backend/prisma/seed.ts` (`L164–169`), `frontend/src/features/auth/components/LoginForm.tsx` (`L125–128`).
- **Issue:** `LoginForm.tsx` hardcodes admin and finance credentials visibly on the login screen; `seed.ts` uses weak passwords (`Finance@123`, `Warehouse@1`).
- **Remediation:** Gate demo credential hints strictly to `NEXT_PUBLIC_SHOW_DEMO_HINT=true` in development only, and enforce strong password generation in non-dev environments.

---

### [SEC-12] LOW – Access Token Valid After Logout & Permissive Analytics CORS
- **Locations:** `backend/src/modules/auth/auth.service.ts` (`L136–151`), `analytics-service/app/main.py` (`L30–36`).
- **Issue:** `logout()` revokes refresh tokens, but existing JWT access tokens remain valid until their 15m expiration; `analytics-service` uses `allow_methods=["*"]` and `allow_headers=["*"]` with `allow_credentials=True`.
- **Remediation:** Maintain a Redis token revocation/version key checked by `authenticate.ts`, and restrict `analytics-service` CORS to internal backend calls only.
