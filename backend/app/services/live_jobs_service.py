import html
import logging
import re
from html.parser import HTMLParser
from typing import Any, Dict, List
from urllib.parse import quote_plus

import httpx
from sqlalchemy.orm import Session

from app.database.init_db import rebuild_job_embeddings_and_faiss
from app.models.models import Job
from app.schemas.schemas import JobOut, JobSearchLink
from app.services.resume_parser import extract_skills_with_categories

logger = logging.getLogger(__name__)


class _HTMLTextExtractor(HTMLParser):
    def __init__(self):
        super().__init__()
        self._parts: List[str] = []

    def handle_data(self, data: str) -> None:
        if data:
            self._parts.append(data)

    def get_text(self) -> str:
        raw = html.unescape(" ".join(self._parts))
        return re.sub(r"\s+", " ", raw).strip()


def _strip_html(raw_html: str) -> str:
    parser = _HTMLTextExtractor()
    parser.feed(raw_html or "")
    parser.close()
    return parser.get_text()


def _infer_role_category(title: str, skills: List[str]) -> str:
    t = (title or "").lower()
    sk_lower = {s.lower() for s in skills}
    if any(k in t for k in ["generative ai", "genai", "llm", "rag", "prompt"]):
        return "Generative AI & LLM Engineer"
    if any(k in t for k in ["machine learning", "ml ", "ai ", "nlp", "deep learning", "data scientist"]):
        return "Machine Learning Engineer"
    if any(k in t for k in ["cybersecurity", "security analyst", "soc ", "infosec"]):
        return "Cybersecurity Analyst"
    if any(k in t for k in ["devops", "sre", "cloud engineer", "kubernetes", "infrastructure"]):
        return "DevOps & Cloud Engineer"
    if any(k in t for k in ["data engineer", "etl", "airflow", "spark"]):
        return "Data Engineer"
    if any(k in t for k in ["data analyst", "analytics", "business intelligence", "bi "]):
        return "Data Analyst"
    if any(k in t for k in ["vlsi", "rtl", "fpga", "asic", "verilog"]):
        return "VLSI Design Engineer"
    if any(k in t for k in ["embedded", "firmware", "stm32", "microcontroller", "rtos"]):
        return "Embedded Systems Engineer"
    if any(k in t for k in ["iot", "internet of things"]):
        return "IoT & Firmware Engineer"
    if any(k in t for k in ["rf ", "telecom", "5g", "wireless", "antenna"]):
        return "RF & Telecom Engineer"
    if any(k in t for k in ["robotics", "mechatronics", "ros"]):
        return "Robotics & Mechatronics Engineer"
    if any(k in t for k in ["ev ", "battery", "powertrain", "bms"]):
        return "EV Powertrain & Battery Engineer"
    if any(k in t for k in ["fea", "cfd", "simulation", "ansys"]):
        return "CAE & Simulation Engineer (FEA/CFD)"
    if any(k in t for k in ["mechanical", "cad", "solidworks", "autocad", "catia"]):
        return "Mechanical Design Engineer (CAD)"
    if any(k in t for k in ["plc", "scada", "automation engineer"]):
        return "Automation & PLC Engineer"
    if "python" in t or ("python" in sk_lower and "fastapi" in sk_lower):
        return "Python Developer"
    if "java" in t and "javascript" not in t:
        return "Java Developer"
    if any(k in t for k in ["full stack", "fullstack", "full-stack"]):
        return "Full Stack Developer"
    if any(k in t for k in ["frontend", "front-end", "react", "angular", "vue", "ui engineer"]):
        return "Frontend Developer"
    if any(k in t for k in ["backend", "back-end", "api", "platform"]):
        return "Backend Developer"
    return "Software Engineer"


def _is_tech_relevant(title: str, extracted_skills: List[str], tags: List[str]) -> bool:
    if len(extracted_skills) >= 2:
        return True
    t = (title or "").lower()
    tech_keywords = [
        "software", "developer", "engineer", "python", "java", "react", "frontend",
        "backend", "full stack", "fullstack", "data", "machine learning", "ai",
        "devops", "cloud", "qa", "intern", "analyst", "node", "typescript",
        "embedded", "firmware", "vlsi", "fpga", "mechanical", "cad", "robotics",
        "electronics", "automation", "plc", "security",
    ]
    return any(k in t for k in tech_keywords) or len(tags) >= 2


