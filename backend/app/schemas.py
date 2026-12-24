from datetime import datetime

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

BINGO_CELL_COUNT = 25


class RegisterRequest(BaseModel):
    first_name: str = Field(min_length=1, max_length=60)
    last_name: str = Field(min_length=1, max_length=60)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

    @field_validator("first_name", "last_name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Campo obbligatorio.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class UserPublic(BaseModel):
    id: str
    first_name: str
    last_name: str
    email: str
    created_at: datetime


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
    is_joined: bool = False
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


class UserSearchResult(BaseModel):
    id: str
    first_name: str
    last_name: str
    email: str


def _normalize_25_slots(items: list[str]) -> list[str]:
    if len(items) != BINGO_CELL_COUNT:
        raise ValueError(
            f"La scheda deve avere esattamente {BINGO_CELL_COUNT} slot."
        )
    return [item.strip() for item in items]


class SavedCardCreateRequest(BaseModel):
    title: str = Field(default="Bingo", max_length=80)
    theme_id: str = Field(default="indigo", max_length=24)
    grid_items: list[str] = Field(
        min_length=BINGO_CELL_COUNT, max_length=BINGO_CELL_COUNT
    )
    marked_cells: list[bool] | None = None

    @field_validator("title")
    @classmethod
    def clean_card_title(cls, value: str) -> str:
        cleaned = value.strip()
        return cleaned or "Bingo"

    @field_validator("grid_items")
    @classmethod
    def validate_grid_items(cls, items: list[str]) -> list[str]:
        return _normalize_25_slots(items)

    @field_validator("marked_cells")
    @classmethod
    def validate_marked_cells(
        cls, cells: list[bool] | None
    ) -> list[bool] | None:
        if cells is not None and len(cells) != BINGO_CELL_COUNT:
            raise ValueError(
                f"marked_cells deve contenere {BINGO_CELL_COUNT} valori."
            )
        return cells


class SavedCardUpdateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=80)
    theme_id: str | None = Field(default=None, max_length=24)
    grid_items: list[str] | None = None
    marked_cells: list[bool] | None = None

    @field_validator("grid_items")
    @classmethod
    def validate_grid_items(cls, items: list[str] | None) -> list[str] | None:
        if items is None:
            return None
        return _normalize_25_slots(items)

    @field_validator("marked_cells")
    @classmethod
    def validate_marked_cells(
        cls, cells: list[bool] | None
    ) -> list[bool] | None:
        if cells is not None and len(cells) != BINGO_CELL_COUNT:
            raise ValueError(
                f"marked_cells deve contenere {BINGO_CELL_COUNT} valori."
            )
        return cells


class SavedCardPublic(BaseModel):
    id: str
    title: str
    theme_id: str
    grid_items: list[str]
    marked_cells: list[bool]
    is_complete: bool
    is_owner: bool
    can_edit: bool
    owner_name: str
    shared_with_count: int
    created_at: datetime
    updated_at: datetime


class CardsListResponse(BaseModel):
    owned: list[SavedCardPublic]
    shared_with_me: list[SavedCardPublic]


class CardShareRequest(BaseModel):
    user_ids: list[str] = Field(min_length=1)
    can_edit: bool = False
