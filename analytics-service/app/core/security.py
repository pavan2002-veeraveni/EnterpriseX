import hmac
from fastapi import Header, HTTPException
from typing import Optional
from app.core.config import settings

async def verify_api_key(x_api_key: Optional[str] = Header(None, alias="X-API-Key")) -> str:
    if not x_api_key or not hmac.compare_digest(x_api_key, settings.ANALYTICS_API_KEY):
        raise HTTPException(status_code=401, detail="Unauthorized: invalid or missing X-API-Key")
    return x_api_key
