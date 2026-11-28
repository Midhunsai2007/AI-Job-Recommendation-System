from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.ai.llm_advisor import (
    format_timeframe_label,
    generate_learning_roadmap_items,
    get_ai_status_message,
)
from app.ai.matching_engine import TARGET_ROLES
from app.database.session import get_db
from app.models.models import (
    LearningRoadmap,
    SkillGap,
    SkillQuizAttempt,
    User,
    UserProfile,
)
from app.schemas.schemas import (
    CourseProgressUpdateRequest,
    CourseResponseOut,
    LearningCourseOut,
    LearningRoadmapItemOut,
    LearningRoadmapResponse,
    LessonTopicOut,
    QuizAttemptSummaryOut,
    QuizGenerateRequest,
    QuizGenerateResponseOut,
    QuizQuestionPublicOut,
    QuizQuestionResultOut,
    QuizSubmitRequest,
    QuizSubmitResponseOut,
    RoadmapGenerateRequest,
    YouTubeVideoOut,
)
from app.services.course_service import (
    fetch_embeddable_youtube_videos,
    generate_skill_quiz,
    generate_text_course_content,
    grade_skill_quiz,
)
from app.services.recommendation_service import get_user_resume_and_skills
from app.utils.security import get_current_user

router = APIRouter(prefix="/learning", tags=["Learning"])


def _resolve_target_role_name(raw_role: str | None) -> str:
    if not raw_role or not raw_role.strip():
        return ""
    q = raw_role.strip()
    q_low = q.lower()
    for role_name in TARGET_ROLES:
        if role_name.lower() == q_low:
            return role_name
    for role_name in TARGET_ROLES:
        if q_low in role_name.lower():
            return role_name
    return q


def _serialize_roadmap_row(row: LearningRoadmap) -> LearningRoadmapItemOut:
    courses = [LearningCourseOut(**c) for c in (row.recommended_courses or [])]
    return LearningRoadmapItemOut(
        id=row.id,
        skill_name=row.skill_name,
        importance=row.importance,
        learning_sequence=row.learning_sequence or [],
        recommended_courses=courses,
        practical_projects=row.practical_projects or [],
        estimated_duration=row.estimated_duration,
        generation_source=row.generation_source or "local_fallback",
        step_order=row.step_order or 1,
        status=row.status or "locked",
        target_role=row.target_role or "",
        timeframe_label=row.timeframe_label or "",
        text_progress=row.text_progress or 0,
        video_progress=row.video_progress or 0,
        completed_topics=row.completed_topics or [],
        watched_videos=row.watched_videos or [],
        best_quiz_score=round(float(row.best_quiz_score or 0.0), 1),
        quiz_attempts=row.quiz_attempts or 0,
    )


def _compute_roadmap_progress(rows: List[LearningRoadmap]) -> tuple[float, int, Optional[str]]:
    if not rows:
        return 0.0, 0, None
    completed_count = sum(1 for r in rows if r.status == "completed")
    overall = round((completed_count / len(rows)) * 100.0, 1)
    active_row = next((r for r in rows if r.status == "unlocked"), None)
    if not active_row:
        active_row = rows[-1] if completed_count == len(rows) else rows[0]
    return overall, completed_count, active_row.skill_name if active_row else None


def _ensure_sequential_statuses(db: Session, rows: List[LearningRoadmap]) -> None:
    """Guarantee at least Skill 1 is unlocked and sequential invariant holds."""
    if not rows:
        return
    changed = False
    seen_incomplete = False
    for idx, row in enumerate(rows, start=1):
        if row.step_order != idx:
            row.step_order = idx
            changed = True
        if row.status == "completed":
            continue
        if not seen_incomplete:
            if row.status != "unlocked":
                row.status = "unlocked"
                changed = True
            seen_incomplete = True
        else:
            if row.status != "locked":
                row.status = "locked"
                changed = True
    if changed:
        db.commit()
        for r in rows:
            db.refresh(r)


