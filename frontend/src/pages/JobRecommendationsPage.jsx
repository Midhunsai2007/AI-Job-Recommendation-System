import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  ExternalLink,
  Globe,
  Layers,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import AiStatusBanner from "../components/AiStatusBanner";
import { AlertBanner } from "../components/AlertBanner";
import JobBookmarkAndStatusBar from "../components/JobBookmarkAndStatusBar";
import LinkedInIndeedButtons from "../components/LinkedInIndeedButtons";
import { ALL_TRENDING_ROLES } from "../components/SearchableRoleSelect";
import {
  setJobApplicationStatus,
  subscribeToUserNode,
  syncRecommendedJobs,
  toggleBookmarkedJob,
} from "../services/realtimeDb";

const ROLE_OPTIONS = ALL_TRENDING_ROLES;

function SourceBadge({ job }) {
  if (!job.is_sample) {
    const labelMap = {
      remotive: "Live • Remotive",
      arbeitnow: "Live • Arbeitnow",
      jobicy: "Live • Jobicy",
      remoteok: "Live • RemoteOK",
      himalayas: "Live • Himalayas",
    };
    const label = labelMap[job.source_name] || `Live • ${job.source_name || "External"}`;
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold">
        <Globe className="h-3 w-3" />
        {label}
      </span>
    );
  }
  return (
    <span className="rounded-full bg-slate-100 text-slate-600 px-2.5 py-0.5 text-[11px] font-medium">
      Curated Role
    </span>
  );
}

function SearchLinksStrip({ links = [], job = null }) {
  const onlyLinkedInIndeed = (links || []).filter(
    (l) => l.portal === "LinkedIn" || l.portal === "Indeed"
  );
  if (onlyLinkedInIndeed.length === 0 && !job) return null;
  return (
    <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        Apply Job via LinkedIn or Indeed
      </p>
      <LinkedInIndeedButtons
        job={onlyLinkedInIndeed.length > 0 ? { search_links: onlyLinkedInIndeed } : job}
      />
    </div>
  );
}

