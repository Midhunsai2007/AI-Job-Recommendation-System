import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderKanban,
  GraduationCap,
  Layers,
  Lock,
  PlayCircle,
  Sparkles,
} from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import AiStatusBanner from "../components/AiStatusBanner";
import { AlertBanner } from "../components/AlertBanner";
import SearchableRoleSelect, { ALL_TRENDING_ROLES } from "../components/SearchableRoleSelect";
import {
  subscribeToUserNode,
  syncLearningProgression,
  syncLearningRoadmap,
} from "../services/realtimeDb";

function formatYearsMonths(years, months) {
  const y = Number(years) || 0;
  const m = Number(months) || 0;
  const parts = [];
  if (y > 0) parts.push(`${y} ${y === 1 ? "year" : "years"}`);
  if (m > 0) parts.push(`${m} ${m === 1 ? "month" : "months"}`);
  return parts.join(" ") || "Flexible";
}

function normalizeStatusBadge(status) {
  if (status === "completed") {
    return {
      label: "Completed",
      className: "bg-emerald-50 text-emerald-700 border-emerald-200",
      Icon: CheckCircle2,
    };
  }
  if (status === "unlocked") {
    return {
      label: "Available Now",
      className: "bg-sky-50 text-sky-800 border-sky-200",
      Icon: PlayCircle,
    };
  }
  return {
    label: "Locked",
    className: "bg-slate-100 text-slate-500 border-slate-200",
    Icon: Lock,
  };
}

