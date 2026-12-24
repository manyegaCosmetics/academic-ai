import React, { useRef, useState } from "react";
import {
  BookmarkCheck,
  BookmarkPlus,
  ExternalLink,
  FileUp,
  GitCompare,
  Loader2,
  Search,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  Lightbulb,
} from "lucide-react";
import {
  DiscoveredPaper,
  ResearchProjectRecord,
  ResearchSourceRecord,
  parseJsonStringArray,
} from "../../types/research";
import {
  analyzeLiterature,
  extractUploadedPaper,
  searchAcademicLiterature,
  toSourceSummaryPayload,
} from "../../lib/researchApi";
import { prepareUploadedDocument } from "../../lib/documentParser";
import { MarkdownRenderer } from "../MarkdownRenderer";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  project: ResearchProjectRecord;
  sources: ResearchSourceRecord[];
  onSaveSource: (input: {
    verificationStatus: "verified_api" | "user_uploaded" | "manual";
    discoveryProvider: "crossref" | "openalex" | "semantic_scholar" | "upload" | "manual";
    title: string;
    authors: string[];
    year?: string;
    journal?: string;
    volume?: string;
    issue?: string;
    pages?: string;
    doi?: string;
    url?: string;
    abstractText?: string;
    tags?: string[];
  }) => Promise<void>;
  onInsertToLitReview: (text: string) => void;
}

const PROVIDER_LABELS: Record<string, string> = {
  crossref: "Crossref",
  openalex: "OpenAlex",
  semantic_scholar: "Semantic Scholar",
};

