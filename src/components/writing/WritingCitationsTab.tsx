import React, { useEffect, useMemo, useState } from "react";
import { BookMarked, Check, Copy, Loader2, Plus, RefreshCw, Search, ShieldCheck } from "lucide-react";
import {
  RESEARCH_CITATION_STYLES,
  ResearchCitationStyle,
  ResearchProjectRecord,
  ResearchSourceRecord,
  parseJsonStringArray,
} from "../../types/research";
import { listResearchProjects, listResearchSources } from "../../lib/researchFirestore";
import { formatBibliography, formatInTextCitation } from "../../lib/researchCitations";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  citationStyle: ResearchCitationStyle;
  onChangeCitationStyle: (style: ResearchCitationStyle) => void;
  citedSourceIds: string[];
  onInsertCitation: (citationText: string, source: ResearchSourceRecord) => void;
  onAppendReferences: (refsBlock: string) => void;
  onLoadedSources?: (sources: ResearchSourceRecord[]) => void;
}

interface SourceWithProject extends ResearchSourceRecord {
  projectTitle: string;
}

export const WritingCitationsTab: React.FC<Props> = ({
  citationStyle,
  onChangeCitationStyle,
  citedSourceIds,
  onInsertCitation,
  onAppendReferences,
  onLoadedSources,
}) => {
  const { notify } = useNotification();
  const [loading, setLoading] = useState(false);
  const [researchProjects, setResearchProjects] = useState<ResearchProjectRecord[]>([]);
  const [allSources, setAllSources] = useState<SourceWithProject[]>([]);
  const [filterProject, setFilterProject] = useState("all");
  const [search, setSearch] = useState("");
  const [copiedBib, setCopiedBib] = useState(false);

  const loadLibrary = async () => {
    setLoading(true);
    try {
      const projs = await listResearchProjects();
      setResearchProjects(projs);
      const lists = await Promise.all(
        projs.slice(0, 15).map(async (p) => {
          const srcs = await listResearchSources(p.id).catch(() => []);
          return srcs.map((s) => ({ ...s, projectTitle: p.title }));
        })
      );
      const flat = lists.flat();
      setAllSources(flat);
      onLoadedSources?.(flat);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not load your reference library.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLibrary();
  }, []);

  const filteredSources = useMemo(() => {
    return allSources.filter((s) => {
      if (filterProject !== "all" && s.projectTitle !== filterProject) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        s.title.toLowerCase().includes(q) ||
        s.authorsJson.toLowerCase().includes(q) ||
        s.journal.toLowerCase().includes(q) ||
        s.doi.toLowerCase().includes(q)
      );
    });
  }, [allSources, filterProject, search]);

  const citedSources = useMemo(
    () => allSources.filter((s) => citedSourceIds.includes(s.id)),
    [allSources, citedSourceIds]
  );

  const formattedBib = useMemo(
    () => formatBibliography(citedSources, citationStyle),
    [citedSources, citationStyle]
  );

  const handleCopyBib = async () => {
    if (formattedBib.length === 0) return;
    await navigator.clipboard.writeText(formattedBib.join("\n\n"));
    setCopiedBib(true);
    notify("Copied formatted references list.", "success");
    setTimeout(() => setCopiedBib(false), 1800);
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Left: Verified Reference Library */}
      <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#0B132B] flex items-center gap-2">
              <BookMarked className="w-4 h-4 text-[#2563EB]" />
              Verified Reference Library
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Citations are pulled strictly from sources saved in your Research Studio library.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={loadLibrary}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Refresh
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, author, journal, or DOI..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
            />
          </div>
          <select
            value={filterProject}
            onChange={(e) => setFilterProject(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="all">All Research Projects</option>
            {researchProjects.map((p) => (
              <option key={p.id} value={p.title}>
                {p.title}
              </option>
            ))}
          </select>
          <select
            value={citationStyle}
            onChange={(e) => onChangeCitationStyle(e.target.value as ResearchCitationStyle)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg font-semibold text-[#0B132B]"
          >
            {RESEARCH_CITATION_STYLES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        {loading && allSources.length === 0 ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading verified references...
          </div>
        ) : filteredSources.length === 0 ? (
          <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 rounded-lg px-4">
            <p className="text-xs font-semibold text-slate-700">No verified references found</p>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Save scholarly articles in <strong>Research Studio</strong> first. They will appear
              here automatically for accurate, verifiable in-text citation insertion.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
            {filteredSources.map((src, idx) => {
              const authors = parseJsonStringArray(src.authorsJson);
              const isCited = citedSourceIds.includes(src.id);
              const citeIndex = isCited ? citedSources.findIndex((c) => c.id === src.id) + 1 : idx + 1;
              const inText = formatInTextCitation(src, citationStyle, Math.max(1, citeIndex));
              return (
                <div
                  key={src.id}
                  className={`border rounded-lg p-3.5 space-y-2 transition-colors ${
                    isCited ? "border-blue-200 bg-blue-50/30" : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-bold text-[#0B132B] leading-snug">{src.title}</p>
                      <p className="text-[11px] text-slate-600 truncate">
                        {authors.length ? authors.join(", ") : "Unknown author"}
                        {src.year ? ` (${src.year})` : ""}
                        {src.journal ? ` · ${src.journal}` : ""}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500 pt-0.5">
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <ShieldCheck className="w-3 h-3" />
                          {src.verificationStatus === "verified_api"
                            ? "API Verified"
                            : src.verificationStatus === "user_uploaded"
                            ? "Uploaded"
                            : "Manual"}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="truncate max-w-[180px]">{src.projectTitle}</span>
                        {src.doi && (
                          <span className="font-mono text-[#2563EB] truncate max-w-[160px]">
                            doi:{src.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onInsertCitation(inText, src)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      Insert {inText}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Right: Cited Sources & Formatted References */}
      <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-[#0B132B]">
              Document References ({citedSources.length})
            </h3>
            <p className="text-[11px] text-slate-500">Auto-formatted in {citationStyle}</p>
          </div>
          {formattedBib.length > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyBib}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                {copiedBib ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                Copy
              </button>
              <button
                type="button"
                onClick={() =>
                  onAppendReferences(`\n\n## References (${citationStyle})\n\n${formattedBib.join("\n\n")}`)
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-md"
              >
                Append to Draft
              </button>
            </div>
          )}
        </div>

        {formattedBib.length === 0 ? (
          <p className="text-xs text-slate-400 py-8 text-center">
            Insert citations from your verified library on the left to build a formatted
            References section automatically.
          </p>
        ) : (
          <ol className="space-y-3 text-xs leading-relaxed text-slate-700 max-h-[500px] overflow-y-auto pr-1">
            {formattedBib.map((entry, i) => (
              <li
                key={i}
                className="bg-[#F8FAFC] border border-slate-200/80 rounded-lg p-3 pl-5 -indent-2"
              >
                {entry}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
};
