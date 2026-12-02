import pytest
from decimal import Decimal
from app.calculations.tax_calculator import TaxCalculator
from app.schemas.finance import TaxCalculationRequest

def test_exclusive_tax():
    calc = TaxCalculator()
    req = TaxCalculationRequest(amount=Decimal("100.00"), tax_rate=Decimal("0.10"))
    res = calc.calculate(req)
    assert res.net_amount == Decimal("100.00")
    assert res.tax_amount == Decimal("10.00")
    assert res.gross_amount == Decimal("110.00")

def test_inclusive_tax():
    calc = TaxCalculator()
    req = TaxCalculationRequest(amount=Decimal("110.00"), tax_rate=Decimal("0.10"), inclusive=True)
    res = calc.calculate(req)
    assert res.net_amount == Decimal("100.00")
    assert res.tax_amount == Decimal("10.00")
    assert res.gross_amount == Decimal("110.00")
