import re
from typing import Any, Dict, List, Optional

from app.ai.llm_advisor import _call_llm_json, get_ai_status_message
from app.ai.matching_engine import TARGET_ROLES

ACTION_VERBS = {
    "developed",
    "built",
    "designed",
    "implemented",
    "optimized",
    "deployed",
    "automated",
    "integrated",
    "architected",
    "tested",
    "improved",
    "reduced",
    "increased",
    "led",
    "created",
    "engineered",
    "launched",
    "analyzed",
    "configured",
    "streamlined",
}


def _resolve_target_role_name(raw_role: str) -> str:
    cleaned = (raw_role or "").strip()
    if not cleaned:
        return "Software Engineer"
    role_map = {k.lower(): k for k in TARGET_ROLES}
    if cleaned.lower() in role_map:
        return role_map[cleaned.lower()]
    for low, canonical in role_map.items():
        if cleaned.lower() in low or low in cleaned.lower():
            return canonical
    return cleaned


async def compute_ats_score(
    resume,
    skills_rows: List[Any],
    target_role: str = "",
) -> Dict[str, Any]:
    """
    Compute an ATS compatibility score (0-100) across 4 objective dimensions:
    1. Section Completeness (25)
    2. Role Keyword & Skill Alignment (35)
    3. Action Verbs & Measurable Impact (20)
    4. Formatting & Readability (20)
    """
    resolved_role = _resolve_target_role_name(target_role)
    role_keywords = TARGET_ROLES.get(
        resolved_role,
        ["Python", "SQL", "Git", "REST API", "Testing", "Problem Solving"],
    )

    raw_text = (resume.raw_text or "") if resume else ""
    raw_lower = raw_text.lower()
    skill_names = [s.skill_name for s in (skills_rows or []) if getattr(s, "skill_name", "")]
    skill_lower = {s.lower() for s in skill_names}

    # 1. Section Completeness (0-25)
    section_points = 0
    present_sections: List[str] = []
    missing_sections: List[str] = []

    has_contact = bool((resume and (resume.candidate_email or resume.candidate_phone)))
    if has_contact:
        section_points += 5
        present_sections.append("Contact Information")
    else:
        missing_sections.append("Contact Email / Phone")

    if resume and (resume.summary or "").strip():
        section_points += 5
        present_sections.append("Professional Summary")
    else:
        missing_sections.append("Professional Summary")

    if resume and resume.education:
        section_points += 5
        present_sections.append("Education")
    else:
        missing_sections.append("Education")

    if len(skill_names) >= 3:
        section_points += 5
        present_sections.append("Technical Skills")
    else:
        missing_sections.append("Technical Skills (at least 3)")

    if resume and (resume.experience or resume.projects):
        section_points += 5
        present_sections.append("Experience / Projects")
    else:
        missing_sections.append("Experience or Projects")

    # 2. Keyword & Role Alignment (0-35)
    matched_keywords: List[str] = []
    missing_keywords: List[str] = []
    for kw in role_keywords:
        kw_low = kw.lower()
        if kw_low in skill_lower or (raw_lower and re.search(rf"\b{re.escape(kw_low)}\b", raw_lower)):
            matched_keywords.append(kw)
        else:
            missing_keywords.append(kw)

    kw_ratio = len(matched_keywords) / max(1, len(role_keywords))
    keyword_points = round(kw_ratio * 35)

    # 3. Action Verbs & Impact Metrics (0-20)
    words = re.findall(r"[a-zA-Z]+", raw_lower)
    found_verbs = sorted({w for w in words if w in ACTION_VERBS})
    metric_hits = re.findall(r"\b\d+(?:\.\d+)?%|\b\d+\+|\b\d{2,}\b", raw_text)

    verb_score = min(10, len(found_verbs) * 2)
    metric_score = min(10, len(metric_hits) * 2)
    impact_points = verb_score + metric_score

    # 4. Formatting & Readability (0-20)
    word_count = len(raw_text.split())
    lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]
    length_score = 12 if 220 <= word_count <= 950 else (8 if word_count >= 120 else 4)
    structure_score = 8 if len(lines) >= 12 else (5 if len(lines) >= 6 else 2)
    formatting_points = min(20, length_score + structure_score)

    total_score = max(0, min(100, section_points + keyword_points + impact_points + formatting_points))

    if total_score >= 80:
        rating_label = "Strong ATS Fit"
    elif total_score >= 60:
        rating_label = "Good — Minor Optimization Needed"
    else:
        rating_label = "Needs Keyword & Impact Optimization"

    # Prioritized recommendations (deterministic baseline + optional Gemini refinement)
    recommendations: List[str] = []
    if missing_keywords:
        recommendations.append(
            f"Incorporate missing {resolved_role} keywords if accurate to your experience: {', '.join(missing_keywords[:5])}."
        )
    if metric_score < 6:
        recommendations.append(
            "Quantify impact in your Experience and Projects (e.g., percentage improvements, latency reduced, or users served)."
        )
    if verb_score < 6:
        recommendations.append(
            "Start project and experience bullets with strong action verbs such as Built, Designed, Optimized, Implemented, or Deployed."
        )
    if missing_sections:
        recommendations.append(
            f"Add or clarify missing standard resume sections: {', '.join(missing_sections)}."
        )
    if word_count < 220:
        recommendations.append(
            "Expand project architecture details and outcomes so ATS parsers extract richer context (aim for 300–750 words)."
        )

    provider, status_msg = get_ai_status_message()
    if provider != "local_fallback" and raw_text:
        prompt = (
            f"Analyze this candidate resume ATS fit for the target role '{resolved_role}'. "
            f"Current score: {total_score}/100. Missing role keywords: {missing_keywords[:6]}. "
            f"Action verbs detected: {len(found_verbs)}, numeric metrics: {len(metric_hits)}. "
            f"Resume excerpt: {raw_text[:1800]}\n"
            'Return strict JSON: {"suggestions": [str]} with 3 concise, high-impact ATS resume improvement tips.'
        )
        llm_data = await _call_llm_json(prompt)
        if isinstance(llm_data, dict) and isinstance(llm_data.get("suggestions"), list):
            ai_tips = [str(s).strip() for s in llm_data["suggestions"] if str(s).strip()][:4]
            if ai_tips:
                recommendations = ai_tips

    return {
        "ats_score": total_score,
        "rating_label": rating_label,
        "target_role": resolved_role,
        "word_count": word_count,
        "breakdown": [
            {
                "label": "Keyword & Role Alignment",
                "score": keyword_points,
                "max_score": 35,
                "detail": f"Matched {len(matched_keywords)} of {len(role_keywords)} core {resolved_role} keywords.",
            },
            {
                "label": "Section Completeness",
                "score": section_points,
                "max_score": 25,
                "detail": f"{len(present_sections)} of 5 essential ATS sections detected.",
            },
            {
                "label": "Action Verbs & Metrics",
                "score": impact_points,
                "max_score": 20,
                "detail": f"{len(found_verbs)} strong action verbs and {len(metric_hits)} measurable metrics found.",
            },
            {
                "label": "Formatting & Length",
                "score": formatting_points,
                "max_score": 20,
                "detail": f"{word_count} total words across {len(lines)} structured lines.",
            },
        ],
        "matched_keywords": matched_keywords,
        "missing_keywords": missing_keywords,
        "present_sections": present_sections,
        "missing_sections": missing_sections,
        "recommendations": recommendations or [
            f"Your resume is well-aligned for {resolved_role}. Tailor bullet points carefully for each job posting."
        ],
        "ai_provider": provider,
        "ai_status_message": status_msg,
    }


