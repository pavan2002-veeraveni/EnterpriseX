import pytest
from decimal import Decimal
from app.calculations.journal_validator import JournalValidator
from app.schemas.finance import JournalLineInput

@pytest.fixture
def validator():
    return JournalValidator()

def make_line(account_id: str, debit: str = "0", credit: str = "0") -> JournalLineInput:
    return JournalLineInput(
        account_id=account_id,
        debit_amount=Decimal(debit),
        credit_amount=Decimal(credit),
    )

def test_balanced_journal(validator):
    lines = [
        make_line("1000", debit="500.00"),
        make_line("4000", credit="500.00"),
    ]
    res = validator.validate(lines)
    assert res.is_valid is True
    assert res.total_debits == Decimal("500.00")
    assert res.total_credits == Decimal("500.00")

def test_unbalanced_journal(validator):
    lines = [
        make_line("1000", debit="500.00"),
        make_line("4000", credit="400.00"),
    ]
    res = validator.validate(lines)
    assert res.is_valid is False
    assert res.difference == Decimal("100.00")
