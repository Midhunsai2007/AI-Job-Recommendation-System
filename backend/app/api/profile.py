from typing import Any, Dict

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.ai.llm_advisor import get_ai_status_message
from app.database.session import get_db
from app.models.models import (
    Job,
    JobApplication,
    JobRecommendation,
    LearningRoadmap,
    SkillGap,
    User,
    UserProfile,
)
from app.schemas.schemas import DashboardSummaryOut, ProfileOut, ProfileUpdate
from app.services.recommendation_service import get_user_resume_and_skills
from app.utils.security import get_current_user

router = APIRouter(tags=["Profile & Dashboard"])


def _ensure_profile(db: Session, user: User) -> UserProfile:
    profile = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()
    if not profile:
        profile = UserProfile(user_id=user.id, career_interests=[])
        db.add(profile)
        db.commit()
        db.refresh(profile)
    return profile


def _resolve_profile_fields(
    user: User,
    profile: UserProfile,
    resume,
    skills_rows,
) -> Dict[str, Any]:
    skill_names = [s.skill_name for s in (skills_rows or [])]
    resolved_name = (
        (user.full_name or "").strip()
        or (resume.candidate_name.strip() if resume and resume.candidate_name else "")
    )
    resolved_education = (
        (profile.education or "").strip()
        or (resume.education[0].strip() if resume and resume.education else "")
    )
    resolved_bio = (
        (profile.bio or "").strip()
        or (resume.summary.strip()[:1000] if resume and resume.summary else "")
    )
    resolved_headline = (profile.headline or "").strip()
    if not resolved_headline:
        if resume and resume.summary:
            first_line = resume.summary.split(".")[0].strip()
            resolved_headline = (first_line or resume.summary)[:200]
        elif skill_names:
            resolved_headline = f"Candidate skilled in {', '.join(skill_names[:5])}"[:200]

    resolved_interests = list(profile.career_interests or []) or skill_names[:5]
    resolved_location = (profile.preferred_location or "").strip()
    resolved_role = (profile.target_role or "").strip()

    return {
        "full_name": resolved_name,
        "education": resolved_education,
        "bio": resolved_bio,
        "headline": resolved_headline,
        "career_interests": resolved_interests,
        "preferred_location": resolved_location,
        "target_role": resolved_role,
        "skills": skill_names,
    }


def _evaluate_profile_completeness(
    user: User,
    profile: UserProfile,
    resume,
    skills_rows=None,
) -> tuple[bool, list[str], Dict[str, Any]]:
    resolved = _resolve_profile_fields(user, profile, resume, skills_rows)
    missing: list[str] = []
    if not resolved["full_name"]:
        missing.append("Full Name")
    if not resolved["education"]:
        missing.append("Education")
    if not resolved["target_role"]:
        missing.append("Target Role")
    if not resolved["career_interests"]:
        missing.append("Career Interests")
    if not resolved["headline"]:
        missing.append("Headline")
    if not resolved["bio"]:
        missing.append("Bio")
    return len(missing) == 0, missing, resolved