def _fallback_interview_prep(
    target_role: str,
    difficulty: str,
    skills: List[str],
    projects: List[str],
    focus_topic: str = "",
) -> Dict[str, Any]:
    role_skills = TARGET_ROLES.get(target_role, ["Python", "SQL", "System Design", "Git"])
    primary_topic = focus_topic.strip() or (role_skills[0] if role_skills else target_role)
    second_topic = role_skills[1] if len(role_skills) > 1 else "Architecture"
    third_topic = role_skills[2] if len(role_skills) > 2 else "Testing & Debugging"
    project_ref = projects[0][:90] if projects else f"a recent {target_role} application"

    return {
        "technical_questions": [
            {
                "id": "tech-1",
                "topic": primary_topic,
                "question": f"How have you applied {primary_topic} in {project_ref}, and what trade-offs did you evaluate?",
                "why_asked": f"Tests practical depth in {primary_topic} beyond textbook definitions.",
                "key_points": [
                    f"Explain your concrete architecture or workflow using {primary_topic}",
                    "Discuss edge cases, input validation, and error handling",
                    "Mention measurable performance, reliability, or maintainability gains",
                ],
                "sample_outline": (
                    f"Briefly state the problem context, walk step-by-step through how {primary_topic} solved it, "
                    "highlight one tricky bug or bottleneck you resolved, and share the outcome."
                ),
            },
            {
                "id": "tech-2",
                "topic": second_topic,
                "question": f"What best practices do you follow in {second_topic} to keep a {target_role} codebase scalable and maintainable?",
                "why_asked": "Evaluates production engineering habits and clean design judgment.",
                "key_points": [
                    f"Modularization and clean abstractions in {second_topic}",
                    "Automated testing, logging, and clear failure boundaries",
                    "Security and data validation considerations",
                ],
                "sample_outline": (
                    f"Contrast common anti-patterns in {second_topic} with the structured approach you use in real builds."
                ),
            },
            {
                "id": "tech-3",
                "topic": third_topic,
                "question": f"Walk through how you debug and test a failing component involving {third_topic}.",
                "why_asked": "Checks systematic troubleshooting under realistic failure conditions.",
                "key_points": [
                    "Reproducing deterministically with minimal test cases",
                    "Inspecting logs, stack traces, and state transitions",
                    "Adding regression tests to prevent recurrence",
                ],
                "sample_outline": "Reproduce -> Isolate root cause -> Fix cleanly -> Verify with automated regression checks.",
            },
            {
                "id": "tech-4",
                "topic": "Performance & Reliability",
                "question": f"How would you identify and fix a latency bottleneck in a {target_role} service under load?",
                "why_asked": "Assesses profiling, caching, database/resource efficiency, and observability.",
                "key_points": [
                    "Measure first with profiling metrics before optimizing",
                    "Identify N+1 queries, blocking I/O, or memory hotspots",
                    "Verify throughput improvement after changes",
                ],
                "sample_outline": "Benchmark baseline -> Profile bottleneck -> Apply targeted fix -> Re-measure p95 latency.",
            },
        ],
        "behavioral_questions": [
            {
                "id": "beh-1",
                "question": "Tell me about a challenging technical obstacle you faced on a project and how you resolved it.",
                "star_hint": "Situation (context) -> Task (goal) -> Action (your concrete debugging/design steps) -> Result (impact).",
                "sample_outline": "Keep Situation/Task under 25% of your answer and spend most of your time on your specific Action and measurable Result.",
            },
            {
                "id": "beh-2",
                "question": f"Describe a time you had to learn a new tool or skill quickly for a {target_role} deliverable.",
                "star_hint": "Highlight how you read official docs, built a small proof of concept, validated assumptions, and delivered on schedule.",
                "sample_outline": "Focus on your structured learning speed and how you verified production quality.",
            },
            {
                "id": "beh-3",
                "question": "Tell me about a time you received critical feedback on your work or code. How did you respond?",
                "star_hint": "Show openness to review, objective evaluation of trade-offs, and concrete improvements implemented.",
                "sample_outline": "Frame feedback as collaboration that improved code reliability or user experience.",
            },
        ],
        "scenario_questions": [
            {
                "id": "scen-1",
                "topic": "End-to-End Architecture",
                "question": f"Design a reliable, testable module for a {target_role} system handling invalid user inputs and external service timeouts gracefully.",
                "why_asked": f"Matches {difficulty}-level system design expectations for {target_role}.",
                "key_points": [
                    "Schema validation at system boundaries",
                    "Timeouts, retries with backoff, and meaningful error responses",
                    "Separation of concerns and unit/integration test coverage",
                ],
                "sample_outline": "Define inputs/outputs -> Validation layer -> Resilient execution with timeouts -> Observability & tests.",
            },
            {
                "id": "scen-2",
                "topic": "Resume Deep Dive",
                "question": f"If you had another 2 weeks on {project_ref}, what architectural improvement would you prioritize next and why?",
                "why_asked": "Shows ownership, engineering taste, and awareness of technical debt.",
                "key_points": [
                    "Identify concrete scaling, security, or UX limitation",
                    "Justify ROI over nice-to-have features",
                ],
                "sample_outline": "Name one high-leverage reliability or performance upgrade and explain how you would implement and test it.",
            },
        ],
        "preparation_checklist": [
            f"Prepare a crisp 90-second walkthrough for {project_ref} highlighting your exact contribution.",
            f"Review core concepts and common pitfalls in {', '.join(role_skills[:4])}.",
            "Practice 3 concise STAR behavioral stories with clear metrics or outcomes.",
            "Prepare 2 thoughtful questions for the interviewer about engineering workflow and team goals.",
        ],
    }


