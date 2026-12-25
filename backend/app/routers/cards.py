from fastapi import APIRouter, Depends, HTTPException, Request, WebSocket, WebSocketDisconnect
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.config import settings
from app.db import get_db
from app.middleware import verify_session_payload
from app.models import CardShare, SavedCard, User
from app.schemas import (
    BINGO_CELL_COUNT,
    CardShareRequest,
    CardsListResponse,
    SavedCardCreateRequest,
    SavedCardPublic,
    SavedCardUpdateRequest,
)
from app.ws import user_manager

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


def _is_card_complete(grid_items: list[str]) -> bool:
    return len(grid_items) == BINGO_CELL_COUNT and all(
        bool(item.strip()) for item in grid_items
    )


def _to_card_public(
    card: SavedCard,
    is_owner: bool,
    can_edit: bool,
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
        is_complete=_is_card_complete(card.grid_items),
        is_owner=is_owner,
        can_edit=can_edit,
        owner_name=owner_name,
        shared_with_count=len(card.shares),
        created_at=card.created_at,
        updated_at=card.updated_at,
    )


@router.websocket("/ws")
async def cards_sync_websocket(websocket: WebSocket):
    raw_token = websocket.cookies.get(
        settings.session_cookie_name
    ) or websocket.query_params.get("token")
    session_id, user_id = verify_session_payload(raw_token)
    if not session_id or not user_id:
        await websocket.close(code=4401)
        return

    await user_manager.connect(user_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        user_manager.disconnect(user_id, websocket)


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
            _to_card_public(c, True, True, c.marked_cells) for c in owned_cards
        ],
        shared_with_me=[
            _to_card_public(s.card, False, s.can_edit, s.marked_cells)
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
    return _to_card_public(card, True, True, card.marked_cells)


@router.patch("/{card_id}", response_model=SavedCardPublic)
async def update_card(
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

    wants_card_edit = (
        payload.title is not None
        or payload.theme_id is not None
        or payload.grid_items is not None
    )

    if card.owner_id == user.id:
        if payload.title is not None:
            card.title = payload.title.strip() or "Bingo"
        if payload.theme_id is not None:
            card.theme_id = payload.theme_id
        if payload.grid_items is not None:
            card.grid_items = payload.grid_items
        if payload.marked_cells is not None:
            card.marked_cells = payload.marked_cells
        db.commit()
        db.refresh(card)

        result = _to_card_public(card, True, True, card.marked_cells)
        await user_manager.send_to_user(
            user.id,
            {"type": "card_updated", "card": result.model_dump(mode="json")},
        )
        if wants_card_edit:
            for s in card.shares:
                shared_view = _to_card_public(card, False, s.can_edit, s.marked_cells)
                await user_manager.send_to_user(
                    s.shared_with_id,
                    {"type": "card_updated", "card": shared_view.model_dump(mode="json")},
                )
        return result

    share = db.scalar(
        select(CardShare).where(
            CardShare.card_id == card.id,
            CardShare.shared_with_id == user.id,
        )
    )
    if not share:
        raise HTTPException(status_code=403, detail="Accesso negato.")

    if wants_card_edit and not share.can_edit:
        raise HTTPException(
            status_code=403,
            detail="Non hai il permesso di modificare questa scheda.",
        )

    if share.can_edit:
        if payload.title is not None:
            card.title = payload.title.strip() or "Bingo"
        if payload.theme_id is not None:
            card.theme_id = payload.theme_id
        if payload.grid_items is not None:
            card.grid_items = payload.grid_items

    if payload.marked_cells is not None:
        share.marked_cells = payload.marked_cells

    db.commit()
    db.refresh(card)
    db.refresh(share)

    result = _to_card_public(card, False, share.can_edit, share.marked_cells)
    await user_manager.send_to_user(
        user.id,
        {"type": "card_updated", "card": result.model_dump(mode="json")},
    )
    if wants_card_edit:
        owner_view = _to_card_public(card, True, True, card.marked_cells)
        await user_manager.send_to_user(
            card.owner_id,
            {"type": "card_updated", "card": owner_view.model_dump(mode="json")},
        )
    return result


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

    existing_by_user = {s.shared_with_id: s for s in card.shares}
    unique_ids = [uid for uid in dict.fromkeys(payload.user_ids) if uid != user.id]

    if unique_ids:
        valid_users = db.scalars(
            select(User.id).where(User.id.in_(unique_ids))
        ).all()
        for recipient_id in valid_users:
            if recipient_id in existing_by_user:
                existing_by_user[recipient_id].can_edit = payload.can_edit
            else:
                db.add(
                    CardShare(
                        card_id=card.id,
                        shared_by_id=user.id,
                        shared_with_id=recipient_id,
                        can_edit=payload.can_edit,
                        marked_cells=[False] * BINGO_CELL_COUNT,
                    )
                )
        db.commit()
        db.refresh(card)

    return {
        "status": "ok",
        "shared_with_count": len(card.shares),
    }
