import React, { useState } from "react";
import {
  AlertCircle,
  BookOpen,
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Search,
  Trash2,
} from "lucide-react";
import { TutorReference } from "../../types/tutor";
import { fetchTutorReferences } from "../../lib/tutorApi";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  defaultQuery: string;
  savedReferences: TutorReference[];
  onSaveReferences: (next: TutorReference[]) => Promise<void>;
}

const PROVIDER_LABEL: Record<string, string> = {
  crossref: "Crossref",
  openalex: "OpenAlex",
  semantic_scholar: "Semantic Scholar",
  openlibrary: "Open Library",
};

export const TutorReferencesTab: React.FC<Props> = ({
  defaultQuery,
  savedReferences,
  onSaveReferences,
}) => {
  const { notify } = useNotification();
  const [query, setQuery] = useState(defaultQuery);
  const [kind, setKind] = useState<"all" | "articles" | "textbooks">("all");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<TutorReference[]>([]);
  const [statusMap, setStatusMap] = useState<
    Record<string, { ok: boolean; count: number; error?: string }>
  >({});

  const isSaved = (ref: TutorReference) =>
    savedReferences.some(
      (s) =>
        (ref.doi && s.doi && ref.doi === s.doi) ||
        s.title.toLowerCase() === ref.title.toLowerCase()
    );

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (query.trim().length < 2) {
      notify("Enter at least 2 characters to search credible references.", "info");
      return;
    }
    setSearching(true);
    try {
      const res = await fetchTutorReferences(query, kind);
      setResults(res.references);
      setStatusMap(res.providerStatus);
      if (res.references.length === 0) {
        notify("No live records returned right now. Check provider status below or try another query.", "info");
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Reference retrieval failed.", "error");
    } finally {
      setSearching(false);
    }
  };

  const handlePin = async (ref: TutorReference) => {
    if (isSaved(ref)) return;
    await onSaveReferences([ref, ...savedReferences]);
    notify("Verified reference saved to lesson.", "success");
  };

  const handleRemove = async (id: string) => {
    await onSaveReferences(savedReferences.filter((r) => r.id !== id));
    notify("Reference removed.", "info");
  };

  return (
    <div className="space-y-5">
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-[#0B132B]">
            Credible Textbooks & Academic Reference Retrieval
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Searches live bibliographic catalogs — Crossref, OpenAlex, and Open Library — returning
            real authors, publication years, titles, DOIs, and direct source links. Zero fabricated
            references.
          </p>
        </div>

        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search topic, textbook title, or author..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
            />
          </div>
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as typeof kind)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
          >
            <option value="all">Articles & Textbooks</option>
            <option value="articles">Journal Articles</option>
            <option value="textbooks">Textbooks & Books</option>
          </select>
          <button
            type="submit"
            disabled={searching}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-60"
          >
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Retrieve
          </button>
        </form>

        {Object.keys(statusMap).length > 0 && (
          <div className="flex flex-wrap gap-3 text-xs">
            {Object.entries(statusMap).map(([key, st]) => (
              <span
                key={key}
                className={`inline-flex items-center gap-1 ${
                  st.ok ? "text-emerald-700" : "text-amber-700"
                }`}
                title={st.error || ""}
              >
                {st.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                <strong>{PROVIDER_LABEL[key] || key}:</strong>{" "}
                {st.ok ? `${st.count} found` : st.error || "Unavailable"}
              </span>
            ))}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0B132B] pb-2 border-b border-slate-100">
            Retrieved Results <span className="text-slate-400 font-normal tabular-nums">({results.length})</span>
          </h3>
          {results.length === 0 ? (
            <p className="text-xs text-slate-400 py-10 text-center">
              Click <strong>Retrieve</strong> to discover credible peer-reviewed articles and
              textbooks for this lesson.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {results.map((ref) => {
                const pinned = isSaved(ref);
                return (
                  <article key={`${ref.provider}-${ref.id}`} className="py-3.5 first:pt-0 flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-semibold text-[#2563EB] capitalize">
                          {ref.kind.replace("_", " ")}
                        </span>
                        <span className="text-slate-300">•</span>
                        <span className="text-slate-500">{PROVIDER_LABEL[ref.provider]}</span>
                      </div>
                      <h4 className="text-sm font-semibold text-[#0B132B] leading-snug">{ref.title}</h4>
                      <p className="text-xs text-slate-600">
                        {ref.authors.length ? ref.authors.slice(0, 4).join(", ") : "Author unlisted"}
                        {ref.year ? ` (${ref.year})` : ""}
                        {ref.venue ? ` • ${ref.venue}` : ""}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 text-[11px]">
                        {ref.doi && <span className="font-mono text-slate-500">DOI: {ref.doi}</span>}
                        {ref.url && (
                          <a
                            href={ref.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
                          >
                            Open Source <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      {ref.snippet && (
                        <p className="text-xs text-slate-500 line-clamp-2 pt-0.5">{ref.snippet}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={pinned}
                      onClick={() => handlePin(ref)}
                      className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg ${
                        pinned
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-[#0B132B] text-white hover:bg-[#1C2541]"
                      }`}
                    >
                      {pinned ? <BookmarkCheck className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                      {pinned ? "Saved" : "Save"}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <BookOpen className="w-4 h-4 text-[#0B132B]" />
            <h3 className="text-sm font-bold text-[#0B132B]">
              Saved Reading List{" "}
              <span className="text-slate-400 font-normal tabular-nums">({savedReferences.length})</span>
            </h3>
          </div>
          {savedReferences.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              Pinned textbooks and journal articles appear here and inform future lesson generation.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {savedReferences.map((ref) => (
                <div key={ref.id} className="py-3 first:pt-0 flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-xs font-semibold text-[#0B132B] leading-snug">{ref.title}</p>
                    <p className="text-[11px] text-slate-500">
                      {ref.authors.slice(0, 2).join(", ") || "Author unlisted"} {ref.year ? `(${ref.year})` : ""}
                    </p>
                    {ref.url && (
                      <a
                        href={ref.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-[#2563EB] hover:underline"
                      >
                        {ref.doi ? `doi:${ref.doi}` : "View resource"} <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemove(ref.id)}
                    className="p-1 text-slate-400 hover:text-red-600"
                    title="Remove reference"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
