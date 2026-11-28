from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.database.session import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(150), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    firebase_uid = Column(String(128), unique=True, index=True, nullable=True)
    auth_provider = Column(String(40), default="local", nullable=False)
    photo_url = Column(String(500), default="", nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    profile = relationship("UserProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")
    resumes = relationship("Resume", back_populates="user", cascade="all, delete-orphan")
    skills = relationship("CandidateSkill", back_populates="user", cascade="all, delete-orphan")
    recommendations = relationship("JobRecommendation", back_populates="user", cascade="all, delete-orphan")
    skill_gaps = relationship("SkillGap", back_populates="user", cascade="all, delete-orphan")
    learning_roadmaps = relationship("LearningRoadmap", back_populates="user", cascade="all, delete-orphan")
    applications = relationship("JobApplication", back_populates="user", cascade="all, delete-orphan")


class UserProfile(Base):
    __tablename__ = "user_profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    education = Column(String(255), default="")
    career_interests = Column(JSON, default=list)
    preferred_location = Column(String(150), default="")
    target_role = Column(String(150), default="")
    headline = Column(String(255), default="")
    bio = Column(Text, default="")
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="profile")


class Resume(Base):
    __tablename__ = "resumes"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    filename = Column(String(255), nullable=False)
    file_size_bytes = Column(Integer, nullable=False)
    raw_text = Column(Text, nullable=False)
    candidate_name = Column(String(150), default="")
    candidate_email = Column(String(255), default="")
    candidate_phone = Column(String(50), default="")
    summary = Column(Text, default="")
    education = Column(JSON, default=list)
    experience = Column(JSON, default=list)
    projects = Column(JSON, default=list)
    embedding_vector = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="resumes")
    skills = relationship("CandidateSkill", back_populates="resume", cascade="all, delete-orphan")


class CandidateSkill(Base):
    __tablename__ = "candidate_skills"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    resume_id = Column(Integer, ForeignKey("resumes.id", ondelete="CASCADE"), nullable=False, index=True)
    skill_name = Column(String(100), nullable=False, index=True)
    category = Column(String(80), default="technical", nullable=False)
    proficiency = Column(String(30), default="intermediate", nullable=False)
    source = Column(String(40), default="extracted", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="skills")
    resume = relationship("Resume", back_populates="skills")


class Job(Base):
    __tablename__ = "jobs"

    id = Column(Integer, primary_key=True, index=True)
    external_id = Column(String(100), unique=True, index=True, nullable=False)
    title = Column(String(200), nullable=False, index=True)
    role_category = Column(String(120), nullable=False, index=True)
    company = Column(String(150), nullable=False)
    location = Column(String(150), nullable=False, index=True)
    experience_level = Column(String(80), nullable=False)
    employment_type = Column(String(80), default="Full-time")
    salary_range = Column(String(100), default="")
    description = Column(Text, nullable=False)
    required_skills = Column(JSON, default=list, nullable=False)
    preferred_skills = Column(JSON, default=list, nullable=False)
    apply_url = Column(String(500), nullable=True)
    source_name = Column(String(60), default="sample_dataset", nullable=False, index=True)
    is_sample = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    embedding = relationship("JobEmbedding", back_populates="job", uselist=False, cascade="all, delete-orphan")
    recommendations = relationship("JobRecommendation", back_populates="job", cascade="all, delete-orphan")


