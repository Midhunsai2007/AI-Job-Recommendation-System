import json
import logging
import re
from typing import Any, Dict, List, Optional, Tuple

import httpx
from google import genai
from google.genai import types

from app.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()
_GEMINI_KEY_CURSOR = 0


CURATED_SKILL_ROADMAPS: Dict[str, Dict[str, Any]] = {
    "Docker": {
        "importance": "Docker packages applications and dependencies into portable containers, ensuring consistent execution across development, testing, and cloud production environments.",
        "learning_sequence": [
            "Understand OS-level virtualization vs VMs and container architecture.",
            "Write Dockerfiles, build images, and manage layers and caching.",
            "Orchestrate multi-container stacks (API + PostgreSQL) with Docker Compose.",
            "Containerize a Python FastAPI application with non-root users and healthchecks.",
            "Push images to a container registry and deploy to a cloud host.",
        ],
        "recommended_courses": [
            {"title": "Docker Official Get Started Guide", "provider": "Docker Docs", "url": "https://docs.docker.com/get-started/", "note": "Official hands-on container tutorial"},
        ],
        "practical_projects": [
            "Containerize a FastAPI + PostgreSQL app with Docker Compose and hot-reload.",
        ],
        "estimated_duration": "1-2 weeks",
    },
    "AWS": {
        "importance": "AWS is the most widely adopted cloud platform for deploying backend services, managed databases, object storage, and scalable AI workloads.",
        "learning_sequence": [
            "Learn IAM users, roles, least-privilege policies, and VPC networking basics.",
            "Deploy compute workloads on EC2 and serverless functions on AWS Lambda.",
            "Store assets in S3 and run managed PostgreSQL on Amazon RDS.",
            "Configure container deployments with ECR and ECS.",
            "Set up CloudWatch logs, alarms, and automated CI/CD deployments.",
        ],
        "recommended_courses": [
            {"title": "AWS Skill Builder & Cloud Training", "provider": "Amazon Web Services", "url": "https://aws.amazon.com/training/", "note": "Official AWS foundational training"},
        ],
        "practical_projects": [
            "Deploy a REST API on AWS ECS/EC2 connected to Amazon RDS PostgreSQL and S3.",
        ],
        "estimated_duration": "3-4 weeks",
    },
    "PostgreSQL": {
        "importance": "PostgreSQL is the industry-standard relational database for transactional APIs, analytical queries, indexing, and vector/JSON workloads.",
        "learning_sequence": [
            "Master relational schema design, primary/foreign keys, and normalization.",
            "Write joins, CTEs, aggregations, and window functions.",
            "Optimize slow queries using EXPLAIN ANALYZE and B-tree/GIN indexes.",
            "Integrate PostgreSQL cleanly with SQLAlchemy ORM and migrations.",
        ],
        "recommended_courses": [
            {"title": "PostgreSQL Official Documentation & Tutorial", "provider": "PostgreSQL Global Development Group", "url": "https://www.postgresql.org/docs/current/tutorial.html", "note": "Official SQL & database tutorial"},
        ],
        "practical_projects": [
            "Design a normalized job-matching schema with indexes and analytical reporting queries.",
        ],
        "estimated_duration": "2 weeks",
    },
    "FastAPI": {
        "importance": "FastAPI enables high-performance Python REST APIs with automatic OpenAPI schemas, async I/O, and strict Pydantic validation.",
        "learning_sequence": [
            "Build path/query endpoints and Pydantic request/response schemas.",
            "Implement dependency injection for database sessions and JWT auth.",
            "Add file uploads, background tasks, and structured exception handlers.",
            "Write automated API integration tests using FastAPI TestClient and pytest.",
        ],
        "recommended_courses": [
            {"title": "FastAPI Official User Guide", "provider": "Tiangolo / FastAPI", "url": "https://fastapi.tiangolo.com/tutorial/", "note": "Official interactive FastAPI guide"},
        ],
        "practical_projects": [
            "Build a JWT-authenticated resume analyzer API with SQLAlchemy and pytest coverage.",
        ],
        "estimated_duration": "1-2 weeks",
    },
    "React": {
        "importance": "React is the leading component-based library for building interactive SaaS dashboards and responsive single-page applications.",
        "learning_sequence": [
            "Master JSX, props, component composition, and conditional rendering.",
            "Manage local and async state cleanly using useState and useEffect hooks.",
            "Build multi-page navigation with React Router and protected routes.",
            "Connect forms, file uploads, and charts to REST APIs with proper loading/error states.",
        ],
        "recommended_courses": [
            {"title": "React Official Learn Documentation", "provider": "React Team", "url": "https://react.dev/learn", "note": "Official modern React docs"},
        ],
        "practical_projects": [
            "Build an interactive analytics dashboard consuming FastAPI endpoints with Recharts.",
        ],
        "estimated_duration": "2-3 weeks",
    },
    "TypeScript": {
        "importance": "TypeScript catches interface mismatches at compile time and improves maintainability across large frontend and Node.js codebases.",
        "learning_sequence": [
            "Learn primitive types, interfaces, type aliases, and union types.",
            "Type React components, hooks, props, and API response contracts.",
            "Use generics and utility types (Partial, Pick, Record) effectively.",
        ],
        "recommended_courses": [
            {"title": "TypeScript Handbook", "provider": "Microsoft TypeScript", "url": "https://www.typescriptlang.org/docs/handbook/intro.html", "note": "Official TypeScript handbook"},
        ],
        "practical_projects": [
            "Convert a React API client and dashboard components to strict TypeScript.",
        ],
        "estimated_duration": "1-2 weeks",
    },
    "Kubernetes": {
        "importance": "Kubernetes automates scaling, self-healing, rolling updates, and service discovery for containerized production systems.",
        "learning_sequence": [
            "Understand Pods, Deployments, Services, ConfigMaps, and Secrets.",
            "Run local clusters with kind or minikube and inspect workloads with kubectl.",
            "Configure liveness/readiness probes and horizontal pod autoscaling.",
        ],
        "recommended_courses": [
            {"title": "Kubernetes Official Tutorials", "provider": "CNCF / Kubernetes", "url": "https://kubernetes.io/docs/tutorials/", "note": "Official Kubernetes basics"},
        ],
        "practical_projects": [
            "Deploy a containerized backend and database manifest to a local Kubernetes cluster.",
        ],
        "estimated_duration": "2-3 weeks",
    },
    "PyTorch": {
        "importance": "PyTorch is the core deep learning framework powering modern NLP, embeddings, and neural network training.",
        "learning_sequence": [
            "Learn tensors, autograd, datasets, and DataLoaders.",
            "Build and train neural models using nn.Module and optimizers.",
            "Fine-tune pretrained transformer models for classification or semantic search.",
        ],
        "recommended_courses": [
            {"title": "PyTorch Official Tutorials", "provider": "PyTorch", "url": "https://pytorch.org/tutorials/", "note": "Official PyTorch quickstart & NLP tutorials"},
        ],
        "practical_projects": [
            "Fine-tune a sentence similarity or text classification model and serve it via FastAPI.",
        ],
        "estimated_duration": "3 weeks",
    },
    "Spring Boot": {
        "importance": "Spring Boot accelerates production Java backend development with embedded servers, dependency injection, and Spring Data JPA.",
        "learning_sequence": [
            "Understand Spring IoC container, dependency injection, and application properties.",
            "Build REST controllers with validation and exception handling.",
            "Persist entities with Spring Data JPA and PostgreSQL, and test with JUnit.",
        ],
        "recommended_courses": [
            {"title": "Spring Boot Official Guides", "provider": "VMware / Spring", "url": "https://spring.io/guides", "note": "Official task-focused Spring Boot guides"},
        ],
        "practical_projects": [
            "Create a Spring Boot job-board REST microservice with JPA and JUnit tests.",
        ],
        "estimated_duration": "2-3 weeks",
    },
}


