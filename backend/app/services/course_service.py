import asyncio
import json
import logging
import re
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.ai.llm_advisor import _call_llm_json, get_ai_status_message
from app.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

PASSING_QUIZ_PERCENTAGE = 75.0

TRUSTED_FREE_DOCS: Dict[str, List[Dict[str, str]]] = {
    "python": [
        {"title": "Official Python 3 Tutorial", "provider": "Python.org", "url": "https://docs.python.org/3/tutorial/"},
    ],
    "fastapi": [
        {"title": "FastAPI Official User Guide", "provider": "FastAPI", "url": "https://fastapi.tiangolo.com/tutorial/"},
    ],
    "django": [
        {"title": "Django Official Documentation", "provider": "Django Software Foundation", "url": "https://docs.djangoproject.com/en/stable/intro/"},
    ],
    "sql": [
        {"title": "PostgreSQL Official SQL Tutorial", "provider": "PostgreSQL", "url": "https://www.postgresql.org/docs/current/tutorial.html"},
    ],
    "postgresql": [
        {"title": "PostgreSQL Official Documentation", "provider": "PostgreSQL", "url": "https://www.postgresql.org/docs/current/"},
    ],
    "docker": [
        {"title": "Docker Official Get Started Guide", "provider": "Docker Docs", "url": "https://docs.docker.com/get-started/"},
    ],
    "aws": [
        {"title": "AWS Skill Builder & Training", "provider": "Amazon Web Services", "url": "https://aws.amazon.com/training/"},
    ],
    "react": [
        {"title": "React Official Learn Guide", "provider": "React", "url": "https://react.dev/learn"},
    ],
    "javascript": [
        {"title": "MDN JavaScript Guide", "provider": "MDN Web Docs", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide"},
    ],
    "typescript": [
        {"title": "TypeScript Official Handbook", "provider": "Microsoft", "url": "https://www.typescriptlang.org/docs/handbook/intro.html"},
    ],
    "kubernetes": [
        {"title": "Kubernetes Official Basics", "provider": "Kubernetes", "url": "https://kubernetes.io/docs/tutorials/kubernetes-basics/"},
    ],
    "pytorch": [
        {"title": "PyTorch Official Tutorials", "provider": "PyTorch", "url": "https://pytorch.org/tutorials/"},
    ],
    "git": [
        {"title": "Pro Git Official Book (Free)", "provider": "Git SCM", "url": "https://git-scm.com/book/en/v2"},
    ],
    "linux": [
        {"title": "Linux Journey (Free Interactive Guide)", "provider": "Linux Journey", "url": "https://linuxjourney.com/"},
    ],
}


async def _is_url_reachable(client: httpx.AsyncClient, url: str) -> bool:
    if not isinstance(url, str) or not url.startswith(("http://", "https://")):
        return False
    try:
        resp = await client.head(url)
        if resp.status_code == 405:
            resp = await client.get(url)
        return resp.status_code < 400
    except Exception:
        return False


async def validate_free_resources(
    resources: List[Dict[str, Any]],
    skill_name: str,
) -> List[Dict[str, Optional[str]]]:
    """Verify resource URLs are live HTTP < 400 before showing them; never pass broken links."""
    candidates: List[Dict[str, Any]] = []
    seen_urls = set()

    for res in resources or []:
        if not isinstance(res, dict):
            continue
        url = (res.get("url") or "").strip()
        if url and url in seen_urls:
            continue
        if url:
            seen_urls.add(url)
        candidates.append(res)

    for fallback_doc in TRUSTED_FREE_DOCS.get(skill_name.strip().lower(), []):
        if fallback_doc["url"] not in seen_urls:
            seen_urls.add(fallback_doc["url"])
            candidates.append({**fallback_doc, "note": "Official free documentation"})

    verified: List[Dict[str, Optional[str]]] = []
    urls_to_check = [c["url"] for c in candidates if isinstance(c.get("url"), str) and c["url"].startswith("http")]

    reachability: Dict[str, bool] = {}
    if urls_to_check:
        async with httpx.AsyncClient(
            timeout=4.0,
            follow_redirects=True,
            headers={"User-Agent": "AI-Career-Navigator/1.0"},
        ) as client:
            checks = await asyncio.gather(
                *[_is_url_reachable(client, u) for u in urls_to_check],
                return_exceptions=True,
            )
            for u, ok in zip(urls_to_check, checks):
                reachability[u] = bool(ok is True)

    for c in candidates:
        u = (c.get("url") or "").strip()
        if u and reachability.get(u):
            verified.append(
                {
                    "title": str(c.get("title") or f"{skill_name} Documentation"),
                    "provider": str(c.get("provider") or "Official Docs"),
                    "url": u,
                    "note": str(c.get("note") or "Verified free learning resource"),
                }
            )
        if len(verified) >= 5:
            break

    if not verified:
        verified.append(
            {
                "title": f"{skill_name} Official Reference",
                "provider": "Vendor Documentation",
                "url": None,
                "note": "No live external URL could be verified offline; search official vendor docs.",
            }
        )
    return verified


def _fallback_text_course(
    skill_name: str,
    target_role: str,
    learning_sequence: List[str],
) -> Dict[str, Any]:
    steps = learning_sequence or [
        f"Core Foundations & Mental Model of {skill_name}",
        f"Hands-on Implementation Patterns in {skill_name}",
        f"Production Integration, Testing & Debugging in {skill_name}",
        f"Real-World Architecture & Optimization for {skill_name}",
    ]
    topics = []
    for idx, step in enumerate(steps[:4], start=1):
        topics.append(
            {
                "id": f"topic-{idx}",
                "title": step if len(step) <= 75 else f"{skill_name} Module {idx}: Core Mastery",
                "introduction": f"This lesson covers '{step}' as a core building block of {skill_name} for {target_role or 'modern engineering roles'}.",
                "detailed_explanation": (
                    f"{step} teaches how {skill_name} handles real production requirements cleanly. "
                    f"Focus on understanding the inputs, outputs, edge cases, and failure modes before combining modules into larger systems."
                ),
                "important_concepts": [
                    f"Core terminology and execution flow for {skill_name} step {idx}",
                    "Input validation, clean interfaces, and error boundaries",
                    "Performance trade-offs and maintainability best practices",
                ],
                "step_by_step": [
                    f"Set up a clean isolated workspace or sandbox for {skill_name}.",
                    f"Implement the minimal working example demonstrating {skill_name} fundamentals.",
                    "Add validation, logging, and edge-case checks.",
                    "Refactor into reusable functions/components and verify behavior with tests.",
                ],
                "practical_example": f"Apply {skill_name} to build a focused module supporting a {target_role or 'production application'} workflow.",
                "code_example": {
                    "language": "python" if "python" in skill_name.lower() or "api" in skill_name.lower() else "text",
                    "code": (
                        f"# {skill_name} - Practice Template (Topic {idx})\n"
                        f"def run_{re.sub(r'[^a-z0-9]+', '_', skill_name.lower()).strip('_')}_step_{idx}(payload: dict) -> dict:\n"
                        f"    if not payload:\n"
                        f"        raise ValueError('Input payload cannot be empty')\n"
                        f"    return {{'skill': '{skill_name}', 'module': {idx}, 'status': 'verified', 'data': payload}}\n"
                    ),
                    "explanation": f"Demonstrates clear input validation and structured output for {skill_name} Lesson {idx}.",
                },
                "real_world_applications": [
                    f"Building reliable production workflows using {skill_name} in {target_role or 'engineering teams'}",
                    f"Integrating {skill_name} safely into automated CI/CD and monitored services",
                ],
                "common_mistakes": [
                    f"Skipping error handling and edge-case validation when adopting {skill_name}",
                    "Copying snippets without testing behavior under invalid or empty inputs",
                ],
                "revision_notes": [
                    f"Review how Topic {idx} connects back to {skill_name} system reliability.",
                    "Practice explaining the architecture trade-offs aloud before taking the quiz.",
                ],
            }
        )

    return {
        "course_title": f"{skill_name} Mastery Course",
        "overview": f"Structured text course for {skill_name}, tailored for {target_role or 'your target engineering role'}. Complete all lessons and review notes before taking the quiz (75% passing score required).",
        "topics": topics,
    }


async def generate_text_course_content(
    skill_name: str,
    target_role: str = "",
    learning_sequence: Optional[List[str]] = None,
    recommended_courses: Optional[List[Dict[str, Any]]] = None,
) -> Tuple[Dict[str, Any], str]:
    provider, _ = get_ai_status_message()
    seq = learning_sequence or []

    course_data: Optional[Dict[str, Any]] = None
    used_source = "local_fallback"

    if provider != "local_fallback":
        prompt = (
            f"Create an in-depth, readable multi-topic text course for the skill '{skill_name}' "
            f"(target job role: {target_role or 'Software / Engineering Role'}). "
            f"Follow this learning sequence context: {seq[:5]}.\n"
            "Generate 3 to 4 structured lesson topics progressing from fundamentals to practical real-world mastery. "
            "Never invent broken external URLs; only include canonical official documentation root URLs in free_resources.\n"
            'Return strict JSON: {"course_title": str, "overview": str, "topics": [{"id": str, "title": str, '
            '"introduction": str, "detailed_explanation": str, "important_concepts": [str], "step_by_step": [str], '
            '"practical_example": str, "code_example": {"language": str, "code": str, "explanation": str}, '
            '"real_world_applications": [str], "common_mistakes": [str], "revision_notes": [str]}], '
            '"free_resources": [{"title": str, "provider": str, "url": str, "note": str}]}'
        )
        llm_data = await _call_llm_json(prompt)
        if isinstance(llm_data, list) and llm_data and isinstance(llm_data[0], dict):
            llm_data = llm_data[0]
        if isinstance(llm_data, dict) and isinstance(llm_data.get("topics"), list) and llm_data["topics"]:
            norm_topics = []
            for idx, t in enumerate(llm_data["topics"][:5], start=1):
                if not isinstance(t, dict):
                    continue
                ce = t.get("code_example") if isinstance(t.get("code_example"), dict) else {}
                norm_topics.append(
                    {
                        "id": str(t.get("id") or f"topic-{idx}"),
                        "title": str(t.get("title") or f"{skill_name} Topic {idx}"),
                        "introduction": str(t.get("introduction") or ""),
                        "detailed_explanation": str(t.get("detailed_explanation") or ""),
                        "important_concepts": [str(x) for x in (t.get("important_concepts") or [])][:6],
                        "step_by_step": [str(x) for x in (t.get("step_by_step") or [])][:6],
                        "practical_example": str(t.get("practical_example") or ""),
                        "code_example": {
                            "language": str(ce.get("language") or "python"),
                            "code": str(ce.get("code") or ""),
                            "explanation": str(ce.get("explanation") or ""),
                        },
                        "real_world_applications": [str(x) for x in (t.get("real_world_applications") or [])][:4],
                        "common_mistakes": [str(x) for x in (t.get("common_mistakes") or [])][:4],
                        "revision_notes": [str(x) for x in (t.get("revision_notes") or [])][:5],
                    }
                )
            if norm_topics:
                course_data = {
                    "course_title": str(llm_data.get("course_title") or f"{skill_name} Mastery Course"),
                    "overview": str(llm_data.get("overview") or ""),
                    "topics": norm_topics,
                    "raw_free_resources": llm_data.get("free_resources") or [],
                }
                used_source = provider

    if not course_data:
        course_data = _fallback_text_course(skill_name, target_role, seq)
        course_data["raw_free_resources"] = []

    raw_resources = list(recommended_courses or []) + list(course_data.pop("raw_free_resources", []))
    course_data["free_resources"] = await validate_free_resources(raw_resources, skill_name)
    return course_data, used_source


def _parse_iso8601_duration(iso_dur: str) -> str:
    match = re.match(r"^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$", iso_dur or "")
    if not match:
        return ""
    h = int(match.group(1) or 0)
    m = int(match.group(2) or 0)
    s = int(match.group(3) or 0)
    if h > 0:
        return f"{h}:{m:02d}:{s:02d}"
    return f"{m}:{s:02d}"


def _extract_yt_search_candidates(html_text: str, limit: int = 8) -> List[Dict[str, str]]:
    if not html_text:
        return []
    idx = html_text.find("var ytInitialData = ")
    if idx == -1:
        idx = html_text.find("ytInitialData = ")
    if idx == -1:
        return []
    start = html_text.find("{", idx)
    if start == -1:
        return []
    try:
        data, _ = json.JSONDecoder().raw_decode(html_text, start)
    except Exception:
        return []

    found: List[Dict[str, str]] = []
    seen: set[str] = set()

    def walk(node: Any) -> None:
        if len(found) >= limit * 2:
            return
        if isinstance(node, dict):
            vr = node.get("videoRenderer")
            if isinstance(vr, dict):
                vid = vr.get("videoId")
                dur = ((vr.get("lengthText") or {}).get("simpleText") or "").strip()
                title_runs = (vr.get("title") or {}).get("runs") or []
                title = "".join(str(x.get("text") or "") for x in title_runs).strip()
                owner_runs = (vr.get("ownerText") or {}).get("runs") or []
                channel = "".join(str(x.get("text") or "") for x in owner_runs).strip()
                if vid and dur and title and vid not in seen:
                    seen.add(vid)
                    found.append(
                        {
                            "video_id": str(vid),
                            "title": title,
                            "duration": dur,
                            "channel_title": channel or "YouTube Educator",
                        }
                    )
            for val in node.values():
                walk(val)
        elif isinstance(node, list):
            for val in node:
                walk(val)

    walk(data)
    return found[:limit]


async def _fetch_youtube_public_oembed(
    skill_name: str,
    topic_items: List[Tuple[str, str]],
) -> List[Dict[str, Any]]:
    """
    Live fallback when YOUTUBE_API_KEY is not configured or API quota fails:
    Queries live YouTube search results per topic and validates embeddability
    against YouTube's official /oembed endpoint (200 OK = public & embeddable).
    Never uses hardcoded or fabricated video IDs.
    """
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        ),
        "Accept-Language": "en-US,en;q=0.9",
    }
    collected: List[Dict[str, Any]] = []
    seen_ids: set[str] = set()

    async with httpx.AsyncClient(timeout=8.0, follow_redirects=True, headers=headers) as client:
        for topic_id, topic_title in topic_items:
            query = (
                f"{skill_name} tutorial programming course"
                if topic_title.lower() == skill_name.lower()
                else f"{skill_name} {topic_title} tutorial"
            )
            try:
                resp = await client.get(
                    "https://www.youtube.com/results",
                    params={"search_query": query},
                )
                if resp.status_code != 200:
                    continue
                candidates = _extract_yt_search_candidates(resp.text, limit=5)
                candidates = [c for c in candidates if c["video_id"] not in seen_ids]
                if not candidates:
                    continue

                oembed_checks = await asyncio.gather(
                    *[
                        client.get(
                            "https://www.youtube.com/oembed",
                            params={
                                "url": f"https://www.youtube.com/watch?v={cand['video_id']}",
                                "format": "json",
                            },
                        )
                        for cand in candidates
                    ],
                    return_exceptions=True,
                )

                added_for_topic = 0
                for cand, oe_resp in zip(candidates, oembed_checks):
                    if isinstance(oe_resp, Exception) or oe_resp.status_code != 200:
                        continue
                    vid_id = cand["video_id"]
                    if vid_id in seen_ids:
                        continue
                    try:
                        oe_json = oe_resp.json()
                    except Exception:
                        oe_json = {}
                    seen_ids.add(vid_id)
                    collected.append(
                        {
                            "video_id": vid_id,
                            "title": str(oe_json.get("title") or cand["title"]),
                            "channel_title": str(
                                oe_json.get("author_name") or cand["channel_title"]
                            ),
                            "duration": cand["duration"],
                            "topic_id": topic_id,
                            "topic_title": topic_title,
                        }
                    )
                    added_for_topic += 1
                    if added_for_topic >= 2 or len(collected) >= 8:
                        break
                if len(collected) >= 8:
                    break
            except Exception as exc:
                logger.warning("YouTube public topic lookup failed for '%s': %s", query, exc)
                continue

    return collected


