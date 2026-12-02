# EnterpriseX – Security Audit Report (Verified Release Baseline)

**Audit Date:** 2026-12-02  
**Baseline Commit:** `4b0aed1` (Verified in GitHub Actions Run `#46805329532`)

---

## 1. Remediation Status Summary

| ID | Severity | Vulnerability | Status | Verification |
|---|---|---|---|---|
| **SEC-01** | CRITICAL | Cross-Organization IDORs across 13 routers | **FIXED** | All `GET`/`PATCH`/`POST` queries scope by `organizationId: req.user!.orgId`; verified by `erp-workflows.db.test.ts` Test #1 (`403`/`404` on cross-org access). |
| **SEC-02** | CRITICAL | `passwordHash` exposed in `UserService.getById` | **FIXED** | Explicit `SAFE_USER_SELECT` applied; verified in `erp-workflows.db.test.ts` Test #1 (`passwordHash === undefined`). |
| **SEC-03** | CRITICAL | Empty `RolePermission` mappings in `seed.ts` | **FIXED** | `seed.ts` seeds all 6 role permission matrices; verified (`SALES_USER` receives `403` on `/journals`, `FINANCE_OFFICER` receives `200`). |
| **SEC-04** | HIGH | Mass assignment (`data: req.body`) & unvalidated inputs | **FIXED** | Strict Zod schemas applied across org, branch, dept, warehouse, vendor, customer, product, user, approval, period, SO fulfill, and integration routes. |
| **SEC-05** | HIGH | Unauthenticated Python Analytics endpoints | **FIXED** | Constant-time `X-API-Key` dependency (`app/core/security.py`); verified `401` without key in `test_api.py`. |
| **SEC-06** | HIGH | Stale JWT `ERP_ADMIN` bypass & missing warehouse scope | **FIXED** | `authorize()` queries active DB roles; `enforceWarehouseBranchScope()` enforces org + branch boundary on GRN, inventory adjust, stock transfers, and SO fulfill. |
| **SEC-07** | HIGH | `UserApprovalLimit` never enforced | **FIXED** | `enforceApprovalLimit()` enforced on PR, PO, SO, and Approval actions; verified `$60k` PO blocked (`422 APPROVAL_LIMIT_EXCEEDED`) for Manager ($50k limit). |
| **SEC-08** | HIGH | Missing `AuditLog` writes | **FIXED** | `recordAuditLog()` writes sanitized audit entries (redacting passwords/tokens) across auth, users, vendors, PO, GRN, inventory, transfers, SO, invoices, payments, journals, approvals, and integrations. |
| **SEC-09** | MEDIUM | Refresh token stored in `localStorage` | **OPEN (Medium)** | Uses `localStorage` in `LoginForm.tsx` / `lib/api.ts` for cross-port local dev (`:3000` → `:4000`); migrate to `httpOnly; Secure; SameSite=Strict` cookies under same-origin Nginx proxy in production. |
| **SEC-10** | MEDIUM | Exposed DB/Redis ports & HTTP-only Nginx | **FIXED (Config)** | `docker-compose.yml` binds DB/Redis to `127.0.0.1`; `docker-compose.prod.yml` closes DB/Redis ports; `infrastructure/nginx/conf.d/ssl.conf.template` adds TLS 1.2/1.3, HSTS & CSP (`generate-dev-certs.sh` for dev); production CA certs depend on external host. |
| **SEC-11** | MEDIUM | Exposed demo credentials on Login UI | **FIXED** | Removed hardcoded password hints from `LoginForm.tsx`; gated dev notice behind `NEXT_PUBLIC_SHOW_DEMO_HINT === 'true'`; verified via `LoginForm.test.tsx`. |
| **SEC-12** | MEDIUM | Timing/length leak in webhook HMAC validation | **FIXED** | `integration.router.ts` validates buffer lengths before `crypto.timingSafeEqual`, returning `401 AuthenticationError` instead of `500 RangeError`; verified in `integrations.test.ts`. |
| **SEC-13** | LOW | Access token active up to 15m after logout | **OPEN (Low)** | Short-lived 15m JWT access token remains stateless until expiry; refresh tokens are rotated and revoked on logout/deactivation. |

---

## 2. Dependency Audit & Residual Hardening Actions
- **Dependency Audit (`ci.yml`):** `npm audit --audit-level=critical` passes across `backend` and `frontend` with zero critical vulnerabilities.
- **Residual Actions for Live Production Hosting:**
  1. Serve frontend & API behind Nginx on the same HTTPS origin and move refresh tokens to `httpOnly; Secure; SameSite=Strict` cookies (`SEC-09`).
  2. Add a Redis `jti`/token-version check in `authenticate.ts` for immediate access-token revocation on logout or role demotion (`SEC-13`).
  3. Provision CA/Let's Encrypt TLS certificates alongside `infrastructure/nginx/conf.d/ssl.conf.template` on the target cloud host.
