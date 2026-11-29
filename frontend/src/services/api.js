const DEFAULT_API_BASE_URL =
  typeof window !== "undefined" && !["localhost", "127.0.0.1"].includes(window.location.hostname)
    ? "https://ai-job-recommendation-system-trvj.onrender.com"
    : "http://localhost:8000";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/+$/, "");

let warmupPromise = null;

export function warmupBackend() {
  if (warmupPromise) return warmupPromise;
  warmupPromise = fetch(`${API_BASE_URL}/health`, { method: "GET" })
    .catch(() => null)
    .finally(() => {
      setTimeout(() => {
        warmupPromise = null;
      }, 60000);
    });
  return warmupPromise;
}

export function getStoredToken() {
  return localStorage.getItem("acn_token");
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem("acn_token", token);
  } else {
    localStorage.removeItem("acn_token");
  }
}

async function request(path, options = {}) {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  let data = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await response.json();
  } else {
    const text = await response.text();
    data = text ? { detail: text } : null;
  }

  if (!response.ok) {
    if (response.status === 401) {
      setStoredToken(null);
    }
    const message =
      (data && (data.detail || data.message)) ||
      `Request failed with status ${response.status}`;
    const err = new Error(typeof message === "string" ? message : JSON.stringify(message));
    err.status = response.status;
    throw err;
  }

  return data;
}

export const api = {
  health: () => request("/health"),

  register: (payload) =>
    request("/auth/register", { method: "POST", body: JSON.stringify(payload) }),
  login: (payload) =>
    request("/auth/login", { method: "POST", body: JSON.stringify(payload) }),
  firebaseLogin: (payload) =>
    request("/auth/firebase", { method: "POST", body: JSON.stringify(payload) }),
  me: () => request("/auth/me"),

  uploadResume: (file) => {
    const formData = new FormData();
    formData.append("file", file);
    return request("/resume/upload", { method: "POST", body: formData });
  },
  saveManualSkills: (skills, targetRole) =>
    request("/resume/manual-skills", {
      method: "POST",
      body: JSON.stringify({ skills, target_role: targetRole }),
    }),
  getResume: () => request("/resume"),
  getResumeSkills: () => request("/resume/skills"),
  updateResumeSkills: (skills) =>
    request("/resume/skills", { method: "PUT", body: JSON.stringify({ skills }) }),
  deleteResume: () => request("/resume", { method: "DELETE" }),

  listJobs: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) qs.set(k, v);
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request(`/jobs${suffix}`);
  },
  searchJobs: (payload) =>
    request("/jobs/search", { method: "POST", body: JSON.stringify(payload) }),
  getJob: (jobId) => request(`/jobs/${jobId}`),
  syncLiveJobs: (limitPerProvider = 15) =>
    request(`/jobs/sync-live?limit_per_provider=${limitPerProvider}`, { method: "POST" }),
  getCareerPortals: () => request("/jobs/portals"),

  generateRecommendations: (options = 10) => {
    if (typeof options === "number") {
      return request(`/recommendations/generate?top_k=${options}`, { method: "POST" });
    }
    return request(`/recommendations/generate?top_k=${options.top_k || 10}`, {
      method: "POST",
      body: JSON.stringify(options),
    });
  },
  getRecommendations: () => request("/recommendations"),
  getRoleRecommendations: () => request("/recommendations/roles"),
  getJobExplanation: (jobId) => request(`/recommendations/${jobId}/explanation`),

  getSkillGapAnalysis: (targetRole = "") =>
    request(
      targetRole
        ? `/skills/gap-analysis?target_role=${encodeURIComponent(targetRole)}`
        : "/skills/gap-analysis"
    ),
  getTargetRoleAnalysis: (targetRole = "") =>
    request(
      targetRole
        ? `/skills/target-role?target_role=${encodeURIComponent(targetRole)}`
        : "/skills/target-role"
    ),
  getSkillsMatching: () => request("/skills/matching"),

  generateLearningRoadmap: (payload = {}) =>
    request("/learning/generate-roadmap", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getLearningRoadmap: () => request("/learning/roadmap"),
  getCourse: (skillName = "") =>
    request(
      skillName
        ? `/learning/course?skill_name=${encodeURIComponent(skillName)}`
        : "/learning/course"
    ),
  updateLessonProgress: (payload) =>
    request("/learning/progress", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  generateQuiz: (skillName) =>
    request("/learning/quiz/generate", {
      method: "POST",
      body: JSON.stringify({ skill_name: skillName }),
    }),
  submitQuiz: (quizId, answers) =>
    request("/learning/quiz/submit", {
      method: "POST",
      body: JSON.stringify({ quiz_id: quizId, answers }),
    }),

  getProfile: () => request("/profile"),
  updateProfile: (payload) =>
    request("/profile", { method: "PUT", body: JSON.stringify(payload) }),
  getDashboardSummary: () => request("/dashboard/summary"),
  getAtsScore: (targetRole = "") =>
    request(
      targetRole
        ? `/resume/ats-score?target_role=${encodeURIComponent(targetRole)}`
        : "/resume/ats-score"
    ),
  generateInterviewPrep: (payload = {}) =>
    request("/interview/generate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  evaluateInterviewAnswer: (payload) =>
    request("/interview/evaluate-answer", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listApplications: () => request("/applications"),
  submitApplication: (payload) =>
    request("/applications", { method: "POST", body: JSON.stringify(payload) }),
  withdrawApplication: (applicationId) =>
    request(`/applications/${applicationId}`, { method: "DELETE" }),
};
