import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Compass, Lock, Mail } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { api } from "../services/api";
import { AlertBanner } from "../components/AlertBanner";
import GoogleSignInButton from "../components/GoogleSignInButton";
import NeuralNetworkBackground from "../components/NeuralNetworkBackground";

export default function LoginPage() {
  const { login, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname || "/dashboard";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState("");

  const redirectAfterAuth = async () => {
    const summary = await api.getDashboardSummary().catch(() => null);
    if (summary && (!summary.has_resume || !summary.profile_completed)) {
      navigate("/setup", { replace: true });
    } else {
      navigate(from, { replace: true });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email, password);
      await redirectAfterAuth();
    } catch (err) {
      setError(err.message || "Failed to log in. Check your credentials.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError("");
    setGoogleSubmitting(true);
    try {
      await loginWithGoogle();
      await redirectAfterAuth();
    } catch (err) {
      setError(err.message || "Could not sign in with Google.");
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
          Sign in to your account
        </h1>
        <p className="mt-1.5 text-sm text-slate-300">
          Access your resume insights, top job matches, and learning roadmap
        </p>
      </div>

      <div className="relative z-10 mt-7 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="rounded-2xl bg-white/95 backdrop-blur-xl border border-white/25 shadow-2xl p-8 space-y-5">
          <AlertBanner type="error" message={error} onDismiss={() => setError("")} />

          <form onSubmit={handleSubmit} className="space-y-4">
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
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-500 focus:ring-2 focus:ring-slate-100 outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || googleSubmitting}
              className="w-full rounded-xl gradient-brand py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-60 transition-all"
            >
              {submitting ? "Signing in..." : "Sign In"}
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
            New to AI Job Recommendation System?{" "}
            <Link to="/register" className="font-semibold text-slate-900 hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
