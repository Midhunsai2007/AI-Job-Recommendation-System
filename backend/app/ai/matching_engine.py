from typing import Any, Dict, List, Tuple

from app.config import get_settings

settings = get_settings()

TARGET_ROLES: Dict[str, List[str]] = {
    # Software, AI & Cloud
    "Software Engineer": ["Python", "Java", "Data Structures", "Algorithms", "SQL", "Git", "REST API", "Docker"],
    "Python Developer": ["Python", "FastAPI", "Django", "SQL", "PostgreSQL", "REST API", "Pytest", "Docker", "Git"],
    "Java Developer": ["Java", "Spring Boot", "Microservices", "SQL", "PostgreSQL", "REST API", "JUnit", "Maven", "Git"],
    "Backend Developer": ["Python", "Node.js", "FastAPI", "PostgreSQL", "SQL", "REST API", "Redis", "Docker", "AWS"],
    "Frontend Developer": ["React", "JavaScript", "TypeScript", "Tailwind CSS", "HTML", "CSS", "Vite", "Git", "REST API"],
    "Full Stack Developer": ["React", "JavaScript", "TypeScript", "Python", "FastAPI", "Node.js", "PostgreSQL", "Docker", "Git"],
    "Data Analyst": ["SQL", "Python", "Pandas", "NumPy", "Excel", "Power BI", "Tableau", "Data Visualization", "Statistics"],
    "Machine Learning Engineer": ["Python", "Machine Learning", "PyTorch", "Scikit-learn", "NLP", "Sentence Transformers", "FAISS", "FastAPI", "Docker"],
    "Generative AI & LLM Engineer": ["Python", "Generative AI", "LLM", "RAG", "LangChain", "FAISS", "FastAPI", "PyTorch", "Docker"],
    "DevOps & Cloud Engineer": ["AWS", "Docker", "Kubernetes", "Terraform", "CI/CD", "Linux", "Git", "Python", "Bash"],
    "Data Engineer": ["Python", "SQL", "PostgreSQL", "Airflow", "Spark", "Kafka", "AWS", "Docker", "Git"],
    "Cybersecurity Analyst": ["Cybersecurity", "Network Security", "Linux", "Python", "Bash", "AWS", "SQL", "Git"],
    # ECE (Electronics & Communication Engineering)
    "Embedded Systems Engineer": ["Embedded C", "C", "C++", "STM32", "ARM Cortex", "RTOS", "I2C", "SPI", "UART", "Git"],
    "VLSI Design Engineer": ["Verilog", "SystemVerilog", "VHDL", "RTL Design", "FPGA", "Vivado", "Cadence", "Linux", "Python"],
    "IoT & Firmware Engineer": ["Embedded C", "C", "Python", "IoT", "Arduino", "Raspberry Pi", "RTOS", "I2C", "SPI", "UART"],
    "RF & Telecom Engineer": ["RF Engineering", "Signal Processing", "MATLAB", "Simulink", "Python", "LTspice", "Linux"],
    "Signal Processing & MATLAB Engineer": ["MATLAB", "Simulink", "Signal Processing", "Python", "C++", "Algorithms", "Control Systems"],
    # Mechanical, EV & Automation Engineering
    "Mechanical Design Engineer (CAD)": ["SolidWorks", "AutoCAD", "CATIA", "GD&T", "Creo", "Fusion 360", "ANSYS", "Thermodynamics"],
    "CAE & Simulation Engineer (FEA/CFD)": ["ANSYS", "FEA", "CFD", "SolidWorks", "CATIA", "Fluid Mechanics", "Thermodynamics", "MATLAB"],
    "Robotics & Mechatronics Engineer": ["Robotics", "ROS", "C++", "Python", "Control Systems", "Embedded C", "MATLAB", "SolidWorks", "Linux"],
    "EV Powertrain & Battery Engineer": ["EV Powertrain", "MATLAB", "Simulink", "CAN Bus", "Control Systems", "Embedded C", "Thermodynamics", "ANSYS"],
    "Manufacturing & Quality Engineer": ["AutoCAD", "SolidWorks", "GD&T", "CNC", "Six Sigma", "Excel", "Statistics"],
    "Automation & PLC Engineer": ["PLC", "SCADA", "Control Systems", "AutoCAD", "IoT", "Python", "Linux"],
}

ROLE_CATEGORIES: Dict[str, str] = {
    "Software Engineer": "Software & AI",
    "Python Developer": "Software & AI",
    "Java Developer": "Software & AI",
    "Backend Developer": "Software & AI",
    "Frontend Developer": "Software & AI",
    "Full Stack Developer": "Software & AI",
    "Data Analyst": "Software & AI",
    "Machine Learning Engineer": "Software & AI",
    "Generative AI & LLM Engineer": "Trending AI & Cloud",
    "DevOps & Cloud Engineer": "Trending AI & Cloud",
    "Data Engineer": "Trending AI & Cloud",
    "Cybersecurity Analyst": "Trending AI & Cloud",
    "Embedded Systems Engineer": "ECE & Hardware",
    "VLSI Design Engineer": "ECE & Hardware",
    "IoT & Firmware Engineer": "ECE & Hardware",
    "RF & Telecom Engineer": "ECE & Hardware",
    "Signal Processing & MATLAB Engineer": "ECE & Hardware",
    "Mechanical Design Engineer (CAD)": "Mechanical & EV",
    "CAE & Simulation Engineer (FEA/CFD)": "Mechanical & EV",
    "Robotics & Mechatronics Engineer": "Mechanical & EV",
    "EV Powertrain & Battery Engineer": "Mechanical & EV",
    "Manufacturing & Quality Engineer": "Mechanical & EV",
    "Automation & PLC Engineer": "Mechanical & EV",
}


