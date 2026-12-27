import logging
import os
from urllib.parse import quote, unquote

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import declarative_base, sessionmaker

from app.config import BACKEND_DIR, get_settings

logger = logging.getLogger(__name__)
DEFAULT_SQLITE_URL = f"sqlite:///{(BACKEND_DIR / 'career_navigator.db').as_posix()}"


def _encode_userinfo_password(url: str) -> str:
    """Percent-encode special characters (like @, #, /) in the password section of a DB URI."""
    if "://" not in url or "@" not in url:
        return url
    scheme, rest = url.split("://", 1)
    userinfo, sep, host_and_path = rest.rpartition("@")
    if not sep or ":" not in userinfo:
        return url
    username, raw_password = userinfo.split(":", 1)
    encoded_password = quote(unquote(raw_password), safe="")
    return f"{scheme}://{username}:{encoded_password}@{host_and_path}"


def normalize_database_url(url: str) -> str:
    """Ensure postgres:// and postgresql:// URLs use psycopg2 and fall back safely if malformed."""
    cleaned = (url or "").strip().strip('"').strip("'")
    if not cleaned:
        return DEFAULT_SQLITE_URL

    if cleaned.startswith("postgres://"):
        cleaned = "postgresql+psycopg2://" + cleaned[len("postgres://") :]
    elif cleaned.startswith("postgresql://"):
        cleaned = "postgresql+psycopg2://" + cleaned[len("postgresql://") :]

    # Guard against unreplaced documentation placeholders
    if (
        ("<" in cleaned and ">" in cleaned)
        or "[YOUR-PASSWORD]" in cleaned
        or "your_password" in cleaned
    ):
        logger.warning("DATABASE_URL contains an unreplaced placeholder; falling back to local SQLite.")
        return DEFAULT_SQLITE_URL

    if cleaned.startswith("postgresql+psycopg2://"):
        cleaned = _encode_userinfo_password(cleaned)

    try:
        make_url(cleaned)
        return cleaned
    except Exception as exc:
        logger.warning("Invalid DATABASE_URL (%s); falling back to local SQLite.", exc)
        return DEFAULT_SQLITE_URL


def _build_engine(url: str):
    kwargs = {"pool_pre_ping": True}
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
    else:
        kwargs["pool_size"] = 5
        kwargs["max_overflow"] = 10
        kwargs["pool_recycle"] = 300
        kwargs["use_native_hstore"] = False
        kwargs["connect_args"] = {"connect_timeout": 8}
    return create_engine(url, **kwargs)


settings = get_settings()
database_url = normalize_database_url(settings.DATABASE_URL)
engine = _build_engine(database_url)

if not database_url.startswith("sqlite") and not os.getenv("PYTEST_CURRENT_TEST"):
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception as exc:
        logger.warning("Configured PostgreSQL database is unreachable (%s); falling back to SQLite.", exc)
        engine.dispose()
        database_url = DEFAULT_SQLITE_URL
        engine = _build_engine(database_url)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
