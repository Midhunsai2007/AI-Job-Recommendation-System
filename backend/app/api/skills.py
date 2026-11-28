from collections import Counter, defaultdict
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.ai.matching_engine import TARGET_ROLES
from app.database.session import get_db
from app.models.models import JobRecommendation, SkillGap, User, UserProfile
from app.schemas.schemas import (
    SkillGapAnalysisOut,
    SkillGapItem,
    TargetRoleAnalysisOut,
)
from app.services.recommendation_service import (
    get_role_recommendations_for_user,
    get_user_resume_and_skills,
)
from app.services.resume_parser import categorize_skill_list
from app.utils.security import get_current_user

router = APIRouter(prefix="/skills", tags=["Skills"])


def _compute_target_role_analysis(
    db: Session,
    user_id: int,
    requested_role: Optional[str] = None,
) -> TargetRoleAnalysisOut:
    role_recs = get_role_recommendations_for_user(db, user_id)
    if not role_recs:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Please upload a resume before analyzing a targeted role.",
        )

    role_lookup = {k.lower(): k for k in TARGET_ROLES}
    resolved_role: Optional[str] = None
    if requested_role and requested_role.strip():
        q = requested_role.strip().lower()
        resolved_role = role_lookup.get(q)
        if not resolved_role:
            # Support partial search matching (e.g., "VLSI", "Embedded", "Mechanical", "CAD")
            resolved_role = next(
                (name for low, name in role_lookup.items() if q in low),
                None,
            )
        if not resolved_role:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unknown target role '{requested_role}'. Choose from: {', '.join(TARGET_ROLES.keys())}.",
            )
    else:
        profile = db.query(UserProfile).filter(UserProfile.user_id == user_id).first()
        if profile and profile.target_role:
            resolved_role = role_lookup.get(profile.target_role.strip().lower())

    if resolved_role:
        chosen = next((r for r in role_recs if r["role"] == resolved_role), role_recs[0])
    else:
        chosen = role_recs[0]

    matched = chosen["relevant_existing_skills"]
    missing = chosen["missing_skills"]
    total_req = len(matched) + len(missing)

    return TargetRoleAnalysisOut(
        target_role=chosen["role"],
        available_roles=list(TARGET_ROLES.keys()),
        total_required_skills=total_req,
        matched_count=len(matched),
        missing_count=len(missing),
        skill_match_percentage=chosen["skill_coverage_score"],
        semantic_similarity_score=chosen["semantic_similarity_score"],
        overall_match_percentage=chosen["match_percentage"],
        matched_skills=matched,
        skills_to_learn=missing,
        suggested_next_steps=chosen["suggested_learning_roadmap"],
    )


