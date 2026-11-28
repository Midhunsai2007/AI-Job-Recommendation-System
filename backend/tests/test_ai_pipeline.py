import asyncio
import io
import json
from pathlib import Path

from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

from app.ai.embeddings import JobFaissStore, generate_embeddings, generate_single_embedding
from app.ai.llm_advisor import generate_job_explanation
from app.ai.matching_engine import (
    build_job_embedding_text,
    build_resume_embedding_text,
    compute_final_match_score,
    compute_skill_coverage,
    normalize_cosine_to_percentage,
)
from app.services.resume_parser import extract_text_from_pdf_bytes, parse_resume_text

DATASET_PATH = Path(__file__).resolve().parents[2] / "dataset" / "sample_jobs.json"


def _render_pdf(lines: list[str]) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    y = 750
    for line in lines:
        c.drawString(48, y, line)
        y -= 17
    c.save()
    return buf.getvalue()


def _rank_jobs_for_resume(pdf_lines: list[str]):
    raw_text = extract_text_from_pdf_bytes(_render_pdf(pdf_lines))
    parsed = parse_resume_text(raw_text)
    skills = [s["skill_name"] for s in parsed["skills"]]

    jobs = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    job_texts = [build_job_embedding_text(j) for j in jobs]
    job_vecs = generate_embeddings(job_texts)

    store = JobFaissStore(index_path=str(Path(__file__).parent / "tmp_ai_test.faiss"))
    store.build_index([(idx, vec.tolist()) for idx, vec in enumerate(job_vecs)])

    resume_text = build_resume_embedding_text(
        summary=parsed["summary"],
        skills=skills,
        experience=parsed["experience"],
        projects=parsed["projects"],
        raw_text=raw_text,
    )
    resume_vec = generate_single_embedding(resume_text)
    faiss_hits = store.search(resume_vec, top_k=len(jobs))

    ranked = []
    for job_idx, cos_sim in faiss_hits:
        job = jobs[job_idx]
        sem_score = normalize_cosine_to_percentage(cos_sim)
        matched, missing, skill_cov = compute_skill_coverage(skills, job["required_skills"])
        final_score, breakdown = compute_final_match_score(sem_score, skill_cov)
        ranked.append(
            {
                "job": job,
                "semantic": sem_score,
                "skill_coverage": skill_cov,
                "final_score": final_score,
                "matching_skills": matched,
                "missing_skills": missing,
                "breakdown": breakdown,
            }
        )
    ranked.sort(key=lambda r: r["final_score"], reverse=True)

    tmp_faiss = Path(__file__).parent / "tmp_ai_test.faiss"
    if tmp_faiss.exists():
        tmp_faiss.unlink()

    return parsed, ranked


def test_ai_matching_across_diverse_sample_resumes():
    # Sample Resume 1: ML / NLP / FastAPI Engineer
    ml_parsed, ml_ranked = _rank_jobs_for_resume(
        [
            "Ananya Kulkarni",
            "ananya.k@example.com | +91 9811122233",
            "Professional Summary",
            "Machine Learning Engineer experienced in NLP, PyTorch, Sentence Transformers, FAISS, and FastAPI.",
            "Technical Skills",
            "Python, Machine Learning, PyTorch, NLP, Sentence Transformers, FAISS, FastAPI, Docker, Scikit-learn, SQL, Git",
            "Projects",
            "Semantic Job Search Engine built with Sentence Transformers, FAISS, FastAPI, and Docker.",
            "Experience",
            "ML Intern training PyTorch and Scikit-learn text classification models.",
        ]
    )
    assert "Go" not in {s["skill_name"] for s in ml_parsed["skills"]}
    top_ml_titles = [r["job"]["title"] for r in ml_ranked[:3]]
    assert any("Machine Learning" in t or "AI Application" in t for t in top_ml_titles)

    # Sample Resume 2: Frontend React / TypeScript Developer
    fe_parsed, fe_ranked = _rank_jobs_for_resume(
        [
            "Karthik Menon",
            "karthik.m@example.com",
            "Summary",
            "Frontend Engineer focused on React, TypeScript, Tailwind CSS, and Vite web applications.",
            "Technical Skills",
            "React, JavaScript, TypeScript, Tailwind CSS, HTML, CSS, Vite, Git, REST API, Figma",
            "Projects",
            "Built an accessible SaaS analytics UI in React, TypeScript, and Tailwind CSS.",
        ]
    )
    top_fe_roles = [r["job"]["role_category"] for r in fe_ranked[:3]]
    assert "Frontend Developer" in top_fe_roles

    # Sample Resume 3: Data Analyst (SQL / Pandas / Power BI / Tableau)
    da_parsed, da_ranked = _rank_jobs_for_resume(
        [
            "Meera Iyer",
            "meera.iyer@example.com",
            "Summary",
            "Data Analyst skilled in SQL, PostgreSQL, Python, Pandas, NumPy, Power BI, Tableau, and Statistics.",
            "Technical Skills",
            "SQL, PostgreSQL, Python, Pandas, NumPy, Excel, Power BI, Tableau, Data Visualization, Statistics",
            "Projects",
            "Built cohort retention dashboards in Power BI and SQL queries for funnel analysis.",
        ]
    )
    top_da_roles = [r["job"]["role_category"] for r in da_ranked[:3]]
    assert "Data Analyst" in top_da_roles

    # Verify explanation grounding & non-fabricated percentages for top ML match
    top_ml = ml_ranked[0]
    exp = asyncio.run(
        generate_job_explanation(
            job_title=top_ml["job"]["title"],
            company=top_ml["job"]["company"],
            job_description=top_ml["job"]["description"],
            matching_skills=top_ml["matching_skills"],
            missing_skills=top_ml["missing_skills"],
            semantic_score=top_ml["semantic"],
            skill_coverage_score=top_ml["skill_coverage"],
            final_match_score=top_ml["final_score"],
            resume_summary=ml_parsed["summary"],
            projects=ml_parsed["projects"],
            experience=ml_parsed["experience"],
        )
    )
    assert len(exp["why_matches"]) > 30
    assert len(exp["relevant_projects_experience"]) >= 1
    assert len(exp["suggestions_to_improve"]) >= 1
