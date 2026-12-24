import React, { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  RESEARCH_CITATION_STYLES,
  ResearchCitationStyle,
  ResearchProjectRecord,
  ResearchSourceRecord,
  parseJsonStringArray,
} from "../../types/research";
import {
  formatInTextCitation,
  formatReferenceEntry,
  sortSourcesForStyle,
} from "../../lib/researchCitations";
import { exportResearchBibtex, exportResearchRis } from "../../lib/researchExport";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  project: ResearchProjectRecord;
  sources: ResearchSourceRecord[];
  onStyleChange: (style: ResearchCitationStyle) => void;
  onAddManualSource: (input: {
    title: string;
    authors: string[];
    year: string;
    journal: string;
    volume: string;
    issue: string;
    pages: string;
    doi: string;
    url: string;
    abstractText: string;
  }) => Promise<void>;
  onUpdateSource: (
    sourceId: string,
    patch: {
      title: string;
      authors: string[];
      year: string;
      journal: string;
      volume: string;
      issue: string;
      pages: string;
      doi: string;
      url: string;
      abstractText: string;
    }
  ) => Promise<void>;
  onDeleteSource: (sourceId: string) => Promise<void>;
}

const EMPTY_FORM = {
  title: "",
  authorsText: "",
  year: "",
  journal: "",
  volume: "",
  issue: "",
  pages: "",
  doi: "",
  url: "",
  abstractText: "",
};

