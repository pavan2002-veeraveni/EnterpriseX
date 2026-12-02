from pydantic import BaseModel, field_validator
from typing import List, Optional
from decimal import Decimal

class JournalLineInput(BaseModel):
    account_id: str
    description: Optional[str] = None
    debit_amount: Decimal = Decimal("0")
    credit_amount: Decimal = Decimal("0")

    @field_validator("debit_amount", "credit_amount")
    @classmethod
    def validate_non_negative(cls, v: Decimal) -> Decimal:
        if v < 0:
            raise ValueError("Amount cannot be negative")
        return v

class JournalValidationRequest(BaseModel):
    organization_id: str
    description: str
    lines: List[JournalLineInput]

class JournalValidationResult(BaseModel):
    is_valid: bool
    total_debits: Decimal
    total_credits: Decimal
    difference: Decimal
    errors: List[str]
    warnings: List[str]

class TaxCalculationRequest(BaseModel):
    amount: Decimal
    tax_rate: Decimal
    tax_type: str = "VAT"
    inclusive: bool = False

    @field_validator("amount", "tax_rate")
    @classmethod
    def validate_non_negative(cls, v: Decimal) -> Decimal:
        if v < 0:
            raise ValueError("Value cannot be negative")
        return v

class TaxCalculationResult(BaseModel):
    gross_amount: Decimal
    tax_amount: Decimal
    net_amount: Decimal
    tax_rate: Decimal
    tax_type: str

class ReconciliationEntry(BaseModel):
    entry_number: str
    lines: List[JournalLineInput]

class ReconciliationRequest(BaseModel):
    organization_id: str
    period_start: str
    period_end: str
    entries: Optional[List[ReconciliationEntry]] = None
