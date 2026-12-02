# EnterpriseX – Critical Business Workflows

## Workflow 1: Purchase-to-Pay
```
[Requisition (PR)] --> [PO Generated] --> [Approval Limits Gated]
       |
       v
[Goods Receipt (GRN)] --> [Stock Ledger Updated (Avg Cost)]
       |
       v
[Three-Way Matching] --> [Vendor Invoice Posted] --> [Double-Entry Journal]
       |
       v
[Payment Recorded] --> [Accounts Payable Cleared]
```

## Workflow 2: Order-to-Cash
```
[Customer Order (SO)] --> [Stock Availability Check] --> [Stock Reserved]
       |
       v
[Fulfill Order] --> [Stock Deducted (SALE_OUT)] --> [Sales Invoice]
       |
       v
[General Ledger Posted] --> [Customer Payment Recorded] --> [AR Cleared]
```

## Workflow 3: Invoice Duplicate Prevention
Every incoming invoice endpoint checks:
1. `X-Idempotency-Key` header against `idempotency_records` table.
2. Composite uniqueness `(organization_id, invoice_number)`.
Any duplicate invocation returns the cached response with zero side-effects.
