from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db, init_db
from app.middleware import (
    LoggingAndErrorMiddleware,
    RateLimitMiddleware,
    SecurityHeadersMiddleware,
    SessionMiddleware,
)
from app.routers.auth import router as auth_router
from app.routers.cards import router as cards_router
from app.routers.lobbies import router as lobbies_router
from app.routers.users import router as users_router


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="Bingo Web API",
    version="0.1.0",
    lifespan=lifespan,
)

# Ordine middleware: l'ultimo aggiunto viene eseguito per primo sulla richiesta
app.add_middleware(SessionMiddleware)
app.add_middleware(
    RateLimitMiddleware, max_requests_per_minute=settings.rate_limit_per_minute
)
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(LoggingAndErrorMiddleware)

app.include_router(auth_router)
app.include_router(cards_router)
app.include_router(users_router)
app.include_router(lobbies_router)


@app.get("/api/health", tags=["system"])
def health_check(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    is_postgres = bool(settings.postgres_host) or not settings.database_url.startswith("sqlite")
    db_kind = "postgresql" if is_postgres else "sqlite"
    return {"status": "ok", "db": db_kind, "environment": settings.environment}