def get_ai_status_message() -> Tuple[str, str]:
    provider = settings.active_llm_provider
    if provider == "gemini":
        key_count = len(settings.gemini_api_keys_list)
        pool_note = f", {key_count} API keys active" if key_count > 1 else ""
        return (
            "gemini",
            f"Connected to Google Gemini ({settings.GEMINI_MODEL}{pool_note}) for personalized explanations, courses, and roadmaps.",
        )
    if provider == "openai":
        return (
            "openai",
            f"Connected to OpenAI ({settings.OPENAI_MODEL}) for personalized explanations and roadmaps.",
        )
    return (
        "local_fallback",
        "External LLM API key (GEMINI_API_KEY / OPENAI_API_KEY) is not configured. Running with the documented local analytical fallback engine.",
    )


def _parse_json_response(raw_text: str) -> Optional[Dict[str, Any]]:
    cleaned = (raw_text or "").strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    return json.loads(cleaned)


async def _call_llm_json(prompt: str) -> Optional[Dict[str, Any]]:
    global _GEMINI_KEY_CURSOR
    provider = settings.active_llm_provider
    if provider == "local_fallback":
        return None

    try:
        if provider == "gemini":
            api_keys = settings.gemini_api_keys_list
            if not api_keys:
                return None

            # Round-robin starting key so concurrent/successive calls balance quota cleanly
            start_idx = _GEMINI_KEY_CURSOR % len(api_keys)
            _GEMINI_KEY_CURSOR = (_GEMINI_KEY_CURSOR + 1) % max(1, len(api_keys))
            ordered_keys = api_keys[start_idx:] + api_keys[:start_idx]

            primary = settings.GEMINI_MODEL.strip() or "gemini-flash-lite-latest"
            candidate_models = list(
                dict.fromkeys(
                    [
                        primary,
                        "gemini-flash-lite-latest",
                        "gemini-2.5-flash-lite",
                        "gemini-3.1-flash-lite-preview",
                        "gemini-2.5-flash",
                    ]
                )
            )

            last_exc: Optional[Exception] = None
            for key_idx, api_key in enumerate(ordered_keys):
                client = genai.Client(
                    api_key=api_key,
                    http_options=types.HttpOptions(
                        api_version="v1beta",
                        timeout=15000,
                        retry_options=types.HttpRetryOptions(attempts=1),
                    ),
                )
                try:
                    for model_name in candidate_models[:3]:
                        try:
                            response = await client.aio.models.generate_content(
                                model=model_name,
                                contents=prompt,
                                config=types.GenerateContentConfig(
                                    response_mime_type="application/json",
                                    temperature=0.3,
                                ),
                            )
                            return _parse_json_response(response.text or "")
                        except Exception as exc:
                            last_exc = exc
                            logger.warning(
                                "Gemini key #%d model %s failed (%s); trying next.",
                                key_idx + 1,
                                model_name,
                                exc,
                            )
                finally:
                    await client.aio.aclose()

            if last_exc:
                raise last_exc

        if provider == "openai":
            async with httpx.AsyncClient(timeout=20.0) as client:
                url = "https://api.openai.com/v1/chat/completions"
                headers = {"Authorization": f"Bearer {settings.OPENAI_API_KEY.strip()}"}
                payload = {
                    "model": settings.OPENAI_MODEL,
                    "response_format": {"type": "json_object"},
                    "temperature": 0.3,
                    "messages": [
                        {"role": "system", "content": "You are a precise career advisor. Respond only with valid JSON."},
                        {"role": "user", "content": prompt},
                    ],
                }
                resp = await client.post(url, headers=headers, json=payload)
                resp.raise_for_status()
                data = resp.json()
                text = data["choices"][0]["message"]["content"]
                return _parse_json_response(text)
    except Exception as exc:
        logger.warning("LLM provider %s failed (%s); falling back to local analytical engine.", provider, exc)
        return None

    return None


