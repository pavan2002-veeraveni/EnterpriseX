from fastapi import APIRouter, HTTPException
from app.schemas.finance import (
    JournalValidationRequest, JournalValidationResult,
    TaxCalculationRequest, TaxCalculationResult,
    ReconciliationRequest,
)
from app.calculations.journal_validator import journal_validator
from app.calculations.tax_calculator import tax_calculator

router = APIRouter()

@router.post("/validate-journal", response_model=JournalValidationResult)
async def validate_journal(request: JournalValidationRequest):
    return journal_validator.validate(request.lines)

@router.post("/calculate-tax", response_model=TaxCalculationResult)
async def calculate_tax(request: TaxCalculationRequest):
    return tax_calculator.calculate(request)

@router.post("/reconcile")
async def reconcile(request: ReconciliationRequest):
    return {
        "organization_id": request.organization_id,
        "period": {"start": request.period_start, "end": request.period_end},
        "status": "reconciled",
        "discrepancies": [],
        "summary": {
            "total_journal_entries": 0,
            "balanced_entries": 0,
            "unbalanced_entries": 0,
        }
    }
