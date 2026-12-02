from fastapi import APIRouter, Depends, Query
from decimal import Decimal
import pandas as pd
from app.core.security import verify_api_key
from app.core.database import fetch_all

router = APIRouter(dependencies=[Depends(verify_api_key)])

@router.get("/trial-balance")
async def trial_balance(organization_id: str = Query(...)):
    rows = await fetch_all(
        '''
        SELECT coa.code, coa.name, coa."accountType" AS type,
               COALESCE(SUM(jel."debitAmount"), 0) AS debits,
               COALESCE(SUM(jel."creditAmount"), 0) AS credits
        FROM chart_of_accounts coa
        LEFT JOIN (
            journal_entry_lines jel
            JOIN journal_entries je ON je.id = jel."journalEntryId" AND je."isPosted" = true
        ) ON jel."accountId" = coa.id
        WHERE coa."organizationId" = $1
        GROUP BY coa.id, coa.code, coa.name, coa."accountType"
        ORDER BY coa.code ASC
        ''',
        organization_id,
    )
    df = pd.DataFrame(rows) if rows else pd.DataFrame(columns=["code", "name", "type", "debits", "credits"])
    total_debits = sum((Decimal(str(r["debits"])) for r in rows), Decimal("0"))
    total_credits = sum((Decimal(str(r["credits"])) for r in rows), Decimal("0"))
    return {
        "organization_id": organization_id,
        "accounts": df.to_dict(orient="records"),
        "totals": {
            "total_debits": f"{total_debits:.2f}",
            "total_credits": f"{total_credits:.2f}",
            "balanced": abs(total_debits - total_credits) < Decimal("0.01"),
        },
    }

@router.get("/profit-loss")
async def profit_loss(organization_id: str = Query(...)):
    rows = await fetch_all(
        '''
        SELECT coa.code, coa.name, coa."accountType" AS type,
               COALESCE(SUM(jel."debitAmount"), 0) AS debits,
               COALESCE(SUM(jel."creditAmount"), 0) AS credits
        FROM chart_of_accounts coa
        LEFT JOIN (
            journal_entry_lines jel
            JOIN journal_entries je ON je.id = jel."journalEntryId" AND je."isPosted" = true
        ) ON jel."accountId" = coa.id
        WHERE coa."organizationId" = $1 AND coa."accountType" IN ('REVENUE', 'EXPENSE')
        GROUP BY coa.id, coa.code, coa.name, coa."accountType"
        ORDER BY coa.code ASC
        ''',
        organization_id,
    )
    rev = sum((Decimal(str(r["credits"])) - Decimal(str(r["debits"])) for r in rows if r["type"] == "REVENUE"), Decimal("0"))
    exp = sum((Decimal(str(r["debits"])) - Decimal(str(r["credits"])) for r in rows if r["type"] == "EXPENSE"), Decimal("0"))
    return {
        "organization_id": organization_id,
        "revenue": {"total": f"{rev:.2f}", "breakdown": [r for r in rows if r["type"] == "REVENUE"]},
        "expenses": {"total": f"{exp:.2f}", "breakdown": [r for r in rows if r["type"] == "EXPENSE"]},
        "net_profit": f"{(rev - exp):.2f}",
    }
