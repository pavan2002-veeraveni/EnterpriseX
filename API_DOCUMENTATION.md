# EnterpriseX – REST API & State Transition Documentation

Base URL: `/api/v1` | Interactive Swagger UI: `/api/v1/docs` | OpenAPI JSON: `/api/v1/docs/openapi.json`

## Standard Response & Error Format
Success: `{ "success": true, "data": ..., "meta": { "page": 1, "pageSize": 20, "total": 1, "totalPages": 1 }, "requestId": "..." }`  
Error: `{ "success": false, "error": { "code": "VALIDATION_ERROR | FORBIDDEN | BUSINESS_RULE_VIOLATION | CONFLICT", "message": "..." }, "requestId": "..." }`

## State Transitions
- **Purchase Order**: `DRAFT -> PENDING_APPROVAL -> APPROVED -> SENT_TO_VENDOR -> PARTIALLY_RECEIVED -> RECEIVED -> CLOSED` (or `REJECTED` / `CANCELLED`)
- **Sales Order**: `DRAFT -> PENDING_APPROVAL -> APPROVED (Stock Reserved) -> FULFILLED -> INVOICED`
- **Invoice**: `DRAFT -> POSTED (GL Journal Created) -> PARTIALLY_PAID -> PAID` (or `REVERSED` / `CANCELLED`)
- **Journal Entry**: `DRAFT -> POSTED (Immutable)` -> Corrections via `POST /journals/:id/reverse`

## Endpoints & Required Permissions
| Module | Endpoints | Required Permissions |
|---|---|---|
| Auth | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/profile`, `PATCH /auth/change-password` | Public (`login`/`refresh`) / Authenticated |
| Users & Roles | `GET/POST/PATCH /users`, `PATCH /users/:id/activate`, `PATCH /users/:id/deactivate`, `PATCH /users/:id/roles`, `GET /users/roles` | `users:read`, `users:create`, `users:update` |
| Organization | `GET/PATCH /organizations`, `GET/POST/PATCH /branches`, `GET/POST/PATCH /departments`, `GET/POST/PATCH /warehouses` | `organizations:read/update`, `inventory:read/adjust` |
| Vendors & Customers | `GET/POST/PATCH /vendors`, `PATCH /vendors/:id/deactivate`, `GET/POST/PATCH /customers` | `vendors:*`, `customers:*` |
| Products & Inventory | `GET/POST/PATCH /products`, `GET/POST /products/categories`, `GET /inventory/balances`, `GET /inventory/alerts/low-stock`, `POST /inventory/adjust`, `GET /stock-ledger`, `GET/POST /stock-transfers`, `POST /stock-transfers/:id/complete` | `products:*`, `inventory:*`, `stock_transfers:*` |
| Procurement | `GET/POST /purchase-requisitions`, `POST /:id/submit|approve|reject|convert-to-po`, `GET/POST /purchase-orders`, `POST /:id/submit|approve|reject|send|cancel`, `GET/POST /goods-receipts` | `purchase_requisitions:*`, `purchase_orders:*`, `goods_receipts:*` |
| Sales | `GET/POST /sales-orders`, `POST /:id/submit|approve|fulfill` | `sales_orders:*` |
| Invoices & Payments | `GET/POST /invoices`, `POST /:id/post`, `POST /:id/cancel`, `GET/POST /payments`, `POST /:id/reverse` | `invoices:*`, `payments:*` |
| Finance | `GET/POST /accounts`, `GET/POST /accounts/taxes`, `GET/POST /journals`, `POST /:id/post|reverse`, `GET/POST /financial-periods`, `PATCH /:id/close` | `accounts:*`, `journals:*` |
| Approvals & Audit | `GET /approvals/pending`, `POST /approvals/:id/action`, `GET /audit-logs` | `approvals:*`, `audit_logs:read` |
| Reports & Integrations | `GET /reports/dashboard|trial-balance|profit-loss|export/:type`, `GET /integrations/logs`, `POST /integrations/notifications/email|documents|vendors/sync-po/:poId|webhooks/vendor|accounting/import` | `reports:read/export`, `vendors:update`, `journals:create` |
