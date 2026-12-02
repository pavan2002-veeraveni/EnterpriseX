# EnterpriseX – Analytics Metric Definitions & Benchmarks

| Metric | Formula / Source | Service Owner |
|---|---|---|
| **Trial Balance Parity** | `ABS(SUM(debitAmount) - SUM(creditAmount)) < 0.01` across posted `journal_entries` | Express & FastAPI |
| **Net Profit** | `SUM(REVENUE credits - debits) - SUM(EXPENSE debits - credits)` | Express & FastAPI |
| **Inventory Valuation (WAC)** | `SUM(stock_balances.quantityOnHand * stock_balances.averageCost)` | Express & FastAPI |
| **Accounts Payable (AP)** | `SUM(totalAmount - paidAmount)` for `PURCHASE` invoices in `POSTED`/`PARTIALLY_PAID` | Express |
| **Accounts Receivable (AR)** | `SUM(totalAmount - paidAmount)` for `SALES` invoices in `POSTED`/`PARTIALLY_PAID` | Express |

## Deterministic Benchmark
`analytics-service/tests/test_benchmarks.py` validates 1,000 journal entry lines using `Decimal` arithmetic in `< 250ms` with zero floating-point drift.
