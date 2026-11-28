from collections import Counter, defaultdict
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from sqlalchemy.orm import Session

from app.ai.embeddings import faiss_store, generate_single_embedding
from app.ai.llm_advisor import generate_batch_job_explanations, get_ai_status_message
from app.ai.matching_engine import (
    build_resume_embedding_text,
    compute_final_match_score,
    compute_role_recommendations,
    compute_skill_coverage,
    normalize_cosine_to_percentage,
)
from app.models.models import (
    CandidateSkill,
    Job,
    JobRecommendation,
    Resume,
    SkillGap,
    UserProfile,
)


def get_user_resume_and_skills(db: Session, user_id: int) -> Tuple[Resume | None, List[CandidateSkill]]:
    resume = (
        db.query(Resume)
        .filter(Resume.user_id == user_id)
        .order_by(Resume.created_at.desc(), Resume.id.desc())
        .first()
    )
    if not resume:
        return None, []
    skills = (
        db.query(CandidateSkill)
        .filter(CandidateSkill.resume_id == resume.id, CandidateSkill.user_id == user_id)
        .order_by(CandidateSkill.id.asc())
        .all()
    )
    return resume, skills


async def generate_and_store_recommendations(
    db: Session,
    user_id: int,
    top_k: int = 10,
    source_filter: str = "all",
    location_preference: Optional[str] = None,
    role_filter: Optional[str] = None,
    include_all_roles: bool = False,
    min_score: float = 0.0,
    semantic_weight: Optional[float] = None,
    skill_weight: Optional[float] = None,
) -> Tuple[List[JobRecommendation], str, str]:
    resume, skills_rows = get_user_resume_and_skills(db, user_id)
    if not resume:
        raise ValueError("Please upload a PDF resume or enter skills manually before generating recommendations.")

    effective_role = role_filter
    if effective_role is None and not include_all_roles:
        profile = db.query(UserProfile).filter(UserProfile.user_id == user_id).first()
        if profile and profile.target_role and profile.target_role.strip():
            effective_role = profile.target_role.strip()

    skill_names = [s.skill_name for s in skills_rows]
    if resume.embedding_vector:
        query_vec = np.asarray(resume.embedding_vector, dtype="float32")
    else:
        text = build_resume_embedding_text(
            summary=resume.summary or "",
            skills=skill_names,
            experience=resume.experience or [],
            projects=resume.projects or [],
            raw_text=resume.raw_text or "",
        )
        query_vec = generate_single_embedding(text)
        resume.embedding_vector = query_vec.tolist()
        db.flush()

    src_norm = (source_filter or "all").strip().lower()
    if src_norm != "sample":
        import logging
        import os

        if not os.getenv("PYTEST_CURRENT_TEST"):
            live_count = (
                db.query(Job)
                .filter(Job.is_sample.is_(False), Job.apply_url.isnot(None))
                .count()
            )
            if live_count == 0:
                try:
                    from app.services.live_jobs_service import sync_live_jobs_from_providers

                    await sync_live_jobs_from_providers(db, limit_per_provider=20)
                except Exception as exc:
                    logging.getLogger(__name__).warning("Auto live job sync skipped: %s", exc)

    total_jobs = db.query(Job).count()
    faiss_results = faiss_store.search(query_vec, top_k=max(total_jobs, top_k))
    jobs_by_id = {j.id: j for j in db.query(Job).all()}

    loc_pref = (location_preference or "").strip().lower()
    role_pref = (effective_role or "").strip().lower()
    cand_lower = {s.strip().lower() for s in skill_names if s.strip()}

    scored_candidates: List[Dict[str, Any]] = []
    for job_id, cos_sim in faiss_results:
        job = jobs_by_id.get(job_id)
        if not job:
            continue
        if src_norm == "live" and job.is_sample:
            continue
        if src_norm == "sample" and not job.is_sample:
            continue
        if role_pref and role_pref not in (job.role_category or "").lower() and role_pref not in (job.title or "").lower():
            continue

        sem_score = normalize_cosine_to_percentage(cos_sim)
        matching, missing, skill_cov = compute_skill_coverage(skill_names, job.required_skills or [])
        pref_matched = [
            p for p in (job.preferred_skills or []) if p.strip().lower() in cand_lower
        ]

        base_score, breakdown = compute_final_match_score(
            sem_score,
            skill_cov,
            semantic_weight=semantic_weight,
            skill_weight=skill_weight,
        )

        location_matched = bool(loc_pref and loc_pref in (job.location or "").lower())
        location_bonus = 4.0 if location_matched else 0.0
        pref_bonus = min(3.0, float(len(pref_matched)) * 1.0)
        final_score = round(min(100.0, base_score + location_bonus + pref_bonus), 1)

        if final_score < min_score:
            continue

        breakdown["preferred_skills_matched"] = pref_matched
        breakdown["location_matched"] = location_matched
        breakdown["location_bonus"] = location_bonus
        breakdown["final_match_score"] = final_score
        if location_bonus or pref_bonus:
            breakdown["formula"] = (
                f"{breakdown['formula'].split('=')[0].strip()} "
                f"+ Bonus {location_bonus + pref_bonus:.1f}% = {final_score:.1f}%"
            )

        scored_candidates.append(
            {
                "job": job,
                "semantic_similarity_score": sem_score,
                "skill_coverage_score": skill_cov,
                "final_match_score": final_score,
                "matching_skills": matching,
                "missing_skills": missing,
                "breakdown": breakdown,
            }
        )

    scored_candidates.sort(
        key=lambda x: (x["final_match_score"], 1 if x["job"].apply_url else 0),
        reverse=True,
    )
    top_candidates = scored_candidates[:top_k]

    db.query(JobRecommendation).filter(JobRecommendation.user_id == user_id).delete()
    db.query(SkillGap).filter(SkillGap.user_id == user_id).delete()
    db.flush()

    ai_provider, ai_status_msg = get_ai_status_message()
    explanations_by_job_id = await generate_batch_job_explanations(
        candidates=top_candidates,
        resume_summary=resume.summary or "",
        projects=resume.projects or [],
        experience=resume.experience or [],
    )
    missing_counter: Counter = Counter()
    missing_roles: Dict[str, set] = defaultdict(set)

    created_recs: List[JobRecommendation] = []
    for rank, item in enumerate(top_candidates, start=1):
        job = item["job"]
        explanation = explanations_by_job_id[job.id]
        ai_provider = explanation["source"]

        for ms in item["missing_skills"]:
            missing_counter[ms] += 1
            missing_roles[ms].add(job.role_category)

        rec = JobRecommendation(
            user_id=user_id,
            resume_id=resume.id,
            job_id=job.id,
            rank=rank,
            semantic_similarity_score=item["semantic_similarity_score"],
            skill_coverage_score=item["skill_coverage_score"],
            final_match_score=item["final_match_score"],
            matching_skills=item["matching_skills"],
            missing_skills=item["missing_skills"],
            explanation_summary=explanation["why_matches"],
            explanation_details={
                "why_matches": explanation["why_matches"],
                "relevant_projects_experience": explanation["relevant_projects_experience"],
                "suggestions_to_improve": explanation["suggestions_to_improve"],
                "scoring_breakdown": item["breakdown"],
            },
            explanation_source=explanation["source"],
        )
        db.add(rec)
        created_recs.append(rec)

    for skill_name, count in missing_counter.most_common():
        priority = "high" if count >= 4 else ("medium" if count >= 2 else "low")
        db.add(
            SkillGap(
                user_id=user_id,
                resume_id=resume.id,
                skill_name=skill_name,
                demand_count=count,
                priority=priority,
                target_roles=sorted(missing_roles[skill_name]),
            )
        )

    db.commit()
    for rec in created_recs:
        db.refresh(rec)
    return created_recs, ai_provider, ai_status_msg


def get_role_recommendations_for_user(db: Session, user_id: int) -> List[Dict[str, Any]]:
    resume, skills_rows = get_user_resume_and_skills(db, user_id)
    if not resume:
        return []
    skill_names = [s.skill_name for s in skills_rows]

    if resume.embedding_vector:
        query_vec = np.asarray(resume.embedding_vector, dtype="float32")
    else:
        query_vec = generate_single_embedding(
            build_resume_embedding_text(
                summary=resume.summary or "",
                skills=skill_names,
                experience=resume.experience or [],
                projects=resume.projects or [],
                raw_text=resume.raw_text or "",
            )
        )

    jobs_by_id = {j.id: j for j in db.query(Job).all()}
    faiss_results = faiss_store.search(query_vec, top_k=max(len(jobs_by_id), 20))
    scores_by_cat: Dict[str, List[float]] = defaultdict(list)
    for job_id, cos_sim in faiss_results:
        job = jobs_by_id.get(job_id)
        if job:
            scores_by_cat[job.role_category].append(normalize_cosine_to_percentage(cos_sim))

    return compute_role_recommendations(skill_names, scores_by_cat)
