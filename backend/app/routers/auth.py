from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pwdlib import PasswordHash
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.middleware import set_session_cookie
from app.models import User
from app.schemas import LoginRequest, RegisterRequest, UserPublic

router = APIRouter(prefix="/api/auth", tags=["auth"])

password_hash = PasswordHash.recommended()


def _to_user_public(user: User) -> UserPublic:
    return UserPublic(
        id=user.id,
        first_name=user.first_name,
        last_name=user.last_name,
        email=user.email,
        created_at=user.created_at,
    )


@router.post("/register", response_model=UserPublic, status_code=201)
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    existing = db.scalar(select(User.id).where(User.email == payload.email))
    if existing:
        raise HTTPException(
            status_code=409,
            detail="Esiste già un account registrato con questa email.",
        )

    user = User(
        first_name=payload.first_name,
        last_name=payload.last_name,
        email=payload.email,
        password_hash=password_hash.hash(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    set_session_cookie(response, request.state.session_id, user.id)
    return _to_user_public(user)


@router.post("/login", response_model=UserPublic)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    user = db.scalar(select(User).where(User.email == payload.email))
    if not user or not password_hash.verify(payload.password, user.password_hash):
        raise HTTPException(
            status_code=401,
            detail="Email o password non validi.",
        )

    set_session_cookie(response, request.state.session_id, user.id)
    return _to_user_public(user)


@router.post("/logout")
def logout(request: Request, response: Response):
    set_session_cookie(response, request.state.session_id, None)
    return {"status": "ok"}


@router.get("/me", response_model=UserPublic)
def me(request: Request, db: Session = Depends(get_db)):
    user_id = request.state.user_id
    if not user_id:
        raise HTTPException(status_code=401, detail="Non autenticato.")

    user = db.scalar(select(User).where(User.id == user_id))
    if not user:
        raise HTTPException(status_code=401, detail="Sessione non valida.")

    return _to_user_public(user)