def build_job_search_links(title: str, location: str = "") -> List[JobSearchLink]:
    """Build external job-board search links (explicitly marked as search links, never direct applications)."""
    clean_title = re.sub(r"\([^)]*\)", "", title or "").strip() or (title or "Software Engineer")
    clean_loc = re.sub(r"\([^)]*\)", "", location or "").strip()
    if clean_loc.lower() in {"not specified", "anywhere", ""}:
        clean_loc = "India"

    q = quote_plus(clean_title)
    loc_q = quote_plus(clean_loc)
    slug = re.sub(r"[^a-z0-9]+", "-", clean_title.lower()).strip("-") or "software-engineer"
    internshala_path = "internships" if "intern" in clean_title.lower() else "jobs"

    return [
        JobSearchLink(
            portal="LinkedIn",
            label="Search on LinkedIn",
            url=f"https://www.linkedin.com/jobs/search/?keywords={q}&location={loc_q}",
            is_search_link=True,
        ),
        JobSearchLink(
            portal="Internshala",
            label="Search on Internshala",
            url=f"https://internshala.com/{internshala_path}/keywords-{slug}",
            is_search_link=True,
        ),
        JobSearchLink(
            portal="Naukri",
            label="Search on Naukri",
            url=f"https://www.naukri.com/{slug}-jobs",
            is_search_link=True,
        ),
        JobSearchLink(
            portal="Indeed",
            label="Search on Indeed",
            url=f"https://in.indeed.com/jobs?q={q}&l={loc_q}",
            is_search_link=True,
        ),
    ]


def serialize_job(job: Job) -> JobOut:
    """Serialize a Job ORM instance with honest direct apply_url (when genuine) + external search links."""
    base = JobOut.model_validate(job)
    base.search_links = build_job_search_links(job.title, job.location or "")
    return base


def get_verified_career_portals() -> List[Dict[str, str]]:
    """Verified external career, tech-hiring, and internship portals (never fabricated job URLs)."""
    return [
        {
            "name": "LinkedIn Jobs",
            "category": "Searchable Job Board",
            "url": "https://www.linkedin.com/jobs/",
            "access_mode": "External Search Portal",
            "description": "Search live software, data, and engineering roles globally and across India by role, skills, and company.",
        },
        {
            "name": "Internshala",
            "category": "Internships & Fresher Jobs",
            "url": "https://internshala.com/",
            "access_mode": "External Search Portal",
            "description": "Popular Indian platform for student internships and fresher technical job openings.",
        },
        {
            "name": "Naukri",
            "category": "India Job Portal",
            "url": "https://www.naukri.com/",
            "access_mode": "External Search Portal",
            "description": "India's largest job board covering entry-level to senior engineering openings across Bengaluru, Hyderabad, Pune, and remote.",
        },
        {
            "name": "Indeed",
            "category": "Global & India Job Search",
            "url": "https://www.indeed.com/",
            "access_mode": "External Search Portal",
            "description": "Job search aggregator indexing company career pages and job listings worldwide.",
        },
        {
            "name": "Foundit",
            "category": "India & APAC Job Board",
            "url": "https://www.foundit.in/",
            "access_mode": "Official Web Portal",
            "description": "Formerly Monster India — career portal for IT, software engineering, and graduate hiring in India.",
        },
        {
            "name": "Freshersworld",
            "category": "Fresher & Campus Hiring",
            "url": "https://www.freshersworld.com/",
            "access_mode": "Official Web Portal",
            "description": "Focused on fresh graduates, entry-level IT jobs, off-campus drives, and internships in India.",
        },
        {
            "name": "Cutshort",
            "category": "Tech & Startup Hiring",
            "url": "https://cutshort.io/",
            "access_mode": "Official Web Portal",
            "description": "AI-assisted tech hiring platform connecting software developers with Indian and global startups.",
        },
        {
            "name": "Instahyre",
            "category": "Curated Tech Hiring",
            "url": "https://www.instahyre.com/",
            "access_mode": "Official Web Portal",
            "description": "Curated tech recruitment platform used by product companies and high-growth startups in India.",
        },
        {
            "name": "Hirist",
            "category": "Tech & Engineering Jobs",
            "url": "https://www.hirist.com/",
            "access_mode": "Official Web Portal",
            "description": "Specialized Indian job portal for Python, Java, Backend, Frontend, Data Science, and ML engineers.",
        },
        {
            "name": "Shine",
            "category": "India Job Portal",
            "url": "https://www.shine.com/",
            "access_mode": "Official Web Portal",
            "description": "Indian career and recruitment portal spanning software development, analytics, and IT services.",
        },
        {
            "name": "TimesJobs",
            "category": "India Job Portal",
            "url": "https://www.timesjobs.com/",
            "access_mode": "Official Web Portal",
            "description": "Established Indian job board featuring enterprise IT and fresher roles.",
        },
        {
            "name": "National Career Service (NCS)",
            "category": "Government Jobs & Careers",
            "url": "https://www.ncs.gov.in/",
            "access_mode": "Official Web Portal",
            "description": "Ministry of Labour & Employment portal for verified India jobs, skill programs, and career counseling.",
        },
        {
            "name": "AICTE Internship Portal",
            "category": "Government Internships (India)",
            "url": "https://internship.aicte-india.org/",
            "access_mode": "Official Web Portal",
            "description": "Official Government of India / AICTE portal for verified technical internships across India.",
        },
        {
            "name": "Wellfound",
            "category": "Startups & Remote Tech",
            "url": "https://wellfound.com/",
            "access_mode": "Official Web Portal",
            "description": "Global startup hiring platform (formerly AngelList Talent) for software engineers and AI/ML roles.",
        },
        {
            "name": "Remotive Remote Tech Jobs",
            "category": "Live Synced Feed",
            "url": "https://remotive.com/remote-jobs/software-dev",
            "access_mode": "Live Public JSON API",
            "description": "Public remote software and data engineering job feed synced directly into AI Job Recommendation System with original apply URLs.",
        },
        {
            "name": "Arbeitnow Job Board",
            "category": "Live Synced Feed",
            "url": "https://www.arbeitnow.com/",
            "access_mode": "Live Public JSON API",
            "description": "Open engineering & tech job board API synced directly into AI Job Recommendation System with original apply URLs.",
        },
        {
            "name": "Jobicy Remote Jobs",
            "category": "Live Synced Feed",
            "url": "https://jobicy.com/jobs-remote-software-development",
            "access_mode": "Live Public JSON API",
            "description": "Public remote engineering & tech job API synced into AI Job Recommendation System with direct posting links.",
        },
        {
            "name": "RemoteOK",
            "category": "Live Synced Feed",
            "url": "https://remoteok.com/",
            "access_mode": "Live Public JSON API",
            "description": "Open remote tech & startup job board feed synced with verified direct apply URLs.",
        },
        {
            "name": "Himalayas Remote Jobs",
            "category": "Live Synced Feed",
            "url": "https://himalayas.app/jobs",
            "access_mode": "Live Public JSON API",
            "description": "Public global remote tech jobs API synced with direct employer application links.",
        },
    ]


