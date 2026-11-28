import { useEffect, useState } from "react";
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Code2,
  Layers,
  Lightbulb,
  MessageSquareText,
  Send,
  Sparkles,
  Users,
} from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import AiStatusBanner from "../components/AiStatusBanner";
import { AlertBanner } from "../components/AlertBanner";
import SearchableRoleSelect, { ALL_TRENDING_ROLES } from "../components/SearchableRoleSelect";
import { subscribeToUserNode, syncInterviewPrepSnapshot } from "../services/realtimeDb";

const DIFFICULTIES = ["Beginner", "Intermediate", "Senior"];

export default function InterviewPrepPage() {
  const { firebaseUid } = useAuth();

  const [targetRole, setTargetRole] = useState("Python Developer");
  const [difficulty, setDifficulty] = useState("Intermediate");
  const [focusTopic, setFocusTopic] = useState("");
  const [prep, setPrep] = useState(null);
  const [activeTab, setActiveTab] = useState("technical"); // technical | behavioral | scenario
  const [expandedOutlines, setExpandedOutlines] = useState({});

  // Interactive practice & evaluation state keyed by question id
  const [draftAnswers, setDraftAnswers] = useState({});
  const [evaluations, setEvaluations] = useState({});
  const [evaluatingId, setEvaluatingId] = useState("");

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const prof = await api.getProfile().catch(() => null);
        if (!active) return;
        const resolvedRole =
          prof?.target_role && ALL_TRENDING_ROLES.includes(prof.target_role)
            ? prof.target_role
            : prof?.target_role || "Python Developer";
        setTargetRole(resolvedRole);

        const generated = await api.generateInterviewPrep({
          target_role: resolvedRole,
          difficulty: "Intermediate",
          focus_topic: "",
        });
        if (!active) return;
        setPrep(generated);
        if (firebaseUid) {
          syncInterviewPrepSnapshot(firebaseUid, generated).catch(() => {});
        }
      } catch (err) {
        if (active) setError(err.message || "Failed to load interview preparation pack.");
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [firebaseUid]);

  useEffect(() => {
    if (!firebaseUid) return () => {};
    return subscribeToUserNode(firebaseUid, "interviewPrep", (val) => {
      if (!val || !val.practiceScores) return;
      setEvaluations((prev) => {
        const next = { ...prev };
        Object.entries(val.practiceScores).forEach(([qid, scoreInfo]) => {
          if (!next[qid] && scoreInfo) {
            next[qid] = scoreInfo;
          }
        });
        return next;
      });
    });
  }, [firebaseUid]);

  const handleGenerate = async (e) => {
    e?.preventDefault();
    setGenerating(true);
    setError("");
    try {
      const res = await api.generateInterviewPrep({
        target_role: targetRole,
        difficulty,
        focus_topic: focusTopic.trim(),
      });
      setPrep(res);
      setExpandedOutlines({});
      setEvaluations({});
      if (firebaseUid) {
        syncInterviewPrepSnapshot(firebaseUid, res).catch(() => {});
      }
    } catch (err) {
      setError(err.message || "Could not generate interview preparation questions.");
    } finally {
      setGenerating(false);
    }
  };

  const toggleOutline = (id) => {
    setExpandedOutlines((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleEvaluate = async (qItem, expectedPoints = []) => {
    const answerText = (draftAnswers[qItem.id] || "").trim();
    if (answerText.length < 10) {
      setError("Please enter a slightly longer answer (at least 10 characters) to evaluate.");
      return;
    }

    setError("");
    setEvaluatingId(qItem.id);
    try {
      const evalRes = await api.evaluateInterviewAnswer({
        question: qItem.question,
        user_answer: answerText,
        target_role: prep?.target_role || targetRole,
        expected_points: expectedPoints,
      });
      const updatedEvals = { ...evaluations, [qItem.id]: evalRes };
      setEvaluations(updatedEvals);
      if (firebaseUid && prep) {
        const scoreSummary = Object.fromEntries(
          Object.entries(updatedEvals).map(([k, v]) => [
            k,
            { score: v.score, verdict: v.verdict },
          ])
        );
        syncInterviewPrepSnapshot(firebaseUid, prep, scoreSummary).catch(() => {});
      }
    } catch (err) {
      setError(err.message || "Failed to evaluate answer.");
    } finally {
      setEvaluatingId("");
    }
  };

  const renderQuestionCard = (qItem, kind) => {
    const expected = qItem.key_points || (qItem.star_hint ? [qItem.star_hint] : []);
    const isExpanded = Boolean(expandedOutlines[qItem.id]);
    const evalResult = evaluations[qItem.id];

    return (
      <div key={qItem.id} className="card-surface p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            {qItem.topic && (
              <span className="inline-block rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                {qItem.topic}
              </span>
            )}
            <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
              {qItem.question}
            </h3>
            {qItem.why_asked && (
              <p className="text-xs text-slate-500">
                <strong>Interviewer intent:</strong> {qItem.why_asked}
              </p>
            )}
            {qItem.star_hint && (
              <p className="text-xs text-sky-800 bg-sky-50 border border-sky-200 rounded-lg px-3 py-1.5 mt-1">
                <strong>STAR Framework Tip:</strong> {qItem.star_hint}
              </p>
            )}
          </div>

          {evalResult?.score !== undefined && (
            <span
              className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold border ${
                evalResult.score >= 75
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-amber-50 text-amber-800 border-amber-200"
              }`}
            >
              Score: {evalResult.score}/100
            </span>
          )}
        </div>

        {/* Key Talking Points */}
        {qItem.key_points?.length > 0 && (
          <div className="rounded-xl bg-stone-50 border border-slate-200/80 p-3.5 space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Key Points to Mention
            </p>
            <ul className="list-disc list-inside space-y-1 text-xs text-slate-700">
              {qItem.key_points.map((pt, idx) => (
                <li key={idx}>{pt}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Expandable Model Answer Outline */}
        {qItem.sample_outline && (
          <div>
            <button
              type="button"
              onClick={() => toggleOutline(qItem.id)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900"
            >
              <Lightbulb className="h-3.5 w-3.5 text-amber-600" />
              {isExpanded ? "Hide Ideal Answer Structure" : "Show Ideal Answer Structure"}
              {isExpanded ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            {isExpanded && (
              <div className="mt-2 rounded-xl bg-amber-50/70 border border-amber-200 px-4 py-3 text-xs sm:text-sm text-slate-700 leading-relaxed">
                {qItem.sample_outline}
              </div>
            )}
          </div>
        )}

        {/* Practice & AI Feedback Box */}
        <div className="pt-3 border-t border-slate-100 space-y-3">
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
            Practice Your Answer ({kind === "behavioral" ? "STAR Format" : "Technical Walkthrough"})
          </label>
          <textarea
            rows={3}
            value={draftAnswers[qItem.id] || ""}
            onChange={(e) =>
              setDraftAnswers((prev) => ({ ...prev, [qItem.id]: e.target.value }))
            }
            placeholder="Type your response here to get instant AI feedback, missing points, and a sample improved answer..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm text-slate-800 focus:border-slate-500 outline-none"
          />
          <div className="flex justify-end">
            <button
              type="button"
              disabled={evaluatingId === qItem.id}
              onClick={() => handleEvaluate(qItem, expected)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" />
              {evaluatingId === qItem.id ? "Evaluating Answer..." : "Evaluate My Answer"}
            </button>
          </div>

          {evalResult && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Award className="h-4 w-4 text-emerald-600" />
                  {evalResult.verdict}
                </span>
                <span className="font-extrabold text-slate-900">{evalResult.score}%</span>
              </div>

              {evalResult.strengths?.length > 0 && (
                <div>
                  <p className="font-semibold text-emerald-800">Strengths:</p>
                  <ul className="list-disc list-inside text-slate-700 space-y-0.5">
                    {evalResult.strengths.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}

              {evalResult.missing_points?.length > 0 && (
                <div>
                  <p className="font-semibold text-amber-800">Points to Add:</p>
                  <ul className="list-disc list-inside text-slate-700 space-y-0.5">
                    {evalResult.missing_points.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}

              {evalResult.improved_sample_answer && (
                <div className="rounded-lg bg-white border border-slate-200 p-3 text-slate-700">
                  <p className="font-semibold text-slate-900 mb-0.5">Polished Answer Example:</p>
                  <p className="leading-relaxed">{evalResult.improved_sample_answer}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  const techQuestions = prep?.technical_questions || [];
  const behQuestions = prep?.behavioral_questions || [];
  const scenQuestions = prep?.scenario_questions || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Interview Preparation</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Role-specific technical, STAR behavioral, and scenario questions tailored to your resume with live answer evaluation.
          </p>
        </div>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError("")} />
      {prep?.ai_status_message && (
        <AiStatusBanner provider={prep.ai_provider} message={prep.ai_status_message} />
      )}

      {/* Generator Controls */}
      <form onSubmit={handleGenerate} className="card-surface p-5 space-y-4">
        <div className="grid md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Target Job Role
            </label>
            <SearchableRoleSelect
              value={targetRole}
              onChange={setTargetRole}
              roles={ALL_TRENDING_ROLES}
              placeholder="Search role..."
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Difficulty
            </label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-slate-500"
            >
              {DIFFICULTIES.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Focus Topic (Optional)
            </label>
            <input
              type="text"
              value={focusTopic}
              onChange={(e) => setFocusTopic(e.target.value)}
              placeholder="e.g. Django ORM, REST APIs"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm focus:border-slate-500 outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={generating}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl gradient-brand px-4 py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {generating ? "Generating..." : "Generate"}
            </button>
          </div>
        </div>
      </form>

      {loading ? (
        <div className="card-surface p-10 text-center text-sm text-slate-500">
          Preparing your tailored interview questions...
        </div>
      ) : prep ? (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Questions Main Column */}
          <div className="lg:col-span-8 space-y-5">
            <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
              <button
                type="button"
                onClick={() => setActiveTab("technical")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                  activeTab === "technical"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Code2 className="h-4 w-4" />
                Technical ({techQuestions.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("behavioral")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                  activeTab === "behavioral"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Users className="h-4 w-4" />
                Behavioral STAR ({behQuestions.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("scenario")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                  activeTab === "scenario"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Layers className="h-4 w-4" />
                Scenario &amp; Design ({scenQuestions.length})
              </button>
            </div>

            {activeTab === "technical" && (
              <div className="space-y-4">
                {techQuestions.map((q) => renderQuestionCard(q, "technical"))}
              </div>
            )}

            {activeTab === "behavioral" && (
              <div className="space-y-4">
                {behQuestions.map((q) => renderQuestionCard(q, "behavioral"))}
              </div>
            )}

            {activeTab === "scenario" && (
              <div className="space-y-4">
                {scenQuestions.map((q) => renderQuestionCard(q, "scenario"))}
              </div>
            )}
          </div>

          {/* Prep Checklist Sidebar */}
          <aside className="lg:col-span-4 space-y-5">
            <div className="card-surface p-5 space-y-3.5">
              <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                <ClipboardCheck className="h-4 w-4 text-emerald-600" />
                Pre-Interview Checklist
              </div>
              <p className="text-xs text-slate-500">
                Tailored for <strong>{prep.target_role}</strong> ({prep.difficulty})
              </p>
              <ul className="space-y-2.5 text-xs text-slate-700">
                {(prep.preparation_checklist || []).map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2 leading-relaxed">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {prep.candidate_skills?.length > 0 && (
              <div className="card-surface p-5 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <MessageSquareText className="h-3.5 w-3.5" />
                  Skills Covered From Resume
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {prep.candidate_skills.map((sk) => (
                    <span
                      key={sk}
                      className="rounded-lg border border-slate-200 bg-stone-50 px-2.5 py-1 text-xs font-medium text-slate-800"
                    >
                      {sk}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      ) : null}
    </div>
  );
}
