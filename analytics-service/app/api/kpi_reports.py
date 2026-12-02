from fastapi import APIRouter, Query

router = APIRouter()

@router.get("/executive-dashboard")
async def executive_dashboard(organization_id: str = Query(...)):
    return {
        "organization_id": organization_id,
        "kpis": {
            "total_revenue": "0.00",
            "total_purchases": "0.00",
            "inventory_value": "0.00",
            "accounts_payable": "0.00",
            "accounts_receivable": "0.00",
            "pending_approvals": 0,
        }
    }