export const ResearchReferencesTab: React.FC<Props> = ({
  project,
  sources,
  onStyleChange,
  onAddManualSource,
  onUpdateSource,
  onDeleteSource,
}) => {
  const { notify, confirm } = useNotification();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);

  const sortedSources = useMemo(
    () => sortSourcesForStyle(sources, project.citationStyle),
    [sources, project.citationStyle]
  );

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      notify("Clipboard access blocked.", "error");
    }
  };

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (src: ResearchSourceRecord) => {
    setEditingId(src.id);
    setForm({
      title: src.title,
      authorsText: parseJsonStringArray(src.authorsJson).join("; "),
      year: src.year,
      journal: src.journal,
      volume: src.volume,
      issue: src.issue,
      pages: src.pages,
      doi: src.doi,
      url: src.url,
      abstractText: src.abstractText,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      notify("Source title is required.", "error");
      return;
    }
    const authors = form.authorsText
      .split(/[;\n]/)
      .map((a) => a.trim())
      .filter(Boolean);
    setSubmitting(true);
    try {
      if (editingId) {
        await onUpdateSource(editingId, {
          title: form.title.trim(),
          authors,
          year: form.year.trim(),
          journal: form.journal.trim(),
          volume: form.volume.trim(),
          issue: form.issue.trim(),
          pages: form.pages.trim(),
          doi: form.doi.trim(),
          url: form.url.trim(),
          abstractText: form.abstractText.trim(),
        });
        notify("Source updated.", "success");
      } else {
        await onAddManualSource({
          title: form.title.trim(),
          authors,
          year: form.year.trim(),
          journal: form.journal.trim(),
          volume: form.volume.trim(),
          issue: form.issue.trim(),
          pages: form.pages.trim(),
          doi: form.doi.trim(),
          url: form.url.trim(),
          abstractText: form.abstractText.trim(),
        });
        notify("Manual source added (labeled Manual).", "success");
      }
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save source.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (src: ResearchSourceRecord) => {
    const ok = await confirm({
      title: "Remove reference?",
      description: `Remove "${src.title}" from this research project's bibliography?`,
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    await onDeleteSource(src.id);
    notify("Reference removed.", "info");
  };

  const copyAllBib = () => {
    const all = sortedSources
      .map((s, idx) => formatReferenceEntry(s, project.citationStyle, idx + 1))
      .join("\n\n");
    copyText("all-bib", all);
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B132B]">
              Reference Manager{" "}
              <span className="text-slate-400 font-normal tabular-nums">({sources.length})</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Automatic in-text citations and bibliography formatted from verified metadata records.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={project.citationStyle}
              onChange={(e) => onStyleChange(e.target.value as ResearchCitationStyle)}
              className="px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg"
            >
              {RESEARCH_CITATION_STYLES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={sources.length === 0}
              onClick={() => exportResearchBibtex(project, sortedSources)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              BibTeX (.bib)
            </button>
            <button
              type="button"
              disabled={sources.length === 0}
              onClick={() => exportResearchRis(project, sortedSources)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              RIS (.ris)
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Source
            </button>
          </div>
        </div>

        {sortedSources.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
            No saved references yet. Search Crossref, OpenAlex, or Semantic Scholar in the{" "}
            <strong>Literature Review</strong> tab, or add a verified source manually.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={copyAllBib}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline"
              >
                {copiedKey === "all-bib" ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedKey === "all-bib"
                  ? "Copied full bibliography"
                  : `Copy full ${project.citationStyle} bibliography`}
              </button>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {sortedSources.map((src, idx) => {
                const inText = formatInTextCitation(src, project.citationStyle, idx + 1);
                const entry = formatReferenceEntry(src, project.citationStyle, idx + 1);
                const originLabel =
                  src.verificationStatus === "verified_api"
                    ? `Verified (${src.discoveryProvider.replace("_", " ")})`
                    : src.verificationStatus === "user_uploaded"
                    ? "Uploaded Document"
                    : "Manual Entry";
                const originColor =
                  src.verificationStatus === "verified_api"
                    ? "text-emerald-700"
                    : src.verificationStatus === "user_uploaded"
                    ? "text-[#2563EB]"
                    : "text-amber-700";

                return (
                  <div key={src.id} className="p-4 space-y-2 hover:bg-slate-50/70">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className={`font-semibold ${originColor}`}>{originLabel}</span>
                          <span className="text-slate-300">|</span>
                          <span className="font-mono text-slate-600">In-text: {inText}</span>
                          {src.doi && (
                            <>
                              <span className="text-slate-300">|</span>
                              <a
                                href={`https://doi.org/${src.doi}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#2563EB] hover:underline font-mono"
                              >
                                {src.doi} <ExternalLink className="w-3 h-3" />
                              </a>
                            </>
                          )}
                        </div>
                        <p className="text-sm text-[#0B132B] leading-relaxed">{entry}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => copyText(`in-${src.id}`, inText)}
                          className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-[#0B132B] hover:bg-slate-200/60 rounded"
                          title="Copy in-text citation"
                        >
                          {copiedKey === `in-${src.id}` ? "Copied" : "Cite"}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText(`ref-${src.id}`, entry)}
                          className="p-1.5 text-slate-500 hover:text-[#0B132B] hover:bg-slate-200/60 rounded"
                          title="Copy bibliography entry"
                        >
                          {copiedKey === `ref-${src.id}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(src)}
                          className="p-1.5 text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 rounded"
                          title="Edit metadata"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(src)}
                          className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded"
                          title="Remove reference"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#060B19]/60">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-[#0B132B]">
                {editingId ? "Edit Source Metadata" : "Add Manual Source"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-[#0B132B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Title *</label>
                <input
                  required
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Authors (separate with semicolons `;`)
                </label>
                <input
                  type="text"
                  placeholder="Jane Doe; John Smith"
                  value={form.authorsText}
                  onChange={(e) => setForm({ ...form, authorsText: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Year</label>
                  <input
                    type="text"
                    value={form.year}
                    onChange={(e) => setForm({ ...form, year: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Volume</label>
                  <input
                    type="text"
                    value={form.volume}
                    onChange={(e) => setForm({ ...form, volume: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Issue</label>
                  <input
                    type="text"
                    value={form.issue}
                    onChange={(e) => setForm({ ...form, issue: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Pages</label>
                  <input
                    type="text"
                    placeholder="12-28"
                    value={form.pages}
                    onChange={(e) => setForm({ ...form, pages: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Journal / Publisher / Conference
                </label>
                <input
                  type="text"
                  value={form.journal}
                  onChange={(e) => setForm({ ...form, journal: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">DOI</label>
                  <input
                    type="text"
                    placeholder="10.1000/xyz123"
                    value={form.doi}
                    onChange={(e) => setForm({ ...form, doi: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">URL</label>
                  <input
                    type="url"
                    value={form.url}
                    onChange={(e) => setForm({ ...form, url: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Abstract / Notes
                </label>
                <textarea
                  rows={3}
                  value={form.abstractText}
                  onChange={(e) => setForm({ ...form, abstractText: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg disabled:opacity-60"
                >
                  {submitting ? "Saving..." : editingId ? "Save Changes" : "Add Source"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
