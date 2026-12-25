from collections import defaultdict

from fastapi import WebSocket

BINGO_CELL_COUNT = 25

WINNING_LINES: tuple[tuple[int, ...], ...] = (
    # Righe
    (0, 1, 2, 3, 4),
    (5, 6, 7, 8, 9),
    (10, 11, 12, 13, 14),
    (15, 16, 17, 18, 19),
    (20, 21, 22, 23, 24),
    # Colonne
    (0, 5, 10, 15, 20),
    (1, 6, 11, 16, 21),
    (2, 7, 12, 17, 22),
    (3, 8, 13, 18, 23),
    (4, 9, 14, 19, 24),
    # Diagonali
    (0, 6, 12, 18, 24),
    (4, 8, 12, 16, 20),
)


def evaluate_bingo(marked: list[bool]) -> tuple[bool, bool, int]:
    """Restituisce (has_line_or_bingo, is_full_card, line_count)."""
    if len(marked) != BINGO_CELL_COUNT:
        return False, False, 0
    line_count = sum(1 for line in WINNING_LINES if all(marked[i] for i in line))
    is_full = all(marked)
    return line_count > 0, is_full, line_count


class ConnectionManager:
    """Gestisce le connessioni WebSocket attive per codice lobby (multi-dispositivo per giocatore)."""

    def __init__(self) -> None:
        self._rooms: dict[str, dict[str, set[WebSocket]]] = defaultdict(
            lambda: defaultdict(set)
        )

    async def connect(self, code: str, player_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._rooms[code][player_id].add(websocket)

    def disconnect(
        self, code: str, player_id: str, websocket: WebSocket | None = None
    ) -> None:
        room = self._rooms.get(code)
        if not room:
            return
        if websocket is None:
            room.pop(player_id, None)
        else:
            sockets = room.get(player_id)
            if sockets:
                sockets.discard(websocket)
                if not sockets:
                    room.pop(player_id, None)
        if not room:
            self._rooms.pop(code, None)

    async def broadcast(self, code: str, message: dict) -> None:
        room = self._rooms.get(code)
        if not room:
            return
        dead: list[tuple[str, WebSocket]] = []
        for player_id, sockets in list(room.items()):
            for ws in list(sockets):
                try:
                    await ws.send_json(message)
                except Exception:
                    dead.append((player_id, ws))
        for player_id, ws in dead:
            self.disconnect(code, player_id, ws)

    async def send_to_player(
        self, code: str, player_id: str, message: dict
    ) -> None:
        room = self._rooms.get(code)
        if not room:
            return
        sockets = room.get(player_id)
        if not sockets:
            return
        dead: list[WebSocket] = []
        for ws in list(sockets):
            try:
                await ws.send_json(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(code, player_id, ws)


class UserConnectionManager:
    """Gestisce le connessioni WebSocket per utente (sync schede tra PC e telefono)."""

    def __init__(self) -> None:
        self._users: dict[str, set[WebSocket]] = defaultdict(set)

    async def connect(self, user_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._users[user_id].add(websocket)

    def disconnect(self, user_id: str, websocket: WebSocket) -> None:
        sockets = self._users.get(user_id)
        if not sockets:
            return
        sockets.discard(websocket)
        if not sockets:
            self._users.pop(user_id, None)

    async def send_to_user(self, user_id: str, message: dict) -> None:
        sockets = self._users.get(user_id)
        if not sockets:
            return
        dead: list[WebSocket] = []
        for ws in list(sockets):
            try:
                await ws.send_json(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(user_id, ws)


manager = ConnectionManager()
user_manager = UserConnectionManager()
