import { ExternalLink } from "lucide-react";

export function getLinkedInAndIndeedLinks(job) {
  const fromApi = (job?.search_links || []).filter(
    (l) => l.portal === "LinkedIn" || l.portal === "Indeed"
  );
  if (fromApi.length > 0) {
    return fromApi;
  }
  const cleanTitle = (job?.title || "Software Engineer").replace(/\([^)]*\)/g, "").trim();
  const cleanLoc = (job?.location || "India").replace(/\([^)]*\)/g, "").trim();
  const q = encodeURIComponent(cleanTitle || "Software Engineer");
  const loc = encodeURIComponent(
    cleanLoc && !["not specified", "anywhere"].includes(cleanLoc.toLowerCase())
      ? cleanLoc
      : "India"
  );
  return [
    {
      portal: "LinkedIn",
      label: "LinkedIn",
      url: `https://www.linkedin.com/jobs/search/?keywords=${q}&location=${loc}`,
    },
    {
      portal: "Indeed",
      label: "Indeed",
      url: `https://in.indeed.com/jobs?q=${q}&l=${loc}`,
    },
  ];
}

export default function LinkedInIndeedButtons({ job, compact = false }) {
  const links = getLinkedInAndIndeedLinks(job);

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {links.map((link) => {
        const isLinkedIn = link.portal === "LinkedIn";
        return (
          <a
            key={link.portal}
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-semibold transition-colors ${
              compact ? "px-3 py-1.5 text-xs flex-1" : "px-3.5 py-2 text-xs flex-1"
            } ${
              isLinkedIn
                ? "bg-slate-900 text-white hover:bg-slate-800"
                : "border border-slate-300 bg-white text-slate-800 hover:bg-stone-100"
            }`}
          >
            <span>{link.portal}</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          </a>
        );
      })}
    </div>
  );
}
