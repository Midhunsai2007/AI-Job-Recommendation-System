from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field


# --- Auth & User ---

class UserRegister(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)


class UserLogin(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: EmailStr
    firebase_uid: Optional[str] = None
    auth_provider: str = "local"
    photo_url: str = ""
    is_active: bool
    created_at: datetime


class FirebaseAuthRequest(BaseModel):
    id_token: str = Field(..., min_length=10)
    full_name: Optional[str] = Field(default=None, max_length=150)
    photo_url: Optional[str] = Field(default=None, max_length=500)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# --- Profile ---

class ProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    education: Optional[str] = Field(default=None, max_length=255)
    career_interests: Optional[List[str]] = None
    preferred_location: Optional[str] = Field(default=None, max_length=150)
    target_role: Optional[str] = Field(default=None, max_length=150)
    headline: Optional[str] = Field(default=None, max_length=255)
    bio: Optional[str] = Field(default=None, max_length=2000)


class ProfileOut(BaseModel):
    user_id: int
    full_name: str
    email: EmailStr
    education: str
    career_interests: List[str]
    preferred_location: str
    target_role: str
    headline: str
    bio: str
    skills: List[str]
    experience: List[str] = Field(default_factory=list)
    projects: List[str] = Field(default_factory=list)
    profile_completed: bool = False
    missing_profile_fields: List[str] = Field(default_factory=list)
    uploaded_resume: Optional[Dict[str, Any]] = None
    updated_at: Optional[datetime] = None


# --- Resume & Skills ---

class SkillItem(BaseModel):
    id: Optional[int] = None
    skill_name: str = Field(..., min_length=1, max_length=100)
    category: str = Field(default="technical", max_length=80)
    proficiency: str = Field(default="intermediate", max_length=30)
    source: str = Field(default="extracted", max_length=40)


class SkillsUpdateRequest(BaseModel):
    skills: List[SkillItem] = Field(..., min_length=0, max_length=150)


class ManualSkillsRequest(BaseModel):
    skills: List[SkillItem] = Field(..., min_length=1, max_length=150)
    target_role: str = Field(..., min_length=2, max_length=150)


class ResumeOut(BaseModel):
    id: int
    filename: str
    file_size_bytes: int
    candidate_name: str
    candidate_email: str
    candidate_phone: str
    summary: str
    education: List[str]
    experience: List[str]
    projects: List[str]
    skills: List[SkillItem]
    categorized_skills: Dict[str, List[str]]
    raw_text_preview: str
    created_at: datetime
    updated_at: datetime


class ResumeSkillsResponse(BaseModel):
    resume_id: Optional[int] = None
    skills: List[SkillItem]
    categorized_skills: Dict[str, List[str]]
    total_count: int


# --- Jobs ---

class JobSearchLink(BaseModel):
    portal: str
    label: str
    url: str
    is_search_link: bool = True


class JobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    external_id: str
    title: str
    role_category: str
    company: str
    location: str
    experience_level: str
    employment_type: str
    salary_range: str
    description: str
    required_skills: List[str]
    preferred_skills: List[str]
    apply_url: Optional[str] = None
    source_name: str = "sample_dataset"
    is_sample: bool = True
    search_links: List[JobSearchLink] = Field(default_factory=list)


class JobSearchRequest(BaseModel):
    query: Optional[str] = ""
    skill: Optional[str] = ""
    location: Optional[str] = ""
    role_category: Optional[str] = ""
    source_filter: Optional[str] = "all"
    limit: int = Field(default=50, ge=1, le=100)


# --- Recommendations & Explanations ---

class GenerateRecommendationsRequest(BaseModel):
    top_k: int = Field(default=10, ge=1, le=20)
    source_filter: str = Field(default="all")  # all | live | sample
    location_preference: Optional[str] = None
    role_filter: Optional[str] = None
    include_all_roles: bool = False
    min_score: float = Field(default=0.0, ge=0.0, le=95.0)
    semantic_weight: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    skill_weight: Optional[float] = Field(default=None, ge=0.0, le=1.0)


class ScoringBreakdown(BaseModel):
    semantic_similarity_score: float
    skill_coverage_score: float
    semantic_weight: float
    skill_weight: float
    final_match_score: float
    formula: str
    preferred_skills_matched: List[str] = Field(default_factory=list)
    location_matched: bool = False
    location_bonus: float = 0.0


class RecommendationOut(BaseModel):
    id: int
    rank: int
    job: JobOut
    semantic_similarity_score: float
    skill_coverage_score: float
    final_match_score: float
    matching_skills: List[str]
    missing_skills: List[str]
    explanation_summary: str
    explanation_source: str
    scoring_breakdown: ScoringBreakdown
    created_at: datetime


class RecommendationsListResponse(BaseModel):
    recommendations: List[RecommendationOut]
    total: int
    ai_provider: str
    ai_status_message: str


class JobExplanationOut(BaseModel):
    job_id: int
    job_title: str
    company: str
    match_score: float
    semantic_similarity_score: float
    skill_coverage_score: float
    matching_skills: List[str]
    missing_skills: List[str]
    why_matches: str
    relevant_projects_experience: List[str]
    suggestions_to_improve: List[str]
    scoring_breakdown: ScoringBreakdown
    apply_url: Optional[str] = None
    search_links: List[JobSearchLink] = Field(default_factory=list)
    source: str
    ai_status_message: str


class RoleRecommendationOut(BaseModel):
    role: str
    match_percentage: float
    semantic_similarity_score: float
    skill_coverage_score: float
    relevant_existing_skills: List[str]
    missing_skills: List[str]
    recommended_technologies: List[str]
    suggested_learning_roadmap: List[str]
    matching_job_count: int


# --- Skill Gap Analysis ---

class SkillGapItem(BaseModel):
    skill_name: str
    demand_count: int
    priority: str
    target_roles: List[str]


class TargetRoleAnalysisOut(BaseModel):
    target_role: str
    available_roles: List[str]
    total_required_skills: int
    matched_count: int
    missing_count: int
    skill_match_percentage: float
    semantic_similarity_score: float
    overall_match_percentage: float
    matched_skills: List[str]
    skills_to_learn: List[str]
    suggested_next_steps: List[str]


class SkillGapAnalysisOut(BaseModel):
    existing_skills: List[str]
    missing_skills: List[SkillGapItem]
    skill_match_percentage: float
    priority_skills_to_learn: List[str]
    skill_distribution: List[Dict[str, Any]]
    category_breakdown: List[Dict[str, Any]]
    employability_recommendations: List[str]
    analyzed_jobs_count: int
    target_role: Optional[str] = None
    target_role_analysis: Optional[TargetRoleAnalysisOut] = None


# --- Learning Roadmap ---

class LearningCourseOut(BaseModel):
    title: str
    provider: str
    url: Optional[str] = None
    note: str = ""


class LearningRoadmapItemOut(BaseModel):
    id: Optional[int] = None
    skill_name: str
    importance: str
    learning_sequence: List[str]
    recommended_courses: List[LearningCourseOut]
    practical_projects: List[str]
    estimated_duration: str
    generation_source: str
    step_order: int = 1
    status: str = "unlocked"  # unlocked | completed | locked
    target_role: str = ""
    timeframe_label: str = ""
    text_progress: int = 0
    video_progress: int = 0
    completed_topics: List[str] = Field(default_factory=list)
    watched_videos: List[str] = Field(default_factory=list)
    best_quiz_score: float = 0.0
    quiz_attempts: int = 0


class RoadmapGenerateRequest(BaseModel):
    target_skills: Optional[List[str]] = None
    target_role: Optional[str] = None
    target_years: int = Field(default=0, ge=0, le=10)
    target_months: int = Field(default=0, ge=0, le=11)


class LearningRoadmapResponse(BaseModel):
    roadmap: List[LearningRoadmapItemOut]
    total_skills: int
    target_role: str = ""
    timeframe_label: str = ""
    target_years: int = 0
    target_months: int = 0
    overall_progress: float = 0.0
    completed_count: int = 0
    current_active_skill: Optional[str] = None
    ai_provider: str
    ai_status_message: str


class LessonCodeExampleOut(BaseModel):
    language: str = "python"
    code: str = ""
    explanation: str = ""


class LessonTopicOut(BaseModel):
    id: str
    title: str
    introduction: str
    detailed_explanation: str
    important_concepts: List[str] = Field(default_factory=list)
    step_by_step: List[str] = Field(default_factory=list)
    practical_example: str = ""
    code_example: LessonCodeExampleOut = Field(default_factory=LessonCodeExampleOut)
    real_world_applications: List[str] = Field(default_factory=list)
    common_mistakes: List[str] = Field(default_factory=list)
    revision_notes: List[str] = Field(default_factory=list)


class YouTubeVideoOut(BaseModel):
    video_id: str
    title: str
    channel_title: str = ""
    duration: str = ""
    topic_id: str = ""
    topic_title: str = ""


class QuizAttemptSummaryOut(BaseModel):
    id: int
    skill_name: str
    score_percentage: float
    passed: bool
    submitted_at: Optional[datetime] = None


class CourseResponseOut(BaseModel):
    skill_name: str
    step_order: int
    status: str
    target_role: str = ""
    estimated_duration: str = ""
    course_title: str
    overview: str
    topics: List[LessonTopicOut]
    free_resources: List[LearningCourseOut] = Field(default_factory=list)
    videos: List[YouTubeVideoOut] = Field(default_factory=list)
    youtube_configured: bool = False
    youtube_message: str = ""
    text_progress: int = 0
    video_progress: int = 0
    completed_topics: List[str] = Field(default_factory=list)
    watched_videos: List[str] = Field(default_factory=list)
    best_quiz_score: float = 0.0
    quiz_attempts: int = 0
    recent_attempts: List[QuizAttemptSummaryOut] = Field(default_factory=list)
    roadmap_sequence: List[LearningRoadmapItemOut] = Field(default_factory=list)
    overall_progress: float = 0.0
    next_skill_name: Optional[str] = None
    course_source: str = "local_fallback"


class CourseProgressUpdateRequest(BaseModel):
    skill_name: str = Field(..., min_length=1, max_length=100)
    completed_topics: Optional[List[str]] = None
    watched_videos: Optional[List[str]] = None


class QuizQuestionPublicOut(BaseModel):
    id: int
    question: str
    options: List[str]


class QuizGenerateRequest(BaseModel):
    skill_name: str = Field(..., min_length=1, max_length=100)


class QuizGenerateResponseOut(BaseModel):
    quiz_id: int
    skill_name: str
    total_questions: int
    passing_score: float = 75.0
    questions: List[QuizQuestionPublicOut]


class QuizSubmitRequest(BaseModel):
    quiz_id: int
    answers: List[int]


class QuizQuestionResultOut(BaseModel):
    question_id: int
    question: str
    options: List[str]
    selected_index: int
    correct_index: int
    is_correct: bool
    explanation: str


class QuizSubmitResponseOut(BaseModel):
    quiz_id: int
    skill_name: str
    score_percentage: float
    passing_score: float = 75.0
    passed: bool
    correct_count: int
    total_questions: int
    course_completed: bool
    next_unlocked_skill: Optional[str] = None
    overall_progress: float = 0.0
    results: List[QuizQuestionResultOut]


# --- Dashboard Summary ---

class DashboardSummaryOut(BaseModel):
    user_name: str
    has_resume: bool
    profile_completed: bool = False
    missing_profile_fields: List[str] = Field(default_factory=list)
    resume_filename: Optional[str] = None
    total_jobs_analyzed: int
    resume_match_percentage: float
    extracted_skills_count: int
    recommended_jobs_count: int
    missing_skills_count: int
    applied_jobs_count: int = 0
    recent_activity: List[Dict[str, Any]]
    ai_provider: str
    ai_status_message: str


# --- Job Applications (In-App Direct Application) ---

class JobApplicationCreate(BaseModel):
    job_id: int
    applicant_name: str = Field(..., min_length=2, max_length=150)
    applicant_email: EmailStr
    applicant_phone: str = Field(default="", max_length=50)
    target_role: str = Field(default="", max_length=150)
    portfolio_url: str = Field(default="", max_length=300)
    years_experience: str = Field(default="", max_length=60)
    cover_letter: str = Field(default="", max_length=4000)


class JobApplicationOut(BaseModel):
    id: int
    job_id: int
    job_title: str
    company: str
    location: str
    role_category: str
    applicant_name: str
    applicant_email: EmailStr
    applicant_phone: str
    target_role: str
    portfolio_url: str
    years_experience: str
    cover_letter: str
    resume_filename: Optional[str] = None
    skills_snapshot: List[str] = Field(default_factory=list)
    match_score: float = 0.0
    status: str = "submitted"
    applied_at: datetime


# --- ATS Score ---

class ATSBreakdownItemOut(BaseModel):
    label: str
    score: int
    max_score: int
    detail: str


class ATSScoreResponseOut(BaseModel):
    ats_score: int
    rating_label: str
    target_role: str
    word_count: int
    breakdown: List[ATSBreakdownItemOut]
    matched_keywords: List[str] = Field(default_factory=list)
    missing_keywords: List[str] = Field(default_factory=list)
    present_sections: List[str] = Field(default_factory=list)
    missing_sections: List[str] = Field(default_factory=list)
    recommendations: List[str] = Field(default_factory=list)
    ai_provider: str
    ai_status_message: str


# --- Interview Preparation ---

class InterviewPrepRequest(BaseModel):
    target_role: Optional[str] = None
    difficulty: str = Field(default="Intermediate", max_length=40)
    focus_topic: Optional[str] = Field(default="", max_length=120)


class InterviewTechnicalQuestionOut(BaseModel):
    id: str
    topic: str
    question: str
    why_asked: str = ""
    key_points: List[str] = Field(default_factory=list)
    sample_outline: str = ""


class InterviewBehavioralQuestionOut(BaseModel):
    id: str
    question: str
    star_hint: str = ""
    sample_outline: str = ""


class InterviewPrepResponseOut(BaseModel):
    target_role: str
    difficulty: str
    focus_topic: str = ""
    candidate_skills: List[str] = Field(default_factory=list)
    technical_questions: List[InterviewTechnicalQuestionOut] = Field(default_factory=list)
    behavioral_questions: List[InterviewBehavioralQuestionOut] = Field(default_factory=list)
    scenario_questions: List[InterviewTechnicalQuestionOut] = Field(default_factory=list)
    preparation_checklist: List[str] = Field(default_factory=list)
    generation_source: str = "local_fallback"
    ai_provider: str
    ai_status_message: str


class InterviewAnswerEvalRequest(BaseModel):
    question: str = Field(..., min_length=5, max_length=1500)
    user_answer: str = Field(..., min_length=5, max_length=5000)
    target_role: Optional[str] = None
    expected_points: List[str] = Field(default_factory=list)


class InterviewAnswerEvalOut(BaseModel):
    score: int
    verdict: str
    strengths: List[str] = Field(default_factory=list)
    missing_points: List[str] = Field(default_factory=list)
    improved_sample_answer: str = ""
    evaluation_source: str = "local_fallback"
