from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.db import get_db
from app.models import CardShare, SavedCard, User
from app.schemas import (
    BINGO_CELL_COUNT,
    CardShareRequest,
    CardsListResponse,
    SavedCardCreateRequest,
    SavedCardPublic,
    SavedCardUpdateRequest,
)

router = APIRouter(prefix="/api/cards", tags=["cards"])


def _get_current_user(
    request: Request, db: Session = Depends(get_db)
) -> User:
    user_id = getattr(request.state, "user_id", None)
    if not user_id:
        raise HTTPException(status_code=401, detail="Autenticazione richiesta.")
    user = db.scalar(select(User).where(User.id == user_id))
    if not user:
        raise HTTPException(status_code=401, detail="Utente non trovato.")
    return user


def _to_card_public(
    card: SavedCard,
    is_owner: bool,
    marked_cells: list[bool],
) -> SavedCardPublic:
    owner_name = (
        f"{card.owner.first_name} {card.owner.last_name}"
        if card.owner
        else "Utente"
    )
    return SavedCardPublic(
        id=card.id,
        title=card.title,
        theme_id=card.theme_id,
        grid_items=list(card.grid_items),
        marked_cells=list(marked_cells),
        is_owner=is_owner,
        owner_name=owner_name,
        shared_with_count=len(card.shares),
        created_at=card.created_at,
        updated_at=card.updated_at,
    )


@router.get("", response_model=CardsListResponse)
def list_cards(
    user: User = Depends(_get_current_user),
    db: Session = Depends(get_db),
):
    owned_cards = db.scalars(
        select(SavedCard)
        .options(joinedload(SavedCard.owner), joinedload(SavedCard.shares))
        .where(SavedCard.owner_id == user.id)
        .order_by(SavedCard.updated_at.desc())
    ).unique().all()

    shared_rows = db.scalars(
        select(CardShare)
        .options(
            joinedload(CardShare.card).joinedload(SavedCard.owner),
            joinedload(CardShare.card).joinedload(SavedCard.shares),
        )
        .where(CardShare.shared_with_id == user.id)
        .order_by(CardShare.created_at.desc())
    ).unique().all()

    return CardsListResponse(
        owned=[
            _to_card_public(c, True, c.marked_cells) for c in owned_cards
        ],
        shared_with_me=[
            _to_card_public(s.card, False, s.marked_cells)
            for s in shared_rows
            if s.card is not None
        ],
    )


@router.post("", response_model=SavedCardPublic, status_code=201)
def create_card(
    payload: SavedCardCreateRequest,
    user: User = Depends(_get_current_user),
    db: Session = Depends(get_db),
):
    card = SavedCard(
        owner_id=user.id,
        title=payload.title,
        theme_id=payload.theme_id,
        grid_items=payload.grid_items,
        marked_cells=payload.marked_cells or [False] * BINGO_CELL_COUNT,
    )
    db.add(card)
    db.commit()
    db.refresh(card)
    return _to_card_public(card, True, card.marked_cells)


@router.patch("/{card_id}", response_model=SavedCardPublic)
def update_card(
    card_id: str,
    payload: SavedCardUpdateRequest,
    user: User = Depends(_get_current_user),
    db: Session = Depends(get_db),
):
    card = db.scalar(
        select(SavedCard)
        .options(joinedload(SavedCard.owner), joinedload(SavedCard.shares))
        .where(SavedCard.id == card_id)
    )
    if not card:
        raise HTTPException(status_code=404, detail="Scheda non trovata.")

    if card.owner_id == user.id:
        if payload.title is not None:
            card.title = payload.title.strip() or "Bingo"
        if payload.theme_id is not None:
            card.theme_id = payload.theme_id
        if payload.marked_cells is not None:
            card.marked_cells = payload.marked_cells
        db.commit()
        db.refresh(card)
        return _to_card_public(card, True, card.marked_cells)

    share = db.scalar(
        select(CardShare).where(
            CardShare.card_id == card.id,
            CardShare.shared_with_id == user.id,
        )
    )
    if not share:
        raise HTTPException(status_code=403, detail="Accesso negato.")

    if payload.marked_cells is not None:
        share.marked_cells = payload.marked_cells
        db.commit()
        db.refresh(share)

    return _to_card_public(card, False, share.marked_cells)


@router.delete("/{card_id}")
def delete_card(
    card_id: str,
    user: User = Depends(_get_current_user),
    db: Session = Depends(get_db),
):
    card = db.scalar(select(SavedCard).where(SavedCard.id == card_id))
    if not card:
        raise HTTPException(status_code=404, detail="Scheda non trovata.")
    if card.owner_id != user.id:
        raise HTTPException(
            status_code=403, detail="Solo l'autore può eliminare la scheda."
        )
    db.delete(card)
    db.commit()
    return {"status": "ok"}


@router.post("/{card_id}/share")
def share_card(
    card_id: str,
    payload: CardShareRequest,
    user: User = Depends(_get_current_user),
    db: Session = Depends(get_db),
):
    card = db.scalar(
        select(SavedCard)
        .options(joinedload(SavedCard.shares))
        .where(SavedCard.id == card_id)
    )
    if not card:
        raise HTTPException(status_code=404, detail="Scheda non trovata.")
    if card.owner_id != user.id:
        raise HTTPException(
            status_code=403, detail="Solo l'autore può condividere la scheda."
        )

    existing_recipients = {s.shared_with_id for s in card.shares}
    target_ids = [
        uid
        for uid in dict.fromkeys(payload.user_ids)
        if uid != user.id and uid not in existing_recipients
    ]

    if target_ids:
        valid_users = db.scalars(
            select(User.id).where(User.id.in_(target_ids))
        ).all()
        for recipient_id in valid_users:
            db.add(
                CardShare(
                    card_id=card.id,
                    shared_by_id=user.id,
                    shared_with_id=recipient_id,
                    marked_cells=[False] * BINGO_CELL_COUNT,
                )
            )
        db.commit()
        db.refresh(card)

    return {
        "status": "ok",
        "shared_with_count": len(card.shares),
    }
