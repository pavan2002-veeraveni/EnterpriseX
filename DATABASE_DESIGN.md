# EnterpriseX – Database Design

## Overview
PostgreSQL 16 is the authoritative datastore. All financial values use `NUMERIC(18,4)`. UUID v4 primary keys are used throughout. Timestamps are stored in UTC.

---

## Entity Relationship Summary

### Organization Hierarchy
```
Organization ──< Branch ──< Department
Organization ──< Warehouse
```

### User & Access
```
User >──< Role (via UserRole)
Role >──< Permission (via RolePermission)
User ──< UserApprovalLimit
User ──< RefreshToken
User ──< LoginAudit
```

### Procurement
```
User ──< PurchaseRequisition ──< PurchaseRequisitionItem ──> Product
PurchaseRequisition ──< PurchaseOrder ──< PurchaseOrderItem ──> Product
PurchaseOrder ──< GoodsReceipt ──< GoodsReceiptItem ──> PurchaseOrderItem
```

### Inventory
```
ProductCategory ──< Product
Product ──< StockBalance (per Warehouse)
Product ──< StockMovement
Product ──< StockReservation
StockMovement ──< StockTransfer
```

### Sales
```
Customer ──< SalesOrder ──< SalesOrderItem ──> Product
SalesOrder ──< SalesInvoice ──< SalesInvoiceItem
```

### Finance
```
ChartOfAccount ──< JournalEntryLine
FinancialPeriod ──< JournalEntry ──< JournalEntryLine
Invoice ──< Payment ──< PaymentAllocation
```

### Approvals & Audit
```
ApprovalWorkflow ──< ApprovalRequest ──< ApprovalAction
Entity ──< AuditLog
```

---

## Table Definitions

### organizations
| Column | Type | Constraints |
|--------|------|-------------|
| id | UUID | PK |
| name | VARCHAR(255) | NOT NULL |
| code | VARCHAR(50) | UNIQUE NOT NULL |
| tax_id | VARCHAR(100) | |
| address | JSONB | |
| is_active | BOOLEAN | DEFAULT true |
| created_at | TIMESTAMPTZ | DEFAULT now() |
| updated_at | TIMESTAMPTZ | |

### branches
| Column | Type | Constraints |
|--------|------|-------------|
| id | UUID | PK |
| organization_id | UUID | FK → organizations |
| name | VARCHAR(255) | NOT NULL |
| code | VARCHAR(50) | UNIQUE within org |
| address | JSONB | |
| is_active | BOOLEAN | DEFAULT true |
| created_at | TIMESTAMPTZ | |
| updated_at | TIMESTAMPTZ | |

### departments
| Column | Type | Constraints |
|--------|------|-------------|
| id | UUID | PK |
| branch_id | UUID | FK → branches |
| name | VARCHAR(255) | NOT NULL |
| code | VARCHAR(50) | |
| manager_id | UUID | FK → users |
| is_active | BOOLEAN | |
| created_at | TIMESTAMPTZ | |

### warehouses
| Column | Type | Constraints |
|--------|------|-------------|
| id | UUID | PK |
| organization_id | UUID | FK → organizations |
| branch_id | UUID | FK → branches |
| name | VARCHAR(255) | NOT NULL |
| code | VARCHAR(50) | UNIQUE within org |
| is_active | BOOLEAN | |
| created_at | TIMESTAMPTZ | |

### users
| Column | Type | Constraints |
|--------|------|-------------|
| id | UUID | PK |
| organization_id | UUID | FK → organizations |
| email | VARCHAR(255) | UNIQUE NOT NULL |
| password_hash | VARCHAR(255) | NOT NULL |
| first_name | VARCHAR(100) | |
| last_name | VARCHAR(100) | |
| is_active | BOOLEAN | DEFAULT true |
| last_login_at | TIMESTAMPTZ | |
| created_at | TIMESTAMPTZ | |
| updated_at | TIMESTAMPTZ | |

### roles
| Column | Type | Constraints |
|--------|------|-------------|
| id | UUID | PK |
| organization_id | UUID | FK → organizations |
| name | VARCHAR(100) | |
| code | VARCHAR(50) | UNIQUE within org |
| description | TEXT | |
| is_system | BOOLEAN | DEFAULT false |
| created_at | TIMESTAMPTZ | |

### permissions
| Column | Type | Constraints |
|--------|------|-------------|
| id | UUID | PK |
| resource | VARCHAR(100) | NOT NULL |
| action | VARCHAR(50) | NOT NULL |
| description | TEXT | |
| UNIQUE | (resource, action) | |

### vendors
| Column | Type | Constraints |
|--------|------|-------------|
| id | UUID | PK |
| organization_id | UUID | FK → organizations |
| name | VARCHAR(255) | NOT NULL |
| code | VARCHAR(50) | UNIQUE within org |
| tax_id | VARCHAR(100) | |
| payment_terms | INTEGER | days |
| status | ENUM | ACTIVE/INACTIVE/SUSPENDED |
| credit_limit | NUMERIC(18,4) | |
| created_at | TIMESTAMPTZ | |

