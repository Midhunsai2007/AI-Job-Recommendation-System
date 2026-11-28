from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.models import Job, User
from app.schemas.schemas import JobOut, JobSearchRequest
from app.services.live_jobs_service import (
    get_verified_career_portals,
    serialize_job,
    sync_live_jobs_from_providers,
)
from app.utils.security import get_current_user

router = APIRouter(prefix="/jobs", tags=["Jobs"])


def _filter_jobs(
    jobs: List[Job],
    query: str = "",
    skill: str = "",
    location: str = "",
    role_category: str = "",
    source_filter: str = "all",
) -> List[Job]:
    q = (query or "").strip().lower()
    sk = (skill or "").strip().lower()
    loc = (location or "").strip().lower()
    role = (role_category or "").strip().lower()
    src = (source_filter or "all").strip().lower()

    filtered = []
    for job in jobs:
        if src == "live" and job.is_sample:
            continue
        if src == "sample" and not job.is_sample:
            continue
        if q:
            haystack = " ".join(
                [
                    job.title,
                    job.company,
                    job.description,
                    job.role_category,
                    " ".join(job.required_skills or []),
                ]
            ).lower()
            if q not in haystack:
                continue
        if sk:
            all_skills = [s.lower() for s in (job.required_skills or []) + (job.preferred_skills or [])]
            if not any(sk in s for s in all_skills):
                continue
        if loc and loc not in (job.location or "").lower():
            continue
        if role and role not in (job.role_category or "").lower():
            continue
        filtered.append(job)
    return filtered


@router.get("/portals")
def list_career_portals():
    """Return verified external career and internship portals (AICTE, NCS, Remotive, Arbeitnow)."""
    return {"portals": get_verified_career_portals()}


@router.post("/sync-live")
async def sync_live_jobs(
    limit_per_provider: int = Query(default=15, ge=5, le=40),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Fetch original live tech job postings from open public APIs and rebuild the FAISS index."""
    stats = await sync_live_jobs_from_providers(db=db, limit_per_provider=limit_per_provider)
    return stats


@router.get("", response_model=List[JobOut])
def list_jobs(
    query: Optional[str] = Query(default=""),
    skill: Optional[str] = Query(default=""),
    location: Optional[str] = Query(default=""),
    role_category: Optional[str] = Query(default=""),
    source_filter: Optional[str] = Query(default="all"),
    limit: int = Query(default=100, ge=1, le=200),
    db: Session = Depends(get_db),
):
    jobs = db.query(Job).order_by(Job.is_sample.asc(), Job.id.asc()).all()
    matched = _filter_jobs(
        jobs,
        query=query or "",
        skill=skill or "",
        location=location or "",
        role_category=role_category or "",
        source_filter=source_filter or "all",
    )
    return [serialize_job(j) for j in matched[:limit]]


@router.get("/{job_id}", response_model=JobOut)
def get_job(job_id: int, db: Session = Depends(get_db)):
    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
    return serialize_job(job)


@router.post("/search", response_model=List[JobOut])
def search_jobs(payload: JobSearchRequest, db: Session = Depends(get_db)):
    jobs = db.query(Job).order_by(Job.is_sample.asc(), Job.id.asc()).all()
    matched = _filter_jobs(
        jobs,
        query=payload.query or "",
        skill=payload.skill or "",
        location=payload.location or "",
        role_category=payload.role_category or "",
        source_filter=payload.source_filter or "all",
    )
    return [serialize_job(j) for j in matched[: payload.limit]]