async def fetch_embeddable_youtube_videos(
    skill_name: str,
    topics: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Fetch real, verified embeddable YouTube tutorials.
    Uses YouTube Data API v3 when YOUTUBE_API_KEY is configured, and automatically
    falls back to live YouTube search + official /oembed verification so videos play
    directly inside the Learning page without needing manual API setup.
    Never uses fake or hardcoded video IDs.
    """
    topic_pairs: List[Tuple[str, str]] = [
        (
            str(t.get("id") or f"topic-{idx}"),
            str(t.get("title") or skill_name),
        )
        for idx, t in enumerate((topics or [])[:4], start=1)
    ] or [("topic-1", skill_name)]

    api_key = (settings.YOUTUBE_API_KEY or "").strip()
    collected: List[Dict[str, Any]] = []
    seen_ids: set[str] = set()

    if api_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                for topic_id, topic_title in topic_pairs:
                    query = f"{skill_name} {topic_title} tutorial programming course"
                    search_resp = await client.get(
                        "https://www.googleapis.com/youtube/v3/search",
                        params={
                            "part": "snippet",
                            "q": query,
                            "type": "video",
                            "videoEmbeddable": "true",
                            "videoSyndicated": "true",
                            "safeSearch": "strict",
                            "maxResults": 4,
                            "relevanceLanguage": "en",
                            "key": api_key,
                        },
                    )
                    search_resp.raise_for_status()
                    items = search_resp.json().get("items", [])
                    cand_ids = [
                        it["id"]["videoId"]
                        for it in items
                        if isinstance(it.get("id"), dict)
                        and it["id"].get("videoId")
                        and it["id"]["videoId"] not in seen_ids
                    ]
                    if not cand_ids:
                        continue

                    vid_resp = await client.get(
                        "https://www.googleapis.com/youtube/v3/videos",
                        params={
                            "part": "snippet,contentDetails,status",
                            "id": ",".join(cand_ids),
                            "key": api_key,
                        },
                    )
                    vid_resp.raise_for_status()
                    for v in vid_resp.json().get("items", []):
                        vid_id = v.get("id")
                        status_info = v.get("status") or {}
                        if not vid_id or vid_id in seen_ids:
                            continue
                        if (
                            status_info.get("embeddable") is False
                            or status_info.get("privacyStatus") != "public"
                        ):
                            continue
                        seen_ids.add(vid_id)
                        snippet = v.get("snippet") or {}
                        details = v.get("contentDetails") or {}
                        collected.append(
                            {
                                "video_id": vid_id,
                                "title": str(snippet.get("title") or f"{skill_name} Tutorial"),
                                "channel_title": str(
                                    snippet.get("channelTitle") or "YouTube Educator"
                                ),
                                "duration": _parse_iso8601_duration(details.get("duration") or ""),
                                "topic_id": topic_id,
                                "topic_title": topic_title,
                            }
                        )
                        if len(collected) >= 8:
                            break
                    if len(collected) >= 8:
                        break
        except Exception as exc:
            logger.warning("YouTube Data API v3 failed (%s); falling back to live YouTube oEmbed search.", exc)
            collected = []

    if not collected:
        collected = await _fetch_youtube_public_oembed(skill_name, topic_pairs)

    return {
        "youtube_configured": True,
        "message": (
            ""
            if collected
            else f"No embeddable YouTube tutorials were reachable right now for {skill_name}."
        ),
        "videos": collected,
    }


def _fallback_skill_quiz(skill_name: str, course_content: Dict[str, Any]) -> List[Dict[str, Any]]:
    topics = (course_content or {}).get("topics") or []
    t_titles = [t.get("title") or f"{skill_name} Core Concept" for t in topics]
    concepts = [
        (t.get("important_concepts") or [f"Core {skill_name} principles"])[0]
        for t in topics
    ]
    mistakes = [
        (t.get("common_mistakes") or [f"Skipping validation in {skill_name}"])[0]
        for t in topics
    ]

    topic_1 = t_titles[0] if t_titles else f"{skill_name} Foundations"
    topic_2 = t_titles[1] if len(t_titles) > 1 else f"{skill_name} Implementation"
    concept_1 = concepts[0] if concepts else f"Core {skill_name} principles"
    mistake_1 = mistakes[0] if mistakes else f"Skipping input validation in {skill_name}"

    return [
        {
            "id": 1,
            "question": f"What is the primary focus of the first module '{topic_1}' in this {skill_name} course?",
            "options": [
                f"Mastering fundamentals, architecture, and core workflow of {skill_name}",
                "Bypassing testing and deploying directly without checks",
                "Replacing all source control history",
                "Hardcoding production secrets in client scripts",
            ],
            "correct_index": 0,
            "explanation": f"Topic 1 introduces the foundational workflow and core principles of {skill_name}.",
        },
        {
            "id": 2,
            "question": f"Which key concept was emphasized during your {skill_name} lessons?",
            "options": [
                "Disabling all error logging in production",
                concept_1,
                "Ignoring module boundaries",
                "Deleting regression tests before releases",
            ],
            "correct_index": 1,
            "explanation": f"The course specifically highlights '{concept_1}' as essential to building reliable systems.",
        },
        {
            "id": 3,
            "question": f"Which mistake does the course warn developers to avoid when working with {skill_name}?",
            "options": [
                "Writing unit and integration checks",
                "Reading official vendor documentation",
                mistake_1,
                "Keeping functions small and modular",
            ],
            "correct_index": 2,
            "explanation": f"Avoiding '{mistake_1}' prevents brittle runtime failures in production.",
        },
        {
            "id": 4,
            "question": f"How should you structure a practical {skill_name} implementation as taught in '{topic_2}'?",
            "options": [
                "Combine all business logic, config, and secrets into one untestable file",
                "Validate inputs cleanly, handle edge cases, and verify behavior with tests",
                "Skip documentation and rely only on trial-and-error in production",
                "Use unverified random third-party snippets without review",
            ],
            "correct_index": 1,
            "explanation": "Every lesson sequence stresses clean input validation, error handling, and verification.",
        },
        {
            "id": 5,
            "question": f"Before unlocking the next skill after {skill_name}, what is the minimum required quiz score?",
            "options": [
                "25%",
                "50%",
                "75%",
                "100% on the first attempt only",
            ],
            "correct_index": 2,
            "explanation": "Sequential mastery requires at least 75% on the skill quiz, with unlimited retakes allowed.",
        },
        {
            "id": 6,
            "question": f"What is a recommended real-world application of {skill_name} covered in your study notes?",
            "options": [
                f"Supporting reliable production features and team engineering workflows using {skill_name}",
                "Avoiding version control altogether",
                "Disabling authentication checks on endpoints",
                "Storing raw binary archives inside realtime JSON nodes",
            ],
            "correct_index": 0,
            "explanation": f"{skill_name} strengthens production reliability and maintainability in real team systems.",
        },
    ]


async def generate_skill_quiz(
    skill_name: str,
    course_content: Dict[str, Any],
) -> Tuple[List[Dict[str, Any]], str]:
    provider, _ = get_ai_status_message()
    topics_summary = [
        {
            "title": t.get("title"),
            "concepts": (t.get("important_concepts") or [])[:3],
            "mistakes": (t.get("common_mistakes") or [])[:2],
        }
        for t in ((course_content or {}).get("topics") or [])[:4]
    ]

    if provider != "local_fallback":
        prompt = (
            f"Create an assessment quiz for '{skill_name}' based strictly on this course content: {topics_summary}.\n"
            "Requirements:\n"
            "- Generate EXACTLY 6 multiple-choice questions.\n"
            "- Each question must have EXACTLY 4 options.\n"
            "- Only ONE option is correct (correct_index integer 0, 1, 2, or 3).\n"
            "- Include a concise 1-2 sentence explanation for why the correct answer is right.\n"
            'Return strict JSON: {"questions": [{"question": str, "options": [str, str, str, str], "correct_index": int, "explanation": str}]}'
        )
        llm_data = await _call_llm_json(prompt)
        raw_qs = (
            llm_data
            if isinstance(llm_data, list)
            else (llm_data.get("questions") if isinstance(llm_data, dict) else None)
        )
        if isinstance(raw_qs, list) and len(raw_qs) >= 5:
            valid_qs = []
            for idx, q in enumerate(raw_qs[:6], start=1):
                if not isinstance(q, dict):
                    continue
                opts = [str(o).strip() for o in (q.get("options") or []) if str(o).strip()]
                c_idx = q.get("correct_index")
                if (
                    isinstance(q.get("question"), str)
                    and len(opts) == 4
                    and isinstance(c_idx, int)
                    and 0 <= c_idx <= 3
                ):
                    valid_qs.append(
                        {
                            "id": idx,
                            "question": q["question"].strip(),
                            "options": opts,
                            "correct_index": c_idx,
                            "explanation": str(q.get("explanation") or "Refer back to the course lesson notes."),
                        }
                    )
            if len(valid_qs) >= 5:
                return valid_qs, provider

    return _fallback_skill_quiz(skill_name, course_content), "local_fallback"


def grade_skill_quiz(
    questions_payload: List[Dict[str, Any]],
    user_answers: List[int],
) -> Dict[str, Any]:
    total = len(questions_payload)
    if total == 0:
        return {
            "score_percentage": 0.0,
            "passed": False,
            "correct_count": 0,
            "total_questions": 0,
            "results": [],
        }

    correct_count = 0
    detailed = []
    for idx, q in enumerate(questions_payload):
        selected = user_answers[idx] if idx < len(user_answers) else -1
        correct_idx = int(q["correct_index"])
        is_correct = selected == correct_idx
        if is_correct:
            correct_count += 1
        detailed.append(
            {
                "question_id": q.get("id", idx + 1),
                "question": q["question"],
                "options": q["options"],
                "selected_index": selected,
                "correct_index": correct_idx,
                "is_correct": is_correct,
                "explanation": q.get("explanation") or "",
            }
        )

    score_pct = round((correct_count / total) * 100.0, 1)
    passed = score_pct >= PASSING_QUIZ_PERCENTAGE
    return {
        "score_percentage": score_pct,
        "passed": passed,
        "correct_count": correct_count,
        "total_questions": total,
        "results": detailed,
    }
