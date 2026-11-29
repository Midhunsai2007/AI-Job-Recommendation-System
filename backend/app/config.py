from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent
ENV_FILES = tuple(
    str(p)
    for p in (
        BACKEND_DIR / ".env",
        Path("/etc/secrets/.env"),
        Path("/etc/secrets/env"),
        Path("/etc/secrets/firebase.env"),
    )
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ENV_FILES,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "AI Job Recommendation System"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = False

    DATABASE_URL: str = f"sqlite:///{(BACKEND_DIR / 'career_navigator.db').as_posix()}"

    SECRET_KEY: str = "dev-secret-key-change-in-production-ai-career-navigator"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"
    CORS_ORIGIN_REGEX: str = r"https://.*\.vercel\.app"

    GEMINI_API_KEY: str = ""
    GEMINI_API_KEYS: str = ""
    GEMINI_MODEL: str = "gemini-flash-lite-latest"
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    YOUTUBE_API_KEY: str = ""

    FIREBASE_PROJECT_ID: str = ""
    FIREBASE_CREDENTIALS_PATH: str = ""

    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""

    EMBEDDING_MODEL: str = "all-MiniLM-L6-v2"
    DISABLE_SENTENCE_TRANSFORMER: bool = False
    SEMANTIC_WEIGHT: float = 0.60
    SKILL_WEIGHT: float = 0.40
    MAX_UPLOAD_SIZE_MB: int = 5

    DATASET_PATH: str = str((PROJECT_ROOT / "dataset" / "sample_jobs.json").resolve())
    FAISS_INDEX_PATH: str = str((BACKEND_DIR / "data" / "jobs.faiss").resolve())
    UPLOAD_DIR: str = str((BACKEND_DIR / "uploads").resolve())

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def gemini_api_keys_list(self) -> List[str]:
        raw_parts: List[str] = []
        if self.GEMINI_API_KEYS:
            for item in self.GEMINI_API_KEYS.replace(";", ",").replace("\n", ",").split(","):
                cleaned = item.strip()
                if cleaned:
                    raw_parts.append(cleaned)
        if self.GEMINI_API_KEY and self.GEMINI_API_KEY.strip():
            raw_parts.append(self.GEMINI_API_KEY.strip())
        return list(dict.fromkeys(raw_parts))

    @property
    def active_llm_provider(self) -> str:
        if self.gemini_api_keys_list:
            return "gemini"
        if self.OPENAI_API_KEY.strip():
            return "openai"
        return "local_fallback"


@lru_cache
def get_settings() -> Settings:
    return Settings()
