import { useEffect, useState } from "react";
import {
  Briefcase,
  Building2,
  CheckCircle2,
  FileText,
  MapPin,
  Send,
  X,
} from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { AlertBanner } from "./AlertBanner";

export default function JobApplyModal({
  job,
  matchScore = null,
  matchingSkills = [],
  existingApplication = null,
  onClose,
  onSubmitted,
}) {
  const { user } = useAuth();
  const [applicantName, setApplicantName] = useState(
    existingApplication?.applicant_name || user?.full_name || ""
  );
  const [applicantEmail, setApplicantEmail] = useState(
    existingApplication?.applicant_email || user?.email || ""
  );
  const [applicantPhone, setApplicantPhone] = useState(
    existingApplication?.applicant_phone || ""
  );
  const [targetRole, setTargetRole] = useState(
    existingApplication?.target_role || job?.role_category || ""
  );
  const [portfolioUrl, setPortfolioUrl] = useState(
    existingApplication?.portfolio_url || ""
  );
  const [yearsExperience, setYearsExperience] = useState(
    existingApplication?.years_experience || "Fresher / 0-1 Years"
  );
  const [coverLetter, setCoverLetter] = useState(existingApplication?.cover_letter || "");
  const [profileInfo, setProfileInfo] = useState({
    resumeFilename: existingApplication?.resume_filename || "",
    skills: existingApplication?.skills_snapshot || [],
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function hydrateDefaults() {
      try {
        const prof = await api.getProfile();
        if (!active || !prof) return;
        if (!existingApplication) {
          setApplicantName((prev) => prev || prof.full_name || "");
          setApplicantEmail((prev) => prev || prof.email || "");
          if (prof.target_role) setTargetRole(prof.target_role);
        }
        setProfileInfo({
          resumeFilename:
            prof.uploaded_resume?.filename || "Manual Skill Profile",
          skills: prof.skills || [],
        });

        if (!existingApplication && !coverLetter) {
          const highlighted =
            matchingSkills.length > 0
              ? matchingSkills.slice(0, 5).join(", ")
              : (prof.skills || []).slice(0, 5).join(", ");
          setCoverLetter(
            `Dear Hiring Team at ${job.company},\n\nI am excited to apply for the ${job.title} position (${job.role_category}). My background includes hands-on proficiency in ${
              highlighted || "relevant engineering and technical tools"
            }, aligned closely with the role requirements.\n\nPlease find my verified skill profile and resume attached. Thank you for considering my application.\n\nBest regards,\n${
              prof.full_name || user?.full_name || ""
            }`
          );
        }
      } catch {
        // non-blocking fallback if profile fetch fails
      }
    }
    if (job) hydrateDefaults();
    return () => {
      active = false;
    };
  }, [job]);

  if (!job) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const saved = await api.submitApplication({
        job_id: job.id,
        applicant_name: applicantName,
        applicant_email: applicantEmail,
        applicant_phone: applicantPhone,
        target_role: targetRole,
        portfolio_url: portfolioUrl,
        years_experience: yearsExperience,
        cover_letter: coverLetter,
      });
      onSubmitted?.(saved);
    } catch (err) {
      setError(err.message || "Could not submit job application.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                <Briefcase className="h-3 w-3" />
                Direct In-App Job Application
              </span>
              {matchScore !== null && (
                <span className="rounded-full gradient-brand px-2.5 py-0.5 text-[11px] font-bold text-white">
                  {matchScore}% Match
                </span>
              )}
            </div>
            <h2 className="text-xl font-bold text-slate-900 mt-2">{job.title}</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5" />
                {job.company}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" />
                {job.location}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close application form"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <AlertBanner type="error" message={error} onDismiss={() => setError("")} />

          {/* Attached Profile & Resume */}
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-xs">
              <FileText className="h-4 w-4 text-indigo-600 shrink-0" />
              <div>
                <p className="font-bold text-slate-800">
                  Attached Profile: {profileInfo.resumeFilename || "Active Skill Profile"}
                </p>
                <p className="text-slate-500">
                  {matchingSkills.length > 0
                    ? `${matchingSkills.length} matching skills auto-included`
                    : `${profileInfo.skills.length} skills included`}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full self-start sm:self-center">
              <CheckCircle2 className="h-3 w-3" />
              Ready to Submit
            </span>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Full Name *
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={applicantName}
                onChange={(e) => setApplicantName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email Address *
              </label>
              <input
                type="email"
                required
                value={applicantEmail}
                onChange={(e) => setApplicantEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Phone Number
              </label>
              <input
                type="text"
                value={applicantPhone}
                onChange={(e) => setApplicantPhone(e.target.value)}
                placeholder="+91 98XXXXXXXX"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Experience Level
              </label>
              <select
                value={yearsExperience}
                onChange={(e) => setYearsExperience(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm focus:border-blue-500 outline-none"
              >
                <option value="Student / Intern">Student / Intern</option>
                <option value="Fresher / 0-1 Years">Fresher / 0-1 Years</option>
                <option value="1-3 Years">1-3 Years</option>
                <option value="3-5 Years">3-5 Years</option>
                <option value="5+ Years">5+ Years</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Target Role
              </label>
              <input
                type="text"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Portfolio / GitHub / LinkedIn URL
              </label>
              <input
                type="url"
                value={portfolioUrl}
                onChange={(e) => setPortfolioUrl(e.target.value)}
                placeholder="https://github.com/username"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-blue-500 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Cover Note / Application Statement
            </label>
            <textarea
              rows={5}
              value={coverLetter}
              onChange={(e) => setCoverLetter(e.target.value)}
              placeholder="Write why you fit this role..."
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-blue-500 outline-none leading-relaxed"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl gradient-brand px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
            >
              <Send className="h-4 w-4" />
              {submitting
                ? "Submitting Application..."
                : existingApplication
                ? "Update Submitted Application"
                : "Submit Application"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