export const ResearchLiteratureTab: React.FC<Props> = ({
  project,
  sources,
  onSaveSource,
  onInsertToLitReview,
}) => {
  const { notify } = useNotification();
  const fileRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState(project.topic || project.title || "");
  const [provider, setProvider] = useState<"all" | "crossref" | "openalex" | "semantic_scholar">(
    "all"
  );
  const [yearFrom, setYearFrom] = useState("");
  const [yearTo, setYearTo] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<DiscoveredPaper[]>([]);
  const [providerStatus, setProviderStatus] = useState<
    Record<string, { ok: boolean; count: number; error?: string }>
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);

  // Upload & analysis state
  const [uploading, setUploading] = useState(false);
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [analyzingMode, setAnalyzingMode] = useState<
    "summarize" | "compare_matrix" | "identify_gaps" | null
  >(null);
  const [analysisOutput, setAnalysisOutput] = useState<{ mode: string; text: string } | null>(null);

  const isAlreadySaved = (paper: DiscoveredPaper): boolean => {
    const pDoi = paper.doi.trim().toLowerCase();
    const pTitle = paper.title.trim().toLowerCase();
    return sources.some(
      (s) =>
        (pDoi && s.doi.trim().toLowerCase() === pDoi) ||
        s.title.trim().toLowerCase() === pTitle
    );
  };

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (query.trim().length < 2) {
      notify("Enter at least 2 characters to search academic databases.", "info");
      return;
    }
    setSearching(true);
    try {
      const res = await searchAcademicLiterature({
        query,
        provider,
        yearFrom: yearFrom.trim() || undefined,
        yearTo: yearTo.trim() || undefined,
      });
      setResults(res.papers);
      setProviderStatus(res.providerStatus);
      if (res.papers.length === 0) {
        notify("No matching papers returned. Try broader scholarly keywords.", "info");
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Literature search failed.", "error");
    } finally {
      setSearching(false);
    }
  };

  const handleSavePaper = async (paper: DiscoveredPaper) => {
    setSavingId(paper.externalId);
    try {
      await onSaveSource({
        verificationStatus: "verified_api",
        discoveryProvider: paper.provider,
        title: paper.title,
        authors: paper.authors,
        year: paper.year,
        journal: paper.journal,
        volume: paper.volume,
        issue: paper.issue,
        pages: paper.pages,
        doi: paper.doi,
        url: paper.url,
        abstractText: paper.abstractText,
        tags: [project.discipline],
      });
      notify("Verified source saved to Reference Manager.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save source.", "error");
    } finally {
      setSavingId(null);
    }
  };

  const handleUploadPaper = async (file: File) => {
    setUploading(true);
    try {
      const prepared = await prepareUploadedDocument(file);
      const meta = await extractUploadedPaper({
        fileName: prepared.fileName,
        text: prepared.text,
        fileData: prepared.fileData,
        mimeType: prepared.mimeType,
      });
      await onSaveSource({
        verificationStatus: "user_uploaded",
        discoveryProvider: "upload",
        title: meta.title || prepared.fileName,
        authors: meta.authors,
        year: meta.year,
        journal: meta.journal,
        volume: meta.volume,
        issue: meta.issue,
        pages: meta.pages,
        doi: meta.doi,
        url: "",
        abstractText: meta.abstractText || meta.extractedExcerpt,
        tags: ["uploaded"],
      });
      notify(`Extracted & saved "${meta.title}" from ${prepared.fileName}.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to process uploaded paper.", "error");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const toggleSource = (id: string) => {
    setSelectedSourceIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const runAnalysis = async (mode: "summarize" | "compare_matrix" | "identify_gaps") => {
    const picked = sources.filter((s) => selectedSourceIds.includes(s.id));
    if (picked.length === 0) {
      notify("Select one or more saved sources below to analyze.", "info");
      return;
    }
    setAnalyzingMode(mode);
    try {
      const res = await analyzeLiterature({
        mode,
        topic: project.topic || project.title,
        discipline: project.discipline,
        citationStyle: project.citationStyle,
        sources: picked.map(toSourceSummaryPayload),
      });
      setAnalysisOutput({ mode, text: res.text });
      notify("Literature synthesis complete.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Analysis failed.", "error");
    } finally {
      setAnalyzingMode(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Search Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B132B]">
              Live Academic Literature Search
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Queries real bibliographic APIs — Crossref, OpenAlex, and Semantic Scholar. Results
              contain verified titles, authors, journals, DOIs, and abstracts.
            </p>
          </div>
          <div>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.docx,.txt,.md,.tex,.png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUploadPaper(f);
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileUp className="w-3.5 h-3.5" />
              )}
              {uploading ? "Extracting..." : "Upload Paper (PDF/DOCX)"}
            </button>
          </div>
        </div>

        <form onSubmit={handleSearch} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search keywords, theory, method, or DOI..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
            />
          </div>
          <div className="md:col-span-2">
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as typeof provider)}
              className="w-full px-2.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none"
            >
              <option value="all">All Databases</option>
              <option value="crossref">Crossref</option>
              <option value="openalex">OpenAlex</option>
              <option value="semantic_scholar">Semantic Scholar</option>
            </select>
          </div>
          <div className="md:col-span-1">
            <input
              type="text"
              maxLength={4}
              value={yearFrom}
              onChange={(e) => setYearFrom(e.target.value.replace(/\D/g, ""))}
              placeholder="From"
              className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
            />
          </div>
          <div className="md:col-span-1">
            <input
              type="text"
              maxLength={4}
              value={yearTo}
              onChange={(e) => setYearTo(e.target.value.replace(/\D/g, ""))}
              placeholder="To"
              className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={searching}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-60"
            >
              {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              Search
            </button>
          </div>
        </form>

        {/* Honest per-provider response status */}
        {Object.keys(providerStatus).length > 0 && (
          <div className="flex flex-wrap gap-3 pt-1 text-xs">
            {Object.entries(providerStatus).map(([key, st]) => (
              <div
                key={key}
                className={`inline-flex items-center gap-1.5 ${
                  st.ok ? "text-emerald-700" : "text-amber-700"
                }`}
                title={st.error || ""}
              >
                {st.ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5" />
                )}
                <span className="font-medium">{PROVIDER_LABELS[key] || key}:</span>
                <span className="tabular-nums">
                  {st.ok ? `${st.count} records` : st.error || "Unavailable"}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Main Split: Search results + Saved Synthesis */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-[#0B132B]">
              Search Results{" "}
              <span className="text-slate-400 font-normal tabular-nums">({results.length})</span>
            </h3>
            <span className="text-[11px] font-medium text-emerald-700">
              Live API metadata • Deduplicated by DOI
            </span>
          </div>

          {searching && (
            <div className="py-14 flex flex-col items-center justify-center gap-2 text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-[#2563EB]" />
              <p className="text-xs">Querying Crossref, OpenAlex, and Semantic Scholar...</p>
            </div>
          )}

          {!searching && results.length === 0 && (
            <div className="py-12 text-center text-xs text-slate-400">
              Run a search above to discover real peer-reviewed articles, conference papers, and
              DOIs for your literature review.
            </div>
          )}

          {!searching && results.length > 0 && (
            <div className="divide-y divide-slate-100">
              {results.map((paper) => {
                const saved = isAlreadySaved(paper);
                return (
                  <article key={`${paper.provider}-${paper.externalId}`} className="py-4 first:pt-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <h4 className="text-sm font-semibold text-[#0B132B] leading-snug">
                          {paper.title}
                        </h4>
                        <p className="text-xs text-slate-600">
                          {paper.authors.length > 0
                            ? paper.authors.slice(0, 5).join(", ") +
                              (paper.authors.length > 5 ? " et al." : "")
                            : "Author metadata unavailable"}
                          {paper.year ? ` (${paper.year})` : ""}
                          {paper.journal ? ` • ${paper.journal}` : ""}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                          <span className="font-semibold text-[#2563EB]">
                            {PROVIDER_LABELS[paper.provider]}
                          </span>
                          {paper.doi && <span className="font-mono">DOI: {paper.doi}</span>}
                          {paper.citationCount !== null && (
                            <span className="tabular-nums">{paper.citationCount} citations</span>
                          )}
                          {paper.url && (
                            <a
                              href={paper.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-slate-600 hover:text-[#2563EB]"
                            >
                              Source <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                        {paper.abstractText && (
                          <p className="text-xs text-slate-600 line-clamp-3 pt-1 leading-relaxed">
                            {paper.abstractText}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={saved || savingId === paper.externalId}
                        onClick={() => handleSavePaper(paper)}
                        className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                          saved
                            ? "bg-emerald-50 text-emerald-700 cursor-default"
                            : "bg-[#0B132B] text-white hover:bg-[#1C2541]"
                        }`}
                      >
                        {savingId === paper.externalId ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : saved ? (
                          <BookmarkCheck className="w-3.5 h-3.5" />
                        ) : (
                          <BookmarkPlus className="w-3.5 h-3.5" />
                        )}
                        {saved ? "Saved" : "Save"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Synthesis & Gap Finder */}
        <section className="xl:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B132B]">
                Synthesis & Research Gaps
              </h3>
              <button
                type="button"
                onClick={() =>
                  setSelectedSourceIds(
                    selectedSourceIds.length === sources.length ? [] : sources.map((s) => s.id)
                  )
                }
                className="text-xs font-medium text-[#2563EB] hover:underline"
              >
                {selectedSourceIds.length === sources.length && sources.length > 0
                  ? "Clear all"
                  : "Select all"}
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Select saved papers below. The AI strictly analyzes the supplied titles, metadata,
              and abstracts without fabricating missing findings.
            </p>

            {sources.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
                Save verified papers from search or upload a PDF/DOCX first.
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {sources.map((src) => {
                  const authors = parseJsonStringArray(src.authorsJson);
                  const checked = selectedSourceIds.includes(src.id);
                  return (
                    <label
                      key={src.id}
                      className="flex items-start gap-2.5 p-2.5 cursor-pointer hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSource(src.id)}
                        className="mt-0.5 rounded border-slate-300 text-[#2563EB]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#0B132B] line-clamp-1">
                          {src.title}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {authors[0] || "Unknown"} {src.year ? `(${src.year})` : ""} •{" "}
                          {src.verificationStatus === "verified_api"
                            ? "Verified API"
                            : src.verificationStatus === "user_uploaded"
                            ? "Uploaded"
                            : "Manual"}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={analyzingMode !== null || selectedSourceIds.length === 0}
                onClick={() => runAnalysis("summarize")}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
              >
                {analyzingMode === "summarize" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                Summarize
              </button>
              <button
                type="button"
                disabled={analyzingMode !== null || selectedSourceIds.length === 0}
                onClick={() => runAnalysis("compare_matrix")}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg disabled:opacity-50"
              >
                {analyzingMode === "compare_matrix" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <GitCompare className="w-3.5 h-3.5" />
                )}
                Compare Matrix
              </button>
              <button
                type="button"
                disabled={analyzingMode !== null || selectedSourceIds.length === 0}
                onClick={() => runAnalysis("identify_gaps")}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#6D28D9] bg-purple-50 hover:bg-purple-100 rounded-lg disabled:opacity-50"
              >
                {analyzingMode === "identify_gaps" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Lightbulb className="w-3.5 h-3.5" />
                )}
                Identify Gaps
              </button>
            </div>

            {analysisOutput && (
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6D28D9]">
                    AI Synthesis ({analysisOutput.mode.replace("_", " ")})
                  </span>
                  <button
                    type="button"
                    onClick={() => onInsertToLitReview(analysisOutput.text)}
                    className="text-xs font-semibold text-[#2563EB] hover:underline"
                  >
                    Append to Chapter Two
                  </button>
                </div>
                <div className="max-h-96 overflow-y-auto text-xs pr-1">
                  <MarkdownRenderer content={analysisOutput.text} />
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
