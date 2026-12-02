from fastapi import APIRouter, Depends
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel
from datetime import datetime, timezone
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
import pandas as pd

router = APIRouter(dependencies=[Depends(verify_api_key)])

class FinancialExportRequest(BaseModel):
    organization_id: str
    report_type: str = "trial_balance"
    format: str = "json"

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
        def _parse_naive_utc(value: str) -> datetime:
            dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
            if dt.tzinfo is not None:
                dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
            return dt

        start_dt = _parse_naive_utc(request.period_start)
        end_dt = _parse_naive_utc(request.period_end)
        rows = await fetch_all(
            '''
            SELECT je."entryNumber",
                   COALESCE(SUM(jel."debitAmount"), 0) AS total_debits,
                   COALESCE(SUM(jel."creditAmount"), 0) AS total_credits
            FROM journal_entries je
            JOIN journal_entry_lines jel ON jel."journalEntryId" = je.id
            WHERE je."organizationId" = $1
              AND je."isPosted" = true
              AND je."createdAt" >= $2
              AND je."createdAt" <= $3
            GROUP BY je.id, je."entryNumber"
            ''',
            request.organization_id,
            start_dt,
            end_dt,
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

@router.post("/export")
async def export_financial_data(request: FinancialExportRequest):
    rows = await fetch_all(
        '''
        SELECT coa.code, coa.name, coa."accountType" AS type,
               COALESCE(SUM(jel."debitAmount"), 0)::text AS debits,
               COALESCE(SUM(jel."creditAmount"), 0)::text AS credits
        FROM chart_of_accounts coa
        LEFT JOIN (
            journal_entry_lines jel
            JOIN journal_entries je ON je.id = jel."journalEntryId" AND je."isPosted" = true
        ) ON jel."accountId" = coa.id
        WHERE coa."organizationId" = $1
        GROUP BY coa.id, coa.code, coa.name, coa."accountType"
        ORDER BY coa.code ASC
        ''',
        request.organization_id,
    )
    if request.format == "csv":
        df = pd.DataFrame(rows) if rows else pd.DataFrame(columns=["code", "name", "type", "debits", "credits"])
        return PlainTextResponse(content=df.to_csv(index=False), media_type="text/csv")
    return {"report_type": request.report_type, "organization_id": request.organization_id, "rows": rows}