async def generate_job_explanation(
    job_title: str,
    company: str,
    job_description: str,
    matching_skills: List[str],
    missing_skills: List[str],
    semantic_score: float,
    skill_coverage_score: float,
    final_match_score: float,
    resume_summary: str,
    projects: List[str],
    experience: List[str],
) -> Dict[str, Any]:
    provider, status_msg = get_ai_status_message()

    if provider != "local_fallback":
        prompt = (
            "Analyze why this candidate matches this job based ONLY on the provided facts. "
            "Do NOT alter or invent any match percentages.\n"
            f"Job: {job_title} at {company}\n"
            f"Job Description: {job_description}\n"
            f"Computed Scores: Final={final_match_score}%, Semantic={semantic_score}%, Skill Coverage={skill_coverage_score}%\n"
            f"Matching Skills: {matching_skills}\n"
            f"Missing Skills: {missing_skills}\n"
            f"Candidate Summary: {resume_summary}\n"
            f"Candidate Projects: {projects[:5]}\n"
            f"Candidate Experience: {experience[:5]}\n"
            'Return JSON with keys: "why_matches" (string, 2-3 sentences), '
            '"relevant_projects_experience" (list of up to 3 strings from candidate data), '
            '"suggestions_to_improve" (list of up to 3 actionable strings).'
        )
        llm_data = await _call_llm_json(prompt)
        if isinstance(llm_data, list) and llm_data and isinstance(llm_data[0], dict):
            llm_data = llm_data[0]
        if isinstance(llm_data, dict) and isinstance(llm_data.get("why_matches"), str):
            return {
                "why_matches": llm_data["why_matches"],
                "relevant_projects_experience": [
                    str(x) for x in (llm_data.get("relevant_projects_experience") or [])
                ][:4],
                "suggestions_to_improve": [
                    str(x) for x in (llm_data.get("suggestions_to_improve") or [])
                ][:4],
                "source": provider,
                "ai_status_message": status_msg,
            }

    return _fallback_job_explanation(
        job_title=job_title,
        company=company,
        matching_skills=matching_skills,
        missing_skills=missing_skills,
        semantic_score=semantic_score,
        skill_coverage_score=skill_coverage_score,
        resume_summary=resume_summary,
        projects=projects,
        experience=experience,
        status_msg=status_msg,
    )


