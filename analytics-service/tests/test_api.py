import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app
from app.core.config import settings

AUTH_HEADERS = {"X-API-Key": settings.ANALYTICS_API_KEY}

@pytest.mark.asyncio
async def test_health():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

@pytest.mark.asyncio
async def test_finance_endpoints_require_api_key():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.post("/api/v1/finance/calculate-tax", json={"amount": "100.00", "tax_rate": "0.10"})
    assert res.status_code == 401

@pytest.mark.asyncio
async def test_validate_journal_api_balanced_and_unbalanced():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res_ok = await ac.post(
            "/api/v1/finance/validate-journal",
            headers=AUTH_HEADERS,
            json={
                "organization_id": "org-1",
                "description": "Balanced",
                "lines": [
                    {"account_id": "1000", "debit_amount": "250.00", "credit_amount": "0"},
                    {"account_id": "4000", "debit_amount": "0", "credit_amount": "250.00"},
                ],
            },
        )
        res_bad = await ac.post(
            "/api/v1/finance/validate-journal",
            headers=AUTH_HEADERS,
            json={
                "organization_id": "org-1",
                "description": "Unbalanced",
                "lines": [
                    {"account_id": "1000", "debit_amount": "250.00", "credit_amount": "0"},
                    {"account_id": "4000", "debit_amount": "0", "credit_amount": "200.00"},
                ],
            },
        )
    assert res_ok.status_code == 200 and res_ok.json()["is_valid"] is True
    assert res_bad.status_code == 200 and res_bad.json()["is_valid"] is False

@pytest.mark.asyncio
async def test_calculate_tax_api_and_reject_negative():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.post(
            "/api/v1/finance/calculate-tax",
            headers=AUTH_HEADERS,
            json={"amount": "100.00", "tax_rate": "0.18", "tax_type": "GST", "inclusive": False},
        )
        res_neg = await ac.post(
            "/api/v1/finance/calculate-tax",
            headers=AUTH_HEADERS,
            json={"amount": "-10.00", "tax_rate": "0.10"},
        )
    assert res.status_code == 200
    assert res.json()["tax_amount"] == "18.00"
    assert res.json()["gross_amount"] == "118.00"
    assert res_neg.status_code == 422

@pytest.mark.asyncio
async def test_reconcile_entries_detects_discrepancies():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.post(
            "/api/v1/finance/reconcile",
            headers=AUTH_HEADERS,
            json={
                "organization_id": "org-1",
                "period_start": "2026-01-01",
                "period_end": "2026-12-31",
                "entries": [
                    {
                        "entry_number": "JE-1",
                        "lines": [
                            {"account_id": "1000", "debit_amount": "100", "credit_amount": "0"},
                            {"account_id": "4000", "debit_amount": "0", "credit_amount": "100"},
                        ],
                    },
                    {
                        "entry_number": "JE-2",
                        "lines": [
                            {"account_id": "1000", "debit_amount": "100", "credit_amount": "0"},
                            {"account_id": "4000", "debit_amount": "0", "credit_amount": "90"},
                        ],
                    },
                ],
            },
        )
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "discrepancies_found"
    assert body["summary"]["balanced_entries"] == 1
    assert body["summary"]["unbalanced_entries"] == 1
