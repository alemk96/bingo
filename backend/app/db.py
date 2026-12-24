from collections.abc import Generator

from sqlalchemy import URL, create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import settings


def _build_engine():
    if settings.postgres_host and settings.postgres_user and settings.postgres_db:
        url = URL.create(
            drivername="postgresql+psycopg",
            username=settings.postgres_user,
            password=settings.postgres_password,
            host=settings.postgres_host,
            port=settings.postgres_port,
            database=settings.postgres_db,
        )
        return create_engine(url, pool_pre_ping=True)

    is_sqlite = settings.database_url.startswith("sqlite")
    connect_args = {"check_same_thread": False} if is_sqlite else {}
    return create_engine(
        settings.database_url,
        connect_args=connect_args,
        pool_pre_ping=not is_sqlite,
    )


engine = _build_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def init_db() -> None:
    """Crea le tabelle se non esistono e applica migrazioni leggere."""
    from app import models  # noqa: F401

    Base.metadata.create_all(bind=engine)

    # Migrazione leggera per colonne aggiunte su DB esistenti
    with engine.begin() as conn:
        if engine.dialect.name == "sqlite":
            share_cols = {
                row[1]
                for row in conn.execute(text("PRAGMA table_info(card_shares)"))
            }
            if "can_edit" not in share_cols:
                conn.execute(
                    text(
                        "ALTER TABLE card_shares ADD COLUMN can_edit BOOLEAN NOT NULL DEFAULT 0"
                    )
                )
            lobby_cols = {
                row[1]
                for row in conn.execute(text("PRAGMA table_info(lobbies)"))
            }
            if "host_user_id" not in lobby_cols:
                conn.execute(
                    text("ALTER TABLE lobbies ADD COLUMN host_user_id VARCHAR(36)")
                )
            player_cols = {
                row[1]
                for row in conn.execute(text("PRAGMA table_info(players)"))
            }
            if "user_id" not in player_cols:
                conn.execute(
                    text("ALTER TABLE players ADD COLUMN user_id VARCHAR(36)")
                )
        else:
            conn.execute(
                text(
                    "ALTER TABLE card_shares ADD COLUMN IF NOT EXISTS can_edit BOOLEAN NOT NULL DEFAULT FALSE"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE lobbies ADD COLUMN IF NOT EXISTS host_user_id VARCHAR(36)"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE players ADD COLUMN IF NOT EXISTS user_id VARCHAR(36)"
                )
            )


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
