# Assessment 15 – ERP Incident Simulations & Root Cause Analysis (All 5 Scenarios)

## Incident 1: Ledger Imbalance Prevention
- **Symptom**: Attempt to post an out-of-balance journal entry ($500 Debit vs $400 Credit).
- **Root Cause**: Operator data-entry error or floating-point rounding drift.
- **Reproduction**: `POST /api/v1/journals` with `debitAmount: 500`, `creditAmount: 400`.
- **Prevention & Fix**: `Decimal` arithmetic (`MONEY_TOLERANCE = 0.001`) enforced in `journal.router.ts` and `analytics-service` `JournalValidator`; PostgreSQL `CHECK` constraints (`chk_journal_lines_amounts`) and `trg_prevent_posted_journal_update` protect posted journals.
- **Regression Test**: `erp-workflows.db.test.ts` Test #4 (asserts `422` rejection + DB trigger immutability error).

## Incident 2: Duplicate Invoice Posting
- **Symptom**: Network retry submits the same vendor invoice twice, risking double AP liability and double payment.
- **Root Cause**: Unreliable client retry without idempotency tracking.
- **Reproduction**: Two `POST /api/v1/invoices` calls with identical `X-Idempotency-Key` or `invoiceNumber`.
- **Prevention & Fix**: `idempotency_records` table + unique constraint `(organizationId, invoiceNumber)` + unique `idempotencyKey` replay cached `200` response without creating duplicate rows.
- **Regression Test**: `erp-workflows.db.test.ts` Test #2.

## Incident 3: Incorrect Stock Valuation & Negative Stock
- **Symptom**: Dispatch or manual stock adjustment attempts to deduct more inventory than physically on hand.
- **Root Cause**: Missing stock guard or concurrent warehouse dispatch race condition.
- **Reproduction**: `POST /api/v1/inventory/adjust` with `adjustmentQty: -999999`.
- **Prevention & Fix**: `Decimal` weighted-average cost calculation inside `prisma.$transaction`, optimistic concurrency check (`version`), and PostgreSQL constraint `chk_stock_balances_non_negative`.
- **Regression Test**: `erp-workflows.db.test.ts` Test #5 (`422` rejection).

## Incident 4: Partial Workflow Completion & Failed Transaction Recovery
- **Symptom**: Sales Order fulfillment fails partway through (e.g., second line item lacks stock or GL account missing), risking partial stock deduction without matching invoice/COGS journal.
- **Root Cause**: Non-atomic multi-step business logic across stock balances, stock movements, invoices, and journals.
- **Reproduction**: Triggering a fulfillment or multi-step transaction where a later step fails (`POST /api/v1/sales-orders/:id/fulfill` with missing warehouse stock on item 2).
- **Prevention & Fix**: All multi-table workflows (`gr.router.ts`, `so.router.ts`, `invoice.router.ts`, `payment.router.ts`, `stock-transfer.router.ts`) run inside a single `prisma.$transaction(...)` boundary so PostgreSQL automatically rolls back all prior writes on failure.
- **Regression Test**: `erp-workflows.db.test.ts` Test #6 (Transaction Failure Recovery).

## Incident 5: Inconsistent Module Data (Three-Way Match Violation)
- **Symptom**: Vendor invoice submitted before Goods Receipt or with quantity/unit price exceeding PO/GRN values, causing AP and Inventory GRNI mismatch.
- **Root Cause**: Absence of cross-module validation between Purchasing, Receiving, and Accounts Payable.
- **Reproduction**: `POST /api/v1/invoices` (`PURCHASE` with `purchaseOrderId`) before GRN exists, or with invoiced quantity > GRN accepted quantity.
- **Prevention & Fix**: `invoice.router.ts` enforces Three-Way Matching (`PO ↔ GRN ↔ Invoice`) and stamps `threeWayMatchId` only when quantities and unit prices match posted GRNs.
- **Regression Test**: `erp-workflows.db.test.ts` Test #2.
