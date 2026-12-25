import random
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, WebSocket, WebSocketDisconnect
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.config import settings
from app.db import SessionLocal, get_db
from app.middleware import verify_session_payload
from app.models import Lobby, Player
from app.schemas import (
    BINGO_CELL_COUNT,
    LobbyCreateRequest,
    LobbyJoinRequest,
    LobbyJoinResponse,
    LobbyResponse,
    PlayerPublic,
)
from app.ws import evaluate_bingo, manager

router = APIRouter(prefix="/api/lobbies", tags=["lobbies"])

_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _generate_unique_code(db: Session) -> str:
    for _ in range(10):
        suffix = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(4))
        code = f"BNG-{suffix}"
        exists = db.scalar(select(Lobby.id).where(Lobby.code == code))
        if not exists:
            return code
    raise HTTPException(
        status_code=503, detail="Impossibile generare un codice stanza univoco."
    )


def _get_active_lobby_or_404(db: Session, code: str) -> Lobby:
    normalized_code = code.strip().upper()
    lobby = db.scalar(select(Lobby).where(Lobby.code == normalized_code))
    if not lobby:
        raise HTTPException(status_code=404, detail="Lobby non trovata.")

    expires_at = lobby.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=410, detail="Questa lobby è scaduta.")
    return lobby


def _is_lobby_host(lobby: Lobby, session_id: str, user_id: str | None) -> bool:
    if user_id and lobby.host_user_id:
        return lobby.host_user_id == user_id
    return lobby.host_session_id == session_id


def _is_player_match(
    player: Player, session_id: str, user_id: str | None
) -> bool:
    if user_id and player.user_id:
        return player.user_id == user_id
    return player.session_id == session_id


def _to_lobby_response(
    lobby: Lobby, session_id: str, user_id: str | None = None
) -> LobbyResponse:
    is_joined = any(
        _is_player_match(p, session_id, user_id) for p in lobby.players
    )
    return LobbyResponse(
        id=lobby.id,
        code=lobby.code,
        title=lobby.title,
        status=lobby.status,
        shared_items_count=len(lobby.shared_items),
        player_count=len(lobby.players),
        is_host=_is_lobby_host(lobby, session_id, user_id),
        is_joined=is_joined,
        created_at=lobby.created_at,
        expires_at=lobby.expires_at,
    )


def _to_player_public(player: Player) -> PlayerPublic:
    return PlayerPublic(
        id=player.id,
        nickname=player.nickname,
        use_shared_items=player.use_shared_items,
        marked_count=sum(1 for cell in player.marked_cells if cell),
        has_bingo=player.has_bingo,
        joined_at=player.joined_at,
    )


def _build_join_response(
    lobby: Lobby, player: Player, session_id: str, user_id: str | None = None
) -> LobbyJoinResponse:
    players = [_to_player_public(p) for p in lobby.players]
    return LobbyJoinResponse(
        lobby=_to_lobby_response(lobby, session_id, user_id),
        player=_to_player_public(player),
        grid_items=list(player.grid_items),
        marked_cells=list(player.marked_cells),
        players=players,
    )


