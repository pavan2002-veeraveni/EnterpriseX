from fastapi import APIRouter, Depends, Query
from app.core.security import verify_api_key
from app.core.database import fetch_all

router = APIRouter(dependencies=[Depends(verify_api_key)])

@router.get("/summary")
async def sales_summary(organization_id: str = Query(...)):
    rows = await fetch_all(
        '''
        SELECT COUNT(*)::int AS total_orders,
               COALESCE(SUM("totalAmount"), 0)::text AS total_revenue
        FROM sales_orders WHERE "organizationId" = $1
        ''',
        organization_id,
    )
    row = rows[0] if rows else {"total_orders": 0, "total_revenue": "0.00"}
    return {"organization_id": organization_id, **row}
