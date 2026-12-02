# EnterpriseX – Security Audit Report (Post-Remediation)

**Audit Date:** 2026-12-02  
**Baseline Commit:** `a50c89c` (Verified in GitHub Actions Run `#46796398351`)

---

## 1. Remediation Status Summary

| ID | Severity | Vulnerability | Status | Verification |
|---|---|---|---|---|
| **SEC-01** | CRITICAL | Cross-Organization IDORs across 13 routers | **FIXED** | All `GET`/`PATCH`/`POST` queries scope by `organizationId: req.user!.orgId`; verified by `erp-workflows.db.test.ts` Test #1 (`403`/`404` on cross-org access). |
| **SEC-02** | CRITICAL | `passwordHash` exposed in `UserService.getById` | **FIXED** | Explicit `SAFE_USER_SELECT` applied; verified in `erp-workflows.db.test.ts` Test #1 (`passwordHash === undefined`). |
| **SEC-03** | CRITICAL | Empty `RolePermission` mappings in `seed.ts` | **FIXED** | `seed.ts` seeds all 6 role permission matrices; verified (`SALES_USER` receives `403` on `/journals`, `FINANCE_OFFICER` receives `200`). |
| **SEC-04** | HIGH | Mass assignment (`data: req.body`) & unvalidated inputs | **FIXED** | Strict Zod schemas added across org, branch, dept, warehouse, vendor, customer, product, user, approval, period, and SO fulfill routes. |
| **SEC-05** | HIGH | Unauthenticated Python Analytics endpoints | **FIXED** | Added constant-time `X-API-Key` dependency (`app/core/security.py`); verified `401` without key in `test_api.py`. |
| **SEC-06** | HIGH | Stale JWT `ERP_ADMIN` bypass & missing warehouse scope | **FIXED** | `authorize()` queries active DB roles; `enforceWarehouseBranchScope()` enforces org + branch boundary on GRN, inventory adjust, stock transfers, SO fulfill. |
| **SEC-07** | HIGH | `UserApprovalLimit` never enforced | **FIXED** | `enforceApprovalLimit()` enforced on PR, PO, SO, and Approval actions; verified `$60k` PO blocked (`422 APPROVAL_LIMIT_EXCEEDED`) for Manager ($50k limit). |
| **SEC-08** | HIGH | Missing `AuditLog` writes | **FIXED** | `recordAuditLog()` writes sanitized audit entries (redacting passwords/tokens) across auth, users, vendors, PO, GRN, inventory, transfers, SO, invoices, payments, journals, approvals; verified in DB test. |
| **SEC-09** | HIGH | Refresh token stored in `localStorage` | **OPEN (Medium)** | Still uses `localStorage` in `LoginForm.tsx` / `lib/api.ts` for cross-port local dev (`:3000` → `:4000`); must migrate to `httpOnly; Secure; SameSite=Strict` cookies behind Nginx same-origin proxy. |
| **SEC-10** | MEDIUM | Exposed DB/Redis ports & HTTP-only Nginx | **PARTIALLY FIXED** | `docker-compose.yml` now binds Postgres & Redis to `127.0.0.1` only, and Nginx blocks external `/analytics/` via `internal;`. HTTPS/TLS (port 443) and strict CSP headers remain unconfigured. |
| **SEC-11** | MEDIUM | Exposed demo credentials on Login UI | **FIXED** | Removed hardcoded password hints from `LoginForm.tsx`; gated dev notice behind `NEXT_PUBLIC_SHOW_DEMO_HINT === 'true'`; verified via `LoginForm.test.tsx`. |
| **SEC-12** | LOW | Access token active up to 15m after logout | **OPEN (Low)** | Short-lived 15m JWT access token remains stateless until expiry; refresh tokens are revoked on logout and account deactivation. |

---

## 2. Residual Security Actions Required Before Production
1. **Migrate Refresh Tokens to `httpOnly` Cookies (`SEC-09`):** Serve frontend & backend through Nginx on the same origin and emit refresh tokens via `Set-Cookie: HttpOnly; Secure; SameSite=Strict`.
2. **Configure TLS 1.2/1.3 & Strict CSP (`SEC-10`):** Provision SSL certificates in `infrastructure/nginx/certs` and enable the 443 HTTPS server block + CSP header in `nginx.conf`.
3. **Access Token Revocation Cache (`SEC-12`):** Add a Redis `jti`/token-version check in `authenticate.ts` for instant access-token invalidation on logout or role revocation.
