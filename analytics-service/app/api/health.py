from fastapi import APIRouter
from datetime import datetime, timezone

router = APIRouter()

@router.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "enterprisex-analytics",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "version": "1.0.0",
    }

