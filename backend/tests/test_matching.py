from app.ai.matching_engine import (
    compute_final_match_score,
    compute_role_recommendations,
    compute_skill_coverage,
    normalize_cosine_to_percentage,
)
from app.services.resume_parser import extract_skills_with_categories, parse_resume_text


def test_normalize_cosine_clamps_range():
    assert normalize_cosine_to_percentage(-0.2) == 0.0
    assert normalize_cosine_to_percentage(0.8456) == 84.6
    assert normalize_cosine_to_percentage(1.2) == 100.0


def test_skill_coverage_and_final_score_separation():
    candidate = ["Python", "FastAPI", "SQL", "REST API"]
    required = ["Python", "FastAPI", "SQL", "REST API", "Docker", "AWS"]
    matching, missing, coverage = compute_skill_coverage(candidate, required)

    assert matching == ["Python", "FastAPI", "SQL", "REST API"]
    assert missing == ["Docker", "AWS"]
    assert coverage == 66.7

    final_score, breakdown = compute_final_match_score(
        semantic_similarity_score=80.0,
        skill_coverage_score=coverage,
        semantic_weight=0.60,
        skill_weight=0.40,
    )
    assert final_score == 74.7
    assert breakdown["semantic_similarity_score"] == 80.0
    assert breakdown["skill_coverage_score"] == 66.7
    assert "Semantic" in breakdown["formula"]


def test_resume_parser_extracts_sections_and_skills():
    sample_text = """
    Aarav Sharma
    aarav.sharma@example.com | +91 9876543210

    Summary
    Computer Science graduate passionate about Python, FastAPI, and Machine Learning.

    Skills
    Python, FastAPI, PostgreSQL, React, Git, SQL, Docker

    Education
    B.Tech in Computer Science, NIT Surat (2024)

    Projects
    AI Resume Screener using Python, FastAPI, FAISS, and Sentence Transformers.

    Experience
    Backend Intern at Acme Labs building REST APIs with Python and PostgreSQL.
    """
    parsed = parse_resume_text(sample_text)
    assert parsed["candidate_name"] == "Aarav Sharma"
    assert parsed["candidate_email"] == "aarav.sharma@example.com"
    skill_names = {s["skill_name"] for s in parsed["skills"]}
    assert {"Python", "FastAPI", "PostgreSQL", "React", "Git", "SQL", "Docker", "FAISS", "Sentence Transformers"} <= skill_names
    assert len(parsed["education"]) >= 1
    assert len(parsed["projects"]) >= 1
    assert len(parsed["experience"]) >= 1


def test_multiple_role_recommendations_covers_all_eight_roles():
    roles = compute_role_recommendations(
        candidate_skills=["Python", "FastAPI", "SQL", "PostgreSQL", "Git"],
        job_scores_by_category={"Python Developer": [82.0, 78.0]},
    )
    role_names = {r["role"] for r in roles}
    expected = {
        "Software Engineer",
        "Python Developer",
        "Java Developer",
        "Backend Developer",
        "Frontend Developer",
        "Full Stack Developer",
        "Data Analyst",
        "Machine Learning Engineer",
        "Embedded Systems Engineer",
        "VLSI Design Engineer",
        "Mechanical Design Engineer (CAD)",
        "EV Powertrain & Battery Engineer",
        "Generative AI & LLM Engineer",
    }
    assert expected <= role_names
    assert len(roles) >= 20
    assert roles[0]["match_percentage"] >= roles[-1]["match_percentage"]


def test_ece_and_mechanical_skill_extraction():
    ece_text = "Skills: Embedded C, STM32, ARM Cortex, RTOS, Verilog, FPGA, MATLAB, I2C, SPI, UART"
    ece_skills, _ = extract_skills_with_categories(ece_text)
    ece_names = {s["skill_name"] for s in ece_skills}
    assert {"Embedded C", "STM32", "ARM Cortex", "RTOS", "Verilog", "FPGA", "MATLAB", "I2C", "SPI", "UART"} <= ece_names

    mech_text = "Skills: SolidWorks, AutoCAD, CATIA, ANSYS, FEA, CFD, GD&T, Robotics, ROS"
    mech_skills, _ = extract_skills_with_categories(mech_text)
    mech_names = {s["skill_name"] for s in mech_skills}
    assert {"SolidWorks", "AutoCAD", "CATIA", "ANSYS", "FEA", "CFD", "GD&T", "Robotics", "ROS"} <= mech_names
