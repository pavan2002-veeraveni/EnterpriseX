from fastapi import APIRouter, Query

router = APIRouter()

@router.get("/trial-balance")
async def trial_balance(organization_id: str = Query(...)):
    return {
        "organization_id": organization_id,
        "accounts": [],
        "totals": {"total_debits": "0.00", "total_credits": "0.00", "balanced": True},
    }

@router.get("/profit-loss")
async def profit_loss(organization_id: str = Query(...)):
    return {
        "organization_id": organization_id,
        "revenue": {"total": "0.00", "breakdown": []},
        "expenses": {"total": "0.00", "breakdown": []},
        "net_profit": "0.00",
    }
