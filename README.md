# AI Job Recommendation System

A full-stack career intelligence platform built with **FastAPI**, **React (Vite + Tailwind CSS)**, **PyMuPDF**, **Sentence Transformers + FAISS**, **Google Gemini / OpenAI**, **Firebase Auth & Realtime Database**, and **SQLite / Supabase PostgreSQL**.

It parses PDF resumes (or accepts manually curated skill sets), evaluates **ATS compatibility**, matches candidates against curated and live job openings using L2-normalized semantic embeddings + skill coverage scoring, ranks **target roles across 23 tech and engineering tracks**, identifies **skill gaps**, generates **sequential text + YouTube video learning roadmaps** gated by a **75% quiz pass threshold**, and powers **AI-assisted interview preparation**.

---

## Key Features

### 1. Resume Parsing & ATS Compatibility Audit
- **PDF & Manual Skill Onboarding**: Extracts structured text, contact details, summary, education, experience, and categorized skills from PDF resumes (`PyMuPDF`, 5 MB max), or lets users start directly with manual skills (`/setup`).
- **4-Dimension ATS Score (`/resume/ats-score`)**: Scores resumes out of `100` across:
  - Section Completeness (`25 pts`)
  - Role Keyword & Skill Alignment (`35 pts`)
  - Action Verbs & Measurable Impact (`20 pts`)
  - Formatting & Readability (`20 pts`)
- Automatic embedding refresh whenever candidate skills are updated via `PUT /resume/skills`.

### 2. Transparent Semantic Matching & Live Job Sync
- **Dual-Signal Matching Engine**: Encodes resumes and job descriptions into 384-dimensional L2-normalized vectors (`all-MiniLM-L6-v2`, with a deterministic `sklearn` 384-d hashing fallback in offline environments) and queries a **FAISS `IndexFlatIP`** index for cosine similarity.
- **Configurable Weighted Formula**:
  ```text
  final_match_score = (0.60 × semantic_similarity_score) + (0.40 × skill_coverage_score)
  ```
- **Curated + Live Jobs**: Seeds **33 curated sample jobs** (`dataset/sample_jobs.json`) and supports live remote job ingestion (`POST /jobs/sync-live`) from **Remotive**, **Arbeitnow**, **Jobicy**, **RemoteOK**, and **Himalayas**, alongside direct search links for LinkedIn, Indeed, Internshala, Naukri, Wellfound, and 14 additional portals.
- **Application Tracking & Bookmarks**: Submit tracked applications (`POST /applications`), save bookmarks, and manage application statuses.

### 3. Multi-Domain Target Role Intelligence (23 Roles)
Evaluates role readiness and missing skills across 4 engineering categories:
- **Software & AI**: Software Engineer, Python Developer, Java Developer, Backend Developer, Frontend Developer, Full Stack Developer, Data Analyst, Machine Learning Engineer
- **Trending AI & Cloud**: Generative AI & LLM Engineer, DevOps & Cloud Engineer, Data Engineer, Cybersecurity Analyst
- **ECE & Hardware**: Embedded Systems Engineer, VLSI Design Engineer, IoT & Firmware Engineer, RF & Telecom Engineer, Signal Processing & MATLAB Engineer
- **Mechanical & EV**: Mechanical Design Engineer (CAD), CAE & Simulation Engineer (FEA/CFD), Robotics & Mechatronics Engineer, EV Powertrain & Battery Engineer, Manufacturing & Quality Engineer, Automation & PLC Engineer

### 4. Skill Gap Analysis & Sequential Learning Workspace
- **Prioritized Skill Gaps (`/skills/gap-analysis`)**: Ranks missing skills by market demand frequency across matched jobs.
- **Sequential Mastery Path (`/roadmap` & `/learning`)**: Builds ordered skill modules where Module `1` unlocks immediately and subsequent skills unlock only after passing the current skill's authoritative quiz with **`>= 75%`**.
- **Embedded Video + Text Lessons**: Combines structured lessons, curated official documentation, hands-on mini-projects, and verified educational **YouTube** embeds (`YOUTUBE_API_KEY` + YouTube oEmbed verification).

### 5. AI Interview Preparation (`/interview-prep`)
- Generates role- and skill-tailored technical and behavioral interview questions (`POST /interview/generate`).
- Evaluates candidate answers with structured strengths, improvement feedback, and sample strong answers (`POST /interview/evaluate-answer`).

### 6. Multi-Provider AI with Automatic Failover
- Supports **Google Gemini** (`GEMINI_API_KEYS` comma-separated pool or `GEMINI_API_KEY`) and **OpenAI** (`OPENAI_API_KEY`), with automatic multi-key failover and a transparent deterministic local analytical fallback (`source: "local_fallback"`) when external LLM quotas or keys are unavailable.

