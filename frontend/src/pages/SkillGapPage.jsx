import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowRight, BarChart3, CheckCircle2, Target } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { AlertBanner } from "../components/AlertBanner";
import SearchableRoleSelect from "../components/SearchableRoleSelect";
import { subscribeToUserNode, syncMissingSkills } from "../services/realtimeDb";

const PIE_COLORS = ["#1e293b", "#335c81", "#4b7f72", "#8b6f47", "#64748b"];

export default function SkillGapPage() {
  const { firebaseUid } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [matchingData, setMatchingData] = useState(null);
  const [selectedRole, setSelectedRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadGapData = async (role = "") => {
    setLoading(true);
    setError("");
    try {
      const [gapRes, matchRes] = await Promise.all([
        api.getSkillGapAnalysis(role),
        api.getSkillsMatching(),
      ]);
      setData(gapRes);
      setMatchingData(matchRes);
      if (!role && gapRes?.target_role) {
        setSelectedRole(gapRes.target_role);
      }
      await syncMissingSkills(firebaseUid, gapRes).catch(() => {});
    } catch (err) {
      setError(err.message || "Could not load skill gap analysis.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGapData("");
  }, []);

  useEffect(() => {
    if (!firebaseUid) return () => {};
    return subscribeToUserNode(firebaseUid, "missingSkills", (val) => {
      if (!val || !Array.isArray(val.items)) return;
      setData((prev) =>
        prev
          ? {
              ...prev,
              priority_skills_to_learn: val.prioritySkills || prev.priority_skills_to_learn,
            }
          : prev
      );
    });
  }, [firebaseUid]);

  const handleRoleChange = async (newRole) => {
    setSelectedRole(newRole);
    try {
      await api.updateProfile({ target_role: newRole });
    } catch {
      // non-blocking
    }
    await loadGapData(newRole);
  };

  if (loading && !data) {
    return (
      <div className="card-surface p-8 text-center text-sm text-slate-500">
        Analyzing your skill coverage and gaps...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <AlertBanner type="warning" message={error || "Upload a resume to inspect skill gaps."} />
        <Link
          to="/resume"
          className="inline-flex items-center gap-2 rounded-xl gradient-brand px-4 py-2.5 text-sm font-semibold text-white"
        >
          Go to Resume Analyzer
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  const roleInfo = data.target_role_analysis;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Skill Gap Analysis</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Comparing your {data.existing_skills.length} extracted skills against your targeted role
            {data.analyzed_jobs_count > 0 ? ` and ${data.analyzed_jobs_count} top recommended jobs` : ""}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {roleInfo?.available_roles && (
            <SearchableRoleSelect
              value={selectedRole || roleInfo.target_role}
              onChange={handleRoleChange}
              roles={roleInfo.available_roles}
              placeholder="Search role (ECE, Mechanical, AI, Python)..."
              className="w-full sm:w-72"
            />
          )}
          <button
            type="button"
            onClick={() =>
              navigate("/roadmap", {
                state: roleInfo
                  ? { targetRole: roleInfo.target_role, targetSkills: roleInfo.skills_to_learn }
                  : undefined,
              })
            }
            className="inline-flex items-center gap-2 rounded-xl gradient-brand px-4 py-2.5 text-sm font-semibold text-white shadow-sm"
          >
            Build Learning Roadmap
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Targeted Role Breakdown Card */}
      {roleInfo && (
        <div className="card-surface p-6 border-blue-200/80 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Target className="h-5 w-5 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900">
                Targeted Role Match: {roleInfo.target_role}
              </h2>
            </div>
            <span className="text-sm font-bold text-indigo-700">
              {roleInfo.matched_count} / {roleInfo.total_required_skills} skills matched (
              {roleInfo.skill_match_percentage}%) • {roleInfo.missing_count} to learn
            </span>
          </div>
          <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full gradient-brand rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(0, roleInfo.skill_match_percentage))}%` }}
            />
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3.5">
              <p className="text-xs font-bold uppercase text-emerald-800 mb-2">
                Matched for {roleInfo.target_role} ({roleInfo.matched_count})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {roleInfo.matched_skills.map((sk) => (
                  <span key={sk} className="rounded-md bg-white border border-emerald-200 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                    {sk}
                  </span>
                ))}
              </div>
            </div>
            <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3.5">
              <p className="text-xs font-bold uppercase text-amber-800 mb-2">
                Need to Learn ({roleInfo.missing_count})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {roleInfo.skills_to_learn.length > 0 ? (
                  roleInfo.skills_to_learn.map((sk) => (
                    <span key={sk} className="rounded-md bg-white border border-amber-200 px-2 py-0.5 text-xs font-semibold text-amber-800">
                      {sk}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-emerald-700 font-semibold">All core skills covered!</span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Overall Match Progress Card */}
      <div className="card-surface p-6">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Target className="h-5 w-5 text-indigo-600" />
            <span className="font-bold text-slate-900">
              {data.analyzed_jobs_count > 0
                ? `Average Skill Match Across Top ${data.analyzed_jobs_count} Recommended Jobs`
                : "Targeted Role Skill Match"}
            </span>
          </div>
          <span className="text-xl font-extrabold text-indigo-600">
            {data.skill_match_percentage}%
          </span>
        </div>
        <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full gradient-brand rounded-full transition-all duration-500"
            style={{ width: `${Math.min(100, Math.max(0, data.skill_match_percentage))}%` }}
          />
        </div>
        {data.priority_skills_to_learn?.length > 0 && (
          <p className="text-xs text-slate-600 mt-3">
            <strong>Priority Skills to Learn:</strong> {data.priority_skills_to_learn.join(", ")}
          </p>
        )}
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="card-surface p-6">
          <h2 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-blue-600" />
            Skill Demand &amp; Gap Overview
          </h2>
          {data.skill_distribution?.length > 0 ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.skill_distribution} margin={{ top: 10, right: 10, left: -15, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="skill" tick={{ fontSize: 11, fill: "#475569" }} interval={0} angle={-20} textAnchor="end" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#475569" }} />
                  <Tooltip />
                  <Bar dataKey="demand" radius={[6, 6, 0, 0]}>
                    {data.skill_distribution.map((entry, idx) => (
                      <Cell
                        key={`cell-${idx}`}
                        fill={entry.status === "Matched" ? "#2f6f5e" : "#b45309"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Generate recommendations first to see skill demand distribution.</p>
          )}
        </div>

        <div className="card-surface p-6">
          <h2 className="text-base font-bold text-slate-900 mb-4">Your Skill Category Breakdown</h2>
          {data.category_breakdown?.length > 0 ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.category_breakdown}
                    dataKey="count"
                    nameKey="category"
                    cx="50%"
                    cy="50%"
                    outerRadius={95}
                    label={({ category, count }) => `${category} (${count})`}
                  >
                    {data.category_breakdown.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-sm text-slate-500">No categorized skills available.</p>
          )}
        </div>
      </div>

      {/* Existing vs Missing Skills */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="card-surface p-6">
          <h3 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            Existing Skills ({data.existing_skills.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            {data.existing_skills.map((sk) => (
              <span
                key={sk}
                className="rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-1 text-xs font-semibold"
              >
                {sk}
              </span>
            ))}
          </div>
        </div>

        <div className="card-surface p-6">
          <h3 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            Job-Recommended Missing Skills ({data.missing_skills.length})
          </h3>
          {data.missing_skills.length > 0 ? (
            <div className="space-y-2.5">
              {data.missing_skills.map((item) => (
                <div
                  key={item.skill_name}
                  className="flex items-center justify-between rounded-xl bg-slate-50 border border-slate-200/70 px-3.5 py-2.5"
                >
                  <div>
                    <p className="text-sm font-bold text-slate-900">{item.skill_name}</p>
                    <p className="text-xs text-slate-500">
                      Needed in {item.demand_count} top jobs • {item.target_roles.join(", ")}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                      item.priority === "high"
                        ? "bg-rose-100 text-rose-700"
                        : item.priority === "medium"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {item.priority}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              Generate top job recommendations to see demand counts across job postings.
            </p>
          )}
        </div>
      </div>

      {/* Recommendations */}
      <div className="card-surface p-6">
        <h3 className="text-base font-bold text-slate-900 mb-3">Employability Recommendations</h3>
        <ul className="list-disc list-inside text-sm text-slate-700 space-y-1.5">
          {data.employability_recommendations.map((rec, i) => (
            <li key={i}>{rec}</li>
          ))}
        </ul>
      </div>

      {/* Per-Job Skill Matching Matrix */}
      {matchingData?.job_skill_matches?.length > 0 && (
        <div className="card-surface p-6">
          <h3 className="text-base font-bold text-slate-900 mb-4">
            Per-Job Skill Matching Breakdown ({matchingData.total_jobs_evaluated} Jobs)
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-4 font-semibold">Job Title</th>
                  <th className="py-2.5 pr-4 font-semibold">Coverage</th>
                  <th className="py-2.5 pr-4 font-semibold">Matching Skills</th>
                  <th className="py-2.5 font-semibold">Missing Skills</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {matchingData.job_skill_matches.map((row) => (
                  <tr key={row.job_id}>
                    <td className="py-3 pr-4 font-medium text-slate-900">
                      {row.job_title}
                      <span className="block text-xs text-slate-500 font-normal">{row.company}</span>
                    </td>
                    <td className="py-3 pr-4 font-bold text-indigo-600">{row.skill_coverage_score}%</td>
                    <td className="py-3 pr-4 text-emerald-700">
                      {row.matching_skills.join(", ") || "—"}
                    </td>
                    <td className="py-3 text-amber-700">
                      {row.missing_skills.join(", ") || "None"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
