from typing import List, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.ai.llm_advisor import generate_job_explanation, get_ai_status_message
from app.ai.matching_engine import compute_final_match_score
from app.database.session import get_db
from app.models.models import Job, JobRecommendation, User
from app.schemas.schemas import (
    GenerateRecommendationsRequest,
    JobExplanationOut,
    JobOut,
    RecommendationOut,
    RecommendationsListResponse,
    RoleRecommendationOut,
    ScoringBreakdown,
)
from app.services.live_jobs_service import build_job_search_links, serialize_job
from app.services.recommendation_service import (
    generate_and_store_recommendations,
    get_role_recommendations_for_user,
    get_user_resume_and_skills,
)
from app.utils.security import get_current_user

router = APIRouter(prefix="/recommendations", tags=["Recommendations"])


def _serialize_recommendation(rec: JobRecommendation) -> RecommendationOut:
    details = rec.explanation_details or {}
    raw_bd = details.get("scoring_breakdown")
    if not raw_bd:
        _, raw_bd = compute_final_match_score(
            rec.semantic_similarity_score, rec.skill_coverage_score
        )
    return RecommendationOut(
        id=rec.id,
        rank=rec.rank,
        job=serialize_job(rec.job),
        semantic_similarity_score=rec.semantic_similarity_score,
        skill_coverage_score=rec.skill_coverage_score,
        final_match_score=rec.final_match_score,
        matching_skills=rec.matching_skills or [],
        missing_skills=rec.missing_skills or [],
        explanation_summary=rec.explanation_summary or "",
        explanation_source=rec.explanation_source or "local_fallback",
        scoring_breakdown=ScoringBreakdown(**raw_bd),
        created_at=rec.created_at,
    )


@router.post("/generate", response_model=RecommendationsListResponse)
async def generate_recommendations(
    top_k: int = Query(default=10, ge=1, le=20),
    payload: Optional[GenerateRecommendationsRequest] = Body(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    opts = payload or GenerateRecommendationsRequest(top_k=top_k)
    effective_top_k = opts.top_k if payload is not None else top_k
    try:
        recs, ai_provider, ai_status_msg = await generate_and_store_recommendations(
            db=db,
            user_id=current_user.id,
            top_k=effective_top_k,
            source_filter=opts.source_filter,
            location_preference=opts.location_preference,
            role_filter=opts.role_filter,
            include_all_roles=opts.include_all_roles,
            min_score=opts.min_score,
            semantic_weight=opts.semantic_weight,
            skill_weight=opts.skill_weight,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    recs_loaded = (
        db.query(JobRecommendation)
        .options(joinedload(JobRecommendation.job))
        .filter(JobRecommendation.user_id == current_user.id)
        .order_by(JobRecommendation.rank.asc())
        .all()
    )
    serialized = [_serialize_recommendation(r) for r in recs_loaded]
    return RecommendationsListResponse(
        recommendations=serialized,
        total=len(serialized),
        ai_provider=ai_provider,
        ai_status_message=ai_status_msg,
    )


@router.get("", response_model=RecommendationsListResponse)
def get_recommendations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    recs = (
        db.query(JobRecommendation)
        .options(joinedload(JobRecommendation.job))
        .filter(JobRecommendation.user_id == current_user.id)
        .order_by(JobRecommendation.rank.asc())
        .all()
    )
    ai_provider, ai_status_msg = get_ai_status_message()
    if recs:
        ai_provider = recs[0].explanation_source or ai_provider

    serialized = [_serialize_recommendation(r) for r in recs]
    return RecommendationsListResponse(
        recommendations=serialized,
        total=len(serialized),
        ai_provider=ai_provider,
        ai_status_message=ai_status_msg,
    )


@router.get("/roles", response_model=List[RoleRecommendationOut])
def get_multiple_role_recommendations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    resume, _ = get_user_resume_and_skills(db, current_user.id)
    if not resume:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Upload a resume first to view multi-role recommendations.",
        )
    roles = get_role_recommendations_for_user(db, current_user.id)
    return [RoleRecommendationOut(**r) for r in roles]


@router.get("/{job_id}/explanation", response_model=JobExplanationOut)
async def get_job_explanation(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rec = (
        db.query(JobRecommendation)
        .options(joinedload(JobRecommendation.job))
        .filter(
            JobRecommendation.user_id == current_user.id,
            JobRecommendation.job_id == job_id,
        )
        .first()
    )
    if not rec:
        job = db.query(Job).filter(Job.id == job_id).first()
        if not job:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No recommendation computed for this job yet. Generate recommendations first.",
        )

    details = rec.explanation_details or {}
    _, ai_status_msg = get_ai_status_message()
    raw_bd = details.get("scoring_breakdown")
    if not raw_bd:
        _, raw_bd = compute_final_match_score(
            rec.semantic_similarity_score, rec.skill_coverage_score
        )

    if not details.get("why_matches"):
        resume, _ = get_user_resume_and_skills(db, current_user.id)
        generated = await generate_job_explanation(
            job_title=rec.job.title,
            company=rec.job.company,
            job_description=rec.job.description,
            matching_skills=rec.matching_skills or [],
            missing_skills=rec.missing_skills or [],
            semantic_score=rec.semantic_similarity_score,
            skill_coverage_score=rec.skill_coverage_score,
            final_match_score=rec.final_match_score,
            resume_summary=resume.summary if resume else "",
            projects=resume.projects if resume else [],
            experience=resume.experience if resume else [],
        )
        details = {
            "why_matches": generated["why_matches"],
            "relevant_projects_experience": generated["relevant_projects_experience"],
            "suggestions_to_improve": generated["suggestions_to_improve"],
            "scoring_breakdown": raw_bd,
        }
        rec.explanation_details = details
        rec.explanation_summary = generated["why_matches"]
        rec.explanation_source = generated["source"]
        db.commit()

    return JobExplanationOut(
        job_id=rec.job.id,
        job_title=rec.job.title,
        company=rec.job.company,
        match_score=rec.final_match_score,
        semantic_similarity_score=rec.semantic_similarity_score,
        skill_coverage_score=rec.skill_coverage_score,
        matching_skills=rec.matching_skills or [],
        missing_skills=rec.missing_skills or [],
        why_matches=details.get("why_matches", rec.explanation_summary or ""),
        relevant_projects_experience=details.get("relevant_projects_experience", []),
        suggestions_to_improve=details.get("suggestions_to_improve", []),
        scoring_breakdown=ScoringBreakdown(**raw_bd),
        apply_url=rec.job.apply_url,
        search_links=build_job_search_links(rec.job.title, rec.job.location or ""),
        source=rec.explanation_source or "local_fallback",
        ai_status_message=ai_status_msg,
    )