export default function LearningRoadmapPage() {
  const { firebaseUid } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const initialSkills = Array.isArray(location.state?.targetSkills)
    ? location.state.targetSkills.join(", ")
    : "";
  const initialRole = location.state?.targetRole || "";

  const [roadmap, setRoadmap] = useState([]);
  const [overallProgress, setOverallProgress] = useState(0);
  const [completedCount, setCompletedCount] = useState(0);
  const [currentActiveSkill, setCurrentActiveSkill] = useState("");
  const [aiStatus, setAiStatus] = useState({ provider: "", message: "" });
  const [targetYears, setTargetYears] = useState(0);
  const [targetMonths, setTargetMonths] = useState(3);
  const [targetRole, setTargetRole] = useState(initialRole || "Python Developer");
  const [customSkills, setCustomSkills] = useState(initialSkills);
  const [activePlanMeta, setActivePlanMeta] = useState({
    role: initialRole || "",
    timeframeLabel: "",
  });

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const applyRoadmapResponse = (rm) => {
    const items = Array.isArray(rm?.roadmap) ? rm.roadmap : [];
    setRoadmap(items);
    const completed =
      rm?.completed_count ?? items.filter((i) => i.status === "completed").length;
    setCompletedCount(completed);
    setOverallProgress(
      rm?.overall_progress ??
        (items.length > 0 ? Math.round((completed / items.length) * 1000) / 10 : 0)
    );
    const active =
      rm?.current_active_skill ||
      items.find((i) => i.status === "unlocked")?.skill_name ||
      items[0]?.skill_name ||
      "";
    setCurrentActiveSkill(active);
    setAiStatus({
      provider: rm?.ai_provider || "",
      message: rm?.ai_status_message || "",
    });
    if (rm?.target_role || rm?.timeframe_label) {
      setActivePlanMeta((prev) => ({
        role: rm.target_role || prev.role,
        timeframeLabel: rm.timeframe_label || prev.timeframeLabel,
      }));
    }
  };

  useEffect(() => {
    Promise.allSettled([api.getLearningRoadmap(), api.getProfile()])
      .then(([rmRes, profRes]) => {
        if (rmRes.status === "fulfilled") {
          applyRoadmapResponse(rmRes.value);
          if (firebaseUid && (rmRes.value.roadmap || []).length > 0) {
            syncLearningProgression(firebaseUid, rmRes.value).catch(() => {});
          }
        } else {
          setError(rmRes.reason?.message || "Failed to load learning roadmap.");
        }
        if (
          !initialRole &&
          profRes.status === "fulfilled" &&
          profRes.value?.target_role &&
          ALL_TRENDING_ROLES.includes(profRes.value.target_role)
        ) {
          setTargetRole(profRes.value.target_role);
        }
      })
      .finally(() => setLoading(false));
  }, [initialRole, firebaseUid]);

  // Real-time listener on users/{uid}/learningRoadmap and users/{uid}/learning
  useEffect(() => {
    if (!firebaseUid) return () => {};
    const unsubRoadmap = subscribeToUserNode(firebaseUid, "learningRoadmap", (val) => {
      if (!val || !Array.isArray(val.items) || val.items.length === 0) return;
      setRoadmap((prev) => {
        const mapped = val.items.map((m, idx) => ({
          id: prev[idx]?.id || `${idx + 1}_${m.skillName}`,
          step_order: m.stepOrder ?? idx + 1,
          skill_name: m.skillName,
          status: m.status || prev[idx]?.status || (idx === 0 ? "unlocked" : "locked"),
          importance: m.importance,
          estimated_duration: m.estimatedDuration,
          text_progress: m.textProgress ?? prev[idx]?.text_progress ?? 0,
          video_progress: m.videoProgress ?? prev[idx]?.video_progress ?? 0,
          best_quiz_score: m.bestQuizScore ?? prev[idx]?.best_quiz_score ?? 0,
          quiz_attempts: m.quizAttempts ?? prev[idx]?.quiz_attempts ?? 0,
          learning_sequence: m.learningSequence || [],
          recommended_courses: m.recommendedCourses || [],
          practical_projects: m.practicalProjects || [],
          generation_source: "realtime_sync",
        }));
        return mapped;
      });
      setActivePlanMeta({
        role: val.targetRole || "",
        timeframeLabel: val.timeframeLabel || "",
      });
      if (val.overallProgress !== undefined) setOverallProgress(Number(val.overallProgress) || 0);
      if (val.completedCount !== undefined) setCompletedCount(Number(val.completedCount) || 0);
      if (val.currentActiveSkill) setCurrentActiveSkill(val.currentActiveSkill);
      if (val.targetYears !== undefined) setTargetYears(Number(val.targetYears) || 0);
      if (val.targetMonths !== undefined) setTargetMonths(Number(val.targetMonths) || 0);
    });

    const unsubLearning = subscribeToUserNode(firebaseUid, "learning", (val) => {
      if (!val) return;
      if (val.overallProgress !== undefined) setOverallProgress(Number(val.overallProgress) || 0);
      if (val.completedCount !== undefined) setCompletedCount(Number(val.completedCount) || 0);
      if (val.currentActiveSkill) setCurrentActiveSkill(val.currentActiveSkill);
      if (Array.isArray(val.skillSequence) && val.skillSequence.length > 0) {
        const statusMap = Object.fromEntries(
          val.skillSequence.map((s) => [s.skillName, s])
        );
        setRoadmap((prev) =>
          prev.map((item) => {
            const match = statusMap[item.skill_name];
            if (!match) return item;
            return {
              ...item,
              status: match.status || item.status,
              text_progress: match.textProgress ?? item.text_progress,
              video_progress: match.videoProgress ?? item.video_progress,
              best_quiz_score: match.bestQuizScore ?? item.best_quiz_score,
              quiz_attempts: match.quizAttempts ?? item.quiz_attempts,
            };
          })
        );
      }
    });

    return () => {
      unsubRoadmap();
      unsubLearning();
    };
  }, [firebaseUid]);

  const handleGenerate = async (e) => {
    e?.preventDefault();
    const y = Math.max(0, Math.min(10, Number(targetYears) || 0));
    const m = Math.max(0, Math.min(11, Number(targetMonths) || 0));
    if (y === 0 && m === 0) {
      setError("Please enter a target time period (at least 1 month or 1 year).");
      return;
    }

    setGenerating(true);
    setError("");
    setSuccess("");
    try {
      const parsedSkills = customSkills
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await api.generateLearningRoadmap({
        target_years: y,
        target_months: m,
        target_role: targetRole.trim() || null,
        target_skills: parsedSkills.length > 0 ? parsedSkills : null,
      });

      const items = res.roadmap || [];
      const tfLabel = res.timeframe_label || formatYearsMonths(y, m);
      const resolvedRole = res.target_role || targetRole.trim();

      applyRoadmapResponse({
        ...res,
        target_role: resolvedRole,
        timeframe_label: tfLabel,
      });

      await Promise.allSettled([
        syncLearningRoadmap(firebaseUid, items, resolvedRole, {
          targetYears: y,
          targetMonths: m,
          timeframeLabel: tfLabel,
          overallProgress: res.overall_progress,
          currentActiveSkill: res.current_active_skill,
        }),
        syncLearningProgression(firebaseUid, res),
      ]);

      setSuccess(
        `Generated ${tfLabel} (${y}:${String(m).padStart(2, "0")}) sequential roadmap${
          resolvedRole ? ` for ${resolvedRole}` : ""
        } across ${res.total_skills} milestones.`
      );
    } catch (err) {
      setError(err.message || "Could not generate learning roadmap.");
    } finally {
      setGenerating(false);
    }
  };

  const nextSkillItem = useMemo(
    () =>
      roadmap.find((item) => item.status === "unlocked") ||
      roadmap.find((item) => item.skill_name === currentActiveSkill) ||
      null,
    [roadmap, currentActiveSkill]
  );

  const formattedCode = `${Number(targetYears) || 0}:${String(Number(targetMonths) || 0).padStart(2, "0")}`;

  return (
    <div className="space-y-6">
      {/* Header + Roadmap vs Learning Navigation Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Skill Roadmap</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Beginner-to-advanced milestone plan generated from your resume skill gaps and target role.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
            <Link
              to="/roadmap"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              <Layers className="h-3.5 w-3.5" />
              Roadmap
            </Link>
            <Link
              to="/learning"
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <GraduationCap className="h-3.5 w-3.5" />
              Learning
            </Link>
          </div>

          <button
            onClick={handleGenerate}
            disabled={generating}
            className="inline-flex items-center gap-2 rounded-xl gradient-brand px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            {generating ? "Generating Roadmap..." : "Generate Roadmap"}
          </button>
        </div>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />
      <AlertBanner type="success" message={success} onDismiss={() => setSuccess("")} />
      <AiStatusBanner provider={aiStatus.provider} message={aiStatus.message} />

      {/* Overall Progress & Next Skill Highlight */}
      {roadmap.length > 0 && (
        <div className="grid lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 card-surface p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Overall Roadmap Completion
                </p>
                <p className="text-sm text-slate-700 mt-0.5">
                  <strong>{completedCount}</strong> of <strong>{roadmap.length}</strong> milestones completed
                  {activePlanMeta.role ? ` • ${activePlanMeta.role}` : ""}
                  {activePlanMeta.timeframeLabel ? ` (${activePlanMeta.timeframeLabel})` : ""}
                </p>
              </div>
              <span className="text-2xl font-bold text-slate-900">{overallProgress}%</span>
            </div>

            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, overallProgress))}%` }}
              />
            </div>

            <p className="text-xs text-slate-500">
              Complete courses sequentially and pass each course quiz with at least <strong>75%</strong> to unlock the next milestone.
            </p>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-slate-900 text-white p-5 flex flex-col justify-between gap-4 shadow-sm">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-sky-200">
                <PlayCircle className="h-3.5 w-3.5" />
                {nextSkillItem ? "Next Skill to Learn" : "All Milestones Completed"}
              </span>
              <h2 className="text-lg font-bold mt-2">
                {nextSkillItem ? nextSkillItem.skill_name : "Roadmap Complete!"}
              </h2>
              <p className="text-xs text-slate-300 mt-1">
                {nextSkillItem
                  ? `Milestone #${nextSkillItem.step_order || 1} • Estimated ${nextSkillItem.estimated_duration}`
                  : "Every skill in this roadmap has passed its mastery quiz."}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                navigate(
                  nextSkillItem
                    ? `/learning/${encodeURIComponent(nextSkillItem.skill_name)}`
                    : "/learning"
                )
              }
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-white text-slate-900 px-4 py-2 text-xs sm:text-sm font-semibold hover:bg-slate-100 transition-colors"
            >
              {nextSkillItem ? "Start Learning Course" : "Review Courses"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Time Period (Years:Months) -> Targeted Role -> Generate */}
      <form onSubmit={handleGenerate} className="card-surface p-5 space-y-4">
        <div className="grid md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Time Period (Years : Months) —{" "}
              <span className="text-slate-500 font-bold">{formattedCode}</span>
            </label>
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5">
              <Calendar className="h-4 w-4 text-slate-400 shrink-0" />
              <div className="flex-1 flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={targetYears}
                  onChange={(e) => setTargetYears(Math.max(0, Math.min(10, Number(e.target.value) || 0)))}
                  aria-label="Years"
                  className="w-14 rounded-lg border border-slate-200 px-2 py-1 text-sm font-semibold text-slate-900 text-center focus:border-slate-500 outline-none"
                />
                <span className="text-xs font-medium text-slate-500">Yrs</span>
              </div>
              <span className="font-bold text-slate-400">:</span>
              <div className="flex-1 flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={11}
                  value={targetMonths}
                  onChange={(e) => setTargetMonths(Math.max(0, Math.min(11, Number(e.target.value) || 0)))}
                  aria-label="Months"
                  className="w-14 rounded-lg border border-slate-200 px-2 py-1 text-sm font-semibold text-slate-900 text-center focus:border-slate-500 outline-none"
                />
                <span className="text-xs font-medium text-slate-500">Mos</span>
              </div>
            </div>
          </div>

          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Targeted Role
            </label>
            <SearchableRoleSelect
              value={targetRole}
              onChange={setTargetRole}
              roles={ALL_TRENDING_ROLES}
              placeholder="Search targeted role (Python, AI, ECE, Mechanical)..."
            />
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={generating}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 text-white px-4 py-2.5 text-sm font-semibold hover:bg-slate-800 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {generating ? "Building Plan..." : "Build Roadmap"}
            </button>
          </div>
        </div>

        <div>
          <input
            type="text"
            value={customSkills}
            onChange={(e) => setCustomSkills(e.target.value)}
            placeholder="Optional specific skills (comma-separated, e.g. Docker, AWS — leave blank to identify missing skills automatically)"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs sm:text-sm text-slate-700 focus:border-slate-500 outline-none"
          />
        </div>
      </form>

      {loading ? (
        <div className="card-surface p-8 text-center text-sm text-slate-500">
          Loading saved roadmap...
        </div>
      ) : roadmap.length === 0 ? (
        <div className="card-surface p-10 text-center">
          <GraduationCap className="h-10 w-10 text-slate-400 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">No learning roadmap generated yet</h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Enter your desired time period (<strong>Years : Months</strong>), select your{" "}
            <strong>Targeted Role</strong>, and click <strong>Build Roadmap</strong>.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {roadmap.map((item, idx) => {
            const status = item.status || (idx === 0 ? "unlocked" : "locked");
            const isLocked = status === "locked";
            const badge = normalizeStatusBadge(status);
            const BadgeIcon = badge.Icon;

            return (
              <div
                key={item.id || item.skill_name}
                className={`card-surface p-6 space-y-4 transition-opacity ${
                  isLocked ? "opacity-80 bg-slate-50/70" : ""
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Milestone {item.step_order || idx + 1}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}
                      >
                        <BadgeIcon className="h-3 w-3" />
                        {badge.label}
                      </span>
                      {Number(item.best_quiz_score) > 0 && (
                        <span className="text-[11px] font-semibold text-slate-600">
                          Best Quiz: {item.best_quiz_score}%
                        </span>
                      )}
                    </div>
                    <h2 className="text-xl font-bold text-slate-900 mt-1">{item.skill_name}</h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-stone-100 border border-stone-200 px-3.5 py-1 text-xs font-semibold text-slate-700">
                      <Clock className="h-3.5 w-3.5" />
                      {item.estimated_duration}
                    </span>

                    {isLocked ? (
                      <span
                        title="Pass the previous skill's quiz with at least 75% to unlock"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-500 cursor-not-allowed"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Locked
                      </span>
                    ) : (
                      <Link
                        to={`/learning/${encodeURIComponent(item.skill_name)}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        {status === "completed" ? "Review Course" : "Open Course"}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    )}
                  </div>
                </div>

                <p className="text-sm text-slate-700 leading-relaxed">{item.importance}</p>

                <div className="grid lg:grid-cols-3 gap-5">
                  <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2.5">
                      Beginner-to-Advanced Sequence
                    </h3>
                    <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-700">
                      {(item.learning_sequence || []).map((step, i) => (
                        <li key={i} className="leading-relaxed">
                          {step}
                        </li>
                      ))}
                    </ol>
                  </div>

                  <div className="rounded-xl bg-blue-50/50 border border-blue-100 p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-blue-800 mb-2.5 flex items-center gap-1.5">
                      <BookOpen className="h-3.5 w-3.5" />
                      Recommended Resources
                    </h3>
                    <div className="space-y-2.5">
                      {(item.recommended_courses || []).map((course, i) => (
                        <div key={i} className="text-xs">
                          <p className="font-semibold text-slate-900">{course.title}</p>
                          <p className="text-slate-500">{course.provider}</p>
                          {course.url ? (
                            <a
                              href={course.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-blue-600 font-semibold hover:underline mt-0.5"
                            >
                              Open Official Resource
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            course.note && <p className="text-slate-500 italic mt-0.5">{course.note}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl bg-stone-100/70 border border-stone-200 p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2.5 flex items-center gap-1.5">
                      <FolderKanban className="h-3.5 w-3.5" />
                      Practical Projects
                    </h3>
                    <ul className="list-disc list-inside space-y-1.5 text-xs text-slate-700">
                      {(item.practical_projects || []).map((proj, i) => (
                        <li key={i} className="leading-relaxed">
                          {proj}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