def build_job_embedding_text(job_dict: Dict[str, Any]) -> str:
    req = ", ".join(job_dict.get("required_skills", []))
    pref = ", ".join(job_dict.get("preferred_skills", []))
    return (
        f"Title: {job_dict.get('title', '')}\n"
        f"Role: {job_dict.get('role_category', '')}\n"
        f"Company: {job_dict.get('company', '')}\n"
        f"Location: {job_dict.get('location', '')}\n"
        f"Experience: {job_dict.get('experience_level', '')}\n"
        f"Required Skills: {req}\n"
        f"Preferred Skills: {pref}\n"
        f"Description: {job_dict.get('description', '')}"
    )


def build_resume_embedding_text(
    summary: str,
    skills: List[str],
    experience: List[str],
    projects: List[str],
    raw_text: str,
) -> str:
    return (
        f"Summary: {summary}\n"
        f"Skills: {', '.join(skills)}\n"
        f"Experience: {' '.join(experience[:8])}\n"
        f"Projects: {' '.join(projects[:8])}\n"
        f"Resume Content: {raw_text[:2500]}"
    )


def normalize_cosine_to_percentage(cosine_similarity: float) -> float:
    """Convert cosine similarity in [-1, 1] (typically [0, 1] for text) to 0..100 scale."""
    clamped = max(0.0, min(1.0, float(cosine_similarity)))
    return round(clamped * 100.0, 1)


def compute_skill_coverage(
    candidate_skills: List[str],
    required_skills: List[str],
) -> Tuple[List[str], List[str], float]:
    candidate_map = {s.strip().lower(): s.strip() for s in candidate_skills if s.strip()}
    matching: List[str] = []
    missing: List[str] = []

    for req in required_skills:
        if req.strip().lower() in candidate_map:
            matching.append(req)
        else:
            missing.append(req)

    if not required_skills:
        return matching, missing, 0.0

    coverage = round((len(matching) / len(required_skills)) * 100.0, 1)
    return matching, missing, coverage


def compute_final_match_score(
    semantic_similarity_score: float,
    skill_coverage_score: float,
    semantic_weight: float | None = None,
    skill_weight: float | None = None,
) -> Tuple[float, Dict[str, Any]]:
    w_sem = settings.SEMANTIC_WEIGHT if semantic_weight is None else semantic_weight
    w_skill = settings.SKILL_WEIGHT if skill_weight is None else skill_weight
    total_w = w_sem + w_skill
    if total_w <= 0:
        w_sem, w_skill = 0.60, 0.40
    else:
        w_sem = round(w_sem / total_w, 4)
        w_skill = round(w_skill / total_w, 4)

    final_score = round(
        (w_sem * semantic_similarity_score) + (w_skill * skill_coverage_score),
        1,
    )
    breakdown = {
        "semantic_similarity_score": round(semantic_similarity_score, 1),
        "skill_coverage_score": round(skill_coverage_score, 1),
        "semantic_weight": w_sem,
        "skill_weight": w_skill,
        "final_match_score": final_score,
        "formula": f"({w_sem:.2f} × Semantic {semantic_similarity_score:.1f}%) + ({w_skill:.2f} × Skill Coverage {skill_coverage_score:.1f}%) = {final_score:.1f}%",
    }
    return final_score, breakdown


def compute_role_recommendations(
    candidate_skills: List[str],
    job_scores_by_category: Dict[str, List[float]],
) -> List[Dict[str, Any]]:
    results: List[Dict[str, Any]] = []
    for role, core_skills in TARGET_ROLES.items():
        matched, missing, skill_cov = compute_skill_coverage(candidate_skills, core_skills)
        cat_sims = job_scores_by_category.get(role, [])
        avg_sem = round(sum(cat_sims) / len(cat_sims), 1) if cat_sims else skill_cov
        final_pct, _ = compute_final_match_score(avg_sem, skill_cov)
        roadmap_steps = [
            f"Master {skill} fundamentals and build a small project module using {skill}."
            for skill in missing[:4]
        ]
        if not roadmap_steps:
            roadmap_steps = [
                f"Deepen system design and production testing expertise for {role} interviews."
            ]

        results.append(
            {
                "role": role,
                "match_percentage": final_pct,
                "semantic_similarity_score": avg_sem,
                "skill_coverage_score": skill_cov,
                "relevant_existing_skills": matched,
                "missing_skills": missing,
                "recommended_technologies": missing[:5] if missing else core_skills[:4],
                "suggested_learning_roadmap": roadmap_steps,
                "matching_job_count": len(cat_sims),
            }
        )

    results.sort(key=lambda r: r["match_percentage"], reverse=True)
    return results