### products
| Column | Type | Constraints |
|--------|------|-------------|
| id | UUID | PK |
| organization_id | UUID | FK → organizations |
| category_id | UUID | FK → product_categories |
| sku | VARCHAR(100) | UNIQUE within org |
| name | VARCHAR(255) | NOT NULL |
| description | TEXT | |
| unit_of_measure | VARCHAR(50) | |
| standard_cost | NUMERIC(18,4) | |
| selling_price | NUMERIC(18,4) | |
| reorder_level | NUMERIC(18,4) | |
| is_active | BOOLEAN | |
| created_at | TIMESTAMPTZ | |

### purchase_orders
| Column | Type | Constraints |
|--------|------|-------------|
| id | UUID | PK |
| organization_id | UUID | FK → organizations |
| po_number | VARCHAR(50) | UNIQUE within org |
| vendor_id | UUID | FK → vendors |
| requisition_id | UUID | FK → purchase_requisitions (nullable) |
| status | ENUM | DRAFT/SUBMITTED/PENDING_APPROVAL/APPROVED/PARTIALLY_RECEIVED/RECEIVED/CLOSED |
| total_amount | NUMERIC(18,4) | |
| approved_by | UUID | FK → users |
| approved_at | TIMESTAMPTZ | |
| expected_delivery | DATE | |
| notes | TEXT | |
| idempotency_key | VARCHAR(255) | UNIQUE |
| created_by | UUID | FK → users |
| created_at | TIMESTAMPTZ | |
| updated_at | TIMESTAMPTZ | |

### stock_balances
| Column | Type | Constraints |
|--------|------|-------------|
| id | UUID | PK |
| product_id | UUID | FK → products |
| warehouse_id | UUID | FK → warehouses |
| quantity_on_hand | NUMERIC(18,4) | DEFAULT 0 CHECK >= 0 |
| quantity_reserved | NUMERIC(18,4) | DEFAULT 0 CHECK >= 0 |
| quantity_available | NUMERIC(18,4) | COMPUTED |
| average_cost | NUMERIC(18,4) | DEFAULT 0 |
| version | INTEGER | optimistic lock |
| UNIQUE | (product_id, warehouse_id) | |

### stock_movements
| Column | Type | Constraints |
|--------|------|-------------|
| id | UUID | PK |
| organization_id | UUID | |
| product_id | UUID | FK → products |
| warehouse_id | UUID | FK → warehouses |
| movement_type | ENUM | GRN_IN/SALE_OUT/TRANSFER_IN/TRANSFER_OUT/ADJ_IN/ADJ_OUT |
| reference_type | VARCHAR(50) | e.g., PURCHASE_ORDER |
| reference_id | UUID | |
| quantity | NUMERIC(18,4) | |
| unit_cost | NUMERIC(18,4) | |
| running_balance | NUMERIC(18,4) | |
| created_by | UUID | FK → users |
| created_at | TIMESTAMPTZ | IMMUTABLE |

### journal_entries
| Column | Type | Constraints |
|--------|------|-------------|
| id | UUID | PK |
| organization_id | UUID | |
| period_id | UUID | FK → financial_periods |
| entry_number | VARCHAR(50) | UNIQUE |
| description | TEXT | |
| reference_type | VARCHAR(50) | |
| reference_id | UUID | |
| is_posted | BOOLEAN | DEFAULT false |
| posted_at | TIMESTAMPTZ | |
| posted_by | UUID | FK → users |
| is_reversal | BOOLEAN | DEFAULT false |
| reversed_entry_id | UUID | FK → journal_entries |
| idempotency_key | VARCHAR(255) | UNIQUE |
| created_at | TIMESTAMPTZ | |

### journal_entry_lines
| Column | Type | Constraints |
|--------|------|-------------|
| id | UUID | PK |
| journal_entry_id | UUID | FK → journal_entries |
| account_id | UUID | FK → chart_of_accounts |
| description | TEXT | |
| debit_amount | NUMERIC(18,4) | DEFAULT 0 CHECK >= 0 |
| credit_amount | NUMERIC(18,4) | DEFAULT 0 CHECK >= 0 |
| CHECK | (debit_amount = 0 OR credit_amount = 0) | cannot be both |

---

## Key Constraints & Indexes
```sql
-- Double-entry enforcement (via trigger / application layer)
-- SUM(debit_amount) = SUM(credit_amount) per journal_entry

-- Duplicate invoice prevention
CREATE UNIQUE INDEX uq_invoices_idempotency ON invoices(idempotency_key);
CREATE UNIQUE INDEX uq_invoices_number_org ON invoices(organization_id, invoice_number);

-- Stock safety
ALTER TABLE stock_balances ADD CONSTRAINT chk_qty_non_negative
  CHECK (quantity_on_hand >= 0 AND quantity_reserved >= 0);

-- Concurrent stock update protection
-- Application uses SELECT ... FOR UPDATE on stock_balances
```

---

## Migration Strategy
- Prisma Migrate manages all schema changes
- Each migration is a numbered, versioned SQL file in `prisma/migrations/`
- Migrations run automatically on container startup via `prisma migrate deploy`
- Production migrations require manual review and approval
- Rollback: backward-compatible additive changes preferred; destructive changes require documented downtime procedure

---

## ER Diagram (Mermaid)
See `docs/database/er_diagram.md` for the full interactive ER diagram.

---
