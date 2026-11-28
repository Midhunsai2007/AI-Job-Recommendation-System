import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Code2,
  FileText,
  Layers,
  Plus,
  Save,
  Sparkles,
  Target,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { AlertBanner } from "../components/AlertBanner";
import SearchableRoleSelect, { ALL_TRENDING_ROLES } from "../components/SearchableRoleSelect";
import {
  subscribeToUserNode,
  syncAtsScore,
  syncResumeAnalysis,
  syncSkillsSnapshot,
  updateUserProfileFields,
} from "../services/realtimeDb";

const CATEGORY_LABELS = {
  programming_languages: "Programming Languages",
  frameworks_tools: "Frameworks & Tools",
  databases_cloud: "Databases & Cloud",
  concepts_practices: "Concepts & Practices",
  technical: "Other Technical Skills",
};

const TARGET_ROLE_OPTIONS = ALL_TRENDING_ROLES;

export default function ResumeAnalyzerPage() {
  const { firebaseUid } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [resume, setResume] = useState(null);
  const [skills, setSkills] = useState([]);
  const [selectedRole, setSelectedRole] = useState("Python Developer");
  const [roleAnalysis, setRoleAnalysis] = useState(null);
  const [atsData, setAtsData] = useState(null);
  const [loadingRole, setLoadingRole] = useState(false);

  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [matchingRoleJobs, setMatchingRoleJobs] = useState(false);
  const [savingSkills, setSavingSkills] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [newSkill, setNewSkill] = useState("");
  const [newCategory, setNewCategory] = useState("frameworks_tools");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadRoleAnalysis = async (roleName) => {
    setLoadingRole(true);
    try {
      const [analysisRes, atsRes] = await Promise.allSettled([
        api.getTargetRoleAnalysis(roleName),
        api.getAtsScore(roleName),
      ]);
      if (analysisRes.status === "fulfilled" && analysisRes.value) {
        setRoleAnalysis(analysisRes.value);
        if (analysisRes.value.target_role) {
          setSelectedRole(analysisRes.value.target_role);
        }
      } else {
        setRoleAnalysis(null);
      }
      if (atsRes.status === "fulfilled" && atsRes.value) {
        setAtsData(atsRes.value);
        if (firebaseUid) {
          syncAtsScore(firebaseUid, atsRes.value).catch(() => {});
        }
      } else {
        setAtsData(null);
      }
    } finally {
      setLoadingRole(false);
    }
  };

  const fetchInitialData = async () => {
    setLoading(true);
    try {
      let preferredRole = "";
      try {
        const prof = await api.getProfile();
        if (prof?.target_role && TARGET_ROLE_OPTIONS.includes(prof.target_role)) {
          preferredRole = prof.target_role;
          setSelectedRole(prof.target_role);
        }
      } catch {
        // ignore if profile has no target role yet
      }

      const data = await api.getResume();
      setResume(data);
      setSkills(data.skills || []);
      await loadRoleAnalysis(preferredRole || selectedRole);
    } catch (err) {
      if (err.status === 404) {
        setResume(null);
        setSkills([]);
        setRoleAnalysis(null);
      } else {
        setError(err.message || "Failed to load resume.");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInitialData();
  }, []);

  useEffect(() => {
    if (!firebaseUid) return () => {};
    return subscribeToUserNode(firebaseUid, "resumeAnalysis", (val) => {
      if (!val) return;
      if (Array.isArray(val.skills)) setSkills(val.skills);
      if (val.targetRole) setSelectedRole(val.targetRole);
    });
  }, [firebaseUid]);

  const handleRoleChange = async (newRole) => {
    setSelectedRole(newRole);
    try {
      await api.updateProfile({ target_role: newRole });
      await updateUserProfileFields(firebaseUid, { targetRole: newRole }).catch(() => {});
    } catch {
      // non-blocking
    }
    if (resume) {
      await loadRoleAnalysis(newRole);
    }
  };

  const handleFile = async (file) => {
    if (!file) return;
    setError("");
    setSuccess("");

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please select a valid PDF file (.pdf).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("File size must be 5 MB or smaller.");
      return;
    }

    setUploading(true);
    try {
      const data = await api.uploadResume(file);
      setResume(data);
      setSkills(data.skills || []);
      await api.updateProfile({ target_role: selectedRole }).catch(() => {});
      await syncResumeAnalysis(firebaseUid, data, selectedRole).catch(() => {});
      await loadRoleAnalysis(selectedRole);
      setSuccess(
        `Extracted ${data.skills.length} skills from "${data.filename}" and evaluated readiness for ${selectedRole}.`
      );
    } catch (err) {
      setError(err.message || "Failed to upload and parse resume.");
    } finally {
      setUploading(false);
    }
  };

  const handleFindTargetedJobs = async () => {
    setMatchingRoleJobs(true);
    setError("");
    try {
      await api.updateProfile({ target_role: selectedRole }).catch(() => {});
      await api.generateRecommendations({
        top_k: 10,
        role_filter: selectedRole,
        include_all_roles: false,
      });
      navigate("/recommendations");
    } catch (err) {
      setError(err.message || "Could not generate targeted job matches.");
    } finally {
      setMatchingRoleJobs(false);
    }
  };

  const handleAddSkill = (e) => {
    e.preventDefault();
    const trimmed = newSkill.trim();
    if (!trimmed) return;
    if (skills.some((s) => s.skill_name.toLowerCase() === trimmed.toLowerCase())) {
      setError(`"${trimmed}" is already in your skill list.`);
      return;
    }
    setError("");
    setSkills((prev) => [
      ...prev,
      { skill_name: trimmed, category: newCategory, proficiency: "intermediate", source: "user_added" },
    ]);
    setNewSkill("");
  };

  const handleRemoveSkill = (skillName) => {
    setSkills((prev) => prev.filter((s) => s.skill_name !== skillName));
  };

  const handleSaveSkills = async () => {
    setSavingSkills(true);
    setError("");
    setSuccess("");
    try {
      const updated = await api.updateResumeSkills(skills);
      setSkills(updated.skills || []);
      setResume((prev) =>
        prev ? { ...prev, skills: updated.skills, categorized_skills: updated.categorized_skills } : prev
      );
      await syncSkillsSnapshot(firebaseUid, updated.skills || [], selectedRole).catch(() => {});
      await loadRoleAnalysis(selectedRole);
      setSuccess("Updated skills saved and targeted role readiness refreshed.");
    } catch (err) {
      setError(err.message || "Failed to save skills.");
    } finally {
      setSavingSkills(false);
    }
  };

  const handleDeleteResume = async () => {
    if (!window.confirm("Delete your active skill profile and associated recommendations?")) return;
    setError("");
    setSuccess("");
    try {
      await api.deleteResume();
      setResume(null);
      setSkills([]);
      setRoleAnalysis(null);
      setSuccess("Skill profile deleted successfully.");
    } catch (err) {
      setError(err.message || "Failed to delete skill profile.");
    }
  };

  const grouped = skills.reduce((acc, s) => {
    const cat = s.category || "technical";
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(s);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Resume Upload &amp; Skill Extractor</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Extracts your technical skills from PDF resumes, evaluates your targeted role, and filters Job Recommendations to that role.
          </p>
        </div>
        {resume && (
          <div className="flex items-center gap-3">
            <button
              onClick={handleFindTargetedJobs}
              disabled={matchingRoleJobs}
              className="inline-flex items-center gap-2 rounded-xl gradient-brand px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {matchingRoleJobs ? "Finding Targeted Jobs..." : `View ${selectedRole} Jobs`}
            </button>
            <button
              onClick={handleDeleteResume}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="h-4 w-4" />
              Delete
            </button>
          </div>
        )}
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />
      <AlertBanner type="success" message={success} onDismiss={() => setSuccess("")} />

      {/* Searchable Targeted Role Selector */}
      <div className="card-surface p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-stone-50 border-slate-200">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl gradient-brand text-white flex items-center justify-center shrink-0">
            <Target className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Choose Your Targeted Role</h2>
            <p className="text-xs text-slate-600">
              Only jobs matching your targeted role will be shown in Job Recommendations.
            </p>
          </div>
        </div>
        <SearchableRoleSelect
          value={selectedRole}
          onChange={handleRoleChange}
          roles={TARGET_ROLE_OPTIONS}
          placeholder="Search role (e.g. ECE, VLSI, Mechanical, GenAI, Python)..."
          className="w-full sm:w-80"
        />
      </div>

      {/* Drag and Drop Upload Box */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const dropped = e.dataTransfer.files?.[0];
          handleFile(dropped);
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`card-surface border-2 border-dashed p-8 text-center cursor-pointer transition-all ${
          dragging
            ? "border-blue-500 bg-blue-50/70"
            : "border-slate-300 hover:border-blue-400 hover:bg-blue-50/30"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        <div className="mx-auto h-12 w-12 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center mb-3">
          <Upload className="h-6 w-6" />
        </div>
        <p className="text-sm font-semibold text-slate-900">
          {uploading
            ? "Extracting skills from your PDF resume..."
            : "Drag & drop your PDF resume here, or click to browse"}
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Extracts your technical skills and matches against {selectedRole} • PDF max 5 MB
        </p>
      </div>

      {loading ? (
        <div className="card-surface p-8 text-center text-sm text-slate-500">
          Loading saved skills...
        </div>
      ) : !resume ? (
        <div className="card-surface p-10 text-center">
          <FileText className="h-10 w-10 text-slate-400 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">No resume uploaded yet</h3>
          <p className="text-sm text-slate-500 mt-1">
            Upload a PDF above to extract your skills, or use the Manual Skills option on the Dashboard.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Targeted Role Readiness Card */}
          <div className="card-surface p-6 border-blue-200/80">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                  Targeted Role Skill Match
                </span>
                <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                  Readiness for {roleAnalysis?.target_role || selectedRole}
                </h2>
              </div>
              {roleAnalysis && (
                <div className="flex flex-wrap items-center gap-3">
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-center">
                    <p className="text-[11px] font-medium text-emerald-700">Skills Matched</p>
                    <p className="text-base font-extrabold text-emerald-800">
                      {roleAnalysis.matched_count} / {roleAnalysis.total_required_skills} (
                      {roleAnalysis.skill_match_percentage}%)
                    </p>
                  </div>
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-center">
                    <p className="text-[11px] font-medium text-amber-700">Need to Learn</p>
                    <p className="text-base font-extrabold text-amber-800">
                      {roleAnalysis.missing_count} skills
                    </p>
                  </div>
                  <div className="rounded-xl gradient-brand px-4 py-2 text-center text-white">
                    <p className="text-[11px] text-blue-100">Overall Fit</p>
                    <p className="text-base font-extrabold">{roleAnalysis.overall_match_percentage}%</p>
                  </div>
                </div>
              )}
            </div>

            {loadingRole ? (
              <p className="text-sm text-slate-500 py-4">Calculating role readiness...</p>
            ) : (
              roleAnalysis && (
                <div className="mt-4 space-y-4">
                  <div>
                    <div className="flex justify-between text-xs font-semibold text-slate-600 mb-1.5">
                      <span>Core Skill Coverage ({roleAnalysis.skill_match_percentage}%)</span>
                      <span>
                        Remaining to learn:{" "}
                        {(100 - roleAnalysis.skill_match_percentage).toFixed(1)}%
                      </span>
                    </div>
                    <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full gradient-brand rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.min(100, Math.max(0, roleAnalysis.skill_match_percentage))}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div className="grid md:grid-cols-2 gap-4">
                    <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-4">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-800 mb-2 flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4" />
                        Matched Skills ({roleAnalysis.matched_count})
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {roleAnalysis.matched_skills.length > 0 ? (
                          roleAnalysis.matched_skills.map((s) => (
                            <span
                              key={s}
                              className="rounded-lg bg-white border border-emerald-200 px-2.5 py-1 text-xs font-semibold text-emerald-800"
                            >
                              {s}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-slate-500">
                            No core skills matched for this role yet.
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-4">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-amber-800 mb-2 flex items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4" />
                        Skills You Need to Learn ({roleAnalysis.missing_count})
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {roleAnalysis.skills_to_learn.length > 0 ? (
                          roleAnalysis.skills_to_learn.map((s) => (
                            <span
                              key={s}
                              className="rounded-lg bg-white border border-amber-200 px-2.5 py-1 text-xs font-semibold text-amber-800"
                            >
                              {s}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-emerald-700 font-semibold">
                            You already cover all core skills for {roleAnalysis.target_role}!
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={handleFindTargetedJobs}
                      disabled={matchingRoleJobs}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {matchingRoleJobs
                        ? "Matching..."
                        : `Show ${roleAnalysis.target_role} Jobs in Recommendations`}
                    </button>

                    {roleAnalysis.skills_to_learn.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          navigate("/roadmap", {
                            state: {
                              targetRole: roleAnalysis.target_role,
                              targetSkills: roleAnalysis.skills_to_learn,
                            },
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl gradient-brand px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95"
                      >
                        Build Learning Roadmap for Missing Skills
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )
            )}
          </div>

          {/* ATS Compatibility Score & Audit Section */}
          {atsData && (
            <div className="card-surface p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    ATS Resume Audit • {atsData.target_role}
                  </span>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 mt-0.5">
                    ATS Compatibility Score: {atsData.ats_score}/100
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">{atsData.rating_label}</p>
                </div>

                <div className="flex items-center gap-3">
                  <div
                    className={`rounded-2xl border px-5 py-2.5 text-center ${
                      atsData.ats_score >= 80
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : atsData.ats_score >= 60
                        ? "border-sky-200 bg-sky-50 text-sky-900"
                        : "border-amber-200 bg-amber-50 text-amber-900"
                    }`}
                  >
                    <span className="text-2xl font-extrabold block leading-none">
                      {atsData.ats_score}%
                    </span>
                    <span className="text-[11px] font-semibold">ATS Score</span>
                  </div>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {(atsData.breakdown || []).map((item) => {
                  const pct = Math.round((item.score / Math.max(1, item.max_score)) * 100);
                  return (
                    <div
                      key={item.label}
                      className="rounded-xl border border-slate-200 bg-stone-50/70 p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                        <span>{item.label}</span>
                        <span>
                          {item.score}/{item.max_score}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-slate-900 transition-all duration-300"
                          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">{item.detail}</p>
                    </div>
                  );
                })}
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                    ATS Keywords Found ({atsData.matched_keywords?.length || 0})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(atsData.matched_keywords || []).map((kw) => (
                      <span
                        key={kw}
                        className="rounded-md bg-white border border-emerald-200 px-2.5 py-0.5 text-xs font-medium text-emerald-800"
                      >
                        {kw}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-900">
                    Missing Role Keywords ({atsData.missing_keywords?.length || 0})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {atsData.missing_keywords?.length > 0 ? (
                      atsData.missing_keywords.map((kw) => (
                        <span
                          key={kw}
                          className="rounded-md bg-white border border-amber-200 px-2.5 py-0.5 text-xs font-medium text-amber-900"
                        >
                          {kw}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs font-semibold text-emerald-700">
                        All core ATS keywords covered!
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {(atsData.recommendations || []).length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Prioritized ATS Improvements
                  </p>
                  <ul className="list-disc list-inside space-y-1 text-xs sm:text-sm text-slate-700">
                    {atsData.recommendations.map((tip, idx) => (
                      <li key={idx}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Extracted Technical Skills Only */}
          <div className="card-surface p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Code2 className="h-5 w-5 text-blue-600" />
                  Extracted Technical Skills ({skills.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Source: {resume.filename} • Add or remove skills and save to refresh role readiness.
                </p>
              </div>
              <button
                onClick={handleSaveSkills}
                disabled={savingSkills}
                className="inline-flex items-center gap-2 rounded-xl gradient-brand px-4 py-2 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {savingSkills ? "Saving..." : "Save Skills"}
              </button>
            </div>

            <form onSubmit={handleAddSkill} className="flex flex-col sm:flex-row gap-3 mb-6">
              <input
                type="text"
                value={newSkill}
                onChange={(e) => setNewSkill(e.target.value)}
                placeholder="Add a skill (e.g., Docker, SolidWorks, Verilog)"
                className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none"
              />
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm bg-white focus:border-blue-500 outline-none"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-white px-4 py-2 text-sm font-semibold hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                Add Skill
              </button>
            </form>

            <div className="grid md:grid-cols-2 gap-5">
              {Object.entries(CATEGORY_LABELS).map(([catKey, catTitle]) => {
                const items = grouped[catKey] || [];
                if (items.length === 0) return null;
                return (
                  <div key={catKey} className="rounded-xl bg-slate-50 border border-slate-200/70 p-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-3 flex items-center gap-1.5">
                      <Layers className="h-3.5 w-3.5 text-blue-600" />
                      {catTitle}
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {items.map((skill) => (
                        <span
                          key={skill.skill_name}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-blue-200 px-2.5 py-1 text-xs font-semibold text-blue-800 shadow-2xs"
                        >
                          <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                          {skill.skill_name}
                          {skill.proficiency && skill.source === "manual" && (
                            <span className="text-[10px] uppercase text-indigo-600">
                              ({skill.proficiency})
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveSkill(skill.skill_name)}
                            className="text-slate-400 hover:text-rose-600 ml-0.5"
                            aria-label={`Remove ${skill.skill_name}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
