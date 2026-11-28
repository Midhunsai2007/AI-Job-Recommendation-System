# AI Career Navigator — Intelligent Resume Analyzer & Job Recommendation System

AI Career Navigator is a full-stack SaaS platform that parses PDF resumes using **PyMuPDF**, extracts structured candidate profiles and categorized technical skills, computes **Sentence Transformers** embeddings (`all-MiniLM-L6-v2`) indexed in **FAISS** for cosine similarity search, evaluates required skill coverage separately, generates **AI job match explanations**, identifies **skill gaps**, and builds **personalized learning roadmaps**.

---

## Project Structure

```
.
├── frontend/                  # React.js + Vite + Tailwind CSS + Recharts UI
│   ├── src/
│   │   ├── components/        # ProtectedRoute, AlertBanner, AiStatusBanner
│   │   ├── layouts/           # DashboardLayout (sidebar + responsive drawer)
│   │   ├── pages/             # Landing, Login, Register, Dashboard, Resume, Recommendations, SkillGap, Roadmap, Profile, Settings
│   │   ├── services/          # api.js (authenticated REST client)
│   │   ├── hooks/             # useAuth.jsx (JWT context)
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── package.json
│   └── .env.example
├── backend/                   # FastAPI + SQLAlchemy + FAISS + Sentence Transformers
│   ├── app/
│   │   ├── api/               # auth, resume, jobs, recommendations, skills, learning, profile
│   │   ├── ai/                # embeddings.py (FAISS), matching_engine.py, llm_advisor.py
│   │   ├── database/          # session.py, init_db.py
│   │   ├── models/            # SQLAlchemy ORM models (9 relational tables)
│   │   ├── schemas/           # Pydantic v2 request/response contracts
│   │   ├── services/          # resume_parser.py, recommendation_service.py
│   │   ├── utils/             # security.py (bcrypt + JWT)
│   │   ├── config.py
│   │   └── main.py
│   ├── tests/                 # Unit & API integration tests (pytest)
│   ├── requirements.txt
│   └── .env.example
├── dataset/
│   └── sample_jobs.json       # Curated 20-job sample dataset across 8+ tech roles
└── .gitignore
```

---

## Key Features & Architecture

- **PDF Resume Parsing (`PyMuPDF`)**: Validates `.pdf` header and file size (5 MB max), extracts text, parses contact info, summary, education, projects, experience, and categorizes skills into Programming Languages, Frameworks & Tools, Databases & Cloud, and Concepts & Practices. Users can add/remove skills and re-save (`PUT /resume/skills`), automatically refreshing their resume embedding.
- **Transparent Semantic Matching (`Sentence Transformers` + `FAISS`)**:
  - Encodes resumes and job descriptions into 384-d L2-normalized vectors.
  - Searches the FAISS `IndexFlatIP` index for cosine similarity.
  - Keeps **Semantic Similarity Score** (`0–100`) and **Skill Coverage Score** (`0–100`) strictly separate.
  - Configurable weighted formula:
    `final_match_score = (0.60 × semantic_similarity_score) + (0.40 × skill_coverage_score)`
- **Multiple Job Role Recommendations**: Evaluates candidate fit across 8 target roles (`Software Engineer`, `Python Developer`, `Java Developer`, `Backend Developer`, `Frontend Developer`, `Full Stack Developer`, `Data Analyst`, `Machine Learning Engineer`).
- **AI Match Explanations & Learning Roadmaps**: Integrates with **Google Gemini** (`GEMINI_API_KEY`) or **OpenAI** (`OPENAI_API_KEY`) when configured, and falls back transparently to a documented local analytical engine (`source: "local_fallback"`) when no API key is present.
- **Database Design & Isolation**: 9 relational tables (`users`, `user_profiles`, `resumes`, `candidate_skills`, `jobs`, `job_embeddings`, `job_recommendations`, `skill_gaps`, `learning_roadmaps`) with strict user-level data isolation enforced on every endpoint.

---

## Local Setup & Execution

### 1. Backend Setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend/.env` if you want to connect PostgreSQL / Supabase or add `GEMINI_API_KEY` / `OPENAI_API_KEY`. By default, local development works out of the box with SQLite (`sqlite:///./career_navigator.db`) and the local analytical fallback.

Start the FastAPI backend:

```powershell
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

Interactive API docs will be available at `http://127.0.0.1:8000/docs`.

### 2. Frontend Setup

```powershell
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```

Open `http://127.0.0.1:5173` in your browser.

---

## Running Automated Tests

```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```

Frontend production build check:

```powershell
cd frontend
npm run build
```

---

## Production Deployment Guide (Vercel + Render + Supabase)

1. **Database (Supabase PostgreSQL)**:
   - Create a Supabase project and copy the PostgreSQL connection string (`postgresql+psycopg2://postgres:<password>@db.<ref>.supabase.co:5432/postgres`).
   - Set `DATABASE_URL` in Render environment variables.
2. **Backend (Render Web Service)**:
   - Root Directory: `backend`
   - Build Command: `pip install -r requirements.txt`
   - Start Command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - Environment Variables: `DATABASE_URL`, `SECRET_KEY`, `CORS_ORIGINS` (your Vercel URL), `GEMINI_API_KEY` or `OPENAI_API_KEY`.
3. **Frontend (Vercel)**:
   - Root Directory: `frontend`
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Environment Variable: `VITE_API_BASE_URL=https://your-render-backend.onrender.com`
