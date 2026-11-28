from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.ai.embeddings import generate_single_embedding
from app.ai.matching_engine import TARGET_ROLES, build_resume_embedding_text
from app.config import get_settings
from app.database.session import get_db
from app.models.models import (
    CandidateSkill,
    JobRecommendation,
    LearningRoadmap,
    Resume,
    SkillGap,
    User,
    UserProfile,
)
from app.schemas.schemas import (
    ATSScoreResponseOut,
    ManualSkillsRequest,
    ResumeOut,
    ResumeSkillsResponse,
    SkillItem,
    SkillsUpdateRequest,
)
from app.services.ats_interview_service import compute_ats_score
from app.services.recommendation_service import get_user_resume_and_skills
from app.services.resume_parser import (
    categorize_skill_list,
    extract_text_from_pdf_bytes,
    parse_resume_text,
)
from app.utils.security import get_current_user

router = APIRouter(prefix="/resume", tags=["Resume"])
settings = get_settings()

VALID_PROFICIENCIES = {"beginner", "intermediate", "expert"}


def _normalize_proficiency(value: str | None) -> str:
    cleaned = (value or "intermediate").strip().lower()
    return cleaned if cleaned in VALID_PROFICIENCIES else "intermediate"


def _get_latest_resume(db: Session, user_id: int) -> Resume | None:
    return (
        db.query(Resume)
        .filter(Resume.user_id == user_id)
        .order_by(Resume.created_at.desc(), Resume.id.desc())
        .first()
    )


def _serialize_resume(db: Session, resume: Resume) -> ResumeOut:
    skills_rows = (
        db.query(CandidateSkill)
        .filter(CandidateSkill.resume_id == resume.id, CandidateSkill.user_id == resume.user_id)
        .order_by(CandidateSkill.id.asc())
        .all()
    )
    skill_dicts = [
        {
            "id": s.id,
            "skill_name": s.skill_name,
            "category": s.category,
            "proficiency": s.proficiency or "intermediate",
            "source": s.source,
        }
        for s in skills_rows
    ]
    return ResumeOut(
        id=resume.id,
        filename=resume.filename,
        file_size_bytes=resume.file_size_bytes,
        candidate_name=resume.candidate_name or "",
        candidate_email=resume.candidate_email or "",
        candidate_phone=resume.candidate_phone or "",
        summary=resume.summary or "",
        education=resume.education or [],
        experience=resume.experience or [],
        projects=resume.projects or [],
        skills=[SkillItem(**s) for s in skill_dicts],
        categorized_skills=categorize_skill_list(skill_dicts),
        raw_text_preview=(resume.raw_text or "")[:1200],
        created_at=resume.created_at,
        updated_at=resume.updated_at,
    )


def _clear_user_resume_data(db: Session, user_id: int) -> None:
    db.query(JobRecommendation).filter(JobRecommendation.user_id == user_id).delete()
    db.query(SkillGap).filter(SkillGap.user_id == user_id).delete()
    db.query(LearningRoadmap).filter(LearningRoadmap.user_id == user_id).delete()
    db.query(CandidateSkill).filter(CandidateSkill.user_id == user_id).delete()
    db.query(Resume).filter(Resume.user_id == user_id).delete()
    db.flush()


