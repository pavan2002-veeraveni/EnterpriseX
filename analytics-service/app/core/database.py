import asyncpg
from app.core.config import settings

async def fetch_all(query: str, *args):
    conn = await asyncpg.connect(settings.DATABASE_URL)
    try:
        rows = await conn.fetch(query, *args)
        return [dict(r) for r in rows]
    finally:
        await conn.close()