### 7. Authentication, User Isolation & Persistence
- Supports **Email/Password JWT** (`bcrypt` + `HS256`) and **Firebase Authentication / Google Sign-In** verified server-side via `firebase-admin`, plus Firebase Realtime Database sync helpers for user preferences/activity.
- Strict per-user data isolation enforced across all 11 relational tables.
- Runs out of the box with **SQLite** locally and seamlessly connects to **Supabase PostgreSQL** (`sslmode=require` auto-configured in `session.py`).

---

## Architecture Overview

```text
React + Vite UI (Tailwind, Recharts, Firebase SDK)
        │  HTTPS / REST + Bearer JWT
        ▼
FastAPI Backend (/auth, /resume, /jobs, /recommendations, /skills, /learning, /interview, /applications, /profile)
        ├──► PyMuPDF Parser & ATS Scorer
        ├──► Sentence Transformers (all-MiniLM-L6-v2) + FAISS IndexFlatIP
        ├──► Gemini / OpenAI Client (with key failover & local_fallback)
        ├──► Live Job Sync (Remotive, Arbeitnow, Jobicy, RemoteOK, Himalayas) & YouTube Data API v3
        └──► SQLAlchemy 2.0 ORM ──► SQLite (local) / Supabase PostgreSQL (prod)
```

---

## Project Structure

```text
.
├── frontend/
│   ├── src/
│   │   ├── components/         # ProtectedRoute, AlertBanner, AiStatusBanner, NeuralNetworkBackground,
│   │   │                       # GoogleSignInButton, JobApplyModal, JobBookmarkAndStatusBar,
│   │   │                       # LinkedInIndeedButtons, SearchableRoleSelect, YouTubeEmbedPlayer
│   │   ├── hooks/              # useAuth.jsx (JWT & Firebase auth state)
│   │   ├── layouts/            # DashboardLayout.jsx (collapsible sidebar & top bar)
│   │   ├── pages/              # LandingPage, LoginPage, RegisterPage, SkillsSetupPage,
│   │   │                       # DashboardPage, ResumeAnalyzerPage, JobRecommendationsPage,
│   │   │                       # SkillGapPage, LearningRoadmapPage, LearningWorkspacePage,
│   │   │                       # InterviewPrepPage, ProfilePage
│   │   ├── services/           # api.js (REST client), realtimeDb.js (Firebase RTDB helpers)
│   │   ├── firebase.js         # Firebase Web SDK initialization
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── index.html
│   ├── package.json
│   └── .env.example
├── backend/
│   ├── app/
│   │   ├── ai/                 # embeddings.py (SentenceTransformer + FAISS), matching_engine.py, llm_advisor.py
│   │   ├── api/                # auth, resume, jobs, recommendations, skills, learning, interview, applications, profile
│   │   ├── database/           # session.py (SQLite/PostgreSQL/Supabase), init_db.py (migrations + seeding)
│   │   ├── models/             # models.py (11 SQLAlchemy ORM models)
│   │   ├── schemas/            # schemas.py (Pydantic v2 contracts)
│   │   ├── services/           # resume_parser.py, recommendation_service.py, ats_interview_service.py,
│   │   │                       # course_service.py, live_jobs_service.py
│   │   ├── utils/              # security.py (bcrypt + JWT), firebase_auth.py
│   │   ├── config.py
│   │   └── main.py
│   ├── tests/                  # test_ai_pipeline.py, test_api.py, test_matching.py (11 pytest tests)
│   ├── requirements.txt
│   └── .env.example
├── dataset/
│   └── sample_jobs.json        # 33 curated sample jobs across 21 tech & engineering roles
├── database.rules.json         # Firebase Realtime Database security rules
└── README.md
```

---

## Database Schema (11 Relational Tables)

| Table | Purpose |
| :--- | :--- |
| `users` | Account credentials, Firebase UID, auth provider, profile photo |
| `user_profiles` | Education, career interests, target role, headline, bio |
| `resumes` | Uploaded/manual resume text, parsed sections, 384-d embedding vector |
| `candidate_skills` | Extracted or manually curated skills with category & proficiency |
| `jobs` | Seeded sample jobs and synced live jobs with required/preferred skills |
| `job_embeddings` | Stored vectors and FAISS index positions (`faiss_index_pos`) |
| `job_recommendations` | Per-user ranked matches, semantic/skill/final scores, AI explanations |
| `skill_gaps` | Missing skills ranked by demand count and priority |
| `learning_roadmaps` | Sequential steps (`locked` / `unlocked` / `completed`), progress, quiz best score |
| `skill_quiz_attempts` | Generated quiz questions, submitted answers, percentage & pass status |
| `job_applications` | Submitted application snapshots, cover letter, and status per job |

---

## API Endpoint Groups

