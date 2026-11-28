import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Award,
  Bookmark,
  Briefcase,
  Building2,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
  Layers,
  MapPin,
  MessageSquareText,
  PlayCircle,
  Sparkles,
  Upload,
} from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { AlertBanner } from "../components/AlertBanner";
import JobBookmarkAndStatusBar from "../components/JobBookmarkAndStatusBar";
import LinkedInIndeedButtons from "../components/LinkedInIndeedButtons";
import {
  setJobApplicationStatus,
  subscribeToUserNode,
  syncRecommendedJobs,
  toggleBookmarkedJob,
} from "../services/realtimeDb";

export default function DashboardPage() {
  const { firebaseUid } = useAuth();
  const navigate = useNavigate();

  const [summary, setSummary] = useState(null);
  const [recommendations, setRecommendations] = useState([]);
  const [skills, setSkills] = useState([]);
  const [missingSkills, setMissingSkills] = useState([]);
  const [targetRole, setTargetRole] = useState("");
  const [atsScoreMeta, setAtsScoreMeta] = useState(null);
  const [learningMeta, setLearningMeta] = useState({
    overallProgress: 0,
    completedCount: 0,
    totalSkills: 0,
    currentActiveSkill: "",
  });

  const [bookmarks, setBookmarks] = useState({});
  const [jobStatuses, setJobStatuses] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [sumRes, recRes, skillsRes, profRes, rmRes, gapRes, atsRes] =
          await Promise.allSettled([
            api.getDashboardSummary(),
            api.getRecommendations(),
            api.getResumeSkills(),
            api.getProfile(),
            api.getLearningRoadmap(),
            api.getSkillGapAnalysis(),
            api.getAtsScore(),
          ]);
        if (!active) return;

        if (
          sumRes.status === "fulfilled" &&
          (!sumRes.value?.has_resume || !sumRes.value?.profile_completed)
        ) {
          navigate("/setup", { replace: true });
          return;
        }

        const loadedSummary = sumRes.status === "fulfilled" ? sumRes.value : null;
        if (loadedSummary) setSummary(loadedSummary);

        const savedRole =
          profRes.status === "fulfilled" && profRes.value?.target_role
            ? profRes.value.target_role
            : "";
        if (savedRole) setTargetRole(savedRole);

        if (skillsRes.status === "fulfilled" && Array.isArray(skillsRes.value?.skills)) {
          setSkills(skillsRes.value.skills);
        }

        if (rmRes.status === "fulfilled" && rmRes.value) {
          const rm = rmRes.value;
          setLearningMeta({
            overallProgress: rm.overall_progress ?? 0,
            completedCount: rm.completed_count ?? 0,
            totalSkills: rm.total_skills ?? (rm.roadmap || []).length,
            currentActiveSkill: rm.current_active_skill || "",
          });
        }

        if (gapRes.status === "fulfilled" && Array.isArray(gapRes.value?.missing_skills)) {
          setMissingSkills(gapRes.value.missing_skills.slice(0, 6));
        }

        if (atsRes.status === "fulfilled" && atsRes.value) {
          setAtsScoreMeta(atsRes.value);
        }

        const loadedRecs =
          recRes.status === "fulfilled" ? recRes.value.recommendations || [] : [];

        if (loadedSummary?.has_resume && loadedRecs.length === 0) {
          try {
            const generated = await api.generateRecommendations({
              top_k: 10,
              role_filter: savedRole || null,
              include_all_roles: !savedRole,
            });
            if (!active) return;
            const recs = generated.recommendations || [];
            setRecommendations(recs);
            await syncRecommendedJobs(firebaseUid, recs, savedRole).catch(() => {});
            const refreshedSummary = await api.getDashboardSummary().catch(() => null);
            if (active && refreshedSummary) setSummary(refreshedSummary);
          } catch {
            if (active) setRecommendations([]);
          }
        } else {
          setRecommendations(loadedRecs);
        }
      } catch (err) {
        if (active) setError(err.message || "Failed to load dashboard.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [navigate, firebaseUid]);

  useEffect(() => {
    if (!firebaseUid) return () => {};
    const unsubBookmarks = subscribeToUserNode(firebaseUid, "bookmarks", (val) => {
      setBookmarks(val || {});
    });
    const unsubStatuses = subscribeToUserNode(firebaseUid, "jobStatuses", (val) => {
      setJobStatuses(val || {});
    });
    const unsubLearning = subscribeToUserNode(firebaseUid, "learning", (val) => {
      if (!val) return;
      setLearningMeta((prev) => ({
        overallProgress: val.overallProgress ?? prev.overallProgress,
        completedCount: val.completedCount ?? prev.completedCount,
        totalSkills: val.totalSkills ?? prev.totalSkills,
        currentActiveSkill: val.currentActiveSkill || prev.currentActiveSkill,
      }));
    });
    return () => {
      unsubBookmarks();
      unsubStatuses();
      unsubLearning();
    };
  }, [firebaseUid]);

  const handleToggleBookmark = async (job, currentlyBookmarked) => {
    const key = String(job.id);
    setBookmarks((prev) => {
      const next = { ...prev };
      if (currentlyBookmarked) {
        delete next[key];
      } else {
        next[key] = {
          jobId: job.id,
          title: job.title,
          company: job.company,
          location: job.location || "",
          roleCategory: job.role_category || "",
          bookmarkedAt: new Date().toISOString(),
        };
      }
      return next;
    });
    await toggleBookmarkedJob(firebaseUid, job, currentlyBookmarked).catch(() => {});
  };

  const handleChangeJobStatus = async (job, newStatus) => {
    const key = String(job.id);
    setJobStatuses((prev) => {
      const next = { ...prev };
      if (!newStatus) {
        delete next[key];
      } else {
        next[key] = {
          jobId: job.id,
          title: job.title,
          company: job.company,
          location: job.location || "",
          roleCategory: job.role_category || "",
          status: newStatus,
          updatedAt: new Date().toISOString(),
        };
      }
      return next;
    });
    await setJobApplicationStatus(firebaseUid, job, newStatus).catch(() => {});
  };

  const trackedSummary = useMemo(() => {
    const statusValues = Object.values(jobStatuses || {});
    const counts = { Applied: 0, Pending: 0, Interview: 0, Rejected: 0 };
    statusValues.forEach((item) => {
      if (item?.status && counts[item.status] !== undefined) {
        counts[item.status] += 1;
      }
    });
    return {
      totalTracked: statusValues.length,
      bookmarkedCount: Object.keys(bookmarks || {}).length,
      counts,
      recentStatuses: statusValues
        .slice()
        .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))
        .slice(0, 4),
    };
  }, [jobStatuses, bookmarks]);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-32 rounded-2xl bg-slate-200/80" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-white border border-slate-200" />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-white border border-slate-200" />
      </div>
    );
  }

  const visibleMatches = recommendations.slice(0, 4);
  const topScore = summary?.resume_match_percentage ?? recommendations[0]?.final_match_score ?? 0;

  return (
    <div className="space-y-6">
      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />

      {/* Clean High-Contrast Workspace Header */}
      <section className="rounded-2xl bg-slate-900 text-white p-6 sm:p-7 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-semibold text-slate-200">
                {summary?.resume_filename || "Skill Profile"}
              </span>
              {targetRole && (
                <span className="rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-0.5 font-semibold text-emerald-200">
                  Target: {targetRole}
                </span>
              )}
              <span className="text-slate-300">
                {summary?.extracted_skills_count ?? skills.length} Active Skills
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Welcome back, {summary?.user_name || "Explorer"}
            </h1>
            <p className="text-sm text-slate-300 max-w-2xl">
              Review your top role matches, track applications, and continue your sequential skill courses.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to="/setup"
              className="inline-flex items-center gap-2 rounded-xl bg-white text-slate-900 px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-stone-100 transition-colors"
            >
              <Upload className="h-4 w-4" />
              Update Resume / Skills
            </Link>
            <Link
              to={
                learningMeta.currentActiveSkill
                  ? `/learning/${encodeURIComponent(learningMeta.currentActiveSkill)}`
                  : "/roadmap"
              }
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 text-white px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-emerald-500 transition-colors"
            >
              <GraduationCap className="h-4 w-4" />
              {learningMeta.currentActiveSkill
                ? `Continue: ${learningMeta.currentActiveSkill}`
                : "Open Roadmap"}
            </Link>
          </div>
        </div>
      </section>

      {/* Focused 4-Metric Action Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          to="/recommendations"
          className="card-surface p-5 flex items-center justify-between hover:border-slate-300 transition-colors"
        >
          <div>
            <p className="text-xs font-medium text-slate-500">Matched Jobs</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {summary?.recommended_jobs_count ?? recommendations.length}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Browse all openings</p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
            <Briefcase className="h-5 w-5" />
          </div>
        </Link>

        <Link
          to="/recommendations"
          className="card-surface p-5 flex items-center justify-between hover:border-slate-300 transition-colors"
        >
          <div>
            <p className="text-xs font-medium text-slate-500">Top Match Fit</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{topScore}%</p>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[160px]">
              {recommendations[0]?.job?.title || targetRole || "Role compatibility"}
            </p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center">
            <Award className="h-5 w-5" />
          </div>
        </Link>

        <Link
          to="/learning"
          className="card-surface p-5 flex items-center justify-between hover:border-slate-300 transition-colors"
        >
          <div>
            <p className="text-xs font-medium text-slate-500">Learning Progress</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {learningMeta.overallProgress}%
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {learningMeta.totalSkills > 0
                ? `${learningMeta.completedCount}/${learningMeta.totalSkills} skills done`
                : "Start your roadmap"}
            </p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <GraduationCap className="h-5 w-5" />
          </div>
        </Link>

        <Link
          to="/recommendations"
          className="card-surface p-5 flex items-center justify-between hover:border-slate-300 transition-colors"
        >
          <div>
            <p className="text-xs font-medium text-slate-500">Saved &amp; Applied</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {trackedSummary.totalTracked + trackedSummary.bookmarkedCount}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {trackedSummary.bookmarkedCount} saved • {trackedSummary.totalTracked} tracked
            </p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
            <Bookmark className="h-5 w-5" />
          </div>
        </Link>
      </section>

      {/* Main Split Workspace: Top Job Matches + Learning & Application Sidebar */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Top Job Matches (8 columns) */}
        <section className="lg:col-span-8 card-surface p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Top Job Matches{targetRole ? ` • ${targetRole}` : ""}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Apply directly via <strong>LinkedIn</strong> or <strong>Indeed</strong> and track your status.
              </p>
            </div>
            <Link
              to="/recommendations"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-stone-50 self-start sm:self-center"
            >
              View All ({summary?.recommended_jobs_count ?? recommendations.length})
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {visibleMatches.length > 0 ? (
            <div className="grid md:grid-cols-2 gap-4">
              {visibleMatches.map((rec) => (
                <article
                  key={rec.id}
                  className="rounded-2xl border border-slate-200 bg-stone-50/40 p-5 flex flex-col justify-between hover:bg-white hover:shadow-sm transition-all"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Rank #{rec.rank} • {rec.job.role_category}
                        </span>
                        <h3 className="text-base font-bold text-slate-900 mt-1 leading-snug">
                          {rec.job.title}
                        </h3>
                      </div>
                      <span className="shrink-0 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                        {rec.final_match_score}%
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-2">
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="h-3.5 w-3.5" />
                        {rec.job.company}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {rec.job.location}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {(rec.matching_skills || []).slice(0, 3).map((sk) => (
                        <span
                          key={sk}
                          className="rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5 text-[11px] font-medium"
                        >
                          {sk}
                        </span>
                      ))}
                      {(rec.missing_skills || []).slice(0, 2).map((sk) => (
                        <span
                          key={sk}
                          className="rounded-md bg-amber-50 border border-amber-200 text-amber-800 px-2 py-0.5 text-[11px] font-medium"
                        >
                          Gap: {sk}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-200/70 space-y-2.5">
                    <LinkedInIndeedButtons job={rec.job} compact />
                    <JobBookmarkAndStatusBar
                      job={rec.job}
                      isBookmarked={Boolean(bookmarks[String(rec.job.id)])}
                      currentStatus={jobStatuses[String(rec.job.id)]?.status || ""}
                      onToggleBookmark={handleToggleBookmark}
                      onChangeStatus={handleChangeJobStatus}
                    />
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center space-y-2">
              <Briefcase className="h-8 w-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-700">
                No role matches loaded yet
              </p>
              <Link
                to="/recommendations"
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Explore Job Recommendations
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </section>

        {/* Functional Right Rail (4 columns): Active Course, Skill Gaps, Application Pipeline */}
        <aside className="lg:col-span-4 space-y-5">
          {/* Active Learning Course Widget */}
          <div className="card-surface p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5" />
                Active Learning
              </span>
              <span className="text-xs font-bold text-emerald-700">
                {learningMeta.overallProgress}% Done
              </span>
            </div>

            <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, learningMeta.overallProgress))}%` }}
              />
            </div>

            {learningMeta.currentActiveSkill ? (
              <div className="rounded-xl bg-stone-50 border border-slate-200/80 p-3.5 space-y-2">
                <p className="text-xs text-slate-500">Current Unlocked Skill</p>
                <p className="text-base font-bold text-slate-900">
                  {learningMeta.currentActiveSkill}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <Link
                    to={`/learning/${encodeURIComponent(learningMeta.currentActiveSkill)}`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <PlayCircle className="h-3.5 w-3.5" />
                    Resume Course
                  </Link>
                  <Link
                    to="/roadmap"
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Roadmap
                  </Link>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-stone-50 border border-slate-200/80 p-3.5 space-y-2">
                <p className="text-xs text-slate-600">
                  Generate a personalized roadmap to unlock structured courses and quizzes.
                </p>
                <Link
                  to="/roadmap"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Build Roadmap
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>

          {/* Priority Missing Skills Widget */}
          <div className="card-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                Priority Skill Gaps
              </span>
              <Link to="/skill-gap" className="text-xs font-semibold text-slate-700 hover:underline">
                Analyze →
              </Link>
            </div>

            {missingSkills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {missingSkills.map((item) => (
                  <span
                    key={item.skill_name}
                    className="rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1 text-xs font-medium text-amber-900"
                  >
                    {item.skill_name}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                No major skill gaps detected for your active target role.
              </p>
            )}
          </div>

          {/* Application Pipeline Snapshot */}
          <div className="card-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <ClipboardList className="h-3.5 w-3.5" />
                Application Pipeline
              </span>
              <Link
                to="/recommendations"
                className="text-xs font-semibold text-slate-700 hover:underline"
              >
                Manage →
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              {["Applied", "Pending", "Interview", "Rejected"].map((st) => (
                <div
                  key={st}
                  className="rounded-lg border border-slate-200 bg-stone-50/60 px-3 py-2 flex items-center justify-between"
                >
                  <span className="text-slate-600">{st}</span>
                  <span className="font-bold text-slate-900">
                    {trackedSummary.counts[st]}
                  </span>
                </div>
              ))}
            </div>

            {trackedSummary.recentStatuses.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {trackedSummary.recentStatuses.map((item) => (
                  <div
                    key={item.jobId || item.title}
                    className="flex items-center justify-between text-xs border-t border-slate-100 pt-1.5"
                  >
                    <span className="text-slate-700 font-medium truncate pr-2">
                      {item.title}
                    </span>
                    <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {item.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ATS Score & Interview Readiness */}
          <div className="card-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <MessageSquareText className="h-3.5 w-3.5" />
                ATS &amp; Interview Readiness
              </span>
              {atsScoreMeta && (
                <span className="rounded-md bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                  ATS {atsScoreMeta.ats_score}%
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600">
              {atsScoreMeta
                ? `${atsScoreMeta.rating_label} for ${atsScoreMeta.target_role}.`
                : "Inspect your resume ATS audit and practice tailored interview Q&As."}
            </p>
            <div className="flex items-center gap-2 pt-0.5">
              <Link
                to="/resume"
                className="flex-1 text-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                ATS Audit
              </Link>
              <Link
                to="/interview-prep"
                className="flex-1 text-center rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Interview Prep
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
