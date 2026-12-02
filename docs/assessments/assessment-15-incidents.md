# Assessment 15 – ERP Incident Simulations & Root Cause Analysis

## Incident 1: Ledger Imbalance Prevention
- **Symptom**: User attempts to post an out-of-balance journal entry ($1,500 Debit vs $1,400 Credit).
- **Root Cause**: Accounting operator error or erroneous tax calculation rounding.
- **Prevention Mechanism**: Express backend checks `abs(sum(debits) - sum(credits)) < 0.001` inside a database transaction before committing. Python analytics validator independently cross-verifies lines.
- **Regression Test**: `tests/incidents/assessment-15-incidents.test.ts` (Scenario 1).

## Incident 2: Duplicate Invoice Posting
- **Symptom**: Network retry causes client to submit vendor invoice twice, risking double payment.
- **Root Cause**: Unreliable client network or browser refresh during payment submit.
- **Prevention Mechanism**: `X-Idempotency-Key` header cached in `idempotency_records` table, combined with PostgreSQL unique constraint on `(organization_id, invoice_number)`.
- **Regression Test**: `tests/incidents/assessment-15-incidents.test.ts` (Scenario 2).

## Incident 3: Incorrect Stock Valuation & Negative Stock
- **Symptom**: Warehouse dispatch occurs when physical inventory is zero or lower than requested quantity.
- **Root Cause**: Race condition in concurrent sales order dispatch.
- **Prevention Mechanism**: Stock balance decrement runs inside a serializable database transaction using optimistic concurrency versioning (`version`) and check constraint `quantity_on_hand >= 0`.
- **Regression Test**: `tests/incidents/assessment-15-incidents.test.ts` (Scenario 3).
