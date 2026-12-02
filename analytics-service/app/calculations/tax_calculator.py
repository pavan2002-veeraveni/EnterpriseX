from decimal import Decimal, ROUND_HALF_UP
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

tax_calculator = TaxCalculator()