@router.post("/upload", response_model=ResumeOut, status_code=status.HTTP_201_CREATED)
async def upload_resume(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    filename = file.filename or "resume.pdf"
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF files (.pdf) are supported.",
        )

    pdf_bytes = await file.read()
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if not pdf_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if len(pdf_bytes) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB} MB.",
        )
    if not pdf_bytes.lstrip().startswith(b"%PDF"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid PDF header. Please upload a genuine PDF document.",
        )

    try:
        raw_text = extract_text_from_pdf_bytes(pdf_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    parsed = parse_resume_text(raw_text)
    skill_names = [s["skill_name"] for s in parsed["skills"]]

    _clear_user_resume_data(db, current_user.id)

    embedding_text = build_resume_embedding_text(
        summary=parsed["summary"],
        skills=skill_names,
        experience=parsed["experience"],
        projects=parsed["projects"],
        raw_text=raw_text,
    )
    resume_vector = generate_single_embedding(embedding_text).tolist()

    resume = Resume(
        user_id=current_user.id,
        filename=filename,
        file_size_bytes=len(pdf_bytes),
        raw_text=raw_text,
        candidate_name=parsed["candidate_name"] or current_user.full_name,
        candidate_email=parsed["candidate_email"] or current_user.email,
        candidate_phone=parsed["candidate_phone"],
        summary=parsed["summary"],
        education=parsed["education"],
        experience=parsed["experience"],
        projects=parsed["projects"],
        embedding_vector=resume_vector,
    )
    db.add(resume)
    db.flush()

    for skill in parsed["skills"]:
        db.add(
            CandidateSkill(
                user_id=current_user.id,
                resume_id=resume.id,
                skill_name=skill["skill_name"],
                category=skill["category"],
                proficiency="intermediate",
                source="extracted",
            )
        )

    # Auto-populate blank profile fields from parsed resume without overwriting existing values
    profile = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    if not profile:
        profile = UserProfile(user_id=current_user.id, career_interests=[])
        db.add(profile)
        db.flush()

    if not (profile.education or "").strip() and parsed["education"]:
        profile.education = parsed["education"][0][:255]
    if not (profile.bio or "").strip() and parsed["summary"]:
        profile.bio = parsed["summary"][:1000]
    if not (profile.headline or "").strip():
        if parsed["summary"]:
            first_line = parsed["summary"].split(".")[0].strip()
            profile.headline = (first_line or parsed["summary"])[:200]
        elif skill_names:
            profile.headline = f"Candidate skilled in {', '.join(skill_names[:5])}"[:200]
    if not (profile.career_interests or []) and skill_names:
        profile.career_interests = skill_names[:5]

    db.commit()
    db.refresh(resume)
    return _serialize_resume(db, resume)


@router.post("/manual-skills", response_model=ResumeOut, status_code=status.HTTP_201_CREATED)
def save_manual_skills_profile(
    payload: ManualSkillsRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Save manually entered skills (with Beginner/Intermediate/Expert proficiency) and targeted role."""
    role_lookup = {k.lower(): k for k in TARGET_ROLES}
    req_role = payload.target_role.strip()
    resolved_role = role_lookup.get(req_role.lower()) or next(
        (name for low, name in role_lookup.items() if req_role.lower() in low),
        req_role,
    )

    seen = set()
    cleaned_items = []
    for item in payload.skills:
        name = item.skill_name.strip()
        if not name or name.lower() in seen:
            continue
        seen.add(name.lower())
        prof = _normalize_proficiency(item.proficiency)
        cleaned_items.append(
            {
                "skill_name": name,
                "category": (item.category or "technical").strip(),
                "proficiency": prof,
            }
        )

    if not cleaned_items:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter at least one valid skill.",
        )

    _clear_user_resume_data(db, current_user.id)

    profile = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    if not profile:
        profile = UserProfile(user_id=current_user.id, career_interests=[])
        db.add(profile)
    profile.target_role = resolved_role

    skill_summary_parts = [f"{s['skill_name']} ({s['proficiency']})" for s in cleaned_items]
    summary = (
        f"Manual skill profile targeting {resolved_role} with {len(cleaned_items)} skills: "
        + ", ".join(skill_summary_parts)
    )
    embedding_text = build_resume_embedding_text(
        summary=summary,
        skills=[s["skill_name"] for s in cleaned_items],
        experience=[f"Target Role: {resolved_role}"],
        projects=[],
        raw_text=summary,
    )
    vector = generate_single_embedding(embedding_text).tolist()

    resume = Resume(
        user_id=current_user.id,
        filename="Manual Skill Profile",
        file_size_bytes=0,
        raw_text=summary,
        candidate_name=current_user.full_name,
        candidate_email=current_user.email,
        candidate_phone="",
        summary=summary,
        education=[],
        experience=[],
        projects=[],
        embedding_vector=vector,
    )
    db.add(resume)
    db.flush()

    for s in cleaned_items:
        db.add(
            CandidateSkill(
                user_id=current_user.id,
                resume_id=resume.id,
                skill_name=s["skill_name"],
                category=s["category"],
                proficiency=s["proficiency"],
                source="manual",
            )
        )

    db.commit()
    db.refresh(resume)
    return _serialize_resume(db, resume)


@router.get("", response_model=ResumeOut)
def get_resume(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    resume = _get_latest_resume(db, current_user.id)
    if not resume:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No resume uploaded yet. Please upload a PDF resume or enter skills manually.",
        )
    return _serialize_resume(db, resume)


@router.get("/skills", response_model=ResumeSkillsResponse)
def get_resume_skills(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    resume = _get_latest_resume(db, current_user.id)
    if not resume:
        return ResumeSkillsResponse(resume_id=None, skills=[], categorized_skills={}, total_count=0)

    rows = (
        db.query(CandidateSkill)
        .filter(CandidateSkill.resume_id == resume.id, CandidateSkill.user_id == current_user.id)
        .order_by(CandidateSkill.id.asc())
        .all()
    )
    skill_dicts = [
        {
            "id": r.id,
            "skill_name": r.skill_name,
            "category": r.category,
            "proficiency": r.proficiency or "intermediate",
            "source": r.source,
        }
        for r in rows
    ]
    return ResumeSkillsResponse(
        resume_id=resume.id,
        skills=[SkillItem(**s) for s in skill_dicts],
        categorized_skills=categorize_skill_list(skill_dicts),
        total_count=len(skill_dicts),
    )


@router.put("/skills", response_model=ResumeSkillsResponse)
def update_resume_skills(
    payload: SkillsUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    resume = _get_latest_resume(db, current_user.id)
    if not resume:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Upload a resume or create a manual skill profile before editing skills.",
        )

    db.query(CandidateSkill).filter(
        CandidateSkill.resume_id == resume.id,
        CandidateSkill.user_id == current_user.id,
    ).delete()

    seen = set()
    cleaned_names: List[str] = []
    for item in payload.skills:
        name = item.skill_name.strip()
        if not name or name.lower() in seen:
            continue
        seen.add(name.lower())
        cleaned_names.append(name)
        db.add(
            CandidateSkill(
                user_id=current_user.id,
                resume_id=resume.id,
                skill_name=name,
                category=(item.category or "technical").strip(),
                proficiency=_normalize_proficiency(item.proficiency),
                source=item.source or "user_edited",
            )
        )

    embedding_text = build_resume_embedding_text(
        summary=resume.summary or "",
        skills=cleaned_names,
        experience=resume.experience or [],
        projects=resume.projects or [],
        raw_text=resume.raw_text or "",
    )
    resume.embedding_vector = generate_single_embedding(embedding_text).tolist()
    db.commit()

    return get_resume_skills(db=db, current_user=current_user)


@router.delete("", status_code=status.HTTP_200_OK)
def delete_resume(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    resume = _get_latest_resume(db, current_user.id)
    if not resume:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No resume found to delete.",
        )

    _clear_user_resume_data(db, current_user.id)
    db.commit()

    return {"message": "Resume and associated analysis data deleted successfully."}


@router.get("/ats-score", response_model=ATSScoreResponseOut)
async def get_resume_ats_score(
    target_role: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    resume, skills_rows = get_user_resume_and_skills(db, current_user.id)
    if not resume:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Upload a resume or add skills before calculating ATS score.",
        )
    profile = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    resolved_role = (
        (target_role or "").strip()
        or (profile.target_role if profile and profile.target_role else "")
        or "Software Engineer"
    )
    return await compute_ats_score(
        resume=resume,
        skills_rows=skills_rows,
        target_role=resolved_role,
    )
