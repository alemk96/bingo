import logging
import time
from collections import defaultdict, deque
from uuid import uuid4

from fastapi import Request
from fastapi.responses import JSONResponse
from itsdangerous import BadSignature, URLSafeSerializer
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import settings

logger = logging.getLogger("bingo.api")

_serializer = URLSafeSerializer(settings.session_secret, salt="bingo-session")


def sign_session_id(session_id: str) -> str:
    return _serializer.dumps(session_id)


def verify_session_token(token: str | None) -> str | None:
    if not token:
        return None
    try:
        value = _serializer.loads(token)
        return value if isinstance(value, str) and value else None
    except BadSignature:
        return None


class SessionMiddleware(BaseHTTPMiddleware):
    """
    Gestisce automaticamente la sessione anonima del giocatore tramite cookie
    HttpOnly firmato (o header X-Player-Session), rendendo `request.state.session_id`
    disponibile a tutti gli endpoint senza duplicare controlli di autenticazione.
    """

    async def dispatch(self, request: Request, call_next):
        raw_token = request.cookies.get(
            settings.session_cookie_name
        ) or request.headers.get("X-Player-Session")

        session_id = verify_session_token(raw_token)
        is_new = session_id is None
        if is_new:
            session_id = uuid4().hex

        request.state.session_id = session_id
        response = await call_next(request)

        if is_new:
            response.set_cookie(
                key=settings.session_cookie_name,
                value=sign_session_id(session_id),
                httponly=True,
                samesite="lax",
                secure=settings.environment == "production",
                max_age=60 * 60 * 24 * 7,
            )
        return response


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Rate limiter in-memory a finestra mobile per proteggere gli endpoint."""

    def __init__(self, app, max_requests_per_minute: int = 120):
        super().__init__(app)
        self.max_requests = max_requests_per_minute
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    async def dispatch(self, request: Request, call_next):
        if request.url.path == "/api/health":
            return await call_next(request)

        client_ip = request.client.host if request.client else "unknown"
        now = time.monotonic()
        window_start = now - 60.0
        bucket = self._hits[client_ip]

        while bucket and bucket[0] < window_start:
            bucket.popleft()

        if len(bucket) >= self.max_requests:
            return JSONResponse(
                status_code=429,
                content={"detail": "Troppe richieste, riprova tra qualche secondo."},
            )

        bucket.append(now)
        return await call_next(request)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Aggiunge header di sicurezza HTTP standard alle risposte."""

    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response


class LoggingAndErrorMiddleware(BaseHTTPMiddleware):
    """Centralizza logging delle richieste e gestione uniforme degli errori 500."""

    async def dispatch(self, request: Request, call_next):
        start = time.perf_counter()
        try:
            response = await call_next(request)
            elapsed_ms = (time.perf_counter() - start) * 1000
            logger.info(
                "%s %s -> %d (%.1fms)",
                request.method,
                request.url.path,
                response.status_code,
                elapsed_ms,
            )
            return response
        except Exception:
            logger.exception("Errore non gestito su %s %s", request.method, request.url.path)
            return JSONResponse(
                status_code=500,
                content={"detail": "Errore interno del server."},
            )