def _format_salary_range(min_sal: Any, max_sal: Any, currency: str = "USD") -> str:
    try:
        lo = int(float(min_sal)) if min_sal not in (None, "", 0) else 0
        hi = int(float(max_sal)) if max_sal not in (None, "", 0) else 0
    except (TypeError, ValueError):
        return ""
    cur = (currency or "USD").strip().upper()[:8]
    if lo and hi:
        return f"{cur} {lo:,} - {hi:,}"[:100]
    if lo:
        return f"From {cur} {lo:,}"[:100]
    if hi:
        return f"Up to {cur} {hi:,}"[:100]
    return ""


def _build_live_job_record(
    *,
    external_id: str,
    title: str,
    company: str,
    location: str,
    employment_type: str,
    experience_level: str,
    salary_range: str,
    raw_description: str,
    tags: List[str],
    apply_url: str | None,
    source_name: str,
) -> Dict[str, Any] | None:
    clean_title = (title or "").strip()
    clean_url = (apply_url or "").strip()
    if not clean_title or not clean_url.startswith(("http://", "https://")):
        return None
    desc_text = _strip_html(raw_description or "")
    clean_tags = [str(t).strip() for t in tags if str(t).strip()]
    extracted, _ = extract_skills_with_categories(
        f"{clean_title} {' '.join(clean_tags)} {desc_text[:3000]}"
    )
    skill_names = [s["skill_name"] for s in extracted]
    if not _is_tech_relevant(clean_title, skill_names, clean_tags):
        return None
    req_skills = skill_names[:8] if skill_names else clean_tags[:6]
    if not req_skills:
        return None
    return {
        "external_id": external_id[:100],
        "title": clean_title[:200],
        "role_category": _infer_role_category(clean_title, req_skills),
        "company": (company or f"{source_name.title()} Employer").strip()[:150],
        "location": (location or "Remote").strip()[:150],
        "experience_level": (experience_level or "Not specified").strip()[:80],
        "employment_type": (employment_type or "Full-time").replace("_", " ").title()[:80],
        "salary_range": (salary_range or "").strip()[:100],
        "description": desc_text[:2500] or clean_title,
        "required_skills": req_skills,
        "preferred_skills": [t for t in clean_tags if t not in req_skills][:5],
        "apply_url": clean_url[:500],
        "source_name": source_name,
    }


