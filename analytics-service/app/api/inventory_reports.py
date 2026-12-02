from fastapi import APIRouter, Depends, Query
from decimal import Decimal
from app.core.security import verify_api_key
from app.core.database import fetch_all

router = APIRouter(dependencies=[Depends(verify_api_key)])

@router.get("/valuation")
async def inventory_valuation(organization_id: str = Query(...)):
    rows = await fetch_all(
        '''
        SELECT p.sku, p.name, w.code AS warehouse_code,
               sb."quantityOnHand"::text AS quantity_on_hand,
               sb."averageCost"::text AS average_cost,
               (sb."quantityOnHand" * sb."averageCost")::text AS line_value
        FROM stock_balances sb
        JOIN products p ON p.id = sb."productId"
        JOIN warehouses w ON w.id = sb."warehouseId"
        WHERE p."organizationId" = $1
        ORDER BY p.sku ASC
        ''',
        organization_id,
    )
    total = sum((Decimal(r["line_value"]) for r in rows), Decimal("0"))
    return {"organization_id": organization_id, "total_value": f"{total:.2f}", "items": rows}
