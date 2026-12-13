from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import User
from app.schemas import UserSearchResult

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("/search", response_model=list[UserSearchResult])
def search_users(
    request: Request,
    q: str = Query(default="", min_length=1, max_length=60),
    db: Session = Depends(get_db),
):
    term = q.strip()
    if not term:
        return []

    pattern = f"%{term}%"
    current_user_id = request.state.user_id

    users = db.scalars(
        select(User)
        .where(
            User.id != current_user_id,
            or_(
                User.first_name.ilike(pattern),
                User.last_name.ilike(pattern),
                User.email.ilike(pattern),
            ),
        )
        .order_by(User.first_name.asc(), User.last_name.asc())
        .limit(10)
    ).all()

    return [
        UserSearchResult(
            id=u.id,
            first_name=u.first_name,
            last_name=u.last_name,
            email=u.email,
        )
        for u in users
    ]