@router.get("/active", response_model=list[LobbyResponse])
def list_active_lobbies(
    request: Request,
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    session_id = request.state.session_id
    user_id = getattr(request.state, "user_id", None)

    host_cond = (
        or_(Lobby.host_user_id == user_id, Lobby.host_session_id == session_id)
        if user_id
        else Lobby.host_session_id == session_id
    )
    player_cond = (
        or_(Player.user_id == user_id, Player.session_id == session_id)
        if user_id
        else Player.session_id == session_id
    )

    player_lobby_ids = select(Player.lobby_id).where(player_cond)

    lobbies = db.scalars(
        select(Lobby)
        .options(joinedload(Lobby.players))
        .where(
            Lobby.expires_at > now,
            or_(host_cond, Lobby.id.in_(player_lobby_ids)),
        )
        .order_by(Lobby.created_at.desc())
    ).unique().all()

    return [_to_lobby_response(l, session_id, user_id) for l in lobbies]


@router.post("", response_model=LobbyResponse, status_code=201)
def create_lobby(
    payload: LobbyCreateRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    user_id = getattr(request.state, "user_id", None)
    lobby = Lobby(
        code=_generate_unique_code(db),
        title=payload.title,
        shared_items=payload.shared_items,
        status="waiting",
        host_session_id=request.state.session_id,
        host_user_id=user_id,
        created_at=now,
        expires_at=now + timedelta(hours=settings.lobby_ttl_hours),
    )
    db.add(lobby)
    db.commit()
    db.refresh(lobby)
    return _to_lobby_response(lobby, request.state.session_id, user_id)


@router.get("/{code}", response_model=LobbyResponse)
def get_lobby(
    code: str,
    request: Request,
    db: Session = Depends(get_db),
):
    lobby = _get_active_lobby_or_404(db, code)
    user_id = getattr(request.state, "user_id", None)
    return _to_lobby_response(lobby, request.state.session_id, user_id)


@router.get("/{code}/me", response_model=LobbyJoinResponse)
def get_my_lobby_session(
    code: str,
    request: Request,
    db: Session = Depends(get_db),
):
    lobby = _get_active_lobby_or_404(db, code)
    session_id = request.state.session_id
    user_id = getattr(request.state, "user_id", None)
    player_cond = (
        or_(Player.user_id == user_id, Player.session_id == session_id)
        if user_id
        else Player.session_id == session_id
    )
    player = db.scalar(
        select(Player).where(Player.lobby_id == lobby.id, player_cond)
    )
    if not player:
        raise HTTPException(
            status_code=404, detail="Non sei ancora entrato in questa lobby."
        )
    return _build_join_response(lobby, player, session_id, user_id)


@router.post("/{code}/join", response_model=LobbyJoinResponse)
async def join_lobby(
    code: str,
    payload: LobbyJoinRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    lobby = _get_active_lobby_or_404(db, code)
    session_id = request.state.session_id
    user_id = getattr(request.state, "user_id", None)

    player_cond = (
        or_(Player.user_id == user_id, Player.session_id == session_id)
        if user_id
        else Player.session_id == session_id
    )
    existing = db.scalar(
        select(Player).where(Player.lobby_id == lobby.id, player_cond)
    )
    if existing:
        return _build_join_response(lobby, existing, session_id, user_id)

    source_items = (
        list(lobby.shared_items)
        if payload.use_shared_items
        else list(payload.custom_items or [])
    )
    shuffled_grid = random.sample(source_items, len(source_items))

    player = Player(
        lobby_id=lobby.id,
        session_id=session_id,
        user_id=user_id,
        nickname=payload.nickname,
        use_shared_items=payload.use_shared_items,
        grid_items=shuffled_grid,
        marked_cells=[False] * BINGO_CELL_COUNT,
        has_bingo=False,
    )
    if lobby.status == "waiting":
        lobby.status = "playing"

    db.add(player)
    db.commit()
    db.refresh(lobby)
    db.refresh(player)

    await manager.broadcast(
        lobby.code,
        {
            "type": "players_update",
            "players": [_to_player_public(p).model_dump(mode="json") for p in lobby.players],
        },
    )
    await manager.broadcast(
        lobby.code,
        {
            "type": "lobby_event",
            "action": "joined",
            "nickname": player.nickname,
        },
    )
    return _build_join_response(lobby, player, session_id, user_id)


@router.delete("/{code}")
async def delete_lobby(
    code: str,
    request: Request,
    db: Session = Depends(get_db),
):
    lobby = _get_active_lobby_or_404(db, code)
    session_id = request.state.session_id
    user_id = getattr(request.state, "user_id", None)

    if not _is_lobby_host(lobby, session_id, user_id):
        raise HTTPException(
            status_code=403,
            detail="Solo il creatore della lobby può eliminarla.",
        )

    lobby_code = lobby.code
    db.delete(lobby)
    db.commit()

    await manager.broadcast(
        lobby_code,
        {
            "type": "lobby_closed",
            "reason": "L'host ha eliminato la lobby.",
        },
    )
    return {"status": "ok"}


@router.post("/{code}/leave")
async def leave_lobby(
    code: str,
    request: Request,
    db: Session = Depends(get_db),
):
    lobby = _get_active_lobby_or_404(db, code)
    session_id = request.state.session_id
    user_id = getattr(request.state, "user_id", None)

    player_cond = (
        or_(Player.user_id == user_id, Player.session_id == session_id)
        if user_id
        else Player.session_id == session_id
    )
    player = db.scalar(
        select(Player).where(Player.lobby_id == lobby.id, player_cond)
    )
    if not player:
        return {"status": "ok", "lobby_deleted": False}

    is_host = _is_lobby_host(lobby, session_id, user_id)
    nickname = player.nickname
    lobby_code = lobby.code

    db.delete(player)
    db.flush()
    db.refresh(lobby)

    remaining_players = list(lobby.players)
    if is_host or len(remaining_players) == 0:
        reason = (
            "L'host ha lasciato la partita: la lobby è stata chiusa."
            if is_host
            else "Tutti i giocatori sono usciti: la lobby è stata chiusa."
        )
        db.delete(lobby)
        db.commit()
        await manager.broadcast(
            lobby_code,
            {"type": "lobby_closed", "reason": reason},
        )
        return {"status": "ok", "lobby_deleted": True}

    db.commit()
    await manager.broadcast(
        lobby_code,
        {
            "type": "players_update",
            "players": [
                _to_player_public(p).model_dump(mode="json")
                for p in remaining_players
            ],
        },
    )
    await manager.broadcast(
        lobby_code,
        {
            "type": "lobby_event",
            "action": "left",
            "nickname": nickname,
        },
    )
    return {"status": "ok", "lobby_deleted": False}


def _load_lobby_players(db: Session, lobby_id: str) -> list[Player]:
    return list(
        db.scalars(
            select(Player)
            .where(Player.lobby_id == lobby_id)
            .order_by(Player.joined_at.asc())
        ).all()
    )


async def _broadcast_players_update(db: Session, lobby: Lobby) -> None:
    players = _load_lobby_players(db, lobby.id)
    await manager.broadcast(
        lobby.code,
        {
            "type": "players_update",
            "players": [
                _to_player_public(p).model_dump(mode="json") for p in players
            ],
        },
    )


async def _apply_toggle_cell(
    db: Session, lobby: Lobby, player: Player, idx: int
) -> list[bool]:
    prev_marked = list(player.marked_cells)
    was_bingo, was_full, prev_lines = evaluate_bingo(prev_marked)

    marked = list(prev_marked)
    marked[idx] = not marked[idx]
    now_bingo, is_full, now_lines = evaluate_bingo(marked)

    player.marked_cells = marked
    player.has_bingo = now_bingo
    lobby.expires_at = datetime.now(timezone.utc) + timedelta(
        hours=settings.lobby_ttl_hours
    )
    db.commit()

    await _broadcast_players_update(db, lobby)
    await manager.send_to_player(
        lobby.code,
        player.id,
        {"type": "my_card_sync", "marked_cells": marked},
    )

    achieved_new = (
        (not was_bingo and now_bingo)
        or (not was_full and is_full)
        or (now_lines > prev_lines)
    )
    if achieved_new:
        await manager.broadcast(
            lobby.code,
            {
                "type": "bingo_achieved",
                "player_id": player.id,
                "nickname": player.nickname,
                "is_full_card": is_full,
            },
        )
    return marked


async def _apply_reset_marks(db: Session, lobby: Lobby, player: Player) -> None:
    player.marked_cells = [False] * BINGO_CELL_COUNT
    player.has_bingo = False
    lobby.expires_at = datetime.now(timezone.utc) + timedelta(
        hours=settings.lobby_ttl_hours
    )
    db.commit()
    await _broadcast_players_update(db, lobby)
    await manager.send_to_player(
        lobby.code,
        player.id,
        {"type": "my_card_sync", "marked_cells": player.marked_cells},
    )


@router.websocket("/{code}/ws")
async def lobby_websocket(websocket: WebSocket, code: str):
    raw_token = websocket.cookies.get(
        settings.session_cookie_name
    ) or websocket.query_params.get("token")
    session_id, user_id = verify_session_payload(raw_token)
    if not session_id or not user_id:
        await websocket.close(code=4401)
        return

    normalized_code = code.strip().upper()
    db = SessionLocal()
    try:
        lobby = db.scalar(select(Lobby).where(Lobby.code == normalized_code))
        if not lobby:
            await websocket.close(code=4404)
            return

        player = db.scalar(
            select(Player).where(
                Player.lobby_id == lobby.id,
                or_(Player.user_id == user_id, Player.session_id == session_id),
            )
        )
        if not player:
            await websocket.close(code=4403)
            return

        player_id = player.id
        initial_players = [
            _to_player_public(p).model_dump(mode="json")
            for p in _load_lobby_players(db, lobby.id)
        ]
    finally:
        db.close()

    await manager.connect(normalized_code, player_id, websocket)
    try:
        await websocket.send_json(
            {"type": "players_update", "players": initial_players}
        )
    except Exception:
        manager.disconnect(normalized_code, player_id, websocket)
        return

    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")

            db = SessionLocal()
            try:
                lobby = db.scalar(select(Lobby).where(Lobby.code == normalized_code))
                player = db.scalar(select(Player).where(Player.id == player_id))
                if not lobby or not player:
                    break

                if msg_type == "toggle_cell":
                    idx = data.get("index")
                    if not isinstance(idx, int) or not (0 <= idx < BINGO_CELL_COUNT):
                        continue
                    await _apply_toggle_cell(db, lobby, player, idx)

                elif msg_type == "reset_marks":
                    await _apply_reset_marks(db, lobby, player)
            finally:
                db.close()
    except WebSocketDisconnect:
        pass
    finally:
        manager.disconnect(normalized_code, player_id, websocket)


@router.post("/{code}/toggle")
async def toggle_cell_http(
    code: str,
    payload: dict,
    request: Request,
    db: Session = Depends(get_db),
):
    idx = payload.get("index")
    if not isinstance(idx, int) or not (0 <= idx < BINGO_CELL_COUNT):
        raise HTTPException(status_code=422, detail="Indice casella non valido.")

    lobby = _get_active_lobby_or_404(db, code)
    session_id = request.state.session_id
    user_id = getattr(request.state, "user_id", None)
    player_cond = (
        or_(Player.user_id == user_id, Player.session_id == session_id)
        if user_id
        else Player.session_id == session_id
    )
    player = db.scalar(
        select(Player).where(Player.lobby_id == lobby.id, player_cond)
    )
    if not player:
        raise HTTPException(status_code=403, detail="Non sei in questa lobby.")

    marked = await _apply_toggle_cell(db, lobby, player, idx)
    return {"marked_cells": marked}


@router.post("/{code}/reset")
async def reset_marks_http(
    code: str,
    request: Request,
    db: Session = Depends(get_db),
):
    lobby = _get_active_lobby_or_404(db, code)
    session_id = request.state.session_id
    user_id = getattr(request.state, "user_id", None)
    player_cond = (
        or_(Player.user_id == user_id, Player.session_id == session_id)
        if user_id
        else Player.session_id == session_id
    )
    player = db.scalar(
        select(Player).where(Player.lobby_id == lobby.id, player_cond)
    )
    if not player:
        raise HTTPException(status_code=403, detail="Non sei in questa lobby.")

    await _apply_reset_marks(db, lobby, player)
    return {"status": "ok"}