def _fallback_job_explanation(
    job_title: str,
    company: str,
    matching_skills: List[str],
    missing_skills: List[str],
    semantic_score: float,
    skill_coverage_score: float,
    resume_summary: str,
    projects: List[str],
    experience: List[str],
    status_msg: str,
) -> Dict[str, Any]:
    relevant_items: List[str] = []
    keywords = {s.lower() for s in matching_skills}
    for entry in projects + experience:
        entry_lower = entry.lower()
        if any(kw in entry_lower for kw in keywords):
            relevant_items.append(entry)
    if not relevant_items:
        relevant_items = (projects[:2] + experience[:2])[:3]
    if not relevant_items:
        relevant_items = [resume_summary] if resume_summary else ["No explicit project lines extracted from PDF."]

    matched_str = ", ".join(matching_skills) if matching_skills else "general software foundations"
    missing_str = ", ".join(missing_skills) if missing_skills else "none of the core required skills"

    if matching_skills and missing_skills:
        why_matches = (
            f"Your resume demonstrates direct alignment on {matched_str}, achieving a "
            f"{skill_coverage_score:.1f}% required-skill coverage and {semantic_score:.1f}% semantic "
            f"similarity with {job_title} at {company}. Closing the gap on {missing_str} will significantly strengthen your readiness."
        )
    elif matching_skills:
        why_matches = (
            f"Strong match for {job_title} at {company}: your background covers {matched_str} "
            f"({skill_coverage_score:.1f}% skill coverage, {semantic_score:.1f}% semantic similarity)."
        )
    else:
        why_matches = (
            f"Your resume has {semantic_score:.1f}% semantic alignment with the {job_title} domain at {company}, "
            f"though none of the listed core skills ({missing_str}) were explicitly detected in your extracted skills."
        )

    suggestions: List[str] = []
    if missing_skills:
        suggestions.append(
            f"Build a portfolio project demonstrating {missing_skills[0]} alongside {matching_skills[0] if matching_skills else 'core APIs'}."
        )
        if len(missing_skills) > 1:
            suggestions.append(
                f"Add hands-on familiarity with {', '.join(missing_skills[1:3])} and highlight measurable outcomes on your resume."
            )
    suggestions.append(f"Tailor your project bullet points to emphasize impact relevant to {job_title} responsibilities.")

    return {
        "why_matches": why_matches,
        "relevant_projects_experience": relevant_items[:3],
        "suggestions_to_improve": suggestions[:3],
        "source": "local_fallback",
        "ai_status_message": status_msg,
    }