class JobEmbedding(Base):
    __tablename__ = "job_embeddings"

    id = Column(Integer, primary_key=True, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    model_name = Column(String(150), nullable=False)
    dimension = Column(Integer, nullable=False)
    vector = Column(JSON, nullable=False)
    faiss_index_pos = Column(Integer, nullable=False, index=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    job = relationship("Job", back_populates="embedding")


class JobRecommendation(Base):
    __tablename__ = "job_recommendations"
    __table_args__ = (UniqueConstraint("user_id", "job_id", name="uq_user_job_recommendation"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    resume_id = Column(Integer, ForeignKey("resumes.id", ondelete="CASCADE"), nullable=False, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    rank = Column(Integer, nullable=False)
    semantic_similarity_score = Column(Float, nullable=False)
    skill_coverage_score = Column(Float, nullable=False)
    final_match_score = Column(Float, nullable=False)
    matching_skills = Column(JSON, default=list, nullable=False)
    missing_skills = Column(JSON, default=list, nullable=False)
    explanation_summary = Column(Text, default="")
    explanation_details = Column(JSON, default=dict)
    explanation_source = Column(String(50), default="local_fallback")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="recommendations")
    job = relationship("Job", back_populates="recommendations")


class SkillGap(Base):
    __tablename__ = "skill_gaps"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    resume_id = Column(Integer, ForeignKey("resumes.id", ondelete="CASCADE"), nullable=False, index=True)
    skill_name = Column(String(100), nullable=False, index=True)
    demand_count = Column(Integer, default=1, nullable=False)
    priority = Column(String(30), default="medium", nullable=False)
    target_roles = Column(JSON, default=list)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="skill_gaps")


class LearningRoadmap(Base):
    __tablename__ = "learning_roadmaps"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    resume_id = Column(Integer, ForeignKey("resumes.id", ondelete="CASCADE"), nullable=True, index=True)
    skill_name = Column(String(100), nullable=False, index=True)
    importance = Column(Text, nullable=False)
    learning_sequence = Column(JSON, default=list, nullable=False)
    recommended_courses = Column(JSON, default=list, nullable=False)
    practical_projects = Column(JSON, default=list, nullable=False)
    estimated_duration = Column(String(80), nullable=False)
    generation_source = Column(String(50), default="local_fallback")
    step_order = Column(Integer, default=1, nullable=False)
    status = Column(String(30), default="locked", nullable=False)  # unlocked | completed | locked
    target_role = Column(String(150), default="")
    timeframe_label = Column(String(80), default="")
    text_progress = Column(Integer, default=0, nullable=False)
    video_progress = Column(Integer, default=0, nullable=False)
    completed_topics = Column(JSON, default=list)
    watched_videos = Column(JSON, default=list)
    best_quiz_score = Column(Float, default=0.0, nullable=False)
    quiz_attempts = Column(Integer, default=0, nullable=False)
    course_content = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="learning_roadmaps")


class SkillQuizAttempt(Base):
    __tablename__ = "skill_quiz_attempts"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    roadmap_item_id = Column(Integer, ForeignKey("learning_roadmaps.id", ondelete="CASCADE"), nullable=False, index=True)
    skill_name = Column(String(100), nullable=False, index=True)
    questions_payload = Column(JSON, default=list, nullable=False)
    user_answers = Column(JSON, default=list)
    score_percentage = Column(Float, default=0.0, nullable=False)
    passed = Column(Boolean, default=False, nullable=False)
    submitted = Column(Boolean, default=False, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    submitted_at = Column(DateTime(timezone=True), nullable=True)


class JobApplication(Base):
    __tablename__ = "job_applications"
    __table_args__ = (UniqueConstraint("user_id", "job_id", name="uq_user_job_application"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    resume_id = Column(Integer, ForeignKey("resumes.id", ondelete="SET NULL"), nullable=True, index=True)
    resume_filename = Column(String(255), nullable=True)
    applicant_name = Column(String(150), nullable=False)
    applicant_email = Column(String(255), nullable=False)
    applicant_phone = Column(String(50), default="")
    target_role = Column(String(150), default="")
    portfolio_url = Column(String(300), default="")
    years_experience = Column(String(60), default="")
    cover_letter = Column(Text, default="")
    skills_snapshot = Column(JSON, default=list)
    match_score = Column(Float, default=0.0, nullable=False)
    status = Column(String(40), default="submitted", nullable=False)
    applied_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="applications")
    job = relationship("Job")
