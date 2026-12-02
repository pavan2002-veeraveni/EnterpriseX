from fastapi import APIRouter, Depends
from app.schemas.finance import (
    JournalValidationRequest, JournalValidationResult,
    TaxCalculationRequest, TaxCalculationResult,
    ReconciliationRequest,
)
from app.calculations.journal_validator import journal_validator
from app.calculations.tax_calculator import tax_calculator
from app.core.security import verify_api_key
from app.core.database import fetch_all
from decimal import Decimal

router = APIRouter(dependencies=[Depends(verify_api_key)])

@router.post("/validate-journal", response_model=JournalValidationResult)
async def validate_journal(request: JournalValidationRequest):
    return journal_validator.validate(request.lines)

@router.post("/calculate-tax", response_model=TaxCalculationResult)
async def calculate_tax(request: TaxCalculationRequest):
    return tax_calculator.calculate(request)

@router.post("/reconcile")
async def reconcile(request: ReconciliationRequest):
    discrepancies = []
    total_entries = 0
    balanced_entries = 0

    if request.entries is not None:
        total_entries = len(request.entries)
        for entry in request.entries:
            res = journal_validator.validate(entry.lines)
            if res.is_valid:
                balanced_entries += 1
            else:
                discrepancies.append({
                    "entry_number": entry.entry_number,
                    "difference": str(res.difference),
                    "errors": res.errors,
                })
    else:
        rows = await fetch_all(
            '''
            SELECT je."entryNumber",
                   COALESCE(SUM(jel."debitAmount"), 0) AS total_debits,
                   COALESCE(SUM(jel."creditAmount"), 0) AS total_credits
            FROM journal_entries je
            JOIN journal_entry_lines jel ON jel."journalEntryId" = je.id
            WHERE je."organizationId" = $1
              AND je."isPosted" = true
              AND je."createdAt" >= $2::timestamptz
              AND je."createdAt" <= $3::timestamptz
            GROUP BY je.id, je."entryNumber"
            ''',
            request.organization_id,
            request.period_start,
            request.period_end,
        )
        total_entries = len(rows)
        for row in rows:
            diff = abs(Decimal(str(row["total_debits"])) - Decimal(str(row["total_credits"])))
            if diff <= Decimal("0.001"):
                balanced_entries += 1
            else:
                discrepancies.append({
                    "entry_number": row["entryNumber"],
                    "difference": str(diff),
                    "errors": [f"Debits ({row['total_debits']}) != Credits ({row['total_credits']})"],
                })

    return {
        "organization_id": request.organization_id,
        "period": {"start": request.period_start, "end": request.period_end},
        "status": "reconciled" if len(discrepancies) == 0 else "discrepancies_found",
        "discrepancies": discrepancies,
        "summary": {
            "total_journal_entries": total_entries,
            "balanced_entries": balanced_entries,
            "unbalanced_entries": len(discrepancies),
        },
    }