@router.get("/target-role", response_model=TargetRoleAnalysisOut)
def get_target_role_skill_analysis(
    target_role: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Compare uploaded resume skills against a chosen targeted role."""
    return _compute_target_role_analysis(db, current_user.id, requested_role=target_role)


@router.get("/gap-analysis", response_model=SkillGapAnalysisOut)
def get_skill_gap_analysis(
    target_role: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    resume, skills_rows = get_user_resume_and_skills(db, current_user.id)
    if not resume:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Please upload a resume before running skill gap analysis.",
        )

    existing_skills = [s.skill_name for s in skills_rows]
    target_analysis = _compute_target_role_analysis(db, current_user.id, requested_role=target_role)

    recs = (
        db.query(JobRecommendation)
        .options(joinedload(JobRecommendation.job))
        .filter(JobRecommendation.user_id == current_user.id)
        .order_by(JobRecommendation.rank.asc())
        .all()
    )

    gaps_rows = (
        db.query(SkillGap)
        .filter(SkillGap.user_id == current_user.id)
        .order_by(SkillGap.demand_count.desc(), SkillGap.skill_name.asc())
        .all()
    )

    missing_items: List[SkillGapItem] = []
    if gaps_rows:
        for g in gaps_rows:
            missing_items.append(
                SkillGapItem(
                    skill_name=g.skill_name,
                    demand_count=g.demand_count,
                    priority=g.priority,
                    target_roles=g.target_roles or [],
                )
            )
    elif recs:
        counter = Counter()
        roles_map: Dict[str, set] = defaultdict(set)
        for rec in recs:
            for ms in rec.missing_skills or []:
                counter[ms] += 1
                roles_map[ms].add(rec.job.role_category)
        for skill_name, count in counter.most_common():
            priority = "high" if count >= 4 else ("medium" if count >= 2 else "low")
            missing_items.append(
                SkillGapItem(
                    skill_name=skill_name,
                    demand_count=count,
                    priority=priority,
                    target_roles=sorted(roles_map[skill_name]),
                )
            )

    if recs:
        avg_skill_match = round(
            sum(r.skill_coverage_score for r in recs) / len(recs), 1
        )
    else:
        avg_skill_match = target_analysis.skill_match_percentage

    matched_counter = Counter()
    for rec in recs:
        for ms in rec.matching_skills or []:
            matched_counter[ms] += 1

    skill_distribution = []
    if recs:
        for skill, count in matched_counter.most_common(6):
            skill_distribution.append({"skill": skill, "status": "Matched", "demand": count})
        for item in missing_items[:6]:
            skill_distribution.append(
                {"skill": item.skill_name, "status": "Missing", "demand": item.demand_count}
            )
    else:
        for sk in target_analysis.matched_skills[:6]:
            skill_distribution.append({"skill": sk, "status": "Matched", "demand": 1})
        for sk in target_analysis.skills_to_learn[:6]:
            skill_distribution.append({"skill": sk, "status": "Missing", "demand": 1})

    categorized = categorize_skill_list(
        [{"skill_name": s.skill_name, "category": s.category} for s in skills_rows]
    )
    category_breakdown = [
        {
            "category": cat.replace("_", " ").title(),
            "count": len(items),
        }
        for cat, items in categorized.items()
    ]

    priority_skills = (
        [item.skill_name for item in missing_items[:5]]
        if missing_items
        else target_analysis.skills_to_learn[:5]
    )
    employability_recommendations: List[str] = [
        f"For your targeted role ({target_analysis.target_role}), you match {target_analysis.matched_count} of {target_analysis.total_required_skills} core skills ({target_analysis.skill_match_percentage:.1f}%)."
    ]
    if target_analysis.skills_to_learn:
        employability_recommendations.append(
            f"Skills to learn for {target_analysis.target_role}: {', '.join(target_analysis.skills_to_learn)}."
        )
    if priority_skills and recs:
        employability_recommendations.append(
            f"Across your top {len(recs)} recommended jobs, prioritize {', '.join(priority_skills[:3])}."
        )

    return SkillGapAnalysisOut(
        existing_skills=existing_skills,
        missing_skills=missing_items,
        skill_match_percentage=avg_skill_match,
        priority_skills_to_learn=priority_skills,
        skill_distribution=skill_distribution,
        category_breakdown=category_breakdown,
        employability_recommendations=employability_recommendations,
        analyzed_jobs_count=len(recs),
        target_role=target_analysis.target_role,
        target_role_analysis=target_analysis,
    )


@router.get("/matching")
def get_skills_matching(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    resume, skills_rows = get_user_resume_and_skills(db, current_user.id)
    if not resume:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Please upload a resume first.",
        )

    recs = (
        db.query(JobRecommendation)
        .options(joinedload(JobRecommendation.job))
        .filter(JobRecommendation.user_id == current_user.id)
        .order_by(JobRecommendation.rank.asc())
        .all()
    )
    per_job = [
        {
            "job_id": r.job_id,
            "job_title": r.job.title,
            "company": r.job.company,
            "skill_coverage_score": r.skill_coverage_score,
            "matching_skills": r.matching_skills or [],
            "missing_skills": r.missing_skills or [],
        }
        for r in recs
    ]
    return {
        "candidate_skills": [s.skill_name for s in skills_rows],
        "job_skill_matches": per_job,
        "total_jobs_evaluated": len(per_job),
    }