async def generate_interview_prep(
    target_role: str,
    difficulty: str,
    resume,
    skills_rows: List[Any],
    focus_topic: str = "",
) -> Dict[str, Any]:
    resolved_role = _resolve_target_role_name(target_role)
    level = (difficulty or "Intermediate").strip().title()
    if level not in {"Beginner", "Intermediate", "Senior"}:
        level = "Intermediate"

    skills = [s.skill_name for s in (skills_rows or []) if getattr(s, "skill_name", "")]
    projects = list(resume.projects or []) if resume else []
    provider, status_msg = get_ai_status_message()

    prep_data: Optional[Dict[str, Any]] = None
    source = "local_fallback"

    if provider != "local_fallback":
        prompt = (
            f"Create a realistic, tailored Interview Preparation pack for a candidate applying as '{resolved_role}' "
            f"at '{level}' level.\n"
            f"Candidate skills: {skills[:12]}.\n"
            f"Candidate projects: {projects[:3]}.\n"
            f"Optional focus topic: {focus_topic or 'All role fundamentals'}.\n"
            "Return strict JSON:\n"
            '{"technical_questions": [{"id": str, "topic": str, "question": str, "why_asked": str, "key_points": [str], "sample_outline": str}], '
            '"behavioral_questions": [{"id": str, "question": str, "star_hint": str, "sample_outline": str}], '
            '"scenario_questions": [{"id": str, "topic": str, "question": str, "why_asked": str, "key_points": [str], "sample_outline": str}], '
            '"preparation_checklist": [str]}\n'
            "Provide 4-5 technical_questions, 3 behavioral_questions, 2 scenario_questions, and 4 checklist items."
        )
        llm_data = await _call_llm_json(prompt)
        if isinstance(llm_data, dict) and isinstance(llm_data.get("technical_questions"), list) and llm_data["technical_questions"]:
            tech_list = []
            for idx, q in enumerate(llm_data.get("technical_questions", [])[:6], start=1):
                if not isinstance(q, dict) or not q.get("question"):
                    continue
                tech_list.append(
                    {
                        "id": str(q.get("id") or f"tech-{idx}"),
                        "topic": str(q.get("topic") or resolved_role),
                        "question": str(q.get("question")),
                        "why_asked": str(q.get("why_asked") or ""),
                        "key_points": [str(x) for x in (q.get("key_points") or [])][:5],
                        "sample_outline": str(q.get("sample_outline") or ""),
                    }
                )
            beh_list = []
            for idx, q in enumerate(llm_data.get("behavioral_questions", [])[:4], start=1):
                if not isinstance(q, dict) or not q.get("question"):
                    continue
                beh_list.append(
                    {
                        "id": str(q.get("id") or f"beh-{idx}"),
                        "question": str(q.get("question")),
                        "star_hint": str(q.get("star_hint") or ""),
                        "sample_outline": str(q.get("sample_outline") or ""),
                    }
                )
            scen_list = []
            for idx, q in enumerate(llm_data.get("scenario_questions", [])[:3], start=1):
                if not isinstance(q, dict) or not q.get("question"):
                    continue
                scen_list.append(
                    {
                        "id": str(q.get("id") or f"scen-{idx}"),
                        "topic": str(q.get("topic") or "Architecture & Scenario"),
                        "question": str(q.get("question")),
                        "why_asked": str(q.get("why_asked") or ""),
                        "key_points": [str(x) for x in (q.get("key_points") or [])][:5],
                        "sample_outline": str(q.get("sample_outline") or ""),
                    }
                )
            if tech_list:
                prep_data = {
                    "technical_questions": tech_list,
                    "behavioral_questions": beh_list or _fallback_interview_prep(resolved_role, level, skills, projects)["behavioral_questions"],
                    "scenario_questions": scen_list or _fallback_interview_prep(resolved_role, level, skills, projects)["scenario_questions"],
                    "preparation_checklist": [
                        str(c) for c in (llm_data.get("preparation_checklist") or [])
                    ][:6] or _fallback_interview_prep(resolved_role, level, skills, projects)["preparation_checklist"],
                }
                source = provider

    if not prep_data:
        prep_data = _fallback_interview_prep(resolved_role, level, skills, projects, focus_topic)

    return {
        "target_role": resolved_role,
        "difficulty": level,
        "focus_topic": focus_topic.strip(),
        "candidate_skills": skills[:12],
        **prep_data,
        "generation_source": source,
        "ai_provider": provider,
        "ai_status_message": status_msg,
    }


