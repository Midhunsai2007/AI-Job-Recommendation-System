from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.database.session import get_db
from app.models.models import Job, JobApplication, JobRecommendation, User, UserProfile
from app.schemas.schemas import JobApplicationCreate, JobApplicationOut
from app.services.recommendation_service import get_user_resume_and_skills
from app.utils.security import get_current_user

router = APIRouter(prefix="/applications", tags=["Job Applications"])


def _serialize_application(app_row: JobApplication) -> JobApplicationOut:
    job = app_row.job
    return JobApplicationOut(
        id=app_row.id,
        job_id=app_row.job_id,
        job_title=job.title if job else "Role",
        company=job.company if job else "Company",
        location=job.location if job else "",
        role_category=job.role_category if job else "",
        applicant_name=app_row.applicant_name,
        applicant_email=app_row.applicant_email,
        applicant_phone=app_row.applicant_phone or "",
        target_role=app_row.target_role or "",
        portfolio_url=app_row.portfolio_url or "",
        years_experience=app_row.years_experience or "",
        cover_letter=app_row.cover_letter or "",
        resume_filename=app_row.resume_filename,
        skills_snapshot=app_row.skills_snapshot or [],
        match_score=app_row.match_score or 0.0,
        status=app_row.status or "submitted",
        applied_at=app_row.applied_at,
    )


@router.get("", response_model=List[JobApplicationOut])
def list_my_applications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(JobApplication)
        .options(joinedload(JobApplication.job))
        .filter(JobApplication.user_id == current_user.id)
        .order_by(JobApplication.applied_at.desc(), JobApplication.id.desc())
        .all()
    )
    return [_serialize_application(r) for r in rows]


@router.post("", response_model=JobApplicationOut, status_code=status.HTTP_201_CREATED)
def submit_job_application(
    payload: JobApplicationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    job = db.query(Job).filter(Job.id == payload.job_id).first()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")

    resume, skills_rows = get_user_resume_and_skills(db, current_user.id)
    profile = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    rec = (
        db.query(JobRecommendation)
        .filter(JobRecommendation.user_id == current_user.id, JobRecommendation.job_id == job.id)
        .first()
    )

    skills_snapshot = [s.skill_name for s in skills_rows]
    target_role = (payload.target_role or (profile.target_role if profile else "") or job.role_category).strip()
    match_score = round(float(rec.final_match_score), 1) if rec else 0.0

    existing = (
        db.query(JobApplication)
        .filter(JobApplication.user_id == current_user.id, JobApplication.job_id == job.id)
        .first()
    )
    if existing:
        existing.resume_id = resume.id if resume else None
        existing.resume_filename = resume.filename if resume else None
        existing.applicant_name = payload.applicant_name.strip()
        existing.applicant_email = payload.applicant_email
        existing.applicant_phone = payload.applicant_phone.strip()
        existing.target_role = target_role
        existing.portfolio_url = payload.portfolio_url.strip()
        existing.years_experience = payload.years_experience.strip()
        existing.cover_letter = payload.cover_letter.strip()
        existing.skills_snapshot = skills_snapshot
        existing.match_score = match_score
        existing.status = "submitted"
        db.commit()
        db.refresh(existing)
        row = existing
    else:
        row = JobApplication(
            user_id=current_user.id,
            job_id=job.id,
            resume_id=resume.id if resume else None,
            resume_filename=resume.filename if resume else None,
            applicant_name=payload.applicant_name.strip(),
            applicant_email=payload.applicant_email,
            applicant_phone=payload.applicant_phone.strip(),
            target_role=target_role,
            portfolio_url=payload.portfolio_url.strip(),
            years_experience=payload.years_experience.strip(),
            cover_letter=payload.cover_letter.strip(),
            skills_snapshot=skills_snapshot,
            match_score=match_score,
            status="submitted",
        )
        db.add(row)
        db.commit()
        db.refresh(row)

    loaded = (
        db.query(JobApplication)
        .options(joinedload(JobApplication.job))
        .filter(JobApplication.id == row.id)
        .first()
    )
    return _serialize_application(loaded)


@router.delete("/{application_id}", status_code=status.HTTP_200_OK)
def withdraw_application(
    application_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    row = (
        db.query(JobApplication)
        .filter(JobApplication.id == application_id, JobApplication.user_id == current_user.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
    db.delete(row)
    db.commit()
    return {"message": "Application withdrawn."}

