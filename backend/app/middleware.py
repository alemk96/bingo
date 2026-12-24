import logging
import time
from collections import defaultdict, deque
from uuid import uuid4

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from itsdangerous import BadSignature, URLSafeSerializer
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import settings

logger = logging.getLogger("bingo.api")

_serializer = URLSafeSerializer(settings.session_secret, salt="bingo-session")

_PUBLIC_PATHS = {
    "/api/health",
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/logout",
    "/api/auth/me",
}


def sign_session_payload(
    session_id: str, user_id: str | None = None, iat: int | None = None
) -> str:
    return _serializer.dumps(
        {
            "sid": session_id,
            "uid": user_id,
            "iat": iat if iat is not None else int(time.time()),
        }
    )


def verify_session_payload(token: str | None) -> tuple[str | None, str | None]:
    if not token:
        return None, None
    try:
        value = _serializer.loads(token)
        if isinstance(value, dict):
            iat = value.get("iat")
            max_idle_seconds = settings.session_inactivity_days * 86400
            if isinstance(iat, (int, float)) and (time.time() - iat) > max_idle_seconds:
                return None, None
            sid = value.get("sid")
            uid = value.get("uid")
            return (
                sid if isinstance(sid, str) and sid else None,
                uid if isinstance(uid, str) and uid else None,
            )
        if isinstance(value, str) and value:
            return value, None
        return None, None
    except BadSignature:
        return None, None


def verify_session_token(token: str | None) -> str | None:
    sid, _ = verify_session_payload(token)
    return sid


def set_session_cookie(
    response: Response, session_id: str, user_id: str | None
) -> None:
    response.set_cookie(
        key=settings.session_cookie_name,
        value=sign_session_payload(session_id, user_id),
        httponly=True,
        samesite="lax",
        secure=settings.environment == "production",
        max_age=settings.session_inactivity_days * 86400,
    )


class SessionMiddleware(BaseHTTPMiddleware):
    """
    Gestisce automaticamente la sessione e l'autenticazione tramite cookie
    HttpOnly firmato (o header X-Player-Session), popolando `request.state.session_id`
    e `request.state.user_id` e bloccando con 401 le rotte protette.
    La sessione scade dopo 3 giorni di inattività (finestra scorrevole).
    """

    async def dispatch(self, request: Request, call_next):
        raw_token = request.cookies.get(
            settings.session_cookie_name
        ) or request.headers.get("X-Player-Session")

        session_id, user_id = verify_session_payload(raw_token)
        if session_id is None:
            session_id = uuid4().hex

        request.state.session_id = session_id
        request.state.user_id = user_id

        path = request.url.path
        if (
            request.method != "OPTIONS"
            and path.startswith("/api/")
            and path not in _PUBLIC_PATHS
            and not user_id
        ):
            response = JSONResponse(
                status_code=401,
                content={"detail": "Autenticazione richiesta."},
            )
            set_session_cookie(response, session_id, None)
            return response

        response = await call_next(request)

        # Aggiorna il timestamp di inattività (sliding window 3 giorni) se il router
        # non ha già impostato il cookie (es. login/logout/register)
        if settings.session_cookie_name not in response.headers.get("set-cookie", ""):
            set_session_cookie(response, session_id, user_id)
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