async def evaluate_interview_answer(
    question: str,
    user_answer: str,
    target_role: str = "",
    expected_points: Optional[List[str]] = None,
) -> Dict[str, Any]:
    resolved_role = _resolve_target_role_name(target_role)
    answer_clean = (user_answer or "").strip()
    points = [p.strip() for p in (expected_points or []) if p.strip()]
    provider, _ = get_ai_status_message()

    if provider != "local_fallback":
        prompt = (
            f"Evaluate this candidate's mock interview answer for a '{resolved_role}' role.\n"
            f"Question: {question}\n"
            f"Expected key points: {points}\n"
            f"Candidate answer: {answer_clean}\n"
            'Return strict JSON: {"score": int (0-100), "verdict": str, "strengths": [str], "missing_points": [str], "improved_sample_answer": str}'
        )
        llm_data = await _call_llm_json(prompt)
        if isinstance(llm_data, dict) and isinstance(llm_data.get("score"), (int, float)):
            score = max(0, min(100, int(round(float(llm_data["score"])))))
            return {
                "score": score,
                "verdict": str(llm_data.get("verdict") or ("Strong Answer" if score >= 75 else "Good Start — Needs More Depth")),
                "strengths": [str(s) for s in (llm_data.get("strengths") or [])][:4],
                "missing_points": [str(s) for s in (llm_data.get("missing_points") or [])][:4],
                "improved_sample_answer": str(llm_data.get("improved_sample_answer") or ""),
                "evaluation_source": provider,
            }

    # Deterministic keyword & structure rubric fallback
    words = answer_clean.split()
    ans_lower = answer_clean.lower()
    matched_pts = [p for p in points if any(tok in ans_lower for tok in p.lower().split() if len(tok) > 3)]
    missing_pts = [p for p in points if p not in matched_pts]

    length_pts = 45 if len(words) >= 45 else (30 if len(words) >= 20 else 15)
    coverage_pts = round((len(matched_pts) / max(1, len(points))) * 40) if points else 30
    action_bonus = 15 if any(v in ans_lower for v in ACTION_VERBS) or re.search(r"\d+", ans_lower) else 5
    score = max(10, min(98, length_pts + coverage_pts + action_bonus))

    return {
        "score": score,
        "verdict": "Strong Answer" if score >= 75 else "Good Foundation — Add Concrete Examples",
        "strengths": [
            f"Provided a {len(words)}-word response addressing the prompt directly.",
            *(
                [f"Covered key concept(s): {matched_pts[0]}"]
                if matched_pts
                else []
            ),
        ],
        "missing_points": missing_pts[:3]
        or ["Include a concrete metric, edge case, or production trade-off to strengthen your explanation."],
        "improved_sample_answer": (
            f"Start by clearly stating the core principle, walk through how you applied it in a {resolved_role} project, "
            "mention one edge case or trade-off you handled, and end with the measurable outcome."
        ),
        "evaluation_source": "local_fallback",
    }
