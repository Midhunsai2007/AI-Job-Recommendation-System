from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.models import User, UserProfile
from app.schemas.schemas import (
    InterviewAnswerEvalOut,
    InterviewAnswerEvalRequest,
    InterviewPrepRequest,
    InterviewPrepResponseOut,
)
from app.services.ats_interview_service import (
    evaluate_interview_answer,
    generate_interview_prep,
)
from app.services.recommendation_service import get_user_resume_and_skills
from app.utils.security import get_current_user

router = APIRouter(prefix="/interview", tags=["Interview Preparation"])


@router.post("/generate", response_model=InterviewPrepResponseOut)
async def create_interview_prep(
    payload: InterviewPrepRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    resume, skills_rows = get_user_resume_and_skills(db, current_user.id)
    profile = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    resolved_role = (
        (payload.target_role or "").strip()
        or (profile.target_role if profile and profile.target_role else "")
        or "Software Engineer"
    )
    return await generate_interview_prep(
        target_role=resolved_role,
        difficulty=payload.difficulty,
        resume=resume,
        skills_rows=skills_rows,
        focus_topic=payload.focus_topic or "",
    )


@router.post("/evaluate-answer", response_model=InterviewAnswerEvalOut)
async def evaluate_answer(
    payload: InterviewAnswerEvalRequest,
    current_user: User = Depends(get_current_user),
):
    return await evaluate_interview_answer(
        question=payload.question,
        user_answer=payload.user_answer,
        target_role=payload.target_role or "Software Engineer",
        expected_points=payload.expected_points,
    )
