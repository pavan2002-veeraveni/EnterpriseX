from decimal import Decimal, ROUND_HALF_UP
from typing import List
from app.schemas.finance import TaxCalculationRequest, TaxCalculationResult

ROUNDING = Decimal("0.01")

class TaxCalculator:
    def calculate(self, req: TaxCalculationRequest) -> TaxCalculationResult:
        amount = req.amount.quantize(ROUNDING, rounding=ROUND_HALF_UP)
        tax_rate = req.tax_rate

        if req.inclusive:
            gross = amount
            net = (gross / (1 + tax_rate)).quantize(ROUNDING, rounding=ROUND_HALF_UP)
            tax = (gross - net).quantize(ROUNDING, rounding=ROUND_HALF_UP)
        else:
            net = amount
            tax = (net * tax_rate).quantize(ROUNDING, rounding=ROUND_HALF_UP)
            gross = (net + tax).quantize(ROUNDING, rounding=ROUND_HALF_UP)

        return TaxCalculationResult(
            gross_amount=gross,
            tax_amount=tax,
            net_amount=net,
            tax_rate=tax_rate,
            tax_type=req.tax_type,
        )

    def calculate_multiple(self, amount: Decimal, tax_rates: List[Decimal]) -> dict:
        results = []
        total_tax = Decimal("0")
        for rate in tax_rates:
            tax = (amount * rate).quantize(ROUNDING, rounding=ROUND_HALF_UP)
            results.append({"rate": str(rate), "tax": str(tax)})
            total_tax += tax
        return {
            "net_amount": str(amount),
            "total_tax": str(total_tax),
            "gross_amount": str(amount + total_tax),
            "breakdown": results,
        }

tax_calculator = TaxCalculator()
