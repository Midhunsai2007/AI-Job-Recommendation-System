import { Sparkles } from "lucide-react";

export default function AiStatusBanner({ provider, message }) {
  if (!message) return null;
  const isGemini = provider && provider !== "local_fallback";

  return (
    <div className="rounded-xl border border-slate-200 bg-stone-100/80 px-4 py-3 flex items-center gap-3 text-xs sm:text-sm text-slate-700">
      <Sparkles className="h-4 w-4 text-slate-600 shrink-0" />
      <div>
        <span className="font-semibold text-slate-900">
          {isGemini ? "Career Advisor Connected: " : "Career Insights Active: "}
        </span>
        <span>
          Personalized role explanations, skill analysis, and study guidance are ready.
        </span>
      </div>
    </div>
  );
}
