import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Compass,
  FileText,
  ListChecks,
  LogOut,
  Plus,
  Sparkles,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { AlertBanner } from "../components/AlertBanner";
import SearchableRoleSelect, { ALL_TRENDING_ROLES } from "../components/SearchableRoleSelect";
import {
  syncRecommendedJobs,
  syncResumeAnalysis,
  updateUserProfileFields,
} from "../services/realtimeDb";

const PROFICIENCY_LEVELS = [
  { value: "beginner", label: "Beginner", badge: "bg-sky-50 text-sky-700 border-sky-200" },
  { value: "intermediate", label: "Intermediate", badge: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  { value: "expert", label: "Expert", badge: "bg-emerald-50 text-emerald-700 border-emerald-200" },
];

export default function SkillsSetupPage() {
  const { user, firebaseUid, logout, refreshUser } = useAuth();
  const navigate = useNavigate();
  const fileRef = useRef(null);

  // Two clear profile & onboarding paths:
  // "resume": Upload PDF resume -> automatically extract & populate Profile + Skills
  // "manual": Enter Profile details & Skills manually
  const [mode, setMode] = useState("resume");
  const [hasExistingSkillsOrResume, setHasExistingSkillsOrResume] = useState(false);
  const [uploadedResumeName, setUploadedResumeName] = useState("");
  const [isProfileCompleteBackend, setIsProfileCompleteBackend] = useState(false);

  // Profile fields (taken from resume when uploaded, or entered manually)
  const [fullName, setFullName] = useState("");
  const [education, setEducation] = useState("");
  const [selectedRole, setSelectedRole] = useState("Python Developer");
  const [interestsText, setInterestsText] = useState("");
  const [headline, setHeadline] = useState("");
  const [bio, setBio] = useState("");

  // Resume upload state
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);

  // Manual skills state
  const [manualSkills, setManualSkills] = useState([]);
  const [skillInput, setSkillInput] = useState("");
  const [proficiencyInput, setProficiencyInput] = useState("intermediate");
  const [savingSetup, setSavingSetup] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [sumRes, skillsRes, profRes] = await Promise.allSettled([
          api.getDashboardSummary(),
          api.getResumeSkills(),
          api.getProfile(),
        ]);
        if (!active) return;

        if (sumRes.status === "fulfilled" && sumRes.value) {
          setHasExistingSkillsOrResume(Boolean(sumRes.value.has_resume));
          setIsProfileCompleteBackend(Boolean(sumRes.value.profile_completed));
          if (sumRes.value.resume_filename) {
            setUploadedResumeName(sumRes.value.resume_filename);
          }
        }
        if (skillsRes.status === "fulfilled" && Array.isArray(skillsRes.value?.skills)) {
          setManualSkills(skillsRes.value.skills);
        }
        if (profRes.status === "fulfilled" && profRes.value) {
          const p = profRes.value;
          setFullName(p.full_name || user?.full_name || "");
          setEducation(p.education || "");
          setInterestsText((p.career_interests || []).join(", "));
          setHeadline(p.headline || "");
          setBio(p.bio || "");
          if (p.target_role) {
            setSelectedRole(p.target_role);
          }
          if (p.uploaded_resume?.filename) {
            setUploadedResumeName(p.uploaded_resume.filename);
          }
        } else {
          setFullName(user?.full_name || "");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [user?.full_name]);

  const parsedInterests = useMemo(
    () =>
      interestsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    [interestsText]
  );

  const missingProfileFields = useMemo(() => {
    const missing = [];
    if (!fullName.trim()) missing.push("Full Name");
    if (!selectedRole.trim()) missing.push("Target Role");
    if (!education.trim()) missing.push("Education");
    if (parsedInterests.length === 0) missing.push("Career Interests");
    if (!headline.trim()) missing.push("Headline");
    if (!bio.trim()) missing.push("Bio");
    return missing;
  }, [fullName, selectedRole, education, parsedInterests, headline, bio]);

  const completedFieldCount = 6 - missingProfileFields.length;

  const persistProfileFields = async (overrides = {}) => {
    const nextName = (overrides.fullName ?? fullName).trim();
    const nextEdu = (overrides.education ?? education).trim();
    const nextRole = (overrides.selectedRole ?? selectedRole).trim();
    const nextInterests = overrides.interests ?? parsedInterests;
    const nextHeadline = (overrides.headline ?? headline).trim();
    const nextBio = (overrides.bio ?? bio).trim();

    const updatedProfile = await api.updateProfile({
      full_name: nextName || undefined,
      education: nextEdu,
      target_role: nextRole,
      career_interests: nextInterests,
      headline: nextHeadline,
      bio: nextBio,
    });

    await updateUserProfileFields(firebaseUid, {
      name: nextName,
      education: nextEdu,
      targetRole: nextRole,
      careerInterests: nextInterests,
      headline: nextHeadline,
      bio: nextBio,
    }).catch(() => {});

    await refreshUser().catch(() => {});
    return updatedProfile;
  };

  const handleResumeUpload = async (file) => {
    if (!file) return;
    setError("");
    setStatusMessage("");
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please upload a valid PDF resume (.pdf).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("PDF file must be 5 MB or smaller.");
      return;
    }

    setUploading(true);
    setStatusMessage("Reading resume and extracting profile details + skills...");
    try {
      const resumeData = await api.uploadResume(file);
      setHasExistingSkillsOrResume(true);
      setUploadedResumeName(resumeData.filename || file.name);
      if (Array.isArray(resumeData.skills)) {
        setManualSkills(resumeData.skills);
      }

      // Take extracted details directly from uploaded resume into Profile state
      const latestProfile = await api.getProfile().catch(() => null);
      const nextName =
        fullName.trim() || resumeData.candidate_name || latestProfile?.full_name || user?.full_name || "";
      const nextEdu =
        latestProfile?.education || resumeData.education?.[0] || education.trim() || "";
      const nextHeadline =
        latestProfile?.headline ||
        (resumeData.summary
          ? resumeData.summary.split(".")[0].trim()
          : "") ||
        headline.trim();
      const nextBio = latestProfile?.bio || resumeData.summary || bio.trim() || "";
      const nextInterests =
        latestProfile?.career_interests?.length > 0
          ? latestProfile.career_interests
          : (resumeData.skills || []).slice(0, 5).map((s) => s.skill_name);

      setFullName(nextName);
      setEducation(nextEdu);
      setHeadline(nextHeadline);
      setBio(nextBio);
      if (nextInterests.length > 0) setInterestsText(nextInterests.join(", "));

      await persistProfileFields({
        fullName: nextName,
        education: nextEdu,
        headline: nextHeadline,
        bio: nextBio,
        interests: nextInterests,
      });

      const recRes = await api.generateRecommendations({
        top_k: 10,
        role_filter: selectedRole,
        include_all_roles: false,
      });
      await Promise.all([
        syncResumeAnalysis(firebaseUid, resumeData, selectedRole).catch(() => {}),
        syncRecommendedJobs(firebaseUid, recRes?.recommendations || [], selectedRole).catch(() => {}),
      ]);

      const remaining = [];
      if (!nextName.trim()) remaining.push("Full Name");
      if (!selectedRole.trim()) remaining.push("Target Role");
      if (!nextEdu.trim()) remaining.push("Education");
      if (nextInterests.length === 0) remaining.push("Career Interests");
      if (!nextHeadline.trim()) remaining.push("Headline");
      if (!nextBio.trim()) remaining.push("Bio");

      if (remaining.length === 0) {
        navigate("/dashboard", { replace: true });
      } else {
        setIsProfileCompleteBackend(false);
        setStatusMessage(
          `Details extracted from "${file.name}"! Review below and enter ${remaining.join(", ")} to open your Dashboard.`
        );
      }
    } catch (err) {
      setError(err.message || "Failed to process resume.");
      setStatusMessage("");
    } finally {
      setUploading(false);
    }
  };

  const handleAddManualSkill = (e) => {
    e.preventDefault();
    const trimmed = skillInput.trim();
    if (!trimmed) return;
    if (manualSkills.some((s) => s.skill_name.toLowerCase() === trimmed.toLowerCase())) {
      setError(`"${trimmed}" is already added.`);
      return;
    }
    setError("");
    setManualSkills((prev) => [
      ...prev,
      {
        skill_name: trimmed,
        category: "technical",
        proficiency: proficiencyInput,
        source: "manual",
      },
    ]);
    setSkillInput("");
  };

  const handleChangeSkillProficiency = (skillName, newProf) => {
    setManualSkills((prev) =>
      prev.map((s) => (s.skill_name === skillName ? { ...s, proficiency: newProf } : s))
    );
  };

  const handleRemoveManualSkill = (skillName) => {
    setManualSkills((prev) => prev.filter((s) => s.skill_name !== skillName));
  };

  const handleCompleteSetup = async () => {
    setError("");
    if (missingProfileFields.length > 0) {
      setError(
        `Please complete your profile before entering the Dashboard. Missing: ${missingProfileFields.join(", ")}.`
      );
      return;
    }
    if (!hasExistingSkillsOrResume && manualSkills.length === 0) {
      setError("Please upload a PDF resume or add at least one skill first.");
      return;
    }

    setSavingSetup(true);
    setStatusMessage("Saving your profile & job matches before opening Dashboard...");
    try {
      await persistProfileFields();

      let resumeSnapshot = null;
      if (mode === "manual" || (!hasExistingSkillsOrResume && manualSkills.length > 0)) {
        resumeSnapshot = await api.saveManualSkills(manualSkills, selectedRole);
      }

      const recRes = await api.generateRecommendations({
        top_k: 10,
        role_filter: selectedRole,
        include_all_roles: false,
      });
      await Promise.all([
        resumeSnapshot
          ? syncResumeAnalysis(firebaseUid, resumeSnapshot, selectedRole).catch(() => {})
          : Promise.resolve(),
        syncRecommendedJobs(firebaseUid, recRes?.recommendations || [], selectedRole).catch(() => {}),
      ]);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(err.message || "Could not complete profile setup.");
      setStatusMessage("");
    } finally {
      setSavingSetup(false);
    }
  };

  const profBadgeClass = (prof) =>
    PROFICIENCY_LEVELS.find((p) => p.value === prof)?.badge ||
    "bg-indigo-50 text-indigo-700 border-indigo-200";

  const canEnterDashboard =
    hasExistingSkillsOrResume && isProfileCompleteBackend && missingProfileFields.length === 0;
  const showProfileForm = mode === "manual" || hasExistingSkillsOrResume;

  return (
    <div className="min-h-screen bg-stone-50 flex flex-col">
      <header className="h-16 bg-white/90 backdrop-blur border-b border-slate-200/80 px-4 sm:px-8 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl gradient-brand flex items-center justify-center text-white shadow-sm">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 leading-tight">
              AI Job Recommendation System
            </p>
            <p className="text-[11px] text-slate-500">
              Complete Profile Before Entering Dashboard
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {canEnterDashboard && (
            <button
              type="button"
              onClick={() => navigate("/dashboard")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Go to Dashboard
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              logout();
              navigate("/");
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-8 sm:py-10 space-y-6">
        <div className="text-center space-y-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white">
            <UserCheck className="h-3.5 w-3.5 text-emerald-300" />
            Welcome, {fullName || user?.full_name || "Candidate"}
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
            Set Up Your Career Profile
          </h1>
          <p className="text-sm text-slate-600 max-w-xl mx-auto">
            Upload your <strong>PDF Resume</strong> to auto-fill your Profile details &amp; skills,
            or switch to <strong>Manual Entry</strong> to fill everything yourself.
          </p>
        </div>

        <AlertBanner type="error" message={error} onDismiss={() => setError("")} />
        {statusMessage && <AlertBanner type="success" message={statusMessage} />}

        {loading ? (
          <div className="card-surface p-8 text-center text-sm text-slate-500">
            Checking your profile and resume data...
          </div>
        ) : (
          <>
            {/* METHOD CHOICE FIRST: RESUME-BASED VS MANUAL WAY */}
            <div className="grid sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => setMode("resume")}
                className={`text-left rounded-2xl border p-5 transition-all flex items-start gap-3.5 bg-white ${
                  mode === "resume"
                    ? "border-slate-900 ring-2 ring-slate-200 shadow-xs"
                    : "border-slate-200 hover:border-slate-400"
                }`}
              >
                <div className="h-11 w-11 rounded-xl gradient-brand text-white flex items-center justify-center shrink-0">
                  <Upload className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-base font-bold text-slate-900">
                    Option 1: Based on Resume (PDF)
                  </p>
                  <p className="text-xs text-slate-600 mt-1">
                    Automatically extracts your Education, Headline, Summary, Career Interests &amp;
                    Skills directly from your PDF resume.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMode("manual")}
                className={`text-left rounded-2xl border p-5 transition-all flex items-start gap-3.5 bg-white ${
                  mode === "manual"
                    ? "border-slate-900 ring-2 ring-slate-200 shadow-xs"
                    : "border-slate-200 hover:border-slate-400"
                }`}
              >
                <div className="h-11 w-11 rounded-xl bg-slate-800 text-white flex items-center justify-center shrink-0">
                  <ListChecks className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-base font-bold text-slate-900">
                    Option 2: Enter Profile &amp; Skills Manually
                  </p>
                  <p className="text-xs text-slate-600 mt-1">
                    Fill your Profile information manually and choose Beginner, Intermediate, or
                    Expert for each skill.
                  </p>
                </div>
              </button>
            </div>

            {/* TARGET ROLE + UPLOAD / MANUAL SKILL SECTION */}
            {mode === "resume" ? (
              <section className="card-surface p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {hasExistingSkillsOrResume
                        ? `Uploaded Resume: ${uploadedResumeName || "Active Profile"}`
                        : "Upload Resume (PDF) to Auto-Fill Profile"}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Pick your Targeted Role and upload a PDF resume — we will populate your
                      profile from it automatically.
                    </p>
                  </div>
                  <SearchableRoleSelect
                    value={selectedRole}
                    onChange={setSelectedRole}
                    roles={ALL_TRENDING_ROLES}
                    placeholder="Search targeted role..."
                    className="w-full sm:w-72"
                  />
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    handleResumeUpload(e.dataTransfer.files?.[0]);
                  }}
                  className={`rounded-2xl p-8 text-center border-2 border-dashed transition-all ${
                    dragging
                      ? "border-slate-900 bg-slate-50"
                      : "border-slate-300 hover:border-slate-500"
                  }`}
                >
                  <div className="h-12 w-12 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto mb-3">
                    <FileText className="h-6 w-6" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900">
                    {uploading
                      ? "Extracting Profile & Skills from Resume..."
                      : uploadedResumeName
                      ? `Loaded from ${uploadedResumeName} (${manualSkills.length} skills extracted)`
                      : "Drop your PDF resume here"}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Max 5 MB (.pdf) • Extracts Name, Education, Bio, Headline &amp; Skills
                  </p>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    className="hidden"
                    onChange={(e) => handleResumeUpload(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                    className="mt-4 inline-flex items-center gap-2 rounded-xl gradient-brand px-5 py-2.5 text-xs font-semibold text-white shadow-sm disabled:opacity-60"
                  >
                    <Upload className="h-4 w-4" />
                    {uploading
                      ? "Processing Resume..."
                      : uploadedResumeName
                      ? "Upload Different PDF Resume"
                      : "Choose PDF & Extract Profile"}
                  </button>
                </div>
              </section>
            ) : (
              <section className="card-surface p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Manual Skills Builder</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Add your technical skills and proficiency levels for your targeted role.
                    </p>
                  </div>
                  <SearchableRoleSelect
                    value={selectedRole}
                    onChange={setSelectedRole}
                    roles={ALL_TRENDING_ROLES}
                    placeholder="Search targeted role..."
                    className="w-full sm:w-72"
                  />
                </div>

                <form onSubmit={handleAddManualSkill} className="grid sm:grid-cols-4 gap-3">
                  <input
                    type="text"
                    value={skillInput}
                    onChange={(e) => setSkillInput(e.target.value)}
                    placeholder="Skill (e.g. Python, Django, React)"
                    className="sm:col-span-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm focus:border-slate-500 outline-none"
                  />
                  <select
                    value={proficiencyInput}
                    onChange={(e) => setProficiencyInput(e.target.value)}
                    aria-label="Skill Proficiency"
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:border-slate-500 outline-none"
                  >
                    {PROFICIENCY_LEVELS.map((lvl) => (
                      <option key={lvl.value} value={lvl.value}>
                        {lvl.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-white px-4 py-2.5 text-sm font-semibold hover:bg-slate-800"
                  >
                    <Plus className="h-4 w-4" />
                    Add Skill
                  </button>
                </form>

                {manualSkills.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {manualSkills.map((sk) => (
                      <div
                        key={sk.skill_name}
                        className="inline-flex items-center gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-1.5 text-xs"
                      >
                        <span className="font-bold text-slate-800">{sk.skill_name}</span>
                        <select
                          value={sk.proficiency || "intermediate"}
                          onChange={(e) =>
                            handleChangeSkillProficiency(sk.skill_name, e.target.value)
                          }
                          className={`rounded-md border px-1.5 py-0.5 text-[11px] font-semibold outline-none ${profBadgeClass(
                            sk.proficiency || "intermediate"
                          )}`}
                        >
                          {PROFICIENCY_LEVELS.map((lvl) => (
                            <option key={lvl.value} value={lvl.value}>
                              {lvl.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleRemoveManualSkill(sk.skill_name)}
                          className="text-slate-400 hover:text-rose-600"
                          aria-label={`Remove ${sk.skill_name}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                    No skills added yet. Add at least one skill above.
                  </div>
                )}
              </section>
            )}

            {/* PROFILE REVIEW / MANUAL COMPLETION FORM */}
            {showProfileForm && (
              <section className="card-surface p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
                      <Briefcase className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        {mode === "resume"
                          ? "Profile Details Extracted from Resume (Review & Confirm)"
                          : "Profile Details (Manual Entry)"}
                      </h2>
                      <p className="text-xs text-slate-500">
                        Complete any remaining field below to unlock your Dashboard.
                      </p>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                      missingProfileFields.length === 0
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-amber-50 text-amber-800 border border-amber-200"
                    }`}
                  >
                    {missingProfileFields.length === 0 && <CheckCircle2 className="h-3.5 w-3.5" />}
                    {completedFieldCount} / 6 Fields Complete
                  </span>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm focus:border-slate-500 outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Education <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={education}
                      onChange={(e) => setEducation(e.target.value)}
                      placeholder="e.g. B.Tech Computer Science"
                      className={`w-full rounded-xl border bg-white px-3.5 py-2 text-sm focus:border-slate-500 outline-none ${
                        !education.trim() ? "border-amber-400" : "border-slate-200"
                      }`}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Career Interests (comma-separated) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={interestsText}
                      onChange={(e) => setInterestsText(e.target.value)}
                      placeholder="e.g. Python, Django, Applied AI, Backend Engineering"
                      className={`w-full rounded-xl border bg-white px-3.5 py-2 text-sm focus:border-slate-500 outline-none ${
                        parsedInterests.length === 0 ? "border-amber-400" : "border-slate-200"
                      }`}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Headline <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={headline}
                      onChange={(e) => setHeadline(e.target.value)}
                      placeholder="e.g. Python Developer skilled in Django, REST APIs & SQL"
                      className={`w-full rounded-xl border bg-white px-3.5 py-2 text-sm focus:border-slate-500 outline-none ${
                        !headline.trim() ? "border-amber-400" : "border-slate-200"
                      }`}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Bio / Career Summary <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Short professional summary..."
                      className={`w-full rounded-xl border bg-white px-3.5 py-2 text-sm focus:border-slate-500 outline-none ${
                        !bio.trim() ? "border-amber-400" : "border-slate-200"
                      }`}
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-100">
                  <p className="text-xs text-slate-500">
                    {missingProfileFields.length > 0
                      ? `Remaining: ${missingProfileFields.join(", ")}`
                      : "All required profile details ready!"}
                  </p>
                  <button
                    type="button"
                    disabled={savingSetup || uploading}
                    onClick={handleCompleteSetup}
                    className="inline-flex items-center justify-center gap-2 rounded-xl gradient-brand px-6 py-3 text-sm font-semibold text-white shadow-sm disabled:opacity-60"
                  >
                    <Sparkles className="h-4 w-4" />
                    {savingSetup
                      ? "Saving Profile & Opening Dashboard..."
                      : "Save Profile & Open Dashboard"}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
