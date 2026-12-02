from fastapi import APIRouter, Query

router = APIRouter()

@router.get("/summary")
async def sales_summary(organization_id: str = Query(...)):
    return {
        "organization_id": organization_id,
        "total_orders": 0,
        "total_revenue": "0.00",
    }
