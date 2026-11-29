import io
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database.init_db import init_database_and_seed
from app.database.session import Base, get_db, normalize_database_url
from app.main import app

TEST_DB_PATH = Path(__file__).resolve().parent / "test_career_navigator.db"
TEST_FAISS_PATH = Path(__file__).resolve().parent / "test_jobs.faiss"


def _make_sample_pdf_bytes() -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    lines = [
        "Priya Nair",
        "priya.nair@example.com | +91 9820012345",
        "",
        "Summary",
        "Software engineer skilled in Python, FastAPI, PostgreSQL, REST APIs, and React.",
        "",
        "Skills",
        "Python, FastAPI, SQL, PostgreSQL, React, JavaScript, Git, REST API",
        "",
        "Education",
        "B.E. Computer Engineering, Pune University (2025)",
        "",
        "Projects",
        "Built a semantic search backend with FastAPI, PostgreSQL, and FAISS.",
        "Developed a responsive React dashboard with Tailwind CSS.",
        "",
        "Experience",
        "Software Engineering Intern at CloudBridge building Python REST APIs.",
    ]
    y = 750
    for line in lines:
        c.drawString(50, y, line)
        y -= 18
    c.save()
    return buf.getvalue()


@pytest.fixture(scope="module")
def client():
    if TEST_DB_PATH.exists():
        TEST_DB_PATH.unlink()
    if TEST_FAISS_PATH.exists():
        TEST_FAISS_PATH.unlink()

    test_engine = create_engine(
        f"sqlite:///{TEST_DB_PATH.as_posix()}",
        connect_args={"check_same_thread": False},
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

    import app.database.init_db as init_db_mod
    import app.main as main_mod

    orig_engine = init_db_mod.engine
    orig_session_local = main_mod.SessionLocal
    init_db_mod.engine = test_engine
    main_mod.SessionLocal = TestingSessionLocal
    Base.metadata.create_all(bind=test_engine)
    db = TestingSessionLocal()
    try:
        init_database_and_seed(db)
    finally:
        db.close()

    def override_get_db():
        db_sess = TestingSessionLocal()
        try:
            yield db_sess
        finally:
            db_sess.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as tc:
        yield tc

    app.dependency_overrides.clear()
    init_db_mod.engine = orig_engine
    main_mod.SessionLocal = orig_session_local
    test_engine.dispose()
    if TEST_DB_PATH.exists():
        TEST_DB_PATH.unlink()
    if TEST_FAISS_PATH.exists():
        TEST_FAISS_PATH.unlink()


def test_full_e2e_workflow_and_user_isolation(client: TestClient):
    # 1. Health check
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    # 2. Register User A & login
    reg_a = client.post(
        "/auth/register",
        json={
            "full_name": "Priya Nair",
            "email": "priya@example.com",
            "password": "StrongPassword123!",
        },
    )
    assert reg_a.status_code == 201
    token_a = reg_a.json()["access_token"]
    headers_a = {"Authorization": f"Bearer {token_a}"}

    login_a = client.post(
        "/auth/login",
        json={"email": "priya@example.com", "password": "StrongPassword123!"},
    )
    assert login_a.status_code == 200
    assert login_a.json()["user"]["email"] == "priya@example.com"

    me_a = client.get("/auth/me", headers=headers_a)
    assert me_a.status_code == 200
    assert me_a.json()["full_name"] == "Priya Nair"

    # 3. Upload PDF resume & verify extraction
    pdf_bytes = _make_sample_pdf_bytes()
    upload = client.post(
        "/resume/upload",
        headers=headers_a,
        files={"file": ("priya_resume.pdf", pdf_bytes, "application/pdf")},
    )
    assert upload.status_code == 201
    resume_data = upload.json()
    assert resume_data["candidate_name"] == "Priya Nair"
    extracted_names = {s["skill_name"] for s in resume_data["skills"]}
    assert {"Python", "FastAPI", "PostgreSQL", "React", "Git"} <= extracted_names

    # 4. Edit skills via PUT /resume/skills
    updated_skills = resume_data["skills"] + [
        {"skill_name": "Docker", "category": "frameworks_tools", "source": "user_edited"}
    ]
    put_skills = client.put(
        "/resume/skills",
        headers=headers_a,
        json={"skills": updated_skills},
    )
    assert put_skills.status_code == 200
    assert any(s["skill_name"] == "Docker" for s in put_skills.json()["skills"])

    # 5. Search jobs & career portals
    portals = client.get("/jobs/portals")
    assert portals.status_code == 200
    portal_urls = {p["url"] for p in portals.json()["portals"]}
    expected_urls = {
        "https://www.foundit.in/",
        "https://www.freshersworld.com/",
        "https://cutshort.io/",
        "https://www.instahyre.com/",
        "https://www.hirist.com/",
        "https://www.shine.com/",
        "https://www.timesjobs.com/",
        "https://www.ncs.gov.in/",
        "https://internship.aicte-india.org/",
        "https://wellfound.com/",
    }
    assert expected_urls <= portal_urls

    jobs_list = client.get("/jobs")
    assert jobs_list.status_code == 200
    assert len(jobs_list.json()) >= 15
    first_job_links = jobs_list.json()[0]["search_links"]
    assert {l["label"] for l in first_job_links} == {
        "Search on LinkedIn",
        "Search on Internshala",
        "Search on Naukri",
        "Search on Indeed",
    }
    assert all(l["is_search_link"] is True for l in first_job_links)

    search_resp = client.post(
        "/jobs/search",
        json={"query": "Python", "location": "Bengaluru"},
    )
    assert search_resp.status_code == 200
    assert len(search_resp.json()) >= 1

    # 6. Generate top 10 recommendations (plus enhanced matching options)
    gen_opts = client.post(
        "/recommendations/generate",
        headers=headers_a,
        json={
            "top_k": 10,
            "source_filter": "all",
            "location_preference": "Remote",
            "semantic_weight": 0.35,
            "skill_weight": 0.65,
        },
    )
    assert gen_opts.status_code == 200
    assert gen_opts.json()["total"] == 10

    gen_recs = client.post("/recommendations/generate?top_k=10", headers=headers_a)
    assert gen_recs.status_code == 200
    recs_payload = gen_recs.json()
    assert recs_payload["total"] == 10
    scores = [r["final_match_score"] for r in recs_payload["recommendations"]]
    assert scores == sorted(scores, reverse=True)
    first_rec = recs_payload["recommendations"][0]
    assert "semantic_similarity_score" in first_rec
    assert "skill_coverage_score" in first_rec

    # 7. Fetch explanation for top recommended job
    top_job_id = first_rec["job"]["id"]
    exp_resp = client.get(f"/recommendations/{top_job_id}/explanation", headers=headers_a)
    assert exp_resp.status_code == 200
    exp = exp_resp.json()
    assert exp["job_id"] == top_job_id
    assert len(exp["why_matches"]) > 10

    # 8. Multiple job role recommendations (Software, AI, ECE, Mechanical)
    roles_resp = client.get("/recommendations/roles", headers=headers_a)
    assert roles_resp.status_code == 200
    assert len(roles_resp.json()) >= 20

    # 9. Targeted role skill match & skill gap analysis
    tr_resp = client.get("/skills/target-role?target_role=Python%20Developer", headers=headers_a)
    assert tr_resp.status_code == 200
    tr_data = tr_resp.json()
    assert tr_data["target_role"] == "Python Developer"
    assert tr_data["matched_count"] + tr_data["missing_count"] == tr_data["total_required_skills"]
    assert "Python" in tr_data["matched_skills"]

    gap_resp = client.get("/skills/gap-analysis?target_role=Data%20Analyst", headers=headers_a)
    assert gap_resp.status_code == 200
    gap_data = gap_resp.json()
    assert gap_data["analyzed_jobs_count"] == 10
    assert gap_data["target_role"] == "Data Analyst"
    assert gap_data["target_role_analysis"]["target_role"] == "Data Analyst"
    assert "existing_skills" in gap_data

    match_resp = client.get("/skills/matching", headers=headers_a)
    assert match_resp.status_code == 200
    assert match_resp.json()["total_jobs_evaluated"] == 10

    # 10. Generate & get personalized learning roadmap
    roadmap_gen = client.post(
        "/learning/generate-roadmap",
        headers=headers_a,
        json={"target_skills": ["Docker", "AWS"], "target_role": "Python Developer"},
    )
    assert roadmap_gen.status_code == 200
    assert roadmap_gen.json()["total_skills"] == 2

    roadmap_get = client.get("/learning/roadmap", headers=headers_a)
    assert roadmap_get.status_code == 200
    assert roadmap_get.json()["total_skills"] == 2

    # 10b. Timeframe (years:months) + targeted role auto-selects skills and paces modules
    roadmap_tf = client.post(
        "/learning/generate-roadmap",
        headers=headers_a,
        json={"target_years": 1, "target_months": 6, "target_role": "Backend Developer"},
    )
    assert roadmap_tf.status_code == 200
    tf_data = roadmap_tf.json()
    assert tf_data["target_role"] == "Backend Developer"
    assert tf_data["timeframe_label"] == "1 year 6 months"
    assert tf_data["total_skills"] >= 1
    assert "Weeks" in tf_data["roadmap"][0]["estimated_duration"]

    # 11. Profile completeness check + get & update
    pre_summary = client.get("/dashboard/summary", headers=headers_a)
    assert pre_summary.status_code == 200
    assert pre_summary.json()["profile_completed"] is False
    assert "Target Role" in pre_summary.json()["missing_profile_fields"]

    prof_put = client.put(
        "/profile",
        headers=headers_a,
        json={
            "target_role": "Python Developer",
            "career_interests": ["Backend Engineering", "Applied AI"],
        },
    )
    assert prof_put.status_code == 200
    assert prof_put.json()["target_role"] == "Python Developer"
    assert prof_put.json()["profile_completed"] is True
    assert len(prof_put.json()["experience"]) >= 1
    assert len(prof_put.json()["projects"]) >= 1

    post_summary = client.get("/dashboard/summary", headers=headers_a)
    assert post_summary.status_code == 200
    assert post_summary.json()["profile_completed"] is True

    # 12. User-level isolation check: Register User B and verify User B sees zero of User A's data
    reg_b = client.post(
        "/auth/register",
        json={
            "full_name": "Rohan Verma",
            "email": "rohan@example.com",
            "password": "AnotherPassword123!",
        },
    )
    assert reg_b.status_code == 201
    headers_b = {"Authorization": f"Bearer {reg_b.json()['access_token']}"}

    assert client.get("/resume", headers=headers_b).status_code == 404
    assert client.get("/recommendations", headers=headers_b).json()["total"] == 0
    assert client.get("/learning/roadmap", headers=headers_b).json()["total_skills"] == 0
    assert client.get(f"/recommendations/{top_job_id}/explanation", headers=headers_b).status_code == 404

    # 13. OAuth2 form token endpoint, dashboard summary, validation & delete cleanup
    tok_resp = client.post(
        "/auth/token",
        data={"username": "priya@example.com", "password": "StrongPassword123!"},
    )
    assert tok_resp.status_code == 200
    assert "access_token" in tok_resp.json()

    dash = client.get("/dashboard/summary", headers=headers_a)
    assert dash.status_code == 200
    assert dash.json()["has_resume"] is True
    assert dash.json()["recommended_jobs_count"] == 10

    # Delete resume and verify dashboard & roadmap without resume still work cleanly
    del_resp = client.delete("/resume", headers=headers_a)
    assert del_resp.status_code == 200
    assert client.get("/resume", headers=headers_a).status_code == 404

    roadmap_custom = client.post(
        "/learning/generate-roadmap",
        headers=headers_a,
        json={"target_skills": ["Docker"]},
    )
    assert roadmap_custom.status_code == 200
    dash_no_resume = client.get("/dashboard/summary", headers=headers_a)
    assert dash_no_resume.status_code == 200
    assert dash_no_resume.json()["has_resume"] is False

    # Reject non-PDF upload & unauthenticated protected access
    bad_upload = client.post(
        "/resume/upload",
        headers=headers_a,
        files={"file": ("notes.txt", b"not a pdf", "text/plain")},
    )
    assert bad_upload.status_code == 400
    assert client.get("/auth/me").status_code == 401

    # 14. Manual Skills + Proficiency + Targeted-Role-Only Filtering
    manual_resp = client.post(
        "/resume/manual-skills",
        headers=headers_a,
        json={
            "target_role": "Embedded Systems Engineer",
            "skills": [
                {"skill_name": "Embedded C", "proficiency": "expert", "category": "programming_languages"},
                {"skill_name": "STM32", "proficiency": "intermediate", "category": "frameworks_tools"},
                {"skill_name": "RTOS", "proficiency": "beginner", "category": "frameworks_tools"},
            ],
        },
    )
    assert manual_resp.status_code == 201
    manual_data = manual_resp.json()
    assert manual_data["filename"] == "Manual Skill Profile"
    prof_map = {s["skill_name"]: s["proficiency"] for s in manual_data["skills"]}
    assert prof_map == {"Embedded C": "expert", "STM32": "intermediate", "RTOS": "beginner"}

    targeted_gen = client.post("/recommendations/generate", headers=headers_a)
    assert targeted_gen.status_code == 200
    targeted_recs = targeted_gen.json()["recommendations"]
    assert len(targeted_recs) >= 1
    assert all(
        "embedded systems engineer" in r["job"]["role_category"].lower()
        for r in targeted_recs
    )

    # 15. Direct In-App Job Application workflow
    apply_job_id = targeted_recs[0]["job"]["id"]
    apply_resp = client.post(
        "/applications",
        headers=headers_a,
        json={
            "job_id": apply_job_id,
            "applicant_name": "Priya Nair",
            "applicant_email": "priya@example.com",
            "applicant_phone": "+91 9820012345",
            "target_role": "Embedded Systems Engineer",
            "portfolio_url": "https://github.com/priya",
            "years_experience": "Fresher / 0-1 Years",
            "cover_letter": "Excited to contribute to embedded firmware.",
        },
    )
    assert apply_resp.status_code == 201
    app_data = apply_resp.json()
    assert app_data["job_id"] == apply_job_id
    assert app_data["status"] == "submitted"

    apps_list = client.get("/applications", headers=headers_a)
    assert apps_list.status_code == 200
    assert len(apps_list.json()) == 1
    assert client.get("/dashboard/summary", headers=headers_a).json()["applied_jobs_count"] == 1
    assert client.get("/applications", headers=headers_b).json() == []

    del_app = client.delete(f"/applications/{app_data['id']}", headers=headers_a)
    assert del_app.status_code == 200
    assert client.get("/applications", headers=headers_a).json() == []


def test_database_url_normalization():
    assert (
        normalize_database_url("postgres://user:pass@db.supabase.co:5432/postgres")
        == "postgresql+psycopg2://user:pass@db.supabase.co:5432/postgres"
    )
    assert (
        normalize_database_url("postgresql://user:pass@localhost:5432/career")
        == "postgresql+psycopg2://user:pass@localhost:5432/career"
    )
    assert (
        normalize_database_url("postgresql://postgres.ref:p@ss#1@aws-0.pooler.supabase.com:5432/postgres")
        == "postgresql+psycopg2://postgres.ref:p%40ss%231@aws-0.pooler.supabase.com:5432/postgres"
    )
    assert normalize_database_url("<paste-your-supabase-session-pooler-uri>").startswith("sqlite:///")
    assert normalize_database_url("sqlite:///./career_navigator.db") == "sqlite:///./career_navigator.db"


def test_firebase_google_login_deduplication_and_invalid_token(client: TestClient, monkeypatch):
    import app.api.auth as auth_api_mod

    # 1. Invalid token returns 401
    def _reject_token(_token: str):
        raise ValueError("Invalid or expired Firebase authentication token.")

    monkeypatch.setattr(auth_api_mod, "verify_firebase_id_token", _reject_token)
    bad = client.post("/auth/firebase", json={"id_token": "invalid.firebase.token.12345"})
    assert bad.status_code == 401

    # 2. First Google sign-in creates a user + profile
    def _valid_google_new(_token: str):
        return {
            "uid": "firebase-uid-google-001",
            "email": "ananya.dev@gmail.com",
            "name": "Ananya Rao",
            "picture": "https://lh3.googleusercontent.com/a/avatar1",
        }

    monkeypatch.setattr(auth_api_mod, "verify_firebase_id_token", _valid_google_new)
    first = client.post("/auth/firebase", json={"id_token": "valid.firebase.id.token.1"})
    assert first.status_code == 200
    first_data = first.json()
    assert first_data["user"]["email"] == "ananya.dev@gmail.com"
    assert first_data["user"]["firebase_uid"] == "firebase-uid-google-001"
    assert first_data["user"]["auth_provider"] == "google"
    assert first_data["user"]["photo_url"] == "https://lh3.googleusercontent.com/a/avatar1"
    first_user_id = first_data["user"]["id"]

    # Verify JWT works on protected routes
    me = client.get("/auth/me", headers={"Authorization": f"Bearer {first_data['access_token']}"})
    assert me.status_code == 200
    assert me.json()["id"] == first_user_id

    # 3. Repeat login updates profile cleanly without duplicate user row
    def _valid_google_updated(_token: str):
        return {
            "uid": "firebase-uid-google-001",
            "email": "ananya.dev@gmail.com",
            "name": "Ananya K. Rao",
            "picture": "https://lh3.googleusercontent.com/a/avatar2",
        }

    monkeypatch.setattr(auth_api_mod, "verify_firebase_id_token", _valid_google_updated)
    second = client.post("/auth/firebase", json={"id_token": "valid.firebase.id.token.2"})
    assert second.status_code == 200
    assert second.json()["user"]["id"] == first_user_id
    assert second.json()["user"]["full_name"] == "Ananya K. Rao"
    assert second.json()["user"]["photo_url"] == "https://lh3.googleusercontent.com/a/avatar2"

    # 4. Existing email/password user logging in with Google links UID without duplicating account
    reg = client.post(
        "/auth/register",
        json={
            "full_name": "Karan Mehta",
            "email": "karan.existing@example.com",
            "password": "KaranPassword123!",
        },
    )
    assert reg.status_code == 201
    karan_id = reg.json()["user"]["id"]

    def _valid_google_existing(_token: str):
        return {
            "uid": "firebase-uid-karan-99",
            "email": "karan.existing@example.com",
            "name": "Karan Mehta",
            "picture": "https://lh3.googleusercontent.com/a/karan",
        }

    monkeypatch.setattr(auth_api_mod, "verify_firebase_id_token", _valid_google_existing)
    linked = client.post("/auth/firebase", json={"id_token": "valid.firebase.id.token.3"})
    assert linked.status_code == 200
    assert linked.json()["user"]["id"] == karan_id
    assert linked.json()["user"]["firebase_uid"] == "firebase-uid-karan-99"

    # Existing password login still works after linking Google
    pw_login = client.post(
        "/auth/login",
        json={"email": "karan.existing@example.com", "password": "KaranPassword123!"},
    )
    assert pw_login.status_code == 200
    assert pw_login.json()["user"]["id"] == karan_id


def test_sequential_learning_course_locking_and_authoritative_quiz(client: TestClient, monkeypatch):
    import app.utils.security as sec_mod
    from app.database.session import SessionLocal
    from app.models.models import SkillQuizAttempt

    # Register & authenticate user for learning tests
    reg = client.post(
        "/auth/register",
        json={
            "full_name": "Rohan Verma",
            "email": "rohan.learner@example.com",
            "password": "LearnerPassword123!",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Generate a sequential roadmap of 3 skills
    rm_resp = client.post(
        "/learning/generate-roadmap",
        headers=headers,
        json={
            "target_years": 0,
            "target_months": 3,
            "target_role": "Backend Engineer",
            "target_skills": ["Docker", "Kubernetes", "Terraform"],
        },
    )
    assert rm_resp.status_code == 200
    rm_data = rm_resp.json()
    assert len(rm_data["roadmap"]) == 3
    assert rm_data["roadmap"][0]["skill_name"] == "Docker"
    assert rm_data["roadmap"][0]["status"] == "unlocked"
    assert rm_data["roadmap"][1]["skill_name"] == "Kubernetes"
    assert rm_data["roadmap"][1]["status"] == "locked"
    assert rm_data["roadmap"][2]["status"] == "locked"
    assert rm_data["current_active_skill"] == "Docker"
    assert rm_data["overall_progress"] == 0.0

    # Direct URL/API access to locked Skill 2 (Kubernetes) must be denied with 403
    locked_course = client.get("/learning/course?skill_name=Kubernetes", headers=headers)
    assert locked_course.status_code == 403

    # Attempting to update progress on a locked skill must also return 403
    locked_prog = client.post(
        "/learning/progress",
        headers=headers,
        json={"skill_name": "Kubernetes", "completed_topics": ["Pods"]},
    )
    assert locked_prog.status_code == 403

    # Unlocked Skill 1 (Docker) loads structured text lessons cleanly
    unlocked_course = client.get("/learning/course?skill_name=Docker", headers=headers)
    assert unlocked_course.status_code == 200
    c1 = unlocked_course.json()
    assert c1["skill_name"] == "Docker"
    assert c1["status"] == "unlocked"
    assert len(c1["topics"]) >= 2

    # Save lesson progress — note status must remain unlocked (never completes without quiz pass)
    first_topic = c1["topics"][0]["title"]
    prog_res = client.post(
        "/learning/progress",
        headers=headers,
        json={"skill_name": "Docker", "completed_topics": [first_topic]},
    )
    assert prog_res.status_code == 200
    assert prog_res.json()["status"] == "unlocked"
    assert prog_res.json()["text_progress"] > 0

    # Generate quiz for Docker — answer key must NOT be leaked to frontend
    quiz_gen = client.post("/learning/quiz/generate", headers=headers, json={"skill_name": "Docker"})
    assert quiz_gen.status_code == 200
    q_payload = quiz_gen.json()
    assert 5 <= len(q_payload["questions"]) <= 6
    assert "correct_index" not in q_payload["questions"][0]
    quiz_id = q_payload["quiz_id"]

    # Read authoritative answer key in backend DB to test fail (< 75%) vs pass (>= 75%)
    from app.database.init_db import engine as patched_engine
    from sqlalchemy.orm import sessionmaker

    LocalSess = sessionmaker(autocommit=False, autoflush=False, bind=patched_engine)
    with LocalSess() as db:
        attempt = db.query(SkillQuizAttempt).filter(SkillQuizAttempt.id == quiz_id).first()
        correct_indices = [q["correct_index"] for q in attempt.questions_payload]

    # Fail quiz deliberately (0% correct) -> next skill remains locked
    wrong_answers = [(c + 1) % 4 for c in correct_indices]
    fail_submit = client.post(
        "/learning/quiz/submit",
        headers=headers,
        json={"quiz_id": quiz_id, "answers": wrong_answers},
    )
    assert fail_submit.status_code == 200
    fail_data = fail_submit.json()
    assert fail_data["passed"] is False
    assert fail_data["score_percentage"] == 0.0
    assert fail_data["course_completed"] is False
    assert fail_data["next_unlocked_skill"] is None

    still_locked = client.get("/learning/course?skill_name=Kubernetes", headers=headers)
    assert still_locked.status_code == 403

    # Retake quiz and score 100% (>= 75%) -> Docker completes and Kubernetes unlocks automatically
    quiz_gen_2 = client.post("/learning/quiz/generate", headers=headers, json={"skill_name": "Docker"})
    assert quiz_gen_2.status_code == 200
    quiz_id_2 = quiz_gen_2.json()["quiz_id"]
    with LocalSess() as db:
        attempt2 = db.query(SkillQuizAttempt).filter(SkillQuizAttempt.id == quiz_id_2).first()
        correct_indices_2 = [q["correct_index"] for q in attempt2.questions_payload]

    pass_submit = client.post(
        "/learning/quiz/submit",
        headers=headers,
        json={"quiz_id": quiz_id_2, "answers": correct_indices_2},
    )
    assert pass_submit.status_code == 200
    pass_data = pass_submit.json()
    assert pass_data["passed"] is True
    assert pass_data["score_percentage"] == 100.0
    assert pass_data["course_completed"] is True
    assert pass_data["next_unlocked_skill"] == "Kubernetes"
    assert pass_data["overall_progress"] > 0

    # Kubernetes is now accessible via direct API/URL while Terraform stays locked (403)
    k8s_course = client.get("/learning/course?skill_name=Kubernetes", headers=headers)
    assert k8s_course.status_code == 200
    assert k8s_course.json()["status"] == "unlocked"

    tf_course = client.get("/learning/course?skill_name=Terraform", headers=headers)
    assert tf_course.status_code == 403

    # Re-verify persistence via Firebase ID token bearer path in get_current_user
    import app.utils.firebase_auth as fb_auth_mod

    monkeypatch.setattr(
        fb_auth_mod,
        "verify_firebase_id_token",
        lambda _tok: {
            "uid": "fb-uid-rohan-learner",
            "email": "rohan.learner@example.com",
            "name": "Rohan Verma",
            "picture": "",
        },
    )
    rm_after_relogin = client.get(
        "/learning/roadmap",
        headers={"Authorization": "Bearer header.payload.signature"},
    )
    assert rm_after_relogin.status_code == 200
    rm_statuses = {item["skill_name"]: item["status"] for item in rm_after_relogin.json()["roadmap"]}
    assert rm_statuses["Docker"] == "completed"
    assert rm_statuses["Kubernetes"] == "unlocked"
    assert rm_statuses["Terraform"] == "locked"


def test_ats_score_and_interview_preparation_endpoints(client: TestClient):
    reg = client.post(
        "/auth/register",
        json={
            "full_name": "Meera Nair",
            "email": "meera.ats@example.com",
            "password": "MeeraPassword123!",
        },
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # Upload resume and update target role
    pdf_bytes = _make_sample_pdf_bytes()
    up = client.post(
        "/resume/upload",
        headers=headers,
        files={"file": ("meera_resume.pdf", pdf_bytes, "application/pdf")},
    )
    assert up.status_code == 201

    ats = client.get("/resume/ats-score?target_role=Python%20Developer", headers=headers)
    assert ats.status_code == 200
    ats_data = ats.json()
    assert 0 <= ats_data["ats_score"] <= 100
    assert ats_data["target_role"] == "Python Developer"
    assert len(ats_data["breakdown"]) == 4
    assert "Python" in ats_data["matched_keywords"]

    prep = client.post(
        "/interview/generate",
        headers=headers,
        json={"target_role": "Python Developer", "difficulty": "Intermediate", "focus_topic": "FastAPI"},
    )
    assert prep.status_code == 200
    prep_data = prep.json()
    assert prep_data["target_role"] == "Python Developer"
    assert len(prep_data["technical_questions"]) >= 3
    assert len(prep_data["behavioral_questions"]) >= 2

    first_q = prep_data["technical_questions"][0]
    ev = client.post(
        "/interview/evaluate-answer",
        headers=headers,
        json={
            "question": first_q["question"],
            "user_answer": "I implemented FastAPI dependency injection with Pydantic schema validation and reduced error rates by 35% in production.",
            "target_role": "Python Developer",
            "expected_points": first_q["key_points"],
        },
    )
    assert ev.status_code == 200
    ev_data = ev.json()
    assert 0 <= ev_data["score"] <= 100
    assert len(ev_data["verdict"]) > 0
