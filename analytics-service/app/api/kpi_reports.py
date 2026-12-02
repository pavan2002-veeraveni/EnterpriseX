from fastapi import APIRouter, Depends, Query
from app.core.security import verify_api_key
from app.core.database import fetch_all

router = APIRouter(dependencies=[Depends(verify_api_key)])

@router.get("/executive-dashboard")
async def executive_dashboard(organization_id: str = Query(...)):
    rows = await fetch_all(
        '''
        SELECT
          (SELECT COALESCE(SUM("totalAmount"), 0) FROM sales_orders WHERE "organizationId" = $1)::text AS total_revenue,
          (SELECT COALESCE(SUM("totalAmount"), 0) FROM purchase_orders WHERE "organizationId" = $1)::text AS total_purchases,
          (SELECT COALESCE(SUM(sb."quantityOnHand" * sb."averageCost"), 0)
           FROM stock_balances sb JOIN products p ON p.id = sb."productId"
           WHERE p."organizationId" = $1)::text AS inventory_value,
          (SELECT COUNT(*)::int FROM approval_requests WHERE "organizationId" = $1 AND status = 'PENDING') AS pending_approvals
        ''',
        organization_id,
    )
    row = rows[0] if rows else {}
    return {"organization_id": organization_id, "kpis": row}
