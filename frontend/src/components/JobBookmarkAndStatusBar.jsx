import { Bookmark } from "lucide-react";
import { APPLICATION_STATUSES } from "../services/realtimeDb";

const STATUS_STYLES = {
  Applied: "border-slate-300 bg-slate-100 text-slate-900",
  Pending: "border-amber-200 bg-amber-50 text-amber-800",
  Interview: "border-teal-200 bg-teal-50 text-teal-800",
  Rejected: "border-rose-200 bg-rose-50 text-rose-700",
};

export default function JobBookmarkAndStatusBar({
  job,
  isBookmarked = false,
  currentStatus = "",
  onToggleBookmark,
  onChangeStatus,
}) {
  const selectStyle =
    STATUS_STYLES[currentStatus] || "border-slate-200 bg-white text-slate-600";

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
      <button
        type="button"
        onClick={() => onToggleBookmark?.(job, isBookmarked)}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
          isBookmarked
            ? "border-amber-300 bg-amber-50 text-amber-800"
            : "border-slate-200 bg-white text-slate-600 hover:bg-stone-50"
        }`}
        aria-label={isBookmarked ? `Remove bookmark for ${job.title}` : `Bookmark ${job.title}`}
      >
        <Bookmark className={`h-3 w-3 ${isBookmarked ? "fill-amber-600 text-amber-700" : ""}`} />
        {isBookmarked ? "Bookmarked" : "Bookmark"}
      </button>

      <select
        value={currentStatus}
        onChange={(e) => onChangeStatus?.(job, e.target.value)}
        aria-label={`Application status for ${job.title}`}
        className={`rounded-lg border px-2 py-1 text-[11px] font-semibold outline-none ${selectStyle}`}
      >
        <option value="">Status: Not Applied</option>
        {APPLICATION_STATUSES.map((st) => (
          <option key={st} value={st}>
            Status: {st}
          </option>
        ))}
      </select>
    </div>
  );
}
