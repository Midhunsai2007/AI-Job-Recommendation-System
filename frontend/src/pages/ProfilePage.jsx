import { useEffect, useRef, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  FileText,
  Save,
  Upload,
  User,
} from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { AlertBanner } from "../components/AlertBanner";
import SearchableRoleSelect, { ALL_TRENDING_ROLES } from "../components/SearchableRoleSelect";
import {
  subscribeToUserNode,
  syncResumeAnalysis,
  updateUserProfileFields,
} from "../services/realtimeDb";

export default function ProfilePage() {
  const { user, firebaseUid, refreshUser } = useAuth();
  const fileRef = useRef(null);
  const [profile, setProfile] = useState(null);
  const [rtdbMeta, setRtdbMeta] = useState(null);
  const [fullName, setFullName] = useState("");
  const [education, setEducation] = useState("");
  const [targetRole, setTargetRole] = useState("");
  const [interestsText, setInterestsText] = useState("");
  const [headline, setHeadline] = useState("");
  const [bio, setBio] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingResume, setUploadingResume] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const applyProfileState = (res) => {
    setProfile(res);
    setFullName(res.full_name || "");
    setEducation(res.education || "");
    setTargetRole(res.target_role || "");
    setInterestsText((res.career_interests || []).join(", "));
    setHeadline(res.headline || "");
    setBio(res.bio || "");
  };

  useEffect(() => {
    api
      .getProfile()
      .then((res) => applyProfileState(res))
      .catch((err) => setError(err.message || "Failed to load profile."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!firebaseUid) return () => {};
    return subscribeToUserNode(firebaseUid, "profile", (val) => {
      if (!val) return;
      setRtdbMeta(val);
      if (val.name) setFullName((prev) => prev || val.name);
      if (val.education) setEducation((prev) => prev || val.education);
      if (val.targetRole) setTargetRole((prev) => prev || val.targetRole);
      if (Array.isArray(val.careerInterests) && val.careerInterests.length > 0) {
        setInterestsText((prev) => prev || val.careerInterests.join(", "));
      }
      if (val.headline) setHeadline((prev) => prev || val.headline);
      if (val.bio) setBio((prev) => prev || val.bio);
    });
  }, [firebaseUid]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    const interests = interestsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      const updated = await api.updateProfile({
        full_name: fullName,
        education,
        target_role: targetRole,
        career_interests: interests,
        headline,
        bio,
      });
      setProfile(updated);
      await updateUserProfileFields(firebaseUid, {
        name: fullName,
        education,
        targetRole,
        careerInterests: interests,
        headline,
        bio,
      }).catch(() => {});
      await refreshUser();
      setSuccess("Profile updated and synced successfully.");
    } catch (err) {
      setError(err.message || "Failed to save profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleResumeAutoFill = async (file) => {
    if (!file) return;
    setError("");
    setSuccess("");
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please select a valid PDF resume (.pdf).");
      return;
    }
    setUploadingResume(true);
    try {
      const resumeData = await api.uploadResume(file);
      const freshProfile = await api.getProfile();
      applyProfileState(freshProfile);
      await Promise.all([
        syncResumeAnalysis(firebaseUid, resumeData, freshProfile.target_role || "").catch(() => {}),
        updateUserProfileFields(firebaseUid, {
          name: freshProfile.full_name,
          education: freshProfile.education,
          targetRole: freshProfile.target_role,
          careerInterests: freshProfile.career_interests,
          headline: freshProfile.headline,
          bio: freshProfile.bio,
        }).catch(() => {}),
      ]);
      await refreshUser().catch(() => {});
      setSuccess(`Profile details and skills populated from "${file.name}".`);
    } catch (err) {
      setError(err.message || "Could not extract profile details from resume.");
    } finally {
      setUploadingResume(false);
    }
  };

  if (loading) {
    return (
      <div className="card-surface p-8 text-center text-sm text-slate-500">
        Loading your profile...
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          {(rtdbMeta?.photoUrl || user?.photo_url) && (
            <img
              src={rtdbMeta?.photoUrl || user?.photo_url}
              alt={fullName || "User"}
              className="h-14 w-14 rounded-full object-cover border border-slate-200 shadow-xs"
              referrerPolicy="no-referrer"
            />
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-900">User Profile</h1>
              {profile?.profile_completed ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Profile Complete
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                  Incomplete ({profile?.missing_profile_fields?.length || 0} fields remaining)
                </span>
              )}
            </div>
            <p className="text-sm text-slate-600 mt-0.5">
              Manage your education, career interests, headline, and view synced resume data.
            </p>
            {(rtdbMeta?.createdAt || user?.created_at) && (
              <p className="text-xs text-slate-500 mt-1 inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                Account created:{" "}
                {new Date(rtdbMeta?.createdAt || user?.created_at).toLocaleDateString()}
                {firebaseUid ? " • Realtime DB Sync Active" : ""}
              </p>
            )}
          </div>
        </div>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />
      <AlertBanner type="success" message={success} onDismiss={() => setSuccess("")} />

      <div className="card-surface p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-sm font-bold text-slate-900">
            {profile?.uploaded_resume
              ? `Resume Linked: ${profile.uploaded_resume.filename}`
              : "Auto-Fill Profile from Resume (PDF) or Edit Manually Below"}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {profile?.uploaded_resume
              ? "Your Education, Skills, Headline & Summary are synced from your uploaded resume."
              : "Upload a PDF resume to automatically populate your Education, Headline, Bio & Skills."}
          </p>
        </div>
        <div className="shrink-0">
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => handleResumeAutoFill(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={uploadingResume}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-stone-50 disabled:opacity-60"
          >
            <Upload className="h-3.5 w-3.5" />
            {uploadingResume
              ? "Extracting Resume..."
              : profile?.uploaded_resume
              ? "Replace PDF & Refresh"
              : "Upload PDF Resume"}
          </button>
        </div>
      </div>

      <form onSubmit={handleSave} className="card-surface p-6 space-y-5">
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-slate-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Email</label>
            <input
              type="email"
              disabled
              value={profile?.email || ""}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Education</label>
            <input
              type="text"
              required
              value={education}
              onChange={(e) => setEducation(e.target.value)}
              placeholder="e.g. B.Tech Computer Science"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-slate-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Target Role</label>
            <SearchableRoleSelect
              value={targetRole}
              onChange={setTargetRole}
              roles={ALL_TRENDING_ROLES}
              placeholder="Select target role..."
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Career Interests (comma-separated)
            </label>
            <input
              type="text"
              required
              value={interestsText}
              onChange={(e) => setInterestsText(e.target.value)}
              placeholder="Backend Engineering, Applied AI, Cloud"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-slate-500 outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Headline</label>
          <input
            type="text"
            required
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            placeholder="e.g. Python Developer specializing in Django and FastAPI"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-slate-500 outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Bio</label>
          <textarea
            rows={3}
            required
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Short summary about your background and career goals..."
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-slate-500 outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl gradient-brand px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          {saving ? "Saving..." : "Save Profile"}
        </button>
      </form>

      <div className="grid sm:grid-cols-2 gap-6">
        <div className="card-surface p-6">
          <h3 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
            <User className="h-4 w-4 text-slate-700" />
            Synced Resume Skills ({profile?.skills?.length || 0})
          </h3>
          {profile?.skills?.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {profile.skills.map((s) => (
                <span
                  key={s}
                  className="rounded-lg bg-slate-100 border border-slate-200 text-slate-800 px-2.5 py-1 text-xs font-medium"
                >
                  {s}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">Upload a resume or add manual skills to populate.</p>
          )}
        </div>

        <div className="card-surface p-6">
          <h3 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
            <FileText className="h-4 w-4 text-slate-700" />
            Uploaded Resume
          </h3>
          {profile?.uploaded_resume ? (
            <div className="rounded-xl bg-stone-50 border border-slate-200 p-3.5 text-xs text-slate-700 space-y-1">
              <p className="font-bold text-slate-900">{profile.uploaded_resume.filename}</p>
              <p>Size: {(profile.uploaded_resume.file_size_bytes / 1024).toFixed(1)} KB</p>
              <p>Uploaded: {new Date(profile.uploaded_resume.uploaded_at).toLocaleString()}</p>
            </div>
          ) : (
            <p className="text-xs text-slate-500">No resume uploaded yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
