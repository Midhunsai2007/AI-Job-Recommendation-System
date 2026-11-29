import json
import logging
from pathlib import Path
from typing import List, Tuple

from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from app.ai.embeddings import faiss_store, generate_embeddings, get_embedding_backend_name
from app.ai.matching_engine import build_job_embedding_text
from app.config import BACKEND_DIR, get_settings
from app.database.session import Base, engine
from app.models.models import Job, JobEmbedding

logger = logging.getLogger(__name__)
settings = get_settings()


def _ensure_schema_columns() -> None:
    """Safely add new columns to existing tables when upgrading local DBs."""
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    if "jobs" in tables:
        cols = {c["name"] for c in inspector.get_columns("jobs")}
        if "source_name" not in cols:
            with engine.begin() as conn:
                conn.execute(
                    text("ALTER TABLE jobs ADD COLUMN source_name VARCHAR(60) NOT NULL DEFAULT 'sample_dataset'")
                )
    if "candidate_skills" in tables:
        sk_cols = {c["name"] for c in inspector.get_columns("candidate_skills")}
        if "proficiency" not in sk_cols:
            with engine.begin() as conn:
                conn.execute(
                    text("ALTER TABLE candidate_skills ADD COLUMN proficiency VARCHAR(30) NOT NULL DEFAULT 'intermediate'")
                )
    if "users" in tables:
        user_cols = {c["name"] for c in inspector.get_columns("users")}
        with engine.begin() as conn:
            if "firebase_uid" not in user_cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN firebase_uid VARCHAR(128)"))
                conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_firebase_uid ON users(firebase_uid)"))
            if "auth_provider" not in user_cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN auth_provider VARCHAR(40) NOT NULL DEFAULT 'local'"))
            if "photo_url" not in user_cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN photo_url VARCHAR(500) NOT NULL DEFAULT ''"))
    if "learning_roadmaps" in tables:
        rm_cols = {c["name"] for c in inspector.get_columns("learning_roadmaps")}
        with engine.begin() as conn:
            add_cols = [
                ("step_order", "INTEGER NOT NULL DEFAULT 1"),
                ("status", "VARCHAR(30) NOT NULL DEFAULT 'locked'"),
                ("target_role", "VARCHAR(150) NOT NULL DEFAULT ''"),
                ("timeframe_label", "VARCHAR(80) NOT NULL DEFAULT ''"),
                ("text_progress", "INTEGER NOT NULL DEFAULT 0"),
                ("video_progress", "INTEGER NOT NULL DEFAULT 0"),
                ("completed_topics", "JSON DEFAULT '[]'"),
                ("watched_videos", "JSON DEFAULT '[]'"),
                ("best_quiz_score", "FLOAT NOT NULL DEFAULT 0.0"),
                ("quiz_attempts", "INTEGER NOT NULL DEFAULT 0"),
                ("course_content", "JSON"),
            ]
            for col_name, col_def in add_cols:
                if col_name not in rm_cols:
                    conn.execute(text(f"ALTER TABLE learning_roadmaps ADD COLUMN {col_name} {col_def}"))


def _postgres_schema_ready() -> bool:
    """Fast 1-query check so PostgreSQL cold starts skip 20+ seconds of reflection calls."""
    if engine.dialect.name != "postgresql":
        return False
    try:
        with engine.connect() as conn:
            has_apps = conn.execute(text("SELECT to_regclass('public.job_applications') IS NOT NULL")).scalar()
            if not has_apps:
                return False
            has_latest_col = conn.execute(
                text(
                    "SELECT 1 FROM information_schema.columns "
                    "WHERE table_schema = 'public' AND table_name = 'learning_roadmaps' "
                    "AND column_name = 'course_content' LIMIT 1"
                )
            ).scalar()
            return bool(has_latest_col)
    except Exception:
        return False


def rebuild_job_embeddings_and_faiss(db: Session) -> int:
    """Ensure every Job row has an up-to-date embedding and rebuild the FAISS index."""
    all_job_ids = [row[0] for row in db.query(Job.id).order_by(Job.id.asc()).all()]
    if not all_job_ids:
        return 0

    backend_name = get_embedding_backend_name()
    embeddings_rows = (
        db.query(JobEmbedding)
        .order_by(JobEmbedding.faiss_index_pos.asc())
        .all()
    )
    emb_by_job = {row.job_id: row for row in embeddings_rows}
    needs_rebuild = any(
        (jid not in emb_by_job) or (emb_by_job[jid].model_name != backend_name)
        for jid in all_job_ids
    )

    if needs_rebuild:
        all_jobs = db.query(Job).order_by(Job.id.asc()).all()
        texts = [
            build_job_embedding_text(
                {
                    "title": j.title,
                    "role_category": j.role_category,
                    "company": j.company,
                    "location": j.location,
                    "experience_level": j.experience_level,
                    "required_skills": j.required_skills,
                    "preferred_skills": j.preferred_skills,
                    "description": j.description,
                }
            )
            for j in all_jobs
        ]
        vectors = generate_embeddings(texts)
        for pos, (job, vec) in enumerate(zip(all_jobs, vectors)):
            vec_list = vec.tolist()
            existing_emb = emb_by_job.get(job.id)
            if existing_emb is not None:
                existing_emb.model_name = backend_name
                existing_emb.dimension = len(vec_list)
                existing_emb.vector = vec_list
                existing_emb.faiss_index_pos = pos
            else:
                new_emb = JobEmbedding(
                    job_id=job.id,
                    model_name=backend_name,
                    dimension=len(vec_list),
                    vector=vec_list,
                    faiss_index_pos=pos,
                )
                db.add(new_emb)
                emb_by_job[job.id] = new_emb
        db.commit()
        embeddings_rows = (
            db.query(JobEmbedding)
            .order_by(JobEmbedding.faiss_index_pos.asc())
            .all()
        )

    job_vectors: List[Tuple[int, List[float]]] = [
        (row.job_id, row.vector) for row in embeddings_rows
    ]
    faiss_store.build_index(job_vectors)
    return len(all_job_ids)


def init_database_and_seed(db: Session) -> int:
    """Create tables if needed, seed sample jobs idempotently, and build the FAISS index."""
    if not _postgres_schema_ready():
        Base.metadata.create_all(bind=engine)
        _ensure_schema_columns()

    dataset_path = Path(settings.DATASET_PATH)
    if not dataset_path.is_absolute():
        dataset_path = (BACKEND_DIR / dataset_path).resolve()
    if not dataset_path.exists():
        logger.warning("Sample jobs dataset not found at %s", dataset_path)
        return 0

    with dataset_path.open("r", encoding="utf-8") as fh:
        sample_jobs = json.load(fh)

    existing_ids = {row[0] for row in db.query(Job.external_id).all()}
    added = 0
    for item in sample_jobs:
        if item["external_id"] not in existing_ids:
            job = Job(
                external_id=item["external_id"],
                title=item["title"],
                role_category=item["role_category"],
                company=item["company"],
                location=item["location"],
                experience_level=item["experience_level"],
                employment_type=item.get("employment_type", "Full-time"),
                salary_range=item.get("salary_range", ""),
                description=item["description"],
                required_skills=item.get("required_skills", []),
                preferred_skills=item.get("preferred_skills", []),
                apply_url=item.get("apply_url"),
                source_name="sample_dataset",
                is_sample=True,
            )
            db.add(job)
            existing_ids.add(item["external_id"])
            added += 1
    if added:
        db.commit()

    return rebuild_job_embeddings_and_faiss(db)
