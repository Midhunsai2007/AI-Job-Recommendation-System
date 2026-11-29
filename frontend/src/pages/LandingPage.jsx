import { useEffect } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Briefcase,
  Compass,
  FileSearch,
  GraduationCap,
  Layers,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import NeuralNetworkBackground from "../components/NeuralNetworkBackground";
import { warmupBackend } from "../services/api";

export default function LandingPage() {
  useEffect(() => {
    warmupBackend();
  }, []);
  const capabilities = [
    {
      icon: FileSearch,
      accent: "bg-sky-500/15 text-sky-300 border-sky-400/25",
      title: "Resume Parsing & ATS Score",
      desc: "Upload a PDF resume to auto-populate your Profile, score ATS compatibility (0–100) across four objective criteria, and uncover missing role keywords.",
    },
    {
      icon: Briefcase,
      accent: "bg-emerald-500/15 text-emerald-300 border-emerald-400/25",
      title: "Role Matching + LinkedIn & Indeed",
      desc: "Explore ranked openings aligned to your skills across 23 career tracks, apply directly through LinkedIn or Indeed, and track application states.",
    },
    {
      icon: Layers,
      accent: "bg-indigo-500/15 text-indigo-300 border-indigo-400/25",
      title: "Skill Gaps & Timeline Roadmaps",
      desc: "Identify missing technical skills for any target role and generate Years : Months beginner-to-advanced milestone roadmaps.",
    },
    {
      icon: GraduationCap,
      accent: "bg-teal-500/15 text-teal-300 border-teal-400/25",
      title: "Text, Video & 75% Quiz Gate",
      desc: "Study structured lessons with verified docs, watch embedded topic videos inside the workspace, and unlock each next skill at 75%+.",
    },
    {
      icon: MessageSquareText,
      accent: "bg-amber-500/15 text-amber-300 border-amber-400/25",
      title: "AI Interview Preparation",
      desc: "Practice Technical, Behavioral (STAR), and Scenario questions tailored to your resume with instant answer scoring and feedback.",
    },
    {
      icon: ShieldCheck,
      accent: "bg-white/10 text-slate-200 border-white/20",
      title: "Real-Time Private Sync",
      desc: "Resumes, ATS audits, bookmarks, job statuses, interview scores, and course progress stay synced privately via Firebase.",
    },
  ];

  const steps = [
    {
      num: "01",
      title: "Upload Resume or Enter Skills",
      desc: "Start with a PDF resume to auto-fill your Profile and ATS Score, or enter skills manually across 23 target engineering and AI roles.",
    },
    {
      num: "02",
      title: "Match Roles & Apply Directly",
      desc: "Review ranked job recommendations on your Dashboard, launch applications on LinkedIn or Indeed, and track every status in real time.",
    },
    {
      num: "03",
      title: "Learn, Pass Quizzes & Prep",
      desc: "Follow your sequential roadmap with Text & Video courses, pass mastery quizzes at 75%+, and practice tailored interview Q&As.",
    },
  ];

  return (
    <div id="home" className="relative min-h-screen bg-slate-950 text-white overflow-x-hidden">
      <NeuralNetworkBackground />

      {/* Sticky Glass Navigation */}
      <header className="sticky top-0 z-40 bg-slate-950/80 backdrop-blur-md border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-sky-300 shrink-0">
              <Compass className="h-5 w-5" />
            </div>
            <span className="font-bold text-base sm:text-lg tracking-tight text-white truncate">
              AI Job Recommendation System
            </span>
          </Link>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              to="/login"
              className="text-xs sm:text-sm font-semibold text-slate-200 hover:text-white px-3 py-2 transition-colors"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-slate-900 hover:bg-stone-100 transition-colors"
            >
              Sign Up
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative z-10 py-24 sm:py-32">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-7">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 backdrop-blur-md px-4 py-1.5 text-xs font-semibold text-sky-200">
            <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
            AI Job Recommendation System
          </div>

          <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-white leading-[1.1]">
            Match With Real Roles.{" "}
            <span className="bg-gradient-to-r from-sky-300 via-teal-200 to-emerald-300 bg-clip-text text-transparent">
              Master Every Missing Skill.
            </span>
          </h1>

          <p className="text-base sm:text-xl text-slate-300 leading-relaxed max-w-2xl mx-auto">
            Analyze your resume and ATS compatibility score, discover targeted openings with direct
            LinkedIn and Indeed links, follow sequential text &amp; video courses, and prepare for
            interviews with AI feedback.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
            <Link
              to="/register"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-7 py-3.5 text-sm font-semibold text-slate-900 shadow-lg hover:bg-stone-100 transition-colors"
            >
              Sign Up
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-xl bg-white/10 border border-white/20 backdrop-blur-md px-7 py-3.5 text-sm font-semibold text-white hover:bg-white/15 transition-colors"
            >
              Sign In
            </Link>
          </div>

          <div className="pt-4 flex flex-wrap items-center justify-center gap-2.5 text-xs text-slate-300">
            {[
              "ATS Compatibility Audit",
              "LinkedIn & Indeed Direct Apply",
              "Sequential Text & Video Courses",
              "75% Quiz Unlock Gate",
              "AI Interview Prep",
            ].map((pill) => (
              <span
                key={pill}
                className="rounded-full bg-white/5 border border-white/10 backdrop-blur-sm px-3.5 py-1.5 font-medium"
              >
                {pill}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Core Capabilities */}
      <section id="features" className="relative z-10 py-20 sm:py-24 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <span className="text-xs font-bold uppercase tracking-widest text-sky-300">
              Platform Capabilities
            </span>
            <h2 className="text-3xl sm:text-4xl font-bold text-white mt-2 tracking-tight">
              Everything Needed From Resume Audit to Job Offer
            </h2>
            <p className="mt-3 text-slate-300 text-sm sm:text-base">
              Built for students, graduates, and engineers aiming to close skill gaps and land
              high-fit roles.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {capabilities.map(({ icon: Icon, accent, title, desc }) => (
              <div
                key={title}
                className="rounded-2xl bg-slate-900/75 backdrop-blur-md border border-white/10 p-6 sm:p-7 hover:border-sky-400/35 hover:bg-slate-900/90 transition-all"
              >
                <div
                  className={`h-11 w-11 rounded-xl border flex items-center justify-center mb-5 ${accent}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-base sm:text-lg font-bold text-white mb-2">{title}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3-Step Workflow */}
      <section id="how-it-works" className="relative z-10 py-20 sm:py-24 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <span className="text-xs font-bold uppercase tracking-widest text-emerald-300">
              Guided Workflow
            </span>
            <h2 className="text-3xl sm:text-4xl font-bold text-white mt-2 tracking-tight">
              How AI Job Recommendation System Works
            </h2>
            <p className="mt-3 text-slate-300 text-sm sm:text-base">
              Three streamlined steps from skill profiling to job discovery, sequential learning,
              and interview confidence.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {steps.map((step) => (
              <div
                key={step.num}
                className="rounded-2xl bg-slate-900/75 backdrop-blur-md border border-white/10 p-7 hover:border-white/25 transition-all"
              >
                <span className="inline-block text-xs font-extrabold tracking-widest uppercase text-slate-950 bg-sky-300 px-3 py-1 rounded-full mb-4">
                  Step {step.num}
                </span>
                <h3 className="text-lg font-bold text-white mb-2">{step.title}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security & Account CTA */}
      <section id="security" className="relative z-10 py-20 border-t border-white/10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl bg-slate-900/80 backdrop-blur-xl border border-white/15 p-8 sm:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-8 shadow-2xl">
            <div className="max-w-xl space-y-2.5">
              <div className="inline-flex items-center gap-2 text-emerald-300 text-xs font-semibold uppercase tracking-wider">
                <ShieldCheck className="h-4 w-4" />
                Firebase Authenticated &amp; Real-Time Synced
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                Ready to discover your highest-fit roles?
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Keep your resume analysis, ATS score, job bookmarks, application statuses, learning
                progress, and interview prep synced privately in one workspace.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                to="/register"
                className="inline-flex items-center gap-2 rounded-xl bg-white text-slate-900 font-semibold px-6 py-3.5 text-sm shadow hover:bg-stone-100 transition-colors"
              >
                Sign Up
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 border border-white/20 text-white font-semibold px-6 py-3.5 text-sm hover:bg-white/15 transition-colors"
              >
                Sign In
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-10 border-t border-white/10 bg-slate-950/90 backdrop-blur-md py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-400">
          <div className="flex items-center gap-2 font-semibold text-white">
            <Compass className="h-4 w-4 text-sky-300" />
            AI Job Recommendation System
          </div>
          <p className="text-xs sm:text-sm text-slate-400">
            ATS Scoring • Role Matching • Guided Learning • Interview Prep
          </p>
          <div className="flex items-center gap-5 text-xs sm:text-sm font-medium">
            <Link to="/login" className="text-slate-300 hover:text-white transition-colors">
              Sign In
            </Link>
            <Link to="/register" className="text-slate-300 hover:text-white transition-colors">
              Sign Up
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
