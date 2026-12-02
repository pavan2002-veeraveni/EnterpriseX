import os
import pytest
import asyncpg
from httpx import AsyncClient, ASGITransport
from app.main import app
from app.core.config import settings

pytestmark = pytest.mark.skipif(
    os.getenv("RUN_DB_TESTS") != "1",
    reason="Database-backed Python report tests run when RUN_DB_TESTS=1",
)

AUTH_HEADERS = {"X-API-Key": settings.ANALYTICS_API_KEY}

@pytest.mark.asyncio
async def test_live_postgres_reports_and_export():
    conn = await asyncpg.connect(settings.DATABASE_URL)
    try:
        org = await conn.fetchrow('SELECT id FROM organizations LIMIT 1')
        assert org is not None
        org_id = org["id"]
    finally:
        await conn.close()

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        tb = await ac.get(f"/api/v1/reports/finance/trial-balance?organization_id={org_id}", headers=AUTH_HEADERS)
        pl = await ac.get(f"/api/v1/reports/finance/profit-loss?organization_id={org_id}", headers=AUTH_HEADERS)
        proc = await ac.get(f"/api/v1/reports/procurement/summary?organization_id={org_id}", headers=AUTH_HEADERS)
        inv = await ac.get(f"/api/v1/reports/inventory/valuation?organization_id={org_id}", headers=AUTH_HEADERS)
        sales = await ac.get(f"/api/v1/reports/sales/summary?organization_id={org_id}", headers=AUTH_HEADERS)
        kpi = await ac.get(f"/api/v1/reports/kpi/executive-dashboard?organization_id={org_id}", headers=AUTH_HEADERS)
        rec = await ac.post(
            "/api/v1/finance/reconcile",
            headers=AUTH_HEADERS,
            json={"organization_id": org_id, "period_start": "2020-01-01T00:00:00Z", "period_end": "2030-12-31T23:59:59Z"},
        )
        exp = await ac.post(
            "/api/v1/finance/export",
            headers=AUTH_HEADERS,
            json={"organization_id": org_id, "report_type": "trial_balance", "format": "csv"},
        )

    assert tb.status_code == 200 and tb.json()["totals"]["balanced"] is True
    assert pl.status_code == 200
    assert proc.status_code == 200
    assert inv.status_code == 200
    assert sales.status_code == 200
    assert kpi.status_code == 200
    assert rec.status_code == 200 and rec.json()["status"] == "reconciled"
    assert exp.status_code == 200 and "code,name,type,debits,credits" in exp.text
