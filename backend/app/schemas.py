from datetime import datetime

from pydantic import BaseModel, Field, field_validator, model_validator

BINGO_CELL_COUNT = 25


def _validate_25_items(items: list[str]) -> list[str]:
    cleaned = [item.strip() for item in items if item.strip()]
    if len(cleaned) != BINGO_CELL_COUNT:
        raise ValueError(
            f"Servono esattamente {BINGO_CELL_COUNT} caselle non vuote."
        )
    return cleaned


class LobbyCreateRequest(BaseModel):
    title: str = Field(default="Bingo", max_length=80)
    shared_items: list[str] = Field(
        min_length=BINGO_CELL_COUNT, max_length=BINGO_CELL_COUNT
    )

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str) -> str:
        cleaned = value.strip()
        return cleaned or "Bingo"

    @field_validator("shared_items")
    @classmethod
    def validate_items(cls, items: list[str]) -> list[str]:
        return _validate_25_items(items)


class LobbyJoinRequest(BaseModel):
    nickname: str = Field(min_length=1, max_length=40)
    use_shared_items: bool = True
    custom_items: list[str] | None = None

    @field_validator("nickname")
    @classmethod
    def clean_nickname(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Il nickname è obbligatorio.")
        return cleaned

    @model_validator(mode="after")
    def validate_custom_items(self) -> "LobbyJoinRequest":
        if not self.use_shared_items:
            if not self.custom_items:
                raise ValueError(
                    f"Servono esattamente {BINGO_CELL_COUNT} caselle personalizzate."
                )
            self.custom_items = _validate_25_items(self.custom_items)
        return self


class LobbyResponse(BaseModel):
    id: str
    code: str
    title: str
    status: str
    shared_items_count: int
    player_count: int
    is_host: bool
    created_at: datetime
    expires_at: datetime


class PlayerPublic(BaseModel):
    id: str
    nickname: str
    use_shared_items: bool
    marked_count: int
    has_bingo: bool
    joined_at: datetime


class LobbyJoinResponse(BaseModel):
    lobby: LobbyResponse
    player: PlayerPublic
    grid_items: list[str]
    marked_cells: list[bool]
    players: list[PlayerPublic]
