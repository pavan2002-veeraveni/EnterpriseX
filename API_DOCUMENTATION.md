# EnterpriseX – REST API Documentation

All endpoints are versioned under `/api/v1/`.

## Authentication & Users
- `POST /api/v1/auth/login` – User authentication, returns JWT access and refresh token.
- `POST /api/v1/auth/refresh` – Rotates refresh token.
- `POST /api/v1/auth/logout` – Revokes session token.
- `GET /api/v1/users` – List organization users (RBAC gated).

## Procurement
- `GET /api/v1/purchase-orders` – List purchase orders.
- `POST /api/v1/purchase-orders` – Create PO (accepts idempotency key).
- `POST /api/v1/purchase-orders/:id/submit` – Submit PO for approval.
- `POST /api/v1/purchase-orders/:id/approve` – Approve PO.
- `POST /api/v1/goods-receipts` – Post GRN, updates stock ledger and PO received quantities.

## Inventory
- `GET /api/v1/inventory/balances` – Warehouse stock balances.
- `POST /api/v1/inventory/adjust` – Record inventory adjustment and movement.
- `GET /api/v1/stock-ledger` – Stock movement audit trail.

## Finance & Accounting
- `GET /api/v1/accounts` – Chart of Accounts tree.
- `GET /api/v1/journals` – Journal entries list.
- `POST /api/v1/journals` – Post double-entry journal (Debits == Credits strictly enforced).
- `POST /api/v1/journals/:id/reverse` – Create audit-compliant reversal entry.
- `GET /api/v1/reports/trial-balance` – General ledger trial balance.