async def sync_live_jobs_from_providers(db: Session, limit_per_provider: int = 25) -> Dict[str, Any]:
    """Fetch real, original job listings from open public JSON APIs and index them in FAISS."""
    fetched_records: List[Dict[str, Any]] = []
    provider_counts: Dict[str, int] = {
        "remotive": 0,
        "arbeitnow": 0,
        "jobicy": 0,
        "remoteok": 0,
        "himalayas": 0,
    }
    errors: List[str] = []

    headers = {"User-Agent": "AI-Career-Navigator/1.0"}
    async with httpx.AsyncClient(timeout=15.0, follow_redirects=True, headers=headers) as client:
        # 1. Remotive (software-dev + data categories)
        for cat in ("software-dev", "data"):
            try:
                resp = await client.get(
                    f"https://remotive.com/api/remote-jobs?category={cat}&limit={limit_per_provider}"
                )
                resp.raise_for_status()
                for item in resp.json().get("jobs", []):
                    rec = _build_live_job_record(
                        external_id=f"remotive-{item['id']}",
                        title=item.get("title") or "",
                        company=item.get("company_name") or "Remotive Employer",
                        location=item.get("candidate_required_location") or "Remote",
                        employment_type=item.get("job_type") or "Full-time",
                        experience_level="Not specified",
                        salary_range=item.get("salary") or "",
                        raw_description=item.get("description") or "",
                        tags=item.get("tags") or [],
                        apply_url=item.get("url"),
                        source_name="remotive",
                    )
                    if rec:
                        fetched_records.append(rec)
                        provider_counts["remotive"] += 1
            except Exception as exc:
                logger.warning("Remotive fetch (%s) failed: %s", cat, exc)
                errors.append(f"Remotive ({cat}): {exc}")

        # 2. Arbeitnow public job board
        try:
            resp = await client.get("https://www.arbeitnow.com/api/job-board-api")
            resp.raise_for_status()
            added_arb = 0
            for item in resp.json().get("data", []):
                if added_arb >= limit_per_provider:
                    break
                loc = (item.get("location") or "Remote").strip()
                if item.get("remote") and "remote" not in loc.lower():
                    loc = f"{loc} (Remote)"
                job_types = item.get("job_types") or ["Full-time"]
                rec = _build_live_job_record(
                    external_id=f"arbeitnow-{item['slug']}",
                    title=item.get("title") or "",
                    company=item.get("company_name") or "Arbeitnow Employer",
                    location=loc,
                    employment_type=str(job_types[0]) if job_types else "Full-time",
                    experience_level="Not specified",
                    salary_range="",
                    raw_description=item.get("description") or "",
                    tags=item.get("tags") or [],
                    apply_url=item.get("url"),
                    source_name="arbeitnow",
                )
                if rec:
                    fetched_records.append(rec)
                    added_arb += 1
                    provider_counts["arbeitnow"] += 1
        except Exception as exc:
            logger.warning("Arbeitnow fetch failed: %s", exc)
            errors.append(f"Arbeitnow: {exc}")

        # 3. Jobicy public remote jobs API
        try:
            resp = await client.get(
                f"https://jobicy.com/api/v2/remote-jobs?count={min(50, max(20, limit_per_provider))}"
            )
            resp.raise_for_status()
            added_jobicy = 0
            for item in resp.json().get("jobs", []):
                if added_jobicy >= limit_per_provider:
                    break
                job_types = item.get("jobType") or ["Full-Time"]
                industries = item.get("jobIndustry") or []
                rec = _build_live_job_record(
                    external_id=f"jobicy-{item['id']}",
                    title=item.get("jobTitle") or "",
                    company=item.get("companyName") or "Jobicy Employer",
                    location=item.get("jobGeo") or "Remote",
                    employment_type=str(job_types[0]) if isinstance(job_types, list) and job_types else str(job_types),
                    experience_level=item.get("jobLevel") or "Not specified",
                    salary_range="",
                    raw_description=item.get("jobDescription") or item.get("jobExcerpt") or "",
                    tags=industries if isinstance(industries, list) else [str(industries)],
                    apply_url=item.get("url"),
                    source_name="jobicy",
                )
                if rec:
                    fetched_records.append(rec)
                    added_jobicy += 1
                    provider_counts["jobicy"] += 1
        except Exception as exc:
            logger.warning("Jobicy fetch failed: %s", exc)
            errors.append(f"Jobicy: {exc}")

        # 4. RemoteOK public API (first element is legal notice metadata)
        try:
            resp = await client.get("https://remoteok.com/api")
            resp.raise_for_status()
            added_rok = 0
            for item in resp.json():
                if not isinstance(item, dict) or not item.get("id") or not item.get("position"):
                    continue
                if added_rok >= limit_per_provider:
                    break
                rec = _build_live_job_record(
                    external_id=f"remoteok-{item['id']}",
                    title=item.get("position") or "",
                    company=item.get("company") or "RemoteOK Employer",
                    location=item.get("location") or "Remote",
                    employment_type="Full-time",
                    experience_level="Not specified",
                    salary_range=_format_salary_range(item.get("salary_min"), item.get("salary_max")),
                    raw_description=item.get("description") or "",
                    tags=item.get("tags") or [],
                    apply_url=item.get("apply_url") or item.get("url"),
                    source_name="remoteok",
                )
                if rec:
                    fetched_records.append(rec)
                    added_rok += 1
                    provider_counts["remoteok"] += 1
        except Exception as exc:
            logger.warning("RemoteOK fetch failed: %s", exc)
            errors.append(f"RemoteOK: {exc}")

        # 5. Himalayas public remote jobs API
        try:
            resp = await client.get(
                f"https://himalayas.app/jobs/api?limit={min(50, max(20, limit_per_provider))}"
            )
            resp.raise_for_status()
            added_him = 0
            for item in resp.json().get("jobs", []):
                if added_him >= limit_per_provider:
                    break
                locs = item.get("locationRestrictions") or []
                loc_str = ", ".join(locs[:3]) if locs else "Remote (Worldwide)"
                seniority = item.get("seniority") or []
                raw_guid = str(item.get("guid") or item.get("applicationLink") or item.get("title") or "")
                slug_part = re.sub(r"[^a-zA-Z0-9-]+", "-", raw_guid.rstrip("/").split("/")[-1]).strip("-")
                rec = _build_live_job_record(
                    external_id=f"himalayas-{slug_part or added_him}",
                    title=item.get("title") or "",
                    company=item.get("companyName") or "Himalayas Employer",
                    location=loc_str,
                    employment_type=item.get("employmentType") or "Full-time",
                    experience_level=str(seniority[0]) if isinstance(seniority, list) and seniority else "Not specified",
                    salary_range=_format_salary_range(
                        item.get("minSalary"),
                        item.get("maxSalary"),
                        item.get("currency") or "USD",
                    ),
                    raw_description=item.get("description") or item.get("excerpt") or "",
                    tags=(item.get("categories") or []) + (item.get("parentCategories") or []),
                    apply_url=item.get("applicationLink") or item.get("guid"),
                    source_name="himalayas",
                )
                if rec:
                    fetched_records.append(rec)
                    added_him += 1
                    provider_counts["himalayas"] += 1
        except Exception as exc:
            logger.warning("Himalayas fetch failed: %s", exc)
            errors.append(f"Himalayas: {exc}")

    inserted = 0
    updated = 0
    seen_ext = set()
    for rec in fetched_records:
        ext_id = rec["external_id"]
        if ext_id in seen_ext:
            continue
        seen_ext.add(ext_id)
        existing = db.query(Job).filter(Job.external_id == ext_id).first()
        if existing:
            existing.title = rec["title"]
            existing.role_category = rec["role_category"]
            existing.company = rec["company"]
            existing.location = rec["location"]
            existing.employment_type = rec["employment_type"]
            existing.salary_range = rec["salary_range"]
            existing.description = rec["description"]
            existing.required_skills = rec["required_skills"]
            existing.preferred_skills = rec["preferred_skills"]
            existing.apply_url = rec["apply_url"]
            existing.source_name = rec["source_name"]
            existing.is_sample = False
            updated += 1
        else:
            db.add(
                Job(
                    external_id=ext_id,
                    title=rec["title"],
                    role_category=rec["role_category"],
                    company=rec["company"],
                    location=rec["location"],
                    experience_level=rec["experience_level"],
                    employment_type=rec["employment_type"],
                    salary_range=rec["salary_range"],
                    description=rec["description"],
                    required_skills=rec["required_skills"],
                    preferred_skills=rec["preferred_skills"],
                    apply_url=rec["apply_url"],
                    source_name=rec["source_name"],
                    is_sample=False,
                )
            )
            inserted += 1

    db.commit()
    total_indexed = rebuild_job_embeddings_and_faiss(db)
    return {
        "inserted": inserted,
        "updated": updated,
        "provider_counts": provider_counts,
        "total_jobs_indexed": total_indexed,
        "errors": errors,
    }
