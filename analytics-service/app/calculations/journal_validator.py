from decimal import Decimal
from typing import List
from app.schemas.finance import JournalLineInput, JournalValidationResult

TOLERANCE = Decimal("0.001")

class JournalValidator:
    def validate(self, lines: List[JournalLineInput]) -> JournalValidationResult:
        errors: List[str] = []
        warnings: List[str] = []

        if not lines:
            errors.append("Journal entry must have at least one line")
            return JournalValidationResult(
                is_valid=False,
                total_debits=Decimal("0"),
                total_credits=Decimal("0"),
                difference=Decimal("0"),
                errors=errors,
                warnings=warnings,
            )

        for i, line in enumerate(lines):
            if line.debit_amount > 0 and line.credit_amount > 0:
                errors.append(f"Line {i+1}: Cannot have both debit and credit amounts")
            if line.debit_amount == 0 and line.credit_amount == 0:
                warnings.append(f"Line {i+1}: Both debit and credit are zero")
            if not line.account_id:
                errors.append(f"Line {i+1}: Account ID is required")

        total_debits = sum((l.debit_amount for l in lines), Decimal("0"))
        total_credits = sum((l.credit_amount for l in lines), Decimal("0"))
        difference = abs(total_debits - total_credits)

        if difference > TOLERANCE:
            errors.append(
                f"Journal is not balanced: Total debits ({total_debits}) != Total credits ({total_credits}). Difference: {difference}"
            )

        return JournalValidationResult(
            is_valid=len(errors) == 0,
            total_debits=total_debits,
            total_credits=total_credits,
            difference=difference,
            errors=errors,
            warnings=warnings,
        )

journal_validator = JournalValidator()