Interactive OpenAPI/Swagger docs are served at `http://127.0.0.1:8000/docs` when running locally.

| Prefix / Route | Responsibilities |
| :--- | :--- |
| `/auth` | `POST /register`, `POST /login`, `POST /token`, `POST /firebase`, `GET /me` |
| `/resume` | `POST /upload`, `POST /manual-skills`, `GET /`, `GET /skills`, `PUT /skills`, `DELETE /`, `GET /ats-score` |
| `/jobs` | `GET /portals`, `POST /sync-live`, `GET /`, `GET /{job_id}`, `POST /search` |
| `/recommendations` | `POST /generate`, `GET /`, `GET /roles`, `GET /{job_id}/explanation` |
| `/skills` | `GET /target-role`, `GET /gap-analysis`, `GET /matching` |
| `/learning` | `POST /generate-roadmap`, `GET /roadmap`, `GET /course`, `POST /progress`, `POST /quiz/generate`, `POST /quiz/submit` |
| `/interview` | `POST /generate`, `POST /evaluate-answer` |
| `/applications` | `GET /`, `POST /`, `DELETE /{application_id}` |
| `/` (Profile & Health) | `GET /profile`, `PUT /profile`, `GET /dashboard/summary`, `GET /health` |

---

## Local Setup & Execution

### Prerequisites
- Python **3.10+**
- Node.js **18+** & npm

### 1. Backend Setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Start the FastAPI server (default SQLite database `backend/career_navigator.db` is created and seeded automatically on startup):

```powershell
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

### 2. Frontend Setup

```powershell
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```

Ensure `VITE_API_BASE_URL` in `frontend/.env` matches your running backend port (e.g., `http://localhost:8000`). Open `http://127.0.0.1:5173` in your browser.

---

## Environment Variables Reference

### Backend (`backend/.env`)

| Variable | Required | Description |
| :--- | :---: | :--- |
| `DATABASE_URL` | No | Defaults to SQLite (`sqlite:///./career_navigator.db`). Set to your PostgreSQL / Supabase URI in production. |
| `SECRET_KEY` | Yes (prod) | JWT signing secret (`HS256`). |
| `CORS_ORIGINS` | Yes | Comma-separated allowed frontend origins (e.g., `http://localhost:5173,http://127.0.0.1:5173`). |
| `GEMINI_API_KEY` / `GEMINI_API_KEYS` | Optional | Single key or comma-separated Gemini key pool for automatic quota failover (`gemini-flash-lite-latest`). |
| `OPENAI_API_KEY` | Optional | Fallback OpenAI key (`gpt-4o-mini`) if Gemini keys are unset. |
| `YOUTUBE_API_KEY` | Optional | YouTube Data API v3 key for live embedded educational course videos. |
| `FIREBASE_PROJECT_ID` / `FIREBASE_CREDENTIALS_PATH` | Optional | Enables server-side Firebase ID token verification for Google Sign-In. |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | Optional | Supabase project metadata/keys alongside PostgreSQL `DATABASE_URL`. |

### Frontend (`frontend/.env`)

| Variable | Description |
| :--- | :--- |
| `VITE_API_BASE_URL` | Backend API base URL (e.g., `http://localhost:8000`). |
| `VITE_FIREBASE_*` | Optional Firebase Web SDK configuration (`API_KEY`, `AUTH_DOMAIN`, `PROJECT_ID`, `STORAGE_BUCKET`, `MESSAGING_SENDER_ID`, `APP_ID`, `DATABASE_URL`, `MEASUREMENT_ID`). |
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` | Optional Supabase client configuration. |

---

## Running Tests & Build Checks

Backend test suite (11 tests covering matching, skill extraction, E2E isolation, Firebase login deduplication, sequential quiz locking, ATS scoring, and interview prep):

```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```

Frontend production build verification:

```powershell
cd frontend
npm run build
```

---

## Production Deployment Guide

1. **Database (Supabase PostgreSQL)**:
   - Use your Supabase **Session Pooler** URI (`postgresql+psycopg2://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require`) or Direct PostgreSQL URI as `DATABASE_URL`.
   - `app/database/session.py` automatically normalizes `postgres://` / `postgresql://` and enforces `sslmode=require` for Supabase hosts.
2. **Backend (Render Web Service)**:
   - Root Directory: `backend`
   - Build Command: `pip install -r requirements.txt`
   - Start Command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - Set `DATABASE_URL`, `SECRET_KEY`, `CORS_ORIGINS` (your deployed Vercel URL), and optional AI/YouTube/Firebase variables.
3. **Frontend (Vercel)**:
   - Root Directory: `frontend`
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Set `VITE_API_BASE_URL` to your Render backend URL and add your Vercel domain to **Firebase Authentication -> Settings -> Authorized domains** if using Google Sign-In.