@router.post("/generate-roadmap", response_model=LearningRoadmapResponse)
async def generate_roadmap(
    payload: RoadmapGenerateRequest = RoadmapGenerateRequest(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    resume, existing_skill_rows = get_user_resume_and_skills(db, current_user.id)
    profile = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()

    raw_role = payload.target_role or (profile.target_role if profile else "") or ""
    target_role = _resolve_target_role_name(raw_role)

    if not resume and not payload.target_skills and not target_role:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please upload a resume, choose a targeted role, or enter target skills.",
        )

    skills_to_learn = [s.strip() for s in (payload.target_skills or []) if s.strip()]
    if not skills_to_learn and target_role and target_role in TARGET_ROLES:
        existing_lower = {s.skill_name.strip().lower() for s in existing_skill_rows}
        role_required = TARGET_ROLES[target_role]
        missing_for_role = [sk for sk in role_required if sk.lower() not in existing_lower]
        skills_to_learn = (missing_for_role or role_required)[:6]

    if not skills_to_learn:
        gaps = (
            db.query(SkillGap)
            .filter(SkillGap.user_id == current_user.id)
            .order_by(SkillGap.demand_count.desc())
            .all()
        )
        skills_to_learn = [g.skill_name for g in gaps[:6]]

    if not skills_to_learn:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No missing skills identified yet. Choose a targeted role or enter skills to plan.",
        )

    target_years = max(0, int(payload.target_years or 0))
    target_months = max(0, min(11, int(payload.target_months or 0)))
    timeframe_label = format_timeframe_label(target_years, target_months)

    items, provider, status_msg = await generate_learning_roadmap_items(
        missing_skills=skills_to_learn,
        target_role=target_role,
        target_years=target_years,
        target_months=target_months,
    )

    # Preserve completed skills history across roadmap regenerations (based on passed quizzes)
    passed_attempts = (
        db.query(SkillQuizAttempt)
        .filter(
            SkillQuizAttempt.user_id == current_user.id,
            SkillQuizAttempt.passed.is_(True),
        )
        .all()
    )
    passed_skill_scores = {}
    for att in passed_attempts:
        key = att.skill_name.strip().lower()
        passed_skill_scores[key] = max(passed_skill_scores.get(key, 0.0), float(att.score_percentage))

    db.query(LearningRoadmap).filter(LearningRoadmap.user_id == current_user.id).delete()
    db.flush()

    saved_rows: List[LearningRoadmap] = []
    unlocked_assigned = False
    for idx, item in enumerate(items, start=1):
        skill_key = item["skill_name"].strip().lower()
        was_passed = skill_key in passed_skill_scores
        if was_passed:
            row_status = "completed"
        elif not unlocked_assigned:
            row_status = "unlocked"
            unlocked_assigned = True
        else:
            row_status = "locked"

        row = LearningRoadmap(
            user_id=current_user.id,
            resume_id=resume.id if resume else None,
            skill_name=item["skill_name"],
            importance=item["importance"],
            learning_sequence=item["learning_sequence"],
            recommended_courses=item["recommended_courses"],
            practical_projects=item["practical_projects"],
            estimated_duration=item["estimated_duration"],
            generation_source=item["generation_source"],
            step_order=idx,
            status=row_status,
            target_role=target_role,
            timeframe_label=timeframe_label,
            best_quiz_score=passed_skill_scores.get(skill_key, 0.0),
            text_progress=100 if was_passed else 0,
        )
        db.add(row)
        saved_rows.append(row)

    db.commit()
    for row in saved_rows:
        db.refresh(row)

    overall, completed_count, active_skill = _compute_roadmap_progress(saved_rows)
    return LearningRoadmapResponse(
        roadmap=[_serialize_roadmap_row(r) for r in saved_rows],
        total_skills=len(saved_rows),
        target_role=target_role,
        timeframe_label=timeframe_label,
        target_years=target_years,
        target_months=target_months,
        overall_progress=overall,
        completed_count=completed_count,
        current_active_skill=active_skill,
        ai_provider=provider,
        ai_status_message=status_msg,
    )


@router.get("/roadmap", response_model=LearningRoadmapResponse)
def get_roadmap(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(LearningRoadmap)
        .filter(LearningRoadmap.user_id == current_user.id)
        .order_by(LearningRoadmap.step_order.asc(), LearningRoadmap.id.asc())
        .all()
    )
    _ensure_sequential_statuses(db, rows)
    provider, status_msg = get_ai_status_message()
    if rows:
        provider = rows[0].generation_source or provider
    overall, completed_count, active_skill = _compute_roadmap_progress(rows)
    return LearningRoadmapResponse(
        roadmap=[_serialize_roadmap_row(r) for r in rows],
        total_skills=len(rows),
        target_role=rows[0].target_role if rows else "",
        timeframe_label=rows[0].timeframe_label if rows else "",
        overall_progress=overall,
        completed_count=completed_count,
        current_active_skill=active_skill,
        ai_provider=provider,
        ai_status_message=status_msg,
    )