export default function JobRecommendationsPage() {
  const { firebaseUid } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("top10"); // top10 | bookmarked | roles | catalog | portals
  const [recommendations, setRecommendations] = useState([]);
  const [bookmarks, setBookmarks] = useState({});
  const [jobStatuses, setJobStatuses] = useState({});
  const [roles, setRoles] = useState([]);
  const [catalogJobs, setCatalogJobs] = useState([]);
  const [portals, setPortals] = useState([]);
  const [aiStatus, setAiStatus] = useState({ provider: "", message: "" });
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [syncingLive, setSyncingLive] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [roleFilter, setRoleFilter] = useState("");
  const [searching, setSearching] = useState(false);

  // Modal state
  const [selectedExplanation, setSelectedExplanation] = useState(null);
  const [loadingExplanation, setLoadingExplanation] = useState(false);
  const [selectedJobDetails, setSelectedJobDetails] = useState(null);
  const [loadingJobDetails, setLoadingJobDetails] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    setError("");
    try {
      const [recRes, jobsRes, portalsRes, profRes] = await Promise.all([
        api.getRecommendations(),
        api.listJobs({ limit: 150 }),
        api.getCareerPortals(),
        api.getProfile().catch(() => null),
      ]);
      const savedTargetRole = profRes?.target_role || "";
      if (savedTargetRole) {
        setRoleFilter(savedTargetRole);
      }
      setRecommendations(recRes.recommendations || []);
      setAiStatus({ provider: recRes.ai_provider, message: recRes.ai_status_message });
      setCatalogJobs(jobsRes || []);
      setPortals(portalsRes?.portals || []);

      try {
        const roleRes = await api.getRoleRecommendations();
        setRoles(roleRes || []);
      } catch {
        setRoles([]);
      }
    } catch (err) {
      setError(err.message || "Failed to load recommendations.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (!firebaseUid) return () => {};
    const unsubBookmarks = subscribeToUserNode(firebaseUid, "bookmarks", (val) => {
      setBookmarks(val || {});
    });
    const unsubStatuses = subscribeToUserNode(firebaseUid, "jobStatuses", (val) => {
      setJobStatuses(val || {});
    });
    return () => {
      unsubBookmarks();
      unsubStatuses();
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
    try {
      await toggleBookmarkedJob(firebaseUid, job, currentlyBookmarked);
    } catch (err) {
      setError(err.message || "Could not update bookmark in Realtime Database.");
    }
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
    try {
      await setJobApplicationStatus(firebaseUid, job, newStatus);
    } catch (err) {
      setError(err.message || "Could not update job status in Realtime Database.");
    }
  };

  const handleSyncLiveJobs = async () => {
    setSyncingLive(true);
    setError("");
    setSuccess("");
    try {
      const stats = await api.syncLiveJobs(20);
      const jobsRes = await api.listJobs({ limit: 150 });
      setCatalogJobs(jobsRes || []);
      const countsText = Object.entries(stats.provider_counts || {})
        .map(([k, v]) => `${k}: ${v}`)
        .join(", ");
      setSuccess(
        `Synced live postings (${countsText}). Added ${stats.inserted}, updated ${stats.updated}. Total jobs available: ${stats.total_jobs_indexed}.`
      );
    } catch (err) {
      setError(err.message || "Could not sync live external jobs.");
    } finally {
      setSyncingLive(false);
    }
  };

  const handleGenerate = async () => {
    setGenerating(true);
    setError("");
    setSuccess("");
    const trimmedRole = roleFilter.trim();
    try {
      const res = await api.generateRecommendations({
        top_k: 10,
        source_filter: "all",
        role_filter: trimmedRole || null,
        include_all_roles: !trimmedRole,
      });
      const recsList = res.recommendations || [];
      setRecommendations(recsList);
      setAiStatus({ provider: res.ai_provider, message: res.ai_status_message });
      await syncRecommendedJobs(firebaseUid, recsList, trimmedRole).catch(() => {});
      const roleRes = await api.getRoleRecommendations();
      setRoles(roleRes || []);
      setActiveTab("top10");
      setSuccess(
        `Generated top ${res.total} job matches${trimmedRole ? ` for "${trimmedRole}"` : " across all roles"}.`
      );
    } catch (err) {
      setError(err.message || "Please upload a PDF resume or enter skills first.");
    } finally {
      setGenerating(false);
    }
  };

  const handleSearch = async (e) => {
    e.preventDefault();
    setSearching(true);
    setError("");
    try {
      const jobs = await api.searchJobs({
        query: roleFilter.trim(),
        limit: 100,
      });
      setCatalogJobs(jobs || []);
      if (activeTab !== "top10") {
        setActiveTab("catalog");
      }
    } catch (err) {
      setError(err.message || "Job search failed.");
    } finally {
      setSearching(false);
    }
  };

  const handleResetSearch = async () => {
    setRoleFilter("");
    setError("");
    try {
      const jobs = await api.listJobs({ limit: 150 });
      setCatalogJobs(jobs || []);
    } catch (err) {
      setError(err.message || "Failed to reset job list.");
    }
  };

  const handleViewCatalogJob = async (jobId) => {
    setLoadingJobDetails(true);
    setSelectedJobDetails(null);
    setError("");
    try {
      const job = await api.getJob(jobId);
      setSelectedJobDetails(job);
    } catch (err) {
      setError(err.message || "Could not load job details.");
    } finally {
      setLoadingJobDetails(false);
    }
  };

  const handleViewDetails = async (jobId) => {
    setLoadingExplanation(true);
    setSelectedExplanation(null);
    setError("");
    try {
      const exp = await api.getJobExplanation(jobId);
      setSelectedExplanation(exp);
    } catch (err) {
      setError(err.message || "Could not load match explanation.");
    } finally {
      setLoadingExplanation(false);
    }
  };

  const liveJobCount = catalogJobs.filter((j) => !j.is_sample).length;
  const visibleRecommendations = roleFilter
    ? recommendations.filter(
        (rec) =>
          (rec.job.role_category || "").toLowerCase().includes(roleFilter.toLowerCase()) ||
          (rec.job.title || "").toLowerCase().includes(roleFilter.toLowerCase())
      )
    : recommendations;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Job Recommendations</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Explore your matched roles and apply directly through <strong>LinkedIn</strong> or <strong>Indeed</strong> ({liveJobCount} live +{" "}
            {catalogJobs.length - liveJobCount} curated jobs available).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleSyncLiveJobs}
            disabled={syncingLive}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 transition-colors"
          >
            <RefreshCw className={`h-4 w-4 ${syncingLive ? "animate-spin" : ""}`} />
            {syncingLive ? "Syncing Live Jobs..." : "Sync Live Jobs"}
          </button>
          <button
            onClick={handleGenerate}
            disabled={generating}
            className="inline-flex items-center justify-center gap-2 rounded-xl gradient-brand px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            {generating ? "Finding Best Matches..." : "Generate Top 10 Job Matches"}
          </button>
        </div>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />
      <AlertBanner type="success" message={success} onDismiss={() => setSuccess("")} />
      <AiStatusBanner provider={aiStatus.provider} message={aiStatus.message} />

      {/* Single Flexible Job Role Search Bar */}
      <form
        onSubmit={handleSearch}
        className="card-surface p-3.5 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
      >
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            list="job-role-options"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            placeholder="Search by job role (e.g. Python Developer, Full Stack, ECE, Mechanical)..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-800 focus:border-slate-500 focus:ring-2 focus:ring-slate-100 outline-none"
          />
          <datalist id="job-role-options">
            {ROLE_OPTIONS.map((role) => (
              <option key={role} value={role} />
            ))}
          </datalist>
        </div>
        <button
          type="submit"
          disabled={searching}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 text-white px-5 py-2.5 text-sm font-semibold hover:bg-slate-800 disabled:opacity-60"
        >
          <Search className="h-4 w-4" />
          {searching ? "Searching..." : "Search Role"}
        </button>
        <button
          type="button"
          onClick={handleResetSearch}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-stone-100"
        >
          <RotateCcw className="h-4 w-4" />
          Clear
        </button>
      </form>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-2">
        <div className="flex flex-wrap gap-2">
          {[
            { id: "top10", label: `Top AI Matches (${visibleRecommendations.length})` },
            { id: "bookmarked", label: `Bookmarked (${Object.keys(bookmarks).length})` },
            { id: "roles", label: `Target Career Roles (${roles.length})` },
            { id: "catalog", label: `Job Catalog (${catalogJobs.length})` },
            { id: "portals", label: `Job Portals Directory (${portals.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                activeTab === tab.id
                  ? "gradient-brand text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {roleFilter && (
          <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-xs font-semibold text-blue-800">
            <span>Targeted Role Only: {roleFilter}</span>
            <button
              type="button"
              onClick={() => setRoleFilter("")}
              className="text-blue-600 hover:text-blue-900 underline"
            >
              Show All Roles
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="card-surface p-8 text-center text-sm text-slate-500">
          Loading job recommendations...
        </div>
      ) : activeTab === "top10" ? (
        visibleRecommendations.length === 0 ? (
          <div className="card-surface p-10 text-center">
            <Briefcase className="h-10 w-10 text-slate-400 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-800">
              {roleFilter
                ? `No generated matches currently filtered for "${roleFilter}"`
                : "No AI recommendations yet"}
            </h3>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              {roleFilter
                ? `Click "Generate Top 10 AI Matches" above to match jobs specifically for ${roleFilter}, or click "Show All Roles".`
                : "Upload your PDF resume or enter skills manually, then click \"Generate Top 10 AI Matches\"."}
            </p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-5">
            {visibleRecommendations.map((rec) => {
              return (
                <div key={rec.id} className="card-surface p-6 flex flex-col justify-between hover:shadow-md transition-shadow">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-blue-600 uppercase tracking-wider">
                            Rank #{rec.rank} • {rec.job.role_category}
                          </span>
                          <SourceBadge job={rec.job} />
                        </div>
                        <h3 className="text-lg font-bold text-slate-900 mt-1">{rec.job.title}</h3>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
                          <span className="inline-flex items-center gap-1">
                            <Building2 className="h-3.5 w-3.5" />
                            {rec.job.company}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5" />
                            {rec.job.location}
                          </span>
                          <span>Exp: {rec.job.experience_level}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="inline-block rounded-xl gradient-brand px-3 py-1.5 text-sm font-extrabold text-white">
                          {rec.final_match_score}% Match
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 mt-4">
                      <div className="rounded-xl bg-stone-100 border border-slate-200 px-3 py-2">
                        <p className="text-[11px] text-slate-500">Overall Fit</p>
                        <p className="text-sm font-bold text-slate-900">
                          {rec.final_match_score}%
                        </p>
                      </div>
                      <div className="rounded-xl bg-teal-50/70 border border-teal-200 px-3 py-2">
                        <p className="text-[11px] text-slate-500">Skill Match</p>
                        <p className="text-sm font-bold text-teal-800">
                          {rec.skill_coverage_score}%
                        </p>
                      </div>
                    </div>

                    {(rec.scoring_breakdown?.location_matched ||
                      rec.scoring_breakdown?.preferred_skills_matched?.length > 0) && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {rec.scoring_breakdown?.location_matched && (
                          <span className="rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                            Location Match (+{rec.scoring_breakdown.location_bonus}%)
                          </span>
                        )}
                        {rec.scoring_breakdown?.preferred_skills_matched?.length > 0 && (
                          <span className="rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                            Preferred: {rec.scoring_breakdown.preferred_skills_matched.join(", ")}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="mt-4">
                      <p className="text-xs font-semibold text-slate-500 mb-1.5">Required Skills</p>
                      <div className="flex flex-wrap gap-1.5">
                        {(rec.job.required_skills || []).map((sk) => {
                          const isMatched = (rec.matching_skills || []).includes(sk);
                          return (
                            <span
                              key={sk}
                              className={`rounded-lg px-2 py-0.5 text-xs font-medium border ${
                                isMatched
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : "bg-amber-50 text-amber-800 border-amber-200"
                              }`}
                            >
                              {sk}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <p className="mt-3 text-xs text-slate-600 line-clamp-2">
                      {rec.explanation_summary}
                    </p>
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-100 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Apply Job
                      </span>
                      <button
                        type="button"
                        onClick={() => handleViewDetails(rec.job.id)}
                        className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
                      >
                        View Details
                      </button>
                    </div>
                    <LinkedInIndeedButtons job={rec.job} compact />
                    <JobBookmarkAndStatusBar
                      job={rec.job}
                      isBookmarked={Boolean(bookmarks[String(rec.job.id)])}
                      currentStatus={jobStatuses[String(rec.job.id)]?.status || ""}
                      onToggleBookmark={handleToggleBookmark}
                      onChangeStatus={handleChangeJobStatus}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : activeTab === "bookmarked" ? (
        Object.values(bookmarks).length === 0 ? (
          <div className="card-surface p-10 text-center">
            <Briefcase className="h-10 w-10 text-slate-400 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-800">No bookmarked jobs yet</h3>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              Click <strong>Bookmark</strong> on any recommended or catalog job to save it here in real time.
            </p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-5">
            {Object.values(bookmarks).map((bm) => {
              const jobObj = {
                id: bm.jobId,
                title: bm.title,
                company: bm.company,
                location: bm.location || "Remote",
                role_category: bm.roleCategory || "",
              };
              return (
                <div key={bm.jobId} className="card-surface p-6 flex flex-col justify-between">
                  <div>
                    <span className="text-xs font-semibold text-slate-500">{bm.roleCategory}</span>
                    <h3 className="text-lg font-bold text-slate-900 mt-0.5">{bm.title}</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {bm.company} • {bm.location}
                    </p>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-100 space-y-2.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
                      Apply Job
                    </span>
                    <LinkedInIndeedButtons job={jobObj} compact />
                    <JobBookmarkAndStatusBar
                      job={jobObj}
                      isBookmarked={Boolean(bookmarks[String(bm.jobId)])}
                      currentStatus={jobStatuses[String(bm.jobId)]?.status || ""}
                      onToggleBookmark={handleToggleBookmark}
                      onChangeStatus={handleChangeJobStatus}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : activeTab === "roles" ? (
        roles.length === 0 ? (
          <div className="card-surface p-10 text-center text-sm text-slate-500">
            Upload your PDF resume or save manual skills to evaluate fit across trending roles.
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-5">
            {roles.map((r) => (
              <div key={r.role} className="card-surface p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <Layers className="h-4 w-4 text-indigo-600" />
                      {r.role}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Skill Match {r.skill_coverage_score}% • Overall Fit {r.match_percentage}%
                    </p>
                  </div>
                  <span className="rounded-xl gradient-brand px-3 py-1.5 text-sm font-bold text-white">
                    {r.match_percentage}%
                  </span>
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-500 mb-1.5">Relevant Existing Skills</p>
                  <div className="flex flex-wrap gap-1.5">
                    {r.relevant_existing_skills.length > 0 ? (
                      r.relevant_existing_skills.map((s) => (
                        <span key={s} className="rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5 text-xs font-medium">
                          {s}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-slate-400">None detected yet</span>
                    )}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-500 mb-1.5">Missing Skills / Recommended Tech</p>
                  <div className="flex flex-wrap gap-1.5">
                    {r.missing_skills.length > 0 ? (
                      r.missing_skills.map((s) => (
                        <span key={s} className="rounded-md bg-amber-50 border border-amber-200 text-amber-800 px-2 py-0.5 text-xs font-medium">
                          {s}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-emerald-600 font-medium">All core skills covered!</span>
                    )}
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                  <p className="text-xs font-semibold text-slate-700 mb-1">Suggested Learning Next Steps</p>
                  <ul className="list-disc list-inside text-xs text-slate-600 space-y-1">
                    {r.suggested_learning_roadmap.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ul>
                </div>

                {r.missing_skills.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      navigate("/roadmap", {
                        state: { targetRole: r.role, targetSkills: r.missing_skills },
                      })
                    }
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition-colors"
                  >
                    Build Learning Roadmap for {r.role}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )
      ) : activeTab === "catalog" ? (
        <div className="grid md:grid-cols-2 gap-5">
          {catalogJobs.map((job) => (
              <div key={job.id} className="card-surface p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-indigo-600">{job.role_category}</span>
                      <h3 className="text-base font-bold text-slate-900">{job.title}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {job.company} • {job.location} • {job.experience_level}
                      </p>
                    </div>
                    <SourceBadge job={job} />
                  </div>
                  <p className="text-xs text-slate-600 mt-3 leading-relaxed line-clamp-3">{job.description}</p>
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {(job.required_skills || []).map((sk) => (
                      <span
                        key={sk}
                        className="rounded-md bg-blue-50 text-blue-700 border border-blue-100 px-2 py-0.5 text-xs font-medium"
                      >
                        {sk}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Apply Job
                    </span>
                    <button
                      type="button"
                      onClick={() => handleViewCatalogJob(job.id)}
                      className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
                    >
                      View Details
                    </button>
                  </div>
                  <LinkedInIndeedButtons job={job} compact />
                  <JobBookmarkAndStatusBar
                    job={job}
                    isBookmarked={Boolean(bookmarks[String(job.id)])}
                    currentStatus={jobStatuses[String(job.id)]?.status || ""}
                    onToggleBookmark={handleToggleBookmark}
                    onChangeStatus={handleChangeJobStatus}
                  />
                </div>
              </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl bg-blue-50/80 border border-blue-200 px-4 py-3 text-xs sm:text-sm text-blue-900">
            <strong>Official Job &amp; Internship Portals:</strong> Browse trusted portals directly
            below if you also want to explore external listings alongside applying directly inside AI Job Recommendation System.
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {portals.map((portal) => (
              <div key={portal.url} className="card-surface p-5 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-blue-50 border border-blue-200 text-blue-700 px-2.5 py-0.5 text-[11px] font-semibold">
                      {portal.category}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500">{portal.access_mode}</span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 mt-2">{portal.name}</h3>
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{portal.description}</p>
                </div>
                <div className="pt-3 border-t border-slate-100 flex justify-end">
                  <a
                    href={portal.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl gradient-brand px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95"
                  >
                    Open Portal
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Explanation Modal */}
      {(loadingExplanation || selectedExplanation) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[88vh] overflow-y-auto shadow-2xl border border-slate-200 p-6 sm:p-8">
            {loadingExplanation ? (
              <p className="text-sm text-slate-600 py-8 text-center">Loading AI match explanation...</p>
            ) : (
              selectedExplanation && (
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
                    <div>
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                        Job Match Insights
                      </span>
                      <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                        {selectedExplanation.job_title}
                      </h2>
                      <p className="text-sm text-slate-500">{selectedExplanation.company}</p>
                    </div>
                    <button
                      onClick={() => setSelectedExplanation(null)}
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>

                  <div className="rounded-xl bg-stone-100 border border-slate-200 p-4">
                    <p className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                      Match Overview
                    </p>
                    <p className="text-sm font-bold text-slate-900 mt-1">
                      Overall Match: {selectedExplanation.match_score}% • Skill Match: {selectedExplanation.skill_coverage_score}%
                    </p>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-900 mb-1.5">Why This Job Matches You</h3>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {selectedExplanation.why_matches}
                    </p>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-4">
                      <h4 className="text-xs font-bold uppercase text-emerald-800 mb-2 flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4" />
                        Matching Skills
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedExplanation.matching_skills.map((s) => (
                          <span key={s} className="rounded-md bg-white border border-emerald-200 px-2 py-0.5 text-xs font-medium text-emerald-800">
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-4">
                      <h4 className="text-xs font-bold uppercase text-amber-800 mb-2 flex items-center gap-1.5">
                        <XCircle className="h-4 w-4" />
                        Missing Skills
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedExplanation.missing_skills.length > 0 ? (
                          selectedExplanation.missing_skills.map((s) => (
                            <span key={s} className="rounded-md bg-white border border-amber-200 px-2 py-0.5 text-xs font-medium text-amber-800">
                              {s}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-emerald-700">No missing core skills</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-900 mb-1.5">Relevant Projects &amp; Experience</h3>
                    <ul className="list-disc list-inside text-sm text-slate-600 space-y-1">
                      {selectedExplanation.relevant_projects_experience.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-900 mb-1.5">Suggestions to Improve Match</h3>
                    <ul className="list-disc list-inside text-sm text-slate-600 space-y-1">
                      {selectedExplanation.suggestions_to_improve.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <SearchLinksStrip links={selectedExplanation.search_links} />
                </div>
              )
            )}
          </div>
        </div>
      )}

      {/* Catalog Job Details Modal */}
      {(loadingJobDetails || selectedJobDetails) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[85vh] overflow-y-auto shadow-2xl border border-slate-200 p-6 sm:p-8">
            {loadingJobDetails ? (
              <p className="text-sm text-slate-600 py-6 text-center">Loading job details...</p>
            ) : (
              selectedJobDetails && (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
                    <div>
                      <span className="text-xs font-semibold text-indigo-600">
                        {selectedJobDetails.role_category} • {selectedJobDetails.employment_type}
                      </span>
                      <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                        {selectedJobDetails.title}
                      </h2>
                      <p className="text-sm text-slate-500">
                        {selectedJobDetails.company} • {selectedJobDetails.location}
                      </p>
                    </div>
                    <button
                      onClick={() => setSelectedJobDetails(null)}
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
                      <p className="text-slate-500">Experience</p>
                      <p className="font-bold text-slate-900 mt-0.5">{selectedJobDetails.experience_level}</p>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
                      <p className="text-slate-500">Compensation Range</p>
                      <p className="font-bold text-slate-900 mt-0.5">
                        {selectedJobDetails.salary_range || "Not specified"}
                      </p>
                    </div>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 mb-1">Description</h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{selectedJobDetails.description}</p>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 mb-1.5">Required Skills</h3>
                    <div className="flex flex-wrap gap-1.5">
                      {(selectedJobDetails.required_skills || []).map((s) => (
                        <span key={s} className="rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-xs font-medium text-blue-800">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                  {selectedJobDetails.preferred_skills?.length > 0 && (
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 mb-1.5">Preferred Skills</h3>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedJobDetails.preferred_skills.map((s) => (
                          <span key={s} className="rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700">
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  <SearchLinksStrip links={selectedJobDetails.search_links} job={selectedJobDetails} />
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
