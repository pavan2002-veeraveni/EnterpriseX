from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import structlog
import time
import uuid

from app.core.config import settings
from app.core.logging import setup_logging
from app.api import (
    health,
    finance_reports,
    procurement_reports,
    inventory_reports,
    sales_reports,
    kpi_reports,
    finance_processing,
)

setup_logging()
logger = structlog.get_logger()

app = FastAPI(
    title="EnterpriseX Analytics Service",
    description="Financial processing, analytics, and reporting for EnterpriseX ERP",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.BACKEND_URL, "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def request_middleware(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID", str(uuid.uuid4()))
    start_time = time.time()
    response = await call_next(request)
    process_time = (time.time() - start_time) * 1000
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Process-Time"] = f"{process_time:.2f}ms"
    logger.info(
        "request_completed",
        method=request.method,
        path=request.url.path,
        status_code=response.status_code,
        process_time_ms=round(process_time, 2),
        request_id=request_id,
    )
    return response

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error("unhandled_exception", error=str(exc), path=request.url.path)
    return JSONResponse(
        status_code=500,
        content={"success": False, "error": {"code": "INTERNAL_ERROR", "message": "An unexpected error occurred"}},
    )

app.include_router(health.router, tags=["Health"])
app.include_router(finance_processing.router, prefix="/api/v1/finance", tags=["Finance Processing"])
app.include_router(finance_reports.router, prefix="/api/v1/reports/finance", tags=["Finance Reports"])
app.include_router(procurement_reports.router, prefix="/api/v1/reports/procurement", tags=["Procurement Reports"])
app.include_router(inventory_reports.router, prefix="/api/v1/reports/inventory", tags=["Inventory Reports"])
app.include_router(sales_reports.router, prefix="/api/v1/reports/sales", tags=["Sales Reports"])
app.include_router(kpi_reports.router, prefix="/api/v1/reports/kpi", tags=["KPI Dashboard"])
