from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid4())
    )
    first_name: Mapped[str] = mapped_column(String(60))
    last_name: Mapped[str] = mapped_column(String(60))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow
    )

    saved_cards: Mapped[list["SavedCard"]] = relationship(
        back_populates="owner", cascade="all, delete-orphan"
    )


class SavedCard(Base):
    __tablename__ = "saved_cards"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid4())
    )
    owner_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(80), default="Bingo")
    theme_id: Mapped[str] = mapped_column(String(24), default="indigo")
    grid_items: Mapped[list[str]] = mapped_column(JSON)
    marked_cells: Mapped[list[bool]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow
    )

    owner: Mapped[User] = relationship(back_populates="saved_cards")
    shares: Mapped[list["CardShare"]] = relationship(
        back_populates="card", cascade="all, delete-orphan"
    )


class CardShare(Base):
    __tablename__ = "card_shares"
    __table_args__ = (
        UniqueConstraint("card_id", "shared_with_id", name="uq_card_share_recipient"),
    )

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid4())
    )
    card_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("saved_cards.id", ondelete="CASCADE"), index=True
    )
    shared_by_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE")
    )
    shared_with_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    can_edit: Mapped[bool] = mapped_column(Boolean, default=False)
    marked_cells: Mapped[list[bool]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow
    )

    card: Mapped[SavedCard] = relationship(back_populates="shares")


class Lobby(Base):
    __tablename__ = "lobbies"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid4())
    )
    code: Mapped[str] = mapped_column(String(16), unique=True, index=True)
    title: Mapped[str] = mapped_column(String(80), default="Bingo")
    shared_items: Mapped[list[str]] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(20), default="waiting")
    host_session_id: Mapped[str] = mapped_column(String(64), index=True)
    host_user_id: Mapped[str | None] = mapped_column(
        String(36), nullable=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    players: Mapped[list["Player"]] = relationship(
        back_populates="lobby", cascade="all, delete-orphan"
    )


class Player(Base):
    __tablename__ = "players"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid4())
    )
    lobby_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("lobbies.id", ondelete="CASCADE"), index=True
    )
    session_id: Mapped[str] = mapped_column(String(64), index=True)
    user_id: Mapped[str | None] = mapped_column(
        String(36), nullable=True, index=True
    )
    nickname: Mapped[str] = mapped_column(String(40))
    use_shared_items: Mapped[bool] = mapped_column(Boolean, default=True)
    grid_items: Mapped[list[str]] = mapped_column(JSON)
    marked_cells: Mapped[list[bool]] = mapped_column(JSON)
    has_bingo: Mapped[bool] = mapped_column(Boolean, default=False)
    joined_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow
    )

    lobby: Mapped[Lobby] = relationship(back_populates="players")