async def generate_batch_job_explanations(
    candidates: List[Dict[str, Any]],
    resume_summary: str,
    projects: List[str],
    experience: List[str],
) -> Dict[int, Dict[str, Any]]:
    """Generate grounded explanations for multiple recommended jobs in a single LLM request."""
    provider, status_msg = get_ai_status_message()
    results: Dict[int, Dict[str, Any]] = {}

    if provider != "local_fallback" and candidates:
        jobs_payload = [
            {
                "job_id": c["job"].id,
                "job_title": c["job"].title,
                "company": c["job"].company,
                "final_match_score": c["final_match_score"],
                "semantic_similarity_score": c["semantic_similarity_score"],
                "skill_coverage_score": c["skill_coverage_score"],
                "matching_skills": c["matching_skills"],
                "missing_skills": c["missing_skills"],
            }
            for c in candidates
        ]
        prompt = (
            "Generate concise, accurate job match explanations grounded ONLY in the candidate data and job scores below. "
            "Do NOT alter or invent any match percentages.\n"
            f"Candidate Summary: {resume_summary}\n"
            f"Candidate Projects: {projects[:6]}\n"
            f"Candidate Experience: {experience[:6]}\n"
            f"Matched Jobs: {json.dumps(jobs_payload)}\n"
            'Return JSON: {"explanations": [{"job_id": int, "why_matches": str (2 sentences), '
            '"relevant_projects_experience": [str], "suggestions_to_improve": [str]}]}'
        )
        llm_data = await _call_llm_json(prompt)
        exp_list = (
            llm_data
            if isinstance(llm_data, list)
            else (llm_data.get("explanations") if isinstance(llm_data, dict) else None)
        )
        if isinstance(exp_list, list):
            for entry in exp_list:
                if not isinstance(entry, dict):
                    continue
                jid = entry.get("job_id")
                if isinstance(jid, int) and isinstance(entry.get("why_matches"), str):
                    results[jid] = {
                        "why_matches": entry["why_matches"],
                        "relevant_projects_experience": [
                            str(x) for x in (entry.get("relevant_projects_experience") or [])
                        ][:3],
                        "suggestions_to_improve": [
                            str(x) for x in (entry.get("suggestions_to_improve") or [])
                        ][:3],
                        "source": provider,
                        "ai_status_message": status_msg,
                    }

    for c in candidates:
        job = c["job"]
        if job.id not in results:
            results[job.id] = _fallback_job_explanation(
                job_title=job.title,
                company=job.company,
                matching_skills=c["matching_skills"],
                missing_skills=c["missing_skills"],
                semantic_score=c["semantic_similarity_score"],
                skill_coverage_score=c["skill_coverage_score"],
                resume_summary=resume_summary,
                projects=projects,
                experience=experience,
                status_msg=status_msg,
            )
    return results


def format_timeframe_label(years: int = 0, months: int = 0) -> str:
    parts = []
    if years > 0:
        parts.append(f"{years} {'year' if years == 1 else 'years'}")
    if months > 0:
        parts.append(f"{months} {'month' if months == 1 else 'months'}")
    return " ".join(parts)


