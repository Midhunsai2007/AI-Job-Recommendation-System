import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  ExternalLink,
  FileSearch,
  GraduationCap,
  Layers,
  Lock,
  MessageSquareText,
  PlayCircle,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import NeuralNetworkBackground from "../components/NeuralNetworkBackground";

export default function LandingPage() {
  const { user } = useAuth();
  const [liveJobsCount, setLiveJobsCount] = useState(null);

  useEffect(() => {
    api
      .listJobs({ limit: 150 })
      .then((jobs) => {
        if (Array.isArray(jobs)) setLiveJobsCount(jobs.length);
      })
      .catch(() => {});
  }, []);

  const features = [
    {
      icon: FileSearch,
      title: "Resume Parsing & ATS Score Audit",
      desc: "Upload a PDF resume to auto-populate your Profile, score ATS compatibility (0–100) across 4 dimensions, and identify missing role keywords.",
    },
    {
      icon: Briefcase,
      title: "Targeted Matching + LinkedIn & Indeed",
      desc: "Discover ranked opportunities tailored to your target role, apply directly on LinkedIn or Indeed, and track every application status.",
    },
    {
      icon: Layers,
      title: "Skill Gap & Timeline Roadmaps",
      desc: "Inspect missing skills against target roles and generate structured Years : Months learning roadmaps sequenced from beginner to advanced.",
    },
    {
      icon: GraduationCap,
      title: "Text, Video & 75% Quiz Progression",
      desc: "Study structured Gemini lessons with verified links, watch topic videos inside the page, and unlock the next skill by passing quizzes at 75%+.",
    },
    {
      icon: MessageSquareText,
      title: "AI Interview Preparation & Evaluator",
      desc: "Practice role-specific Technical, Behavioral (STAR), and Scenario interview questions with instant AI scoring and feedback.",
    },
    {
      icon: ShieldCheck,
      title: "Real-Time Firebase Persistence",
      desc: "Every resume update, bookmark, job status, ATS score, and quiz milestone stays synced privately to your Google-authenticated account.",
    },
  ];

  const steps = [
    {
      num: "01",
      title: "Upload Resume or Enter Skills",
      desc: "Start with a PDF resume or manual skill builder and select from 23 software, AI, ECE, and mechanical target roles.",
    },
    {
      num: "02",
      title: "Match, Bookmark & Apply",
      desc: "Explore ranked job matches on your dashboard, open applications on LinkedIn or Indeed, and track Applied, Pending, Interview, or Rejected states.",
    },
    {
      num: "03",
      title: "Learn Sequentially & Unlock Skills",
      desc: "Follow your personalized roadmap with Text + Video lessons and pass each mastery quiz with at least 75% to unlock the next milestone.",
    },
  ];

  return (
    <div id="home" className="min-h-screen bg-stone-50 text-slate-900">
      {/* Sticky Dark Glass Navigation */}
      <header className="sticky top-0 z-40 bg-slate-950/90 backdrop-blur-md border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-sky-300 shrink-0">
              <Compass className="h-5 w-5" />
            </div>
            <span className="font-bold text-base sm:text-lg tracking-tight text-white truncate">
              AI Job Recommendation System
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a href="#home" className="hover:text-white transition-colors">
              Home
            </a>
            <a href="#features" className="hover:text-white transition-colors">
              Capabilities
            </a>
            <a href="#how-it-works" className="hover:text-white transition-colors">
              Workflow
            </a>
            <a href="#security" className="hover:text-white transition-colors">
              Security
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {user ? (
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-slate-900 hover:bg-stone-100 transition-colors"
              >
                Open Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="text-xs sm:text-sm font-semibold text-slate-200 hover:text-white px-3 py-2"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-slate-900 hover:bg-stone-100 transition-colors"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Neural Network Hero Section */}
      <section className="relative overflow-hidden bg-slate-950 text-white py-20 sm:py-24 border-b border-slate-800">
        <NeuralNetworkBackground contained />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 backdrop-blur-sm px-3.5 py-1.5 text-xs font-semibold text-sky-200">
              <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
              AI Job Recommendation System
            </div>

            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.12]">
              Match With Real Roles.{" "}
              <span className="text-sky-300">Master Every Missing Skill.</span>
            </h1>

            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
              Analyze your resume or manual skills, discover targeted openings with direct LinkedIn
              and Indeed links, and progress through sequential text &amp; video courses gated by
              authoritative skill quizzes.
            </p>

            <div className="flex flex-wrap gap-3.5 pt-1">
              <Link
                to={user ? "/dashboard" : "/register"}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3.5 text-sm font-semibold text-slate-900 shadow-lg hover:bg-stone-100 transition-colors"
              >
                {user ? "Go to Workspace" : "Get Started Free"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to={user ? "/setup" : "/login"}
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 border border-white/20 backdrop-blur-sm px-6 py-3.5 text-sm font-semibold text-white hover:bg-white/15 transition-colors"
              >
                <Upload className="h-4 w-4 text-sky-300" />
                {user ? "Update Skills / Resume" : "Sign In"}
              </Link>
            </div>
          </div>

          {/* Interactive Workspace Preview Panel */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl bg-slate-900/85 backdrop-blur-xl border border-white/15 p-6 shadow-2xl space-y-5">
              {/* Role Match Preview */}
              <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                      Top Role Match &amp; ATS Audit
                    </span>
                    <h3 className="text-base sm:text-lg font-bold text-white mt-0.5">
                      Python Backend Developer
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-lg bg-sky-500/20 border border-sky-400/30 px-2.5 py-1 text-xs font-bold text-sky-200">
                      ATS 88/100
                    </span>
                    <span className="rounded-lg bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-1 text-xs font-bold text-emerald-200">
                      87% Fit
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {["Python", "FastAPI", "PostgreSQL", "REST API"].map((sk) => (
                    <span
                      key={sk}
                      className="rounded-md bg-emerald-500/15 border border-emerald-400/25 px-2.5 py-0.5 text-[11px] font-medium text-emerald-200"
                    >
                      {sk}
                    </span>
                  ))}
                  {["Django", "Docker"].map((sk) => (
                    <span
                      key={sk}
                      className="rounded-md bg-amber-500/15 border border-amber-400/25 px-2.5 py-0.5 text-[11px] font-medium text-amber-200"
                    >
                      Gap: {sk}
                    </span>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-1 text-[11px] text-slate-300 border-t border-white/10">
                  <span>Apply directly via LinkedIn &amp; Indeed</span>
                  <span className="inline-flex items-center gap-1 text-sky-300 font-semibold">
                    Live Sync <ExternalLink className="h-3 w-3" />
                  </span>
                </div>
              </div>

              {/* Sequential Learning & Quiz Preview */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <ClipboardCheck className="h-3.5 w-3.5 text-emerald-300" />
                    Sequential Skill Mastery Path
                  </span>
                  <span className="text-slate-400">75% Quiz Pass Required</span>
                </div>

                <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 font-semibold text-emerald-200">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    1. Python Fundamentals
                  </span>
                  <span className="text-emerald-300 font-bold">Passed • 92%</span>
                </div>

                <div className="rounded-xl bg-sky-500/15 border border-sky-400/30 px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 font-semibold text-white">
                    <PlayCircle className="h-4 w-4 text-sky-300 shrink-0" />
                    2. Django Framework
                  </span>
                  <span className="text-sky-200 font-semibold">Text + Embedded Video</span>
                </div>

                <div className="rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5 flex items-center justify-between text-xs text-slate-400">
                  <span className="flex items-center gap-2 font-medium">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    3. Docker Containers
                  </span>
                  <span>Unlocks after Skill 2 quiz</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Platform Highlights Bar */}
      <section className="py-10 border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-2 lg:grid-cols-4 gap-5 text-center">
          <div className="rounded-2xl border border-slate-200/80 bg-stone-50/70 p-5">
            <p className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              {liveJobsCount !== null ? `${liveJobsCount}+` : "150+"}
            </p>
            <p className="text-sm font-semibold text-slate-800 mt-1">Curated &amp; Live Jobs</p>
            <p className="text-xs text-slate-500 mt-0.5">LinkedIn &amp; Indeed ready</p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-stone-50/70 p-5">
            <p className="text-2xl sm:text-3xl font-extrabold text-slate-900">23</p>
            <p className="text-sm font-semibold text-slate-800 mt-1">Target Career Roles</p>
            <p className="text-xs text-slate-500 mt-0.5">Software, AI, ECE &amp; Mechanical</p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-stone-50/70 p-5">
            <p className="text-2xl sm:text-3xl font-extrabold text-slate-900">2 Formats</p>
            <p className="text-sm font-semibold text-slate-800 mt-1">Guided Course Learning</p>
            <p className="text-xs text-slate-500 mt-0.5">Structured Text &amp; Embedded Video</p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-stone-50/70 p-5">
            <p className="text-2xl sm:text-3xl font-extrabold text-slate-900">75%+</p>
            <p className="text-sm font-semibold text-slate-800 mt-1">Verified Skill Unlock</p>
            <p className="text-xs text-slate-500 mt-0.5">Backend-graded quiz gates</p>
          </div>
        </div>
      </section>

      {/* Core Capabilities */}
      <section id="features" className="py-20 bg-stone-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs font-bold uppercase tracking-widest text-slate-500">
              End-to-End Platform
            </span>
            <h2 className="text-3xl font-bold text-slate-900 mt-2">
              Everything Needed From Skill Audit to Offer
            </h2>
            <p className="mt-3 text-slate-600 text-sm sm:text-base">
              Built for students, career switchers, and engineers looking to bridge skill gaps and
              target matching roles efficiently.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="card-surface p-6 hover:border-slate-300 hover:shadow-md transition-all"
              >
                <div className="h-11 w-11 rounded-xl bg-slate-900 text-white flex items-center justify-center mb-4">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="font-bold text-slate-900 mb-2">{title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Workflow */}
      <section id="how-it-works" className="py-20 bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-3xl font-bold text-slate-900">
              How AI Job Recommendation System Works
            </h2>
            <p className="mt-3 text-slate-600 text-sm sm:text-base">
              Three focused steps connecting resume analysis, job discovery, and sequential course
              mastery.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {steps.map((step) => (
              <div key={step.num} className="rounded-2xl border border-slate-200 bg-stone-50/60 p-7">
                <span className="inline-block text-xs font-extrabold tracking-widest uppercase text-white bg-slate-900 px-3 py-1 rounded-full mb-4">
                  Step {step.num}
                </span>
                <h3 className="text-lg font-bold text-slate-900 mb-2">{step.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Private Workspace Security CTA */}
      <section id="security" className="py-20 bg-stone-50">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl bg-slate-900 text-white p-8 sm:p-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-8 shadow-lg">
            <div className="max-w-xl">
              <div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold uppercase tracking-wider mb-2">
                <ShieldCheck className="h-4 w-4" />
                Firebase Authenticated &amp; Real-Time Synced
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold">
                Ready to discover your highest-fit roles?
              </h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                Your resumes, skill gaps, bookmarks, job application status, and sequential learning
                progress stay synced privately to your account.
              </p>
            </div>
            <Link
              to={user ? "/dashboard" : "/register"}
              className="shrink-0 inline-flex items-center gap-2 rounded-xl bg-white text-slate-900 font-semibold px-6 py-3.5 text-sm shadow hover:bg-stone-100 transition-colors"
            >
              {user ? "Open Dashboard" : "Start Free Analysis"}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Compass className="h-4 w-4 text-slate-800" />
            AI Job Recommendation System
          </div>
          <p className="text-xs sm:text-sm text-slate-500">
            Resume Intelligence • Role Matching • Guided Skill Mastery
          </p>
          <div className="flex items-center gap-5 text-xs sm:text-sm font-medium">
            <a href="#features" className="hover:text-slate-900">
              Capabilities
            </a>
            <a href="#how-it-works" className="hover:text-slate-900">
              Workflow
            </a>
            <Link to={user ? "/dashboard" : "/login"} className="hover:text-slate-900">
              {user ? "Dashboard" : "Sign In"}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
