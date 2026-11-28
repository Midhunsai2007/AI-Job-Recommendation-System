import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Compass, Lock, Mail, User } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { api } from "../services/api";
import { AlertBanner } from "../components/AlertBanner";
import GoogleSignInButton from "../components/GoogleSignInButton";
import NeuralNetworkBackground from "../components/NeuralNetworkBackground";

export default function RegisterPage() {
  const { register, loginWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    setSubmitting(true);
    try {
      await register(fullName, email, password);
      navigate("/setup", { replace: true });
    } catch (err) {
      setError(err.message || "Could not create account.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError("");
    setGoogleSubmitting(true);
    try {
      await loginWithGoogle();
      const summary = await api.getDashboardSummary().catch(() => null);
      if (summary && (!summary.has_resume || !summary.profile_completed)) {
        navigate("/setup", { replace: true });
      } else {
        navigate("/dashboard", { replace: true });
      }
    } catch (err) {
      setError(err.message || "Could not continue with Google.");
    } finally {
      setGoogleSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <NeuralNetworkBackground />

      <div className="relative z-10 sm:mx-auto sm:w-full sm:max-w-md text-center">
        <Link to="/" className="inline-flex items-center gap-2.5 justify-center">
          <div className="h-10 w-10 rounded-xl bg-white/10 border border-white/20 backdrop-blur-md flex items-center justify-center text-sky-300 shadow-sm">
            <Compass className="h-5 w-5" />
          </div>
          <span className="font-bold text-xl text-white tracking-tight">
            AI Job Recommendation System
          </span>
        </Link>
        <h1 className="mt-5 text-2xl sm:text-3xl font-bold text-white tracking-tight">
          Create your free account
        </h1>
        <p className="mt-1.5 text-sm text-slate-300">
          Start analyzing your resume and discovering tailored job opportunities
        </p>
      </div>

      <div className="relative z-10 mt-7 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="rounded-2xl bg-white/95 backdrop-blur-xl border border-white/25 shadow-2xl p-8 space-y-5">
          <AlertBanner type="error" message={error} onDismiss={() => setError("")} />

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Full Name
              </label>
              <div className="relative">
                <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Priya Nair"
                  className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-500 focus:ring-2 focus:ring-slate-100 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Email address
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-500 focus:ring-2 focus:ring-slate-100 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-500 focus:ring-2 focus:ring-slate-100 outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || googleSubmitting}
              className="w-full rounded-xl gradient-brand py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-60 transition-all"
            >
              {submitting ? "Creating account..." : "Create Account"}
            </button>
          </form>

          <div className="relative flex items-center py-0.5">
            <div className="grow border-t border-slate-200" />
            <span className="mx-3 shrink-0 text-xs font-medium text-slate-400 uppercase tracking-wider">
              or
            </span>
            <div className="grow border-t border-slate-200" />
          </div>

          <GoogleSignInButton
            onClick={handleGoogleSignIn}
            loading={googleSubmitting}
            disabled={submitting}
            label="Continue with Google"
          />

          <p className="text-center text-sm text-slate-600 pt-1">
            Already have an account?{" "}
            <Link to="/login" className="font-semibold text-slate-900 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
