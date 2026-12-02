from fastapi import APIRouter, Query

router = APIRouter()

@router.get("/summary")
async def procurement_summary(organization_id: str = Query(...)):
    return {
        "organization_id": organization_id,
        "total_purchase_orders": 0,
        "total_value": "0.00",
        "pending_approval": 0,
    }
