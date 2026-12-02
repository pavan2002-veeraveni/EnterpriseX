import time
from decimal import Decimal
from app.calculations.journal_validator import JournalValidator
from app.calculations.tax_calculator import TaxCalculator
from app.schemas.finance import JournalLineInput

def test_validate_1000_journal_lines_under_250ms():
    validator = JournalValidator()
    lines = [
        JournalLineInput(account_id=f"ACC-{i}", debit_amount=Decimal("10.00"), credit_amount=Decimal("0"))
        for i in range(500)
    ] + [
        JournalLineInput(account_id=f"ACC-{i+500}", debit_amount=Decimal("0"), credit_amount=Decimal("10.00"))
        for i in range(500)
    ]
    start = time.perf_counter()
    res = validator.validate(lines)
    elapsed_ms = (time.perf_counter() - start) * 1000
    assert res.is_valid is True
    assert res.total_debits == Decimal("5000.00")
    assert elapsed_ms < 250

def test_stacked_tax_calculation():
    calc = TaxCalculator()
    res = calc.calculate_multiple(Decimal("1000.00"), [Decimal("0.10"), Decimal("0.05")])
    assert res["total_tax"] == "150.00"
    assert res["gross_amount"] == "1150.00"