@router.get("/course", response_model=CourseResponseOut)
async def get_course_for_skill(
    skill_name: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(LearningRoadmap)
        .filter(LearningRoadmap.user_id == current_user.id)
        .order_by(LearningRoadmap.step_order.asc(), LearningRoadmap.id.asc())
        .all()
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Generate a learning roadmap first before opening courses.",
        )

    _ensure_sequential_statuses(db, rows)

    if skill_name and skill_name.strip():
        q = skill_name.strip().lower()
        target_row = next((r for r in rows if r.skill_name.strip().lower() == q), None)
        if not target_row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Skill '{skill_name}' is not in your learning roadmap.",
            )
    else:
        target_row = next((r for r in rows if r.status == "unlocked"), None) or rows[-1]

    # Strict backend lock enforcement: prevent skipping ahead or direct URL access
    if target_row.status == "locked":
        prev_row = next((r for r in rows if r.step_order == target_row.step_order - 1), None)
        prev_name = prev_row.skill_name if prev_row else "the previous skill"
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Course '{target_row.skill_name}' is locked. Pass the quiz (>= 75%) for '{prev_name}' to unlock it.",
        )

    course_content = target_row.course_content
    course_source = target_row.generation_source or "local_fallback"
    if not course_content or not isinstance(course_content, dict) or not course_content.get("topics"):
        course_content, course_source = await generate_text_course_content(
            skill_name=target_row.skill_name,
            target_role=target_row.target_role or "",
            learning_sequence=target_row.learning_sequence or [],
            recommended_courses=target_row.recommended_courses or [],
        )
        target_row.course_content = course_content
        db.commit()
        db.refresh(target_row)

    topics_raw = course_content.get("topics") or []
    yt_result = await fetch_embeddable_youtube_videos(target_row.skill_name, topics_raw)

    recent_attempts_rows = (
        db.query(SkillQuizAttempt)
        .filter(
            SkillQuizAttempt.user_id == current_user.id,
            SkillQuizAttempt.roadmap_item_id == target_row.id,
            SkillQuizAttempt.submitted.is_(True),
        )
        .order_by(SkillQuizAttempt.id.desc())
        .limit(5)
        .all()
    )

    overall, _, _ = _compute_roadmap_progress(rows)
    next_row = next((r for r in rows if r.step_order == target_row.step_order + 1), None)

    return CourseResponseOut(
        skill_name=target_row.skill_name,
        step_order=target_row.step_order,
        status=target_row.status,
        target_role=target_row.target_role or "",
        estimated_duration=target_row.estimated_duration,
        course_title=course_content.get("course_title") or f"{target_row.skill_name} Course",
        overview=course_content.get("overview") or target_row.importance,
        topics=[LessonTopicOut(**t) for t in topics_raw],
        free_resources=[LearningCourseOut(**c) for c in (course_content.get("free_resources") or [])],
        videos=[YouTubeVideoOut(**v) for v in yt_result.get("videos", [])],
        youtube_configured=bool(yt_result.get("youtube_configured")),
        youtube_message=yt_result.get("message") or "",
        text_progress=target_row.text_progress or 0,
        video_progress=target_row.video_progress or 0,
        completed_topics=target_row.completed_topics or [],
        watched_videos=target_row.watched_videos or [],
        best_quiz_score=round(float(target_row.best_quiz_score or 0.0), 1),
        quiz_attempts=target_row.quiz_attempts or 0,
        recent_attempts=[
            QuizAttemptSummaryOut(
                id=a.id,
                skill_name=a.skill_name,
                score_percentage=a.score_percentage,
                passed=a.passed,
                submitted_at=a.submitted_at,
            )
            for a in recent_attempts_rows
        ],
        roadmap_sequence=[_serialize_roadmap_row(r) for r in rows],
        overall_progress=overall,
        next_skill_name=next_row.skill_name if next_row else None,
        course_source=course_source,
    )


@router.post("/progress", response_model=LearningRoadmapItemOut)
def update_lesson_progress(
    payload: CourseProgressUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(LearningRoadmap)
        .filter(LearningRoadmap.user_id == current_user.id)
        .order_by(LearningRoadmap.step_order.asc())
        .all()
    )
    q = payload.skill_name.strip().lower()
    target_row = next((r for r in rows if r.skill_name.strip().lower() == q), None)
    if not target_row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skill not found in roadmap.")
    if target_row.status == "locked":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot update progress for a locked skill.",
        )

    if payload.completed_topics is not None:
        topics_total = max(1, len(((target_row.course_content or {}).get("topics")) or target_row.learning_sequence or [1]))
        cleaned = list(dict.fromkeys([t.strip() for t in payload.completed_topics if t.strip()]))
        target_row.completed_topics = cleaned
        target_row.text_progress = min(100, round((len(cleaned) / topics_total) * 100))

    if payload.watched_videos is not None:
        cleaned_v = list(dict.fromkeys([v.strip() for v in payload.watched_videos if v.strip()]))
        target_row.watched_videos = cleaned_v
        target_row.video_progress = min(100, len(cleaned_v) * 50) if cleaned_v else 0

    db.commit()
    db.refresh(target_row)
    return _serialize_roadmap_row(target_row)