def _allocate_module_duration(idx: int, total_modules: int, total_months: int) -> str:
    if total_months <= 0 or total_modules <= 0:
        return "2 weeks"
    total_weeks = max(total_modules, round(total_months * 4.33))
    start_wk = (idx * total_weeks) // total_modules + 1
    end_wk = max(start_wk, ((idx + 1) * total_weeks) // total_modules)
    span_wks = end_wk - start_wk + 1
    if total_months >= 6:
        start_mo = round((start_wk - 1) / 4.33, 1)
        end_mo = round(end_wk / 4.33, 1)
        return f"Weeks {start_wk}-{end_wk} (~{span_wks} wks / Months {start_mo:g}-{end_mo:g})"
    if start_wk == end_wk:
        return f"Week {start_wk} (1 week)"
    return f"Weeks {start_wk}-{end_wk} ({span_wks} weeks)"


def _fallback_roadmap_item(skill: str, scheduled_duration: str = "") -> Dict[str, Any]:
    if skill in CURATED_SKILL_ROADMAPS:
        item = CURATED_SKILL_ROADMAPS[skill]
        return {
            "skill_name": skill,
            "importance": item["importance"],
            "learning_sequence": item["learning_sequence"],
            "recommended_courses": item["recommended_courses"],
            "practical_projects": item["practical_projects"],
            "estimated_duration": scheduled_duration or item["estimated_duration"],
            "generation_source": "local_fallback",
        }

    return {
        "skill_name": skill,
        "importance": f"{skill} appears as a required capability across your target job matches and strengthens production engineering readiness.",
        "learning_sequence": [
            f"Learn the core concepts, syntax, and mental model of {skill}.",
            f"Follow official getting-started documentation and build small isolated exercises in {skill}.",
            f"Integrate {skill} into a complete end-to-end project with tests and error handling.",
            f"Document architecture decisions and benchmark or deploy your {skill} project.",
        ],
        "recommended_courses": [
            {
                "title": f"Official {skill} Documentation & Quickstart",
                "provider": "Official Docs (search verified vendor docs)",
                "url": None,
                "note": "No fabricated URL provided — use official vendor documentation.",
            }
        ],
        "practical_projects": [
            f"Build and test a realistic feature module centered on {skill} and publish it to GitHub."
        ],
        "estimated_duration": scheduled_duration or "1-2 weeks",
        "generation_source": "local_fallback",
    }


async def generate_learning_roadmap_items(
    missing_skills: List[str],
    target_role: str = "",
    target_years: int = 0,
    target_months: int = 0,
) -> Tuple[List[Dict[str, Any]], str, str]:
    provider, status_msg = get_ai_status_message()
    skills_to_plan = missing_skills[:8]
    total_months = max(0, target_years * 12 + target_months)
    timeframe_label = format_timeframe_label(target_years, target_months)

    if not skills_to_plan:
        return [], provider, status_msg

    if provider != "local_fallback":
        timeframe_instruction = (
            f" The candidate wants to complete this entire roadmap within {timeframe_label} ({total_months} months total). "
            f"Schedule each module sequentially across the total duration (for example, 'Weeks 1-4 (4 weeks)') so the whole roadmap fits cleanly inside {timeframe_label}."
            if total_months > 0
            else ""
        )
        prompt = (
            f"Create a structured beginner-to-advanced learning roadmap for a candidate targeting "
            f"{target_role or 'software engineering roles'} who needs to master these skills: {skills_to_plan}.{timeframe_instruction} "
            f"Return EXACTLY {len(skills_to_plan)} items, one for each requested skill in {skills_to_plan} using those exact skill_name strings. "
            "Never fabricate course URLs; omit url or set url to null unless it is a canonical official documentation root URL.\n"
            'Return JSON: {"items": [{"skill_name": str, "importance": str, '
            '"learning_sequence": [str], "recommended_courses": [{"title": str, "provider": str, "url": str|null, "note": str}], '
            '"practical_projects": [str], "estimated_duration": str}]}'
        )
        llm_data = await _call_llm_json(prompt)
        raw_items = (
            llm_data
            if isinstance(llm_data, list)
            else (llm_data.get("items") if isinstance(llm_data, dict) else None)
        )
        if isinstance(raw_items, list) and raw_items:
            dict_items = [r for r in raw_items if isinstance(r, dict)]
            by_name = {}
            for raw in dict_items:
                name = str(raw.get("skill_name", "")).strip()
                if name:
                    by_name[name.lower()] = raw

            items = []
            for idx, req_skill in enumerate(skills_to_plan):
                scheduled = (
                    _allocate_module_duration(idx, len(skills_to_plan), total_months)
                    if total_months > 0
                    else ""
                )
                raw = by_name.get(req_skill.lower())
                if raw is None and idx < len(dict_items):
                    raw = dict_items[idx]
                if raw is not None:
                    norm_courses = []
                    for c in (raw.get("recommended_courses") or [])[:3]:
                        if isinstance(c, dict):
                            norm_courses.append(
                                {
                                    "title": str(c.get("title") or f"{req_skill} Documentation"),
                                    "provider": str(c.get("provider") or "Official Docs"),
                                    "url": c.get("url") if isinstance(c.get("url"), str) and c.get("url").startswith("http") else None,
                                    "note": str(c.get("note") or ""),
                                }
                            )
                    items.append(
                        {
                            "skill_name": req_skill,
                            "importance": str(raw.get("importance") or ""),
                            "learning_sequence": [str(s) for s in (raw.get("learning_sequence") or [])][:6],
                            "recommended_courses": norm_courses,
                            "practical_projects": [str(p) for p in (raw.get("practical_projects") or [])][:3],
                            "estimated_duration": str(raw.get("estimated_duration") or scheduled or "2 weeks"),
                            "generation_source": provider,
                        }
                    )
                else:
                    items.append(_fallback_roadmap_item(req_skill, scheduled_duration=scheduled))
            return items, provider, status_msg

    items = [
        _fallback_roadmap_item(
            skill,
            scheduled_duration=(
                _allocate_module_duration(idx, len(skills_to_plan), total_months)
                if total_months > 0
                else ""
            ),
        )
        for idx, skill in enumerate(skills_to_plan)
    ]
    return items, "local_fallback", status_msg
