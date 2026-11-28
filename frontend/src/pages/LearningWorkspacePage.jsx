import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  ExternalLink,
  FileText,
  GraduationCap,
  Layers,
  Lightbulb,
  Lock,
  PlayCircle,
  RefreshCw,
  Video,
} from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import AiStatusBanner from "../components/AiStatusBanner";
import { AlertBanner } from "../components/AlertBanner";
import YouTubeEmbedPlayer from "../components/YouTubeEmbedPlayer";
import {
  recordQuizAttemptRealtime,
  subscribeToUserNode,
  syncCourseProgressSnapshot,
  syncLearningProgression,
  syncLearningRoadmap,
} from "../services/realtimeDb";

export default function LearningWorkspacePage() {
  const { skillSlug } = useParams();
  const decodedSkill = skillSlug ? decodeURIComponent(skillSlug) : "";
  const navigate = useNavigate();
  const { firebaseUid } = useAuth();

  const [roadmapResp, setRoadmapResp] = useState(null);
  const [course, setCourse] = useState(null);
  const [lockedError, setLockedError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Learning UI mode: "text" | "video" | "quiz"
  const [activeTab, setActiveTab] = useState("text");
  const [activeTopicIdx, setActiveTopicIdx] = useState(0);
  const [savingProgress, setSavingProgress] = useState(false);

  // Quiz state
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizSession, setQuizSession] = useState(null);
  const [questionIdx, setQuestionIdx] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [quizResult, setQuizResult] = useState(null);

  const loadWorkspace = async (targetSkill = decodedSkill) => {
    setLoading(true);
    setError("");
    setLockedError("");
    try {
      const rm = await api.getLearningRoadmap();
      setRoadmapResp(rm);
      if (firebaseUid && (rm.roadmap || []).length > 0) {
        syncLearningProgression(firebaseUid, rm).catch(() => {});
      }

      if (!rm.roadmap || rm.roadmap.length === 0) {
        setCourse(null);
        return;
      }

      const desiredSkill =
        targetSkill ||
        rm.current_active_skill ||
        rm.roadmap.find((item) => item.status === "unlocked")?.skill_name ||
        rm.roadmap[0].skill_name;

      try {
        const courseData = await api.getCourse(desiredSkill);
        setCourse(courseData);
        setActiveTopicIdx(0);
        setQuizSession(null);
        setQuizResult(null);
        if (firebaseUid) {
          syncCourseProgressSnapshot(firebaseUid, courseData).catch(() => {});
        }
      } catch (courseErr) {
        if (courseErr.status === 403 || String(courseErr.message || "").toLowerCase().includes("locked")) {
          setCourse(null);
          setLockedError(
            courseErr.message ||
              "This skill is currently locked. Pass the previous skill quiz with at least 75% to unlock it."
          );
        } else {
          setError(courseErr.message || "Could not load course lessons.");
        }
      }
    } catch (err) {
      setError(err.message || "Failed to load your learning workspace.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspace(decodedSkill);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decodedSkill]);

  // Listen to Firebase RTDB for live progression & score updates
  useEffect(() => {
    if (!firebaseUid) return () => {};
    return subscribeToUserNode(firebaseUid, "learning", (val) => {
      if (!val) return;
      if (Array.isArray(val.skillSequence) && val.skillSequence.length > 0) {
        const byName = Object.fromEntries(val.skillSequence.map((s) => [s.skillName, s]));
        setRoadmapResp((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            overall_progress: val.overallProgress ?? prev.overall_progress,
            completed_count: val.completedCount ?? prev.completed_count,
            current_active_skill: val.currentActiveSkill || prev.current_active_skill,
            roadmap: (prev.roadmap || []).map((item) => {
              const s = byName[item.skill_name];
              if (!s) return item;
              return {
                ...item,
                status: s.status || item.status,
                text_progress: s.textProgress ?? item.text_progress,
                video_progress: s.videoProgress ?? item.video_progress,
                best_quiz_score: s.bestQuizScore ?? item.best_quiz_score,
                quiz_attempts: s.quizAttempts ?? item.quiz_attempts,
              };
            }),
          };
        });
      }
    });
  }, [firebaseUid]);

  const handleToggleTopicComplete = async (topicTitle) => {
    if (!course) return;
    const prevTopics = Array.isArray(course.completed_topics) ? course.completed_topics : [];
    const nextTopics = prevTopics.includes(topicTitle)
      ? prevTopics.filter((t) => t !== topicTitle)
      : [...prevTopics, topicTitle];

    setSavingProgress(true);
    try {
      const updated = await api.updateLessonProgress({
        skill_name: course.skill_name,
        completed_topics: nextTopics,
      });
      const mergedCourse = {
        ...course,
        completed_topics: updated.completed_topics || nextTopics,
        text_progress: updated.text_progress,
        video_progress: updated.video_progress,
      };
      setCourse(mergedCourse);
      if (firebaseUid) {
        syncCourseProgressSnapshot(firebaseUid, mergedCourse).catch(() => {});
      }
    } catch (err) {
      setError(err.message || "Could not save topic completion.");
    } finally {
      setSavingProgress(false);
    }
  };

  const handleMarkVideoWatched = async (videoId) => {
    if (!course || !videoId) return;
    const prevWatched = Array.isArray(course.watched_videos) ? course.watched_videos : [];
    if (prevWatched.includes(videoId)) return;

    const nextWatched = [...prevWatched, videoId];
    try {
      const updated = await api.updateLessonProgress({
        skill_name: course.skill_name,
        watched_videos: nextWatched,
      });
      const mergedCourse = {
        ...course,
        watched_videos: updated.watched_videos || nextWatched,
        text_progress: updated.text_progress,
        video_progress: updated.video_progress,
      };
      setCourse(mergedCourse);
      if (firebaseUid) {
        syncCourseProgressSnapshot(firebaseUid, mergedCourse).catch(() => {});
      }
    } catch (err) {
      setError(err.message || "Could not save video progress.");
    }
  };

  const handleStartQuiz = async () => {
    if (!course) return;
    setQuizLoading(true);
    setError("");
    setQuizResult(null);
    try {
      const qData = await api.generateQuiz(course.skill_name);
      setQuizSession(qData);
      setQuestionIdx(0);
      setAnswers(new Array((qData.questions || []).length).fill(null));
      setActiveTab("quiz");
    } catch (err) {
      setError(err.message || "Could not generate quiz for this course.");
    } finally {
      setQuizLoading(false);
    }
  };

  const handleSelectOption = (optionIdx) => {
    setAnswers((prev) => {
      const copy = [...prev];
      copy[questionIdx] = optionIdx;
      return copy;
    });
  };

  const handleSubmitQuiz = async () => {
    if (!quizSession) return;
    const unansweredIdx = answers.findIndex((a) => a === null || a === undefined);
    if (unansweredIdx !== -1) {
      setQuestionIdx(unansweredIdx);
      setError(`Please answer Question ${unansweredIdx + 1} before submitting.`);
      return;
    }

    setSubmittingQuiz(true);
    setError("");
    try {
      const res = await api.submitQuiz(quizSession.quiz_id, answers);
      setQuizResult(res);

      // Reload authoritative roadmap + course status from backend and sync RTDB
      const [freshRoadmap, freshCourse] = await Promise.allSettled([
        api.getLearningRoadmap(),
        api.getCourse(course.skill_name),
      ]);

      const rmVal = freshRoadmap.status === "fulfilled" ? freshRoadmap.value : roadmapResp;
      if (freshRoadmap.status === "fulfilled") setRoadmapResp(rmVal);
      if (freshCourse.status === "fulfilled") setCourse(freshCourse.value);

      if (firebaseUid) {
        await Promise.allSettled([
          recordQuizAttemptRealtime(firebaseUid, res),
          freshCourse.status === "fulfilled"
            ? syncCourseProgressSnapshot(firebaseUid, freshCourse.value)
            : Promise.resolve(),
          rmVal
            ? Promise.all([
                syncLearningProgression(firebaseUid, rmVal),
                syncLearningRoadmap(firebaseUid, rmVal.roadmap || [], rmVal.target_role || "", {
                  timeframeLabel: rmVal.timeframe_label || "",
                  overallProgress: rmVal.overall_progress,
                  currentActiveSkill: rmVal.current_active_skill,
                }),
              ])
            : Promise.resolve(),
        ]);
      }
    } catch (err) {
      setError(err.message || "Failed to submit quiz.");
    } finally {
      setSubmittingQuiz(false);
    }
  };

  const roadmapItems = roadmapResp?.roadmap || [];
  const overallProgress = roadmapResp?.overall_progress ?? 0;
  const topics = course?.topics || [];
  const activeTopic = topics[activeTopicIdx] || topics[0] || null;
  const completedTopics = course?.completed_topics || [];
  const watchedVideos = course?.watched_videos || [];

  return (
    <div className="space-y-6">
      {/* Top Bar: Roadmap vs Learning Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Learning Workspace</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Study structured lessons and videos sequentially. Pass each quiz with 75%+ to unlock the next skill.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {roadmapItems.length > 0 && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700">
              <span>Overall Progress</span>
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-700 font-bold">
                {overallProgress}%
              </span>
            </div>
          )}

          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
            <Link
              to="/roadmap"
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <Layers className="h-3.5 w-3.5" />
              Roadmap
            </Link>
            <Link
              to="/learning"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              <GraduationCap className="h-3.5 w-3.5" />
              Learning
            </Link>
          </div>
        </div>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />
      {course?.ai_status_message && (
        <AiStatusBanner provider={course.ai_provider} message={course.ai_status_message} />
      )}

      {/* Sequential Course Selector Ribbon */}
      {roadmapItems.length > 0 && (
        <div className="card-surface p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Sequential Learning Track</span>
            <span>
              {roadmapResp?.completed_count || 0} / {roadmapItems.length} Completed
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {roadmapItems.map((item, idx) => {
              const isSelected = course?.skill_name === item.skill_name;
              const isLocked = item.status === "locked";
              const isDone = item.status === "completed";

              if (isLocked) {
                return (
                  <button
                    key={item.skill_name}
                    type="button"
                    disabled
                    title="Complete and pass the previous skill quiz (>= 75%) to unlock"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-400 cursor-not-allowed"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    {item.step_order || idx + 1}. {item.skill_name}
                  </button>
                );
              }

              return (
                <button
                  key={item.skill_name}
                  type="button"
                  onClick={() => navigate(`/learning/${encodeURIComponent(item.skill_name)}`)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                    isSelected
                      ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                      : isDone
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      : "border-sky-200 bg-sky-50 text-sky-900 hover:bg-sky-100"
                  }`}
                >
                  {isDone ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <PlayCircle className="h-3.5 w-3.5" />
                  )}
                  {item.step_order || idx + 1}. {item.skill_name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {loading ? (
        <div className="card-surface p-10 text-center text-sm text-slate-500">
          Preparing structured lessons and embedded course resources...
        </div>
      ) : lockedError ? (
        <div className="card-surface p-10 text-center space-y-4 max-w-xl mx-auto">
          <div className="h-12 w-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto">
            <Lock className="h-6 w-6 text-slate-600" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">Course Access Locked</h2>
          <p className="text-sm text-slate-600">{lockedError}</p>
          <div className="flex flex-wrap justify-center gap-3 pt-1">
            {roadmapResp?.current_active_skill && (
              <button
                type="button"
                onClick={() =>
                  navigate(`/learning/${encodeURIComponent(roadmapResp.current_active_skill)}`)
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Go to Active Skill ({roadmapResp.current_active_skill})
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
            <Link
              to="/roadmap"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              View Roadmap
            </Link>
          </div>
        </div>
      ) : roadmapItems.length === 0 || !course ? (
        <div className="card-surface p-10 text-center space-y-3">
          <GraduationCap className="h-10 w-10 text-slate-400 mx-auto" />
          <h2 className="text-base font-bold text-slate-900">No learning roadmap found yet</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Generate your personalized roadmap first to unlock Skill 1 and start structured lessons.
          </p>
          <Link
            to="/roadmap"
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Go to Roadmap
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Course Header & Tabs */}
          <div className="card-surface p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-5">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-bold text-slate-700">
                    Skill {course.step_order}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                      course.status === "completed"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-sky-50 text-sky-800 border border-sky-200"
                    }`}
                  >
                    {course.status === "completed" ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" /> Completed
                      </>
                    ) : (
                      <>
                        <PlayCircle className="h-3 w-3" /> Active Course
                      </>
                    )}
                  </span>
                  <span className="text-slate-500">Est. {course.estimated_duration}</span>
                  {Number(course.best_quiz_score) > 0 && (
                    <span className="text-slate-600 font-semibold">
                      Best Quiz Score: {course.best_quiz_score}%
                    </span>
                  )}
                </div>

                <h2 className="text-2xl font-bold text-slate-900 mt-2">{course.skill_name}</h2>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">{course.overview}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={handleStartQuiz}
                  disabled={quizLoading}
                  className="inline-flex items-center gap-2 rounded-xl gradient-brand px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
                >
                  <ClipboardCheck className="h-4 w-4" />
                  {quizLoading ? "Preparing Quiz..." : "Take Quiz (75% to Pass)"}
                </button>
              </div>
            </div>

            {/* Course Progress Metrics & Format Switcher */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="inline-flex rounded-xl border border-slate-200 bg-stone-50 p-1">
                <button
                  type="button"
                  onClick={() => setActiveTab("text")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                    activeTab === "text"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <FileText className="h-4 w-4" />
                  Text Learning ({course.text_progress ?? 0}%)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("video")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                    activeTab === "video"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Video className="h-4 w-4" />
                  Video Learning ({course.video_progress ?? 0}%)
                </button>
                {quizSession && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("quiz")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                      activeTab === "quiz"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <ClipboardCheck className="h-4 w-4" />
                    Course Quiz
                  </button>
                )}
              </div>

              <div className="flex items-center gap-4 text-xs text-slate-600">
                <span>
                  Topics Completed: <strong>{completedTopics.length}</strong>/{topics.length}
                </span>
                <span>
                  Videos Watched: <strong>{watchedVideos.length}</strong>/{(course.videos || []).length}
                </span>
              </div>
            </div>
          </div>

          {/* TAB 1: TEXT LEARNING */}
          {activeTab === "text" && activeTopic && (
            <div className="grid lg:grid-cols-12 gap-5 items-start">
              {/* Lesson Navigation Sidebar */}
              <div className="lg:col-span-4 card-surface p-4 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1">
                  Course Lessons ({topics.length})
                </h3>
                <div className="space-y-1.5">
                  {topics.map((t, idx) => {
                    const isDone = completedTopics.includes(t.title);
                    const isCurrent = idx === activeTopicIdx;
                    return (
                      <button
                        key={t.title}
                        type="button"
                        onClick={() => setActiveTopicIdx(idx)}
                        className={`w-full text-left rounded-xl border p-3 transition-colors flex items-start justify-between gap-2 ${
                          isCurrent
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200/80 bg-white hover:bg-slate-50 text-slate-800"
                        }`}
                      >
                        <div className="min-w-0">
                          <span
                            className={`text-[11px] font-bold uppercase ${
                              isCurrent ? "text-slate-300" : "text-slate-400"
                            }`}
                          >
                            Lesson {idx + 1}
                          </span>
                          <p className="text-xs sm:text-sm font-semibold mt-0.5 truncate">
                            {t.title}
                          </p>
                        </div>
                        {isDone && (
                          <CheckCircle2
                            className={`h-4 w-4 shrink-0 mt-0.5 ${
                              isCurrent ? "text-emerald-300" : "text-emerald-600"
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Structured Lesson Content */}
              <div className="lg:col-span-8 card-surface p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Lesson {activeTopicIdx + 1} of {topics.length}
                    </span>
                    <h3 className="text-xl font-bold text-slate-900 mt-0.5">{activeTopic.title}</h3>
                  </div>

                  <button
                    type="button"
                    disabled={savingProgress}
                    onClick={() => handleToggleTopicComplete(activeTopic.title)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold border transition-colors ${
                      completedTopics.includes(activeTopic.title)
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {completedTopics.includes(activeTopic.title)
                      ? "Lesson Completed"
                      : "Mark Lesson Complete"}
                  </button>
                </div>

                {/* Introduction & Detailed Explanation */}
                <section className="space-y-3">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                      Topic Introduction
                    </h4>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {activeTopic.introduction}
                    </p>
                  </div>
                  <div className="rounded-xl bg-stone-50 border border-stone-200/80 p-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                      Detailed Explanation
                    </h4>
                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                      {activeTopic.detailed_explanation}
                    </p>
                  </div>
                </section>

                {/* Important Concepts & Step-by-Step */}
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <Lightbulb className="h-3.5 w-3.5 text-amber-600" />
                      Important Concepts
                    </h4>
                    <ul className="list-disc list-inside space-y-1.5 text-xs sm:text-sm text-slate-700">
                      {(activeTopic.important_concepts || []).map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Step-by-Step Learning Content
                    </h4>
                    <ol className="list-decimal list-inside space-y-1.5 text-xs sm:text-sm text-slate-700">
                      {(activeTopic.step_by_step || activeTopic.step_by_step_content || []).map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ol>
                  </div>
                </div>

                {/* Practical Examples */}
                {((activeTopic.practical_examples && activeTopic.practical_examples.length > 0) ||
                  Boolean(activeTopic.practical_example)) && (
                  <section className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Practical Examples
                    </h4>
                    <div className="space-y-2">
                      {(activeTopic.practical_examples || [activeTopic.practical_example]).map((ex, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-sky-100 bg-sky-50/50 px-4 py-3 text-xs sm:text-sm text-slate-700"
                        >
                          {ex}
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Code Examples */}
                {((activeTopic.code_examples && activeTopic.code_examples.length > 0) ||
                  Boolean(activeTopic.code_example?.code)) && (
                  <section className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <Code2 className="h-4 w-4 text-slate-600" />
                      Code Examples
                    </h4>
                    {(activeTopic.code_examples || [activeTopic.code_example]).map((ce, idx) => (
                      <div key={idx} className="rounded-xl border border-slate-800 bg-slate-950 text-slate-100 overflow-hidden">
                        <div className="flex items-center justify-between px-4 py-2 bg-slate-900 border-b border-slate-800 text-xs">
                          <span className="font-semibold text-slate-200">{ce.title || `${activeTopic.title} Example`}</span>
                          <span className="text-[11px] uppercase tracking-wider text-slate-400">
                            {ce.language || "code"}
                          </span>
                        </div>
                        <pre className="p-4 text-xs overflow-x-auto leading-relaxed">
                          <code>{ce.code}</code>
                        </pre>
                        {ce.explanation && (
                          <div className="px-4 py-2.5 bg-slate-900/70 border-t border-slate-800 text-xs text-slate-300">
                            {ce.explanation}
                          </div>
                        )}
                      </div>
                    ))}
                  </section>
                )}

                {/* Real-World Applications & Common Mistakes */}
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4 space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                      Real-World Applications
                    </h4>
                    <ul className="list-disc list-inside space-y-1.5 text-xs text-slate-700">
                      {(activeTopic.real_world_applications || []).map((app, idx) => (
                        <li key={idx}>{app}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-rose-200/80 bg-rose-50/40 p-4 space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-rose-800">
                      Common Mistakes to Avoid
                    </h4>
                    <ul className="list-disc list-inside space-y-1.5 text-xs text-slate-700">
                      {(activeTopic.common_mistakes || []).map((m, idx) => (
                        <li key={idx}>{m}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Revision Notes */}
                {(activeTopic.revision_notes || []).length > 0 && (
                  <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-4 space-y-1.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-amber-900">
                      Revision Notes
                    </h4>
                    <ul className="list-disc list-inside space-y-1 text-xs sm:text-sm text-slate-700">
                      {activeTopic.revision_notes.map((n, idx) => (
                        <li key={idx}>{n}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Verified Free Learning Resources */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                    <BookOpen className="h-3.5 w-3.5" />
                    Verified Free Learning Resources
                  </h4>
                  {(activeTopic.free_resources?.length
                    ? activeTopic.free_resources
                    : course.free_resources || []
                  ).length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No verified external resource URLs were returned for this lesson.
                    </p>
                  ) : (
                    <div className="grid sm:grid-cols-2 gap-2.5">
                      {(activeTopic.free_resources?.length
                        ? activeTopic.free_resources
                        : course.free_resources || []
                      ).map((res, idx) => (
                        <a
                          key={idx}
                          href={res.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg border border-slate-200 bg-white p-3 hover:border-slate-400 transition-colors flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {res.title}
                            </p>
                            <p className="text-[11px] text-slate-500">{res.provider}</p>
                          </div>
                          <ExternalLink className="h-3.5 w-3.5 text-slate-500 shrink-0 mt-0.5" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                {/* Lesson Footer Navigation */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    disabled={activeTopicIdx === 0}
                    onClick={() => setActiveTopicIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Previous Lesson
                  </button>

                  {activeTopicIdx < topics.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setActiveTopicIdx((i) => Math.min(topics.length - 1, i + 1))}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      Next Lesson
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStartQuiz}
                      disabled={quizLoading}
                      className="inline-flex items-center gap-1.5 rounded-xl gradient-brand px-5 py-2 text-xs font-semibold text-white hover:opacity-95"
                    >
                      <ClipboardCheck className="h-4 w-4" />
                      {quizLoading ? "Generating Quiz..." : "Lessons Done — Take Quiz"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: VIDEO LEARNING */}
          {activeTab === "video" && (
            <div className="card-surface p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Embedded Video Lessons — {course.skill_name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    All videos play directly inside this page with zero external redirects.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleStartQuiz}
                  disabled={quizLoading}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  Take Quiz
                </button>
              </div>

              <YouTubeEmbedPlayer
                videos={course.videos || []}
                watchedVideos={watchedVideos}
                youtubeConfigured={course.youtube_configured}
                youtubeStatusMessage={course.youtube_message || ""}
                onVideoWatched={handleMarkVideoWatched}
              />
            </div>
          )}

          {/* TAB 3: AUTHORITATIVE QUIZ INTERFACE & RESULTS */}
          {activeTab === "quiz" && quizSession && (
            <div className="card-surface p-6 space-y-6">
              {!quizResult ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Skill Assessment • Minimum Pass: {quizSession.passing_score}%
                      </span>
                      <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                        {quizSession.skill_name} Mastery Quiz
                      </h3>
                    </div>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
                      Question {questionIdx + 1} of {quizSession.total_questions}
                    </span>
                  </div>

                  {/* Quiz Progress Bar */}
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-slate-900 transition-all duration-200"
                      style={{
                        width: `${Math.round(
                          ((questionIdx + 1) / Math.max(1, quizSession.total_questions)) * 100
                        )}%`,
                      }}
                    />
                  </div>

                  {/* Single Question Card */}
                  {quizSession.questions[questionIdx] && (
                    <div className="space-y-4">
                      <p className="text-base font-semibold text-slate-900 leading-relaxed">
                        {questionIdx + 1}. {quizSession.questions[questionIdx].question}
                      </p>

                      <div className="space-y-2.5">
                        {quizSession.questions[questionIdx].options.map((opt, oIdx) => {
                          const selected = answers[questionIdx] === oIdx;
                          return (
                            <button
                              key={oIdx}
                              type="button"
                              onClick={() => handleSelectOption(oIdx)}
                              className={`w-full text-left rounded-xl border p-4 text-sm transition-colors flex items-center gap-3 ${
                                selected
                                  ? "border-slate-900 bg-slate-900 text-white"
                                  : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                              }`}
                            >
                              <span
                                className={`h-6 w-6 rounded-full border flex items-center justify-center text-xs font-bold shrink-0 ${
                                  selected
                                    ? "border-white bg-white text-slate-900"
                                    : "border-slate-300 text-slate-600"
                                }`}
                              >
                                {String.fromCharCode(65 + oIdx)}
                              </span>
                              <span>{opt}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Question Navigation & Submit */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      disabled={questionIdx === 0}
                      onClick={() => setQuestionIdx((i) => Math.max(0, i - 1))}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Previous
                    </button>

                    <div className="flex items-center gap-1.5">
                      {quizSession.questions.map((q, idx) => (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => setQuestionIdx(idx)}
                          className={`h-7 w-7 rounded-lg text-xs font-bold border ${
                            idx === questionIdx
                              ? "border-slate-900 bg-slate-900 text-white"
                              : answers[idx] !== null
                              ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                              : "border-slate-200 bg-white text-slate-500"
                          }`}
                        >
                          {idx + 1}
                        </button>
                      ))}
                    </div>

                    {questionIdx < quizSession.total_questions - 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setQuestionIdx((i) => Math.min(quizSession.total_questions - 1, i + 1))
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Next
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSubmitQuiz}
                        disabled={submittingQuiz}
                        className="inline-flex items-center gap-2 rounded-xl gradient-brand px-5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
                      >
                        <ClipboardCheck className="h-4 w-4" />
                        {submittingQuiz ? "Grading Quiz..." : "Submit Quiz"}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                /* QUIZ RESULTS SCREEN */
                <div className="space-y-6">
                  <div
                    className={`rounded-2xl border p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                      quizResult.passed
                        ? "border-emerald-200 bg-emerald-50/70"
                        : "border-rose-200 bg-rose-50/70"
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`h-11 w-11 rounded-2xl flex items-center justify-center shrink-0 ${
                          quizResult.passed
                            ? "bg-emerald-600 text-white"
                            : "bg-rose-600 text-white"
                        }`}
                      >
                        {quizResult.passed ? (
                          <Award className="h-6 w-6" />
                        ) : (
                          <AlertCircle className="h-6 w-6" />
                        )}
                      </div>
                      <div>
                        <h3 className="text-lg font-bold text-slate-900">
                          {quizResult.passed
                            ? `Congratulations! You passed ${quizResult.skill_name}`
                            : `Score Below Passing Threshold (${quizResult.passing_score}% required)`}
                        </h3>
                        <p className="text-sm text-slate-700 mt-1">
                          You scored <strong>{quizResult.score_percentage}%</strong> ({quizResult.correct_count} of{" "}
                          {quizResult.total_questions} correct).{" "}
                          {quizResult.passed
                            ? quizResult.next_unlocked_skill
                              ? `Next milestone "${quizResult.next_unlocked_skill}" is now unlocked!`
                              : "You have completed the final milestone in your roadmap!"
                            : "Review the lessons below and retake the quiz to unlock the next skill."}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      {quizResult.passed ? (
                        quizResult.next_unlocked_skill ? (
                          <button
                            type="button"
                            onClick={() =>
                              navigate(
                                `/learning/${encodeURIComponent(quizResult.next_unlocked_skill)}`
                              )
                            }
                            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800"
                          >
                            Start Next Course ({quizResult.next_unlocked_skill})
                            <ArrowRight className="h-4 w-4" />
                          </button>
                        ) : (
                          <Link
                            to="/roadmap"
                            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800"
                          >
                            View Completed Roadmap
                            <ArrowRight className="h-4 w-4" />
                          </Link>
                        )
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setActiveTab("text")}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                          >
                            <BookOpen className="h-3.5 w-3.5" />
                            Review Lessons
                          </button>
                          <button
                            type="button"
                            onClick={handleStartQuiz}
                            disabled={quizLoading}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Retake Quiz
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Answer Key Review */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Detailed Answer Review
                    </h4>
                    {(quizResult.results || []).map((item, idx) => (
                      <div
                        key={item.question_id}
                        className={`rounded-xl border p-4 space-y-1.5 ${
                          item.is_correct
                            ? "border-emerald-200 bg-emerald-50/30"
                            : "border-rose-200 bg-rose-50/30"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900">
                            {idx + 1}. {item.question}
                          </p>
                          <span
                            className={`text-xs font-bold px-2 py-0.5 rounded-full shrink-0 ${
                              item.is_correct
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-rose-100 text-rose-700"
                            }`}
                          >
                            {item.is_correct ? "Correct" : "Incorrect"}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700">
                          <strong>Your Answer:</strong> {item.selected_option}
                        </p>
                        {!item.is_correct && (
                          <p className="text-xs text-emerald-800">
                            <strong>Correct Answer:</strong> {item.correct_option}
                          </p>
                        )}
                        <p className="text-xs text-slate-600 pt-0.5">{item.explanation}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