@router.post("/quiz/generate", response_model=QuizGenerateResponseOut)
async def create_quiz_session(
    payload: QuizGenerateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(LearningRoadmap)
        .filter(LearningRoadmap.user_id == current_user.id)
        .order_by(LearningRoadmap.step_order.asc())
        .all()
    )
    q = payload.skill_name.strip().lower()
    target_row = next((r for r in rows if r.skill_name.strip().lower() == q), None)
    if not target_row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skill not found in roadmap.")
    if target_row.status == "locked":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Skill '{target_row.skill_name}' is locked. Pass the previous skill quiz first.",
        )

    course_content = target_row.course_content
    if not course_content or not course_content.get("topics"):
        course_content, _ = await generate_text_course_content(
            skill_name=target_row.skill_name,
            target_role=target_row.target_role or "",
            learning_sequence=target_row.learning_sequence or [],
            recommended_courses=target_row.recommended_courses or [],
        )
        target_row.course_content = course_content
        db.flush()

    questions_full, _ = await generate_skill_quiz(target_row.skill_name, course_content)
    attempt = SkillQuizAttempt(
        user_id=current_user.id,
        roadmap_item_id=target_row.id,
        skill_name=target_row.skill_name,
        questions_payload=questions_full,
        submitted=False,
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)

    # Return ONLY public questions without authoritative answer key
    public_questions = [
        QuizQuestionPublicOut(
            id=q_item["id"],
            question=q_item["question"],
            options=q_item["options"],
        )
        for q_item in questions_full
    ]
    return QuizGenerateResponseOut(
        quiz_id=attempt.id,
        skill_name=target_row.skill_name,
        total_questions=len(public_questions),
        passing_score=75.0,
        questions=public_questions,
    )


@router.post("/quiz/submit", response_model=QuizSubmitResponseOut)
def submit_quiz_answers(
    payload: QuizSubmitRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    attempt = (
        db.query(SkillQuizAttempt)
        .filter(
            SkillQuizAttempt.id == payload.quiz_id,
            SkillQuizAttempt.user_id == current_user.id,
        )
        .first()
    )
    if not attempt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz session not found.")
    if attempt.submitted:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This quiz attempt was already submitted. Start a new quiz attempt to retake.",
        )

    target_row = (
        db.query(LearningRoadmap)
        .filter(
            LearningRoadmap.id == attempt.roadmap_item_id,
            LearningRoadmap.user_id == current_user.id,
        )
        .first()
    )
    if not target_row or target_row.status == "locked":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot submit quiz for a locked or removed skill.",
        )

    graded = grade_skill_quiz(attempt.questions_payload or [], payload.answers)
    attempt.user_answers = payload.answers
    attempt.score_percentage = graded["score_percentage"]
    attempt.passed = graded["passed"]
    attempt.submitted = True
    attempt.submitted_at = datetime.now(timezone.utc)

    target_row.quiz_attempts = (target_row.quiz_attempts or 0) + 1
    target_row.best_quiz_score = max(
        float(target_row.best_quiz_score or 0.0),
        float(graded["score_percentage"]),
    )

    next_unlocked_skill: Optional[str] = None
    if graded["passed"]:
        target_row.status = "completed"
        next_row = (
            db.query(LearningRoadmap)
            .filter(
                LearningRoadmap.user_id == current_user.id,
                LearningRoadmap.step_order == target_row.step_order + 1,
            )
            .first()
        )
        if next_row:
            if next_row.status == "locked":
                next_row.status = "unlocked"
            next_unlocked_skill = next_row.skill_name

    db.commit()

    all_rows = (
        db.query(LearningRoadmap)
        .filter(LearningRoadmap.user_id == current_user.id)
        .order_by(LearningRoadmap.step_order.asc())
        .all()
    )
    overall, _, _ = _compute_roadmap_progress(all_rows)

    return QuizSubmitResponseOut(
        quiz_id=attempt.id,
        skill_name=attempt.skill_name,
        score_percentage=graded["score_percentage"],
        passing_score=75.0,
        passed=graded["passed"],
        correct_count=graded["correct_count"],
        total_questions=graded["total_questions"],
        course_completed=target_row.status == "completed",
        next_unlocked_skill=next_unlocked_skill,
        overall_progress=overall,
        results=[QuizQuestionResultOut(**r) for r in graded["results"]],
    )
