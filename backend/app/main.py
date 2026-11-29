import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.ai.embeddings import get_embedding_backend_name
from app.ai.llm_advisor import get_ai_status_message
from app.api import applications, auth, interview, jobs, learning, profile, recommendations, resume, skills
from app.config import get_settings
from app.database.init_db import init_database_and_seed
from app.database.session import SessionLocal, get_db

logger = logging.getLogger(__name__)
settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    db = SessionLocal()
    try:
        init_database_and_seed(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="AI-powered Resume Analyzer, Semantic Job Matcher (Sentence Transformers + FAISS), Skill Gap Analyzer, and Learning Roadmap Generator.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_origin_regex=settings.CORS_ORIGIN_REGEX or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "detail": "Request validation failed.",
            "errors": exc.errors(),
        },
    )


@app.exception_handler(SQLAlchemyError)
async def sqlalchemy_exception_handler(request: Request, exc: SQLAlchemyError):
    logger.exception("Database error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "A database error occurred while processing your request."},
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An unexpected server error occurred."},
    )


app.include_router(auth.router)
app.include_router(resume.router)
app.include_router(jobs.router)
app.include_router(recommendations.router)
app.include_router(skills.router)
app.include_router(learning.router)
app.include_router(profile.router)
app.include_router(applications.router)
app.include_router(interview.router)


@app.api_route("/", methods=["GET", "HEAD"], tags=["Health"])
def root_status():
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "health": "/health",
        "docs": "/docs",
    }


@app.get("/health", tags=["Health"])
def health_check(db: Session = Depends(get_db)):
    db_status = "connected"
    db_dialect = db.bind.dialect.name if db.bind is not None else "unknown"
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_status = "error"

    ai_provider, ai_status_message = get_ai_status_message()
    return {
        "status": "ok" if db_status == "connected" else "degraded",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "database": {
            "status": db_status,
            "dialect": db_dialect,
        },
        "embedding_backend": get_embedding_backend_name(),
        "ai_provider": ai_provider,
        "ai_status_message": ai_status_message,
        "scoring_weights": {
            "semantic_weight": settings.SEMANTIC_WEIGHT,
            "skill_weight": settings.SKILL_WEIGHT,
        },
    }