@router.get("/profile", response_model=ProfileOut)
def get_profile(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    profile = _ensure_profile(db, current_user)
    resume, skills_rows = get_user_resume_and_skills(db, current_user.id)
    is_complete, missing_fields, resolved = _evaluate_profile_completeness(
        current_user, profile, resume, skills_rows
    )

    uploaded_resume = None
    if resume:
        uploaded_resume = {
            "id": resume.id,
            "filename": resume.filename,
            "file_size_bytes": resume.file_size_bytes,
            "uploaded_at": resume.created_at.isoformat(),
        }

    return ProfileOut(
        user_id=current_user.id,
        full_name=resolved["full_name"] or current_user.full_name,
        email=current_user.email,
        education=resolved["education"],
        career_interests=resolved["career_interests"],
        preferred_location=resolved["preferred_location"],
        target_role=resolved["target_role"],
        headline=resolved["headline"],
        bio=resolved["bio"],
        skills=resolved["skills"],
        experience=list(resume.experience or []) if resume else [],
        projects=list(resume.projects or []) if resume else [],
        profile_completed=is_complete,
        missing_profile_fields=missing_fields,
        uploaded_resume=uploaded_resume,
        updated_at=profile.updated_at,
    )


@router.put("/profile", response_model=ProfileOut)
def update_profile(
    payload: ProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    profile = _ensure_profile(db, current_user)

    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.education is not None:
        profile.education = payload.education.strip()
    if payload.career_interests is not None:
        profile.career_interests = [c.strip() for c in payload.career_interests if c.strip()]
    if payload.preferred_location is not None:
        profile.preferred_location = payload.preferred_location.strip()
    if payload.target_role is not None:
        profile.target_role = payload.target_role.strip()
    if payload.headline is not None:
        profile.headline = payload.headline.strip()
    if payload.bio is not None:
        profile.bio = payload.bio.strip()

    db.commit()
    db.refresh(current_user)
    db.refresh(profile)
    return get_profile(db=db, current_user=current_user)


@router.get("/dashboard/summary", response_model=DashboardSummaryOut)
def get_dashboard_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    profile = _ensure_profile(db, current_user)
    resume, skills_rows = get_user_resume_and_skills(db, current_user.id)
    is_complete, missing_fields, _ = _evaluate_profile_completeness(
        current_user, profile, resume, skills_rows
    )
    total_jobs = db.query(Job).count()
    recs = (
        db.query(JobRecommendation)
        .filter(JobRecommendation.user_id == current_user.id)
        .order_by(JobRecommendation.rank.asc())
        .all()
    )
    missing_count = (
        db.query(SkillGap)
        .filter(SkillGap.user_id == current_user.id)
        .count()
    )
    latest_roadmap = (
        db.query(LearningRoadmap)
        .filter(LearningRoadmap.user_id == current_user.id)
        .order_by(LearningRoadmap.created_at.desc(), LearningRoadmap.id.desc())
        .first()
    )
    roadmap_count = (
        db.query(LearningRoadmap)
        .filter(LearningRoadmap.user_id == current_user.id)
        .count()
    )
    applied_count = (
        db.query(JobApplication)
        .filter(JobApplication.user_id == current_user.id)
        .count()
    )

    top_match = round(recs[0].final_match_score, 1) if recs else 0.0

    recent_activity = []
    if resume:
        recent_activity.append(
            {
                "type": "resume",
                "title": f"Uploaded & parsed {resume.filename}",
                "detail": f"{len(skills_rows)} skills extracted",
                "timestamp": resume.updated_at.isoformat(),
            }
        )
    if recs:
        recent_activity.append(
            {
                "type": "recommendations",
                "title": f"Generated top {len(recs)} job matches",
                "detail": f"Top score: {top_match:.1f}%",
                "timestamp": recs[0].created_at.isoformat(),
            }
        )
    if roadmap_count > 0 and latest_roadmap:
        recent_activity.append(
            {
                "type": "roadmap",
                "title": "Created personalized learning roadmap",
                "detail": f"{roadmap_count} priority skills planned",
                "timestamp": latest_roadmap.created_at.isoformat(),
            }
        )

    ai_provider, ai_status_msg = get_ai_status_message()
    return DashboardSummaryOut(
        user_name=current_user.full_name,
        has_resume=resume is not None,
        profile_completed=is_complete,
        missing_profile_fields=missing_fields,
        resume_filename=resume.filename if resume else None,
        total_jobs_analyzed=total_jobs,
        resume_match_percentage=top_match,
        extracted_skills_count=len(skills_rows),
        recommended_jobs_count=len(recs),
        missing_skills_count=missing_count,
        applied_jobs_count=applied_count,
        recent_activity=recent_activity,
        ai_provider=ai_provider,
        ai_status_message=ai_status_msg,
    )
