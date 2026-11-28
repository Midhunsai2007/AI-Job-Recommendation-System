import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";

export const TRENDING_ROLE_GROUPS = [
  {
    group: "Software & Data",
    roles: [
      "Software Engineer",
      "Python Developer",
      "Java Developer",
      "Backend Developer",
      "Frontend Developer",
      "Full Stack Developer",
      "Data Analyst",
      "Machine Learning Engineer",
    ],
  },
  {
    group: "Trending AI, Cloud & Security",
    roles: [
      "Generative AI & LLM Engineer",
      "DevOps & Cloud Engineer",
      "Data Engineer",
      "Cybersecurity Analyst",
    ],
  },
  {
    group: "ECE & Hardware Engineering",
    roles: [
      "Embedded Systems Engineer",
      "VLSI Design Engineer",
      "IoT & Firmware Engineer",
      "RF & Telecom Engineer",
      "Signal Processing & MATLAB Engineer",
    ],
  },
  {
    group: "Mechanical, EV & Automation",
    roles: [
      "Mechanical Design Engineer (CAD)",
      "CAE & Simulation Engineer (FEA/CFD)",
      "Robotics & Mechatronics Engineer",
      "EV Powertrain & Battery Engineer",
      "Manufacturing & Quality Engineer",
      "Automation & PLC Engineer",
    ],
  },
];

export const ALL_TRENDING_ROLES = TRENDING_ROLE_GROUPS.flatMap((g) => g.roles);

export default function SearchableRoleSelect({
  value,
  onChange,
  roles,
  allowAny = false,
  placeholder = "Search target role (e.g. ECE, VLSI, Mechanical, AI)...",
  className = "",
}) {
  const [open, setOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const containerRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredGroups = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const knownSet = new Set(ALL_TRENDING_ROLES);
    const customExtras = (roles || []).filter((r) => r && !knownSet.has(r));

    const groups = customExtras.length
      ? [...TRENDING_ROLE_GROUPS, { group: "Other Roles", roles: customExtras }]
      : TRENDING_ROLE_GROUPS;

    return groups
      .map((g) => ({
        group: g.group,
        roles: g.roles.filter(
          (r) => !q || r.toLowerCase().includes(q) || g.group.toLowerCase().includes(q)
        ),
      }))
      .filter((g) => g.roles.length > 0);
  }, [searchText, roles]);

  const displayLabel = value || (allowAny ? "Target Role: Any Role" : "Select targeted role");

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div
        onClick={() => setOpen((prev) => !prev)}
        className="flex items-center justify-between gap-2 rounded-xl border border-blue-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 shadow-2xs cursor-pointer hover:border-blue-400 transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Search className="h-3.5 w-3.5 text-blue-600 shrink-0" />
          <span className="truncate">{displayLabel}</span>
        </div>
        <ChevronDown className={`h-4 w-4 text-slate-400 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </div>

      {open && (
        <div className="absolute right-0 left-0 sm:min-w-[320px] mt-1.5 z-50 rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden">
          <div className="p-2.5 border-b border-slate-100 bg-slate-50/70 flex items-center gap-2">
            <Search className="h-4 w-4 text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={placeholder}
              className="w-full bg-transparent text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 outline-none"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText("")}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="max-h-72 overflow-y-auto p-1.5 space-y-2">
            {allowAny && (
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                  setSearchText("");
                }}
                className={`w-full text-left rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                  value === ""
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                Any Role (All Categories)
              </button>
            )}

            {filteredGroups.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-slate-500">
                No matching roles for &ldquo;{searchText}&rdquo;.
              </p>
            ) : (
              filteredGroups.map((grp) => (
                <div key={grp.group}>
                  <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {grp.group}
                  </p>
                  <div className="space-y-0.5">
                    {grp.roles.map((role) => {
                      const active = value === role;
                      return (
                        <button
                          key={role}
                          type="button"
                          onClick={() => {
                            onChange(role);
                            setOpen(false);
                            setSearchText("");
                          }}
                          className={`w-full text-left rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                            active
                              ? "gradient-brand text-white font-semibold"
                              : "text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                          }`}
                        >
                          {role}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
