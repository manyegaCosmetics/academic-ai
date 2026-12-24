import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookMarked,
  Check,
  CheckCheck,
  Copy,
  Download,
  FileText,
  FolderOpen,
  History,
  Loader2,
  PenTool,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { AcademicProject, SavedFile } from "../../types/academic";
import {
  DOCUMENT_TYPE_LABELS,
  DEFAULT_WRITING_FORMATTING,
  TONE_LABELS,
  WRITING_LIMITS,
  WritingDocumentRecord,
  WritingDocumentType,
  WritingFormattingConfig,
  WritingRevisionRecord,
  WritingSuggestion,
  WritingTone,
  WritingToolId,
  parseFormattingJson,
  parseSuggestionsJson,
} from "../../types/writing";
import {
  RESEARCH_CITATION_STYLES,
  ResearchCitationStyle,
  ResearchSourceRecord,
  countWords,
} from "../../types/research";
import {
  analyzeReadability,
  applySuggestionToText,
  checkConsistency,
  revertSuggestionInText,
} from "../../lib/writingAnalyzer";
import { improveWritingText } from "../../lib/writingApi";
import {
  addWritingRevision,
  createWritingDocument,
  deleteWritingDocument,
  listWritingDocuments,
  listWritingRevisions,
  updateWritingDocument,
} from "../../lib/writingFirestore";
import { exportWritingDocx, exportWritingPdf } from "../../lib/writingExport";
import { formatBibliography } from "../../lib/researchCitations";
import { parseUploadedDataset } from "../../lib/dataParser";
import { createSavedFile } from "../../lib/firestore";
import { useNotification } from "../../contexts/NotificationContext";
import { WritingCitationsTab } from "./WritingCitationsTab";
import { WritingInsightsTab } from "./WritingInsightsTab";
import { WritingOutlineFormatTab } from "./WritingOutlineFormatTab";

interface Props {
  projects: AcademicProject[];
  onFileSaved: (file: SavedFile) => void;
}

type StudioTab = "editor" | "citations" | "insights" | "outline" | "history";

const WRITING_TOOLS: { id: WritingToolId; label: string }[] = [
  { id: "grammar", label: "Grammar" },
  { id: "spelling", label: "Spelling" },
  { id: "clarity", label: "Clarity" },
  { id: "academic_tone", label: "Academic Tone" },
  { id: "proofread", label: "Proofread" },
  { id: "paraphrase", label: "Paraphrase" },
  { id: "restructure", label: "Restructure" },
  { id: "summarize", label: "Summarize" },
  { id: "expand", label: "Expand" },
  { id: "shorten", label: "Shorten" },
  { id: "terminology", label: "Terminology" },
];

const SAMPLE_DRAFT = `In recent years, a lot of universities have started using blended learning approaches because they're pretty much seen as a way to improve student flexibility and engagement. However, it's important to note that the results in many studies is mixed and don't always show better exam scores across all disciplines. Some researchers found that students who attended both online modules and weekly lab sessions performed better than those who relied only on recorded lectures, but this effect was strongly correlated with baseline attendance and prior study habits.

Therefore, institutions shouldn't assume that simply adding digital tools will automatically cause higher academic achievement. Future evaluations should examine how instructional design, timely feedback, and equitable access to laboratory resources influence measurable learning outcomes over multiple semesters.`;

function formatTs(ts: unknown): string {
  if (!ts) return "Just now";
  if (typeof ts === "object" && ts !== null && "toDate" in ts && typeof (ts as { toDate: () => Date }).toDate === "function") {
    return (ts as { toDate: () => Date }).toDate().toLocaleString();
  }
  if (ts instanceof Date) return ts.toLocaleString();
  return "Saved";
}

export const WritingStudioModule: React.FC<Props> = ({ projects, onFileSaved }) => {
  const { notify, confirm } = useNotification();
  const fileRef = useRef<HTMLInputElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  // Saved documents drawer
  const [savedDocs, setSavedDocs] = useState<WritingDocumentRecord[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [revisions, setRevisions] = useState<WritingRevisionRecord[]>([]);

  // Active document state
  const [title, setTitle] = useState("Untitled Academic Draft");
  const [linkedProjectId, setLinkedProjectId] = useState("");
  const [documentType, setDocumentType] = useState<WritingDocumentType>("essay");
  const [tone, setTone] = useState<WritingTone>("academic");
  const [citationStyle, setCitationStyle] = useState<ResearchCitationStyle>("APA 7");
  const [originalText, setOriginalText] = useState("");
  const [revisedText, setRevisedText] = useState("");
  const [outlineText, setOutlineText] = useState("");
  const [customNote, setCustomNote] = useState("");
  const [summaryNotes, setSummaryNotes] = useState("");
  const [suggestions, setSuggestions] = useState<WritingSuggestion[]>([]);
  const [formatting, setFormatting] = useState<WritingFormattingConfig>({ ...DEFAULT_WRITING_FORMATTING });
  const [citedSourceIds, setCitedSourceIds] = useState<string[]>([]);
  const [loadedSources, setLoadedSources] = useState<ResearchSourceRecord[]>([]);

  // UI state
  const [activeTab, setActiveTab] = useState<StudioTab>("editor");
  const [runningTool, setRunningTool] = useState<WritingToolId | null>(null);
  const [saving, setSaving] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [copiedRevised, setCopiedRevised] = useState(false);
  const [snapshotLabel, setSnapshotLabel] = useState("");

  const refreshDocs = useCallback(async () => {
    setLoadingDocs(true);
    try {
      const list = await listWritingDocuments();
      setSavedDocs(list);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not load saved documents.", "error");
    } finally {
      setLoadingDocs(false);
    }
  }, [notify]);

  useEffect(() => {
    refreshDocs();
  }, [refreshDocs]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const activeDraftForAnalysis = revisedText.trim() ? revisedText : originalText;
  const readability = useMemo(
    () => analyzeReadability(activeDraftForAnalysis),
    [activeDraftForAnalysis]
  );
  const consistencyIssues = useMemo(
    () => checkConsistency(activeDraftForAnalysis, documentType),
    [activeDraftForAnalysis, documentType]
  );
  const originalWordCount = useMemo(() => countWords(originalText), [originalText]);
  const revisedWordCount = useMemo(() => countWords(revisedText), [revisedText]);
  const wordDelta = revisedText.trim() ? revisedWordCount - originalWordCount : 0;

  const citedFormattedRefs = useMemo(() => {
    const subset = loadedSources.filter((s) => citedSourceIds.includes(s.id));
    return formatBibliography(subset, citationStyle);
  }, [loadedSources, citedSourceIds, citationStyle]);

  const meaningRiskCount = useMemo(
    () => suggestions.filter((s) => s.altersMeaning && s.status === "pending").length,
    [suggestions]
  );

  const handleRunTool = async (tool: WritingToolId) => {
    const sourceText = originalText.trim() ? originalText : revisedText.trim();
    if (sourceText.length < 5) {
      notify("Enter or upload at least a short sentence in the Original Draft editor first.", "info");
      return;
    }
    if (!originalText.trim() && revisedText.trim()) {
      setOriginalText(revisedText);
    }
    setRunningTool(tool);
    try {
      const res = await improveWritingText({
        tool,
        text: sourceText,
        documentType,
        tone,
        citationStyle,
        instructions: customNote.trim(),
      });
      setRevisedText(res.revisedText);
      setSummaryNotes(res.summaryNotes);
      setSuggestions(res.suggestions);
      setActiveTab("editor");
      const flagged = res.suggestions.filter((s) => s.altersMeaning).length;
      notify(
        flagged > 0
          ? `Revision ready with ${res.suggestions.length} suggestion(s) (${flagged} flagged for meaning review).`
          : `Revision ready with ${res.suggestions.length} individual suggestion(s).`,
        "success"
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not run writing tool.", "error");
    } finally {
      setRunningTool(null);
    }
  };

  const handleSuggestionDecision = (id: string, decision: "accepted" | "rejected") => {
    const target = suggestions.find((s) => s.id === id);
    if (!target) return;

    // Update working draft cleanly when toggling accepted <-> rejected
    const base = revisedText || originalText;
    if (decision === "accepted" && target.status !== "accepted") {
      // If full AI rewrite hasn't applied it or user rejected earlier, apply exact replacement
      if (!base.includes(target.suggested) && base.includes(target.original)) {
        const res = applySuggestionToText(base, target);
        if (res.applied) setRevisedText(res.updated);
      } else if (!revisedText.trim()) {
        const res = applySuggestionToText(originalText, target);
        if (res.applied) setRevisedText(res.updated);
      }
    } else if (decision === "rejected" && target.status !== "rejected") {
      // Revert the suggestion phrase in the revised draft back to original
      const res = revertSuggestionInText(base, target);
      if (res.reverted) setRevisedText(res.updated);
    }

    setSuggestions((prev) => prev.map((s) => (s.id === id ? { ...s, status: decision } : s)));
  };

  const handleAcceptAllSafe = () => {
    let nextText = revisedText || originalText;
    let acceptedCount = 0;
    const nextList = suggestions.map((s) => {
      if (s.altersMeaning || s.status !== "pending") return s;
      if (!nextText.includes(s.suggested) && nextText.includes(s.original)) {
        const res = applySuggestionToText(nextText, s);
        if (res.applied) nextText = res.updated;
      }
      acceptedCount++;
      return { ...s, status: "accepted" as const };
    });
    setRevisedText(nextText);
    setSuggestions(nextList);
    notify(
      `Accepted ${acceptedCount} meaning-safe suggestion(s). Review any flagged caution items manually.`,
      "success"
    );
  };

  const handleRejectAll = () => {
    let nextText = revisedText;
    const nextList = suggestions.map((s) => {
      if (s.status !== "rejected" && nextText.includes(s.suggested)) {
        const res = revertSuggestionInText(nextText, s);
        if (res.reverted) nextText = res.updated;
      }
      return { ...s, status: "rejected" as const };
    });
    setRevisedText(nextText);
    setSuggestions(nextList);
    notify("Rejected all suggestions and restored original phrasing where matched.", "info");
  };

  const handleUploadDraft = async (file: File) => {
    try {
      const parsed = await parseUploadedDataset(file);
      const text = parsed.qualitativeText || "";
      if (!text) {
        notify("Upload a .docx, .txt, or .md document to import text.", "info");
        return;
      }
      setOriginalText(text.slice(0, WRITING_LIMITS.textMax));
      setRevisedText("");
      setSuggestions([]);
      setSummaryNotes("");
      setTitle(parsed.fileName.replace(/\.[^.]+$/, ""));
      setActiveTab("editor");
      notify(`Imported "${parsed.fileName}" into Original Draft.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not read draft file.", "error");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleSaveDocument = async () => {
    if (!originalText.trim() && !revisedText.trim()) {
      notify("Add some text before saving.", "info");
      return;
    }
    setSaving(true);
    try {
      if (activeDocId) {
        await updateWritingDocument(activeDocId, {
          linkedProjectId,
          title,
          documentType,
          tone,
          citationStyle,
          originalText,
          revisedText,
          outlineText,
          suggestionsJson: JSON.stringify(suggestions).slice(0, WRITING_LIMITS.suggestionsJsonMax),
          formattingJson: JSON.stringify(formatting).slice(0, WRITING_LIMITS.formattingJsonMax),
          citedSourceIdsJson: JSON.stringify(citedSourceIds).slice(0, WRITING_LIMITS.citedIdsJsonMax),
        });
        notify("Writing document saved.", "success");
      } else {
        const created = await createWritingDocument({
          title,
          linkedProjectId,
          documentType,
          tone,
          citationStyle,
          originalText,
          revisedText,
          outlineText,
          suggestionsJson: JSON.stringify(suggestions),
          formattingJson: JSON.stringify(formatting),
          citedSourceIdsJson: JSON.stringify(citedSourceIds),
        });
        setActiveDocId(created.id);
        setRevisions([]);
        notify("Document saved to your account.", "success");
      }
      await refreshDocs();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save document.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSnapshot = async () => {
    if (!activeDocId) {
      notify("Save the document first before creating a revision snapshot.", "info");
      return;
    }
    const content = revisedText.trim() || originalText.trim();
    if (!content) return;
    try {
      const snap = await addWritingRevision(activeDocId, {
        label: snapshotLabel.trim() || `Snapshot ${revisions.length + 1}`,
        toolUsed: runningTool || "manual",
        contentSnapshot: content,
      });
      setRevisions((prev) => [snap, ...prev]);
      setSnapshotLabel("");
      await updateWritingDocument(activeDocId, { revisionCount: revisions.length + 1 });
      notify("Revision snapshot saved.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save snapshot.", "error");
    }
  };

  const handleOpenDoc = async (docRec: WritingDocumentRecord) => {
    setActiveDocId(docRec.id);
    setTitle(docRec.title);
    setLinkedProjectId(docRec.linkedProjectId || "");
    setDocumentType(docRec.documentType);
    setTone(docRec.tone);
    setCitationStyle(docRec.citationStyle);
    setOriginalText(docRec.originalText || "");
    setRevisedText(docRec.revisedText || "");
    setOutlineText(docRec.outlineText || "");
    setSuggestions(parseSuggestionsJson(docRec.suggestionsJson));
    setFormatting(parseFormattingJson(docRec.formattingJson));
    try {
      const ids = JSON.parse(docRec.citedSourceIdsJson || "[]");
      setCitedSourceIds(Array.isArray(ids) ? ids : []);
    } catch {
      setCitedSourceIds([]);
    }
    setDrawerOpen(false);
    setActiveTab("editor");
    try {
      const revs = await listWritingRevisions(docRec.id);
      setRevisions(revs);
    } catch {
      setRevisions([]);
    }
    notify(`Opened "${docRec.title}".`, "success");
  };

  const handleDeleteDoc = async (docRec: WritingDocumentRecord) => {
    const ok = await confirm({
      title: `Delete "${docRec.title}"?`,
      description: "This permanently deletes the document and all saved revision snapshots.",
      confirmLabel: "Delete Document",
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteWritingDocument(docRec.id);
      if (activeDocId === docRec.id) {
        setActiveDocId(null);
        setRevisions([]);
      }
      await refreshDocs();
      notify("Document deleted.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not delete document.", "error");
    }
  };

  const handleInsertCitation = (citationText: string, source: ResearchSourceRecord) => {
    const target = revisedText.trim() ? "revised" : "original";
    if (target === "revised") {
      setRevisedText((prev) => `${prev.trimEnd()} ${citationText}`);
    } else {
      setOriginalText((prev) => `${prev.trimEnd()} ${citationText}`);
    }
    setCitedSourceIds((prev) => (prev.includes(source.id) ? prev : [...prev, source.id]));
    notify(`Inserted verified citation ${citationText} into ${target} draft.`, "success");
  };

  const handleApplyTerm = (origTerm: string, suggestedTerm: string) => {
    const base = revisedText.trim() ? revisedText : originalText;
    const re = new RegExp(`\\b${origTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    if (!re.test(base)) {
      notify(`Could not locate "${origTerm}" in the active draft.`, "info");
      return;
    }
    setRevisedText(base.replace(re, suggestedTerm));
    notify(`Replaced "${origTerm}" with "${suggestedTerm}".`, "success");
  };

  const buildExportBundle = () => ({
    title,
    bodyText: revisedText.trim() || originalText,
    references: citedFormattedRefs,
    citationStyle,
    formatting,
  });

  const handleSaveToFiles = async () => {
    const body = revisedText.trim() || originalText.trim();
    if (!body) {
      notify("Draft is empty.", "info");
      return;
    }
    const content =
      formatting.includeReferences && citedFormattedRefs.length > 0
        ? `${body}\n\n## References (${citationStyle})\n\n${citedFormattedRefs.join("\n\n")}`
        : body;
    try {
      const saved = await createSavedFile({
        name: `${title.slice(0, 70)}.md`,
        fileType: "markdown",
        mimeType: "text/markdown",
        contentText: content,
        studio: "writing",
        projectId: linkedProjectId || undefined,
      });
      onFileSaved(saved);
      notify("Saved draft to Saved Files.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save to Saved Files.", "error");
    }
  };

  return (
    <div className="space-y-5 relative">
      {/* Header Controls */}
      <header className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-lg bg-[#0B132B] text-white flex items-center justify-center shrink-0">
              <PenTool className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                aria-label="Document title"
                className="w-full max-w-md text-lg font-bold text-[#0B132B] bg-transparent border-b border-transparent focus:border-[#2563EB] focus:outline-none truncate"
              />
              <p className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                Built for clarity, grammar, tone, and scholarly accuracy — preserves your original meaning and flags semantic risks.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Documents ({savedDocs.length})
            </button>

            <input
              ref={fileRef}
              type="file"
              accept=".docx,.txt,.md"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUploadDraft(f);
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Draft
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={handleSaveDocument}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {activeDocId ? "Save Changes" : "Save Document"}
            </button>

            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                onClick={() => setExportOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B132B] border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Export
              </button>
              {exportOpen && (
                <div className="absolute right-0 mt-1.5 w-52 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-30 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      exportWritingPdf(buildExportBundle());
                      setExportOpen(false);
                      notify("Exported formatted PDF document.", "success");
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 font-medium text-[#0B132B]"
                  >
                    Export as PDF (.pdf)
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await exportWritingDocx(buildExportBundle());
                      setExportOpen(false);
                      notify("Exported formatted Word document.", "success");
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 font-medium text-[#0B132B]"
                  >
                    Export as Word (.docx)
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      handleSaveToFiles();
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 font-medium text-[#2563EB]"
                  >
                    Save to Saved Files
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Document Profile & Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={documentType}
              onChange={(e) => setDocumentType(e.target.value as WritingDocumentType)}
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
            >
              {(Object.entries(DOCUMENT_TYPE_LABELS) as [WritingDocumentType, string][]).map(
                ([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                )
              )}
            </select>
            <select
              value={tone}
              onChange={(e) => setTone(e.target.value as WritingTone)}
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
            >
              {(Object.entries(TONE_LABELS) as [WritingTone, string][]).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <select
              value={citationStyle}
              onChange={(e) => setCitationStyle(e.target.value as ResearchCitationStyle)}
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
            >
              {RESEARCH_CITATION_STYLES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <select
              value={linkedProjectId}
              onChange={(e) => setLinkedProjectId(e.target.value)}
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg max-w-[180px]"
            >
              <option value="">No Linked Project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>

          <nav className="inline-flex flex-wrap bg-slate-100 p-1 rounded-lg gap-1">
            {(
              [
                ["editor", "Side-by-Side Editor", FileText],
                ["citations", `Citations (${citedSourceIds.length})`, BookMarked],
                ["insights", "Readability & Checks", Sparkles],
                ["outline", "Outline & Format", PenTool],
                ["history", `Revisions (${revisions.length})`, History],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  activeTab === id
                    ? "bg-white text-[#0B132B] shadow-sm"
                    : "text-slate-600 hover:text-[#0B132B]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {/* AI Writing Improvement Toolbar */}
      <section className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {WRITING_TOOLS.map((t) => {
            const busy = runningTool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                disabled={runningTool !== null}
                onClick={() => handleRunTool(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors disabled:opacity-55 ${
                  busy
                    ? "bg-[#2563EB] text-white border-[#2563EB]"
                    : "bg-[#F8FAFC] hover:bg-blue-50 text-[#0B132B] hover:text-[#2563EB] border-slate-200"
                }`}
              >
                {busy && <Loader2 className="w-3 h-3 animate-spin" />}
                {t.label}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={customNote}
            onChange={(e) => setCustomNote(e.target.value)}
            placeholder="Optional editorial focus (e.g., 'keep passive voice in Methods', 'use British spelling', 'preserve statistical terms')..."
            className="flex-1 min-w-[240px] px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
          />
          {!originalText.trim() && (
            <button
              type="button"
              onClick={() => {
                setOriginalText(SAMPLE_DRAFT);
                setRevisedText("");
                setSuggestions([]);
                setSummaryNotes("");
                notify("Loaded sample academic paragraph to test grammar, tone, and consistency tools.", "info");
              }}
              className="px-3 py-1.5 text-xs font-semibold text-[#6D28D9] bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-lg"
            >
              Load Sample Draft
            </button>
          )}
        </div>
      </section>

      {/* TAB 1: SIDE-BY-SIDE EDITOR + SUGGESTIONS */}
      {activeTab === "editor" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Original Draft */}
            <section className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-slate-200 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0B132B]">Original Draft</span>
                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {originalWordCount} words
                </span>
              </div>
              <textarea
                rows={14}
                value={originalText}
                onChange={(e) => setOriginalText(e.target.value)}
                placeholder="Paste or type your essay, report, dissertation chapter, proposal, technical document, or professional draft here..."
                className="flex-1 w-full p-4 text-sm leading-relaxed text-slate-800 focus:outline-none resize-y"
                style={{ fontFamily: formatting.fontFamily }}
              />
            </section>

            {/* Revised Draft */}
            <section className="bg-white border border-blue-200 rounded-xl flex flex-col overflow-hidden">
              <div className="px-4 py-2.5 bg-blue-50/70 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#0B132B]">Revised Draft</span>
                  {revisedText.trim() && (
                    <span
                      className={`text-[10px] font-mono font-semibold tabular-nums ${
                        wordDelta === 0
                          ? "text-slate-500"
                          : wordDelta > 0
                          ? "text-[#2563EB]"
                          : "text-[#6D28D9]"
                      }`}
                    >
                      {wordDelta > 0 ? `+${wordDelta}` : wordDelta} words
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-mono text-slate-600 tabular-nums">
                    {revisedWordCount} words
                  </span>
                  {revisedText.trim() && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(revisedText);
                          setCopiedRevised(true);
                          notify("Copied revised draft.", "success");
                          setTimeout(() => setCopiedRevised(false), 1600);
                        }}
                        className="p-1 text-slate-600 hover:text-[#0B132B]"
                        title="Copy revised draft"
                      >
                        {copiedRevised ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOriginalText(revisedText);
                          setSuggestions([]);
                          setSummaryNotes("");
                          notify("Promoted revised draft to Original Draft for your next editing pass.", "success");
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-[#2563EB] bg-white border border-blue-200 rounded hover:bg-blue-50"
                      >
                        Promote to Original
                      </button>
                    </>
                  )}
                </div>
              </div>
              <textarea
                rows={14}
                value={revisedText}
                onChange={(e) => setRevisedText(e.target.value)}
                placeholder="Select any tool above (Grammar, Spelling, Clarity, Academic Tone, Proofread, Paraphrase, etc.) to generate a side-by-side revision with individual accept/reject suggestions..."
                className="flex-1 w-full p-4 text-sm leading-relaxed text-[#0B132B] focus:outline-none resize-y"
                style={{ fontFamily: formatting.fontFamily }}
              />
            </section>
          </div>

          {/* Editorial Notes + Individual Suggestions */}
          {(summaryNotes || suggestions.length > 0) && (
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              {summaryNotes && (
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-3.5 text-xs text-slate-700 leading-relaxed">
                  <strong className="text-[#0B132B]">Editorial Summary: </strong>
                  {summaryNotes}
                </div>
              )}

              {suggestions.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-[#0B132B]">
                        Individual Suggestions ({suggestions.length})
                      </h3>
                      {meaningRiskCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded">
                          <AlertTriangle className="w-3 h-3" />
                          {meaningRiskCount} flagged for meaning review
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleAcceptAllSafe}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        Accept All Safe
                      </button>
                      <button
                        type="button"
                        onClick={handleRejectAll}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
                      >
                        Reject All
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                    {suggestions.map((s) => (
                      <div
                        key={s.id}
                        className={`rounded-lg border p-3.5 space-y-2 text-xs transition-colors ${
                          s.altersMeaning
                            ? "border-amber-300 bg-amber-50/40"
                            : s.status === "accepted"
                            ? "border-emerald-200 bg-emerald-50/30"
                            : s.status === "rejected"
                            ? "border-slate-200 bg-slate-50 opacity-70"
                            : "border-slate-200 bg-white"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-[#0B132B]">{s.category}</span>
                            {s.altersMeaning && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-900 bg-amber-200/80 px-1.5 py-0.5 rounded">
                                <AlertTriangle className="w-3 h-3" />
                                May Alter Meaning
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleSuggestionDecision(s.id, "accepted")}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded ${
                                s.status === "accepted"
                                  ? "bg-emerald-600 text-white"
                                  : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              }`}
                            >
                              <Check className="w-3 h-3" />
                              {s.status === "accepted" ? "Accepted" : "Accept"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSuggestionDecision(s.id, "rejected")}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded ${
                                s.status === "rejected"
                                  ? "bg-slate-700 text-white"
                                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                              }`}
                            >
                              <X className="w-3 h-3" />
                              {s.status === "rejected" ? "Rejected" : "Reject"}
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-baseline gap-2 font-mono text-[11px]">
                          <span className="line-through text-red-700/80 bg-red-50 px-1.5 py-0.5 rounded">
                            {s.original}
                          </span>
                          <ArrowRight className="w-3 h-3 text-slate-400 shrink-0 self-center" />
                          <span className="text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded font-semibold">
                            {s.suggested}
                          </span>
                        </div>

                        <p className="text-[11px] text-slate-600">{s.reason}</p>
                        {s.altersMeaning && s.meaningRiskNote && (
                          <p className="text-[11px] font-medium text-amber-900 bg-amber-100/70 rounded px-2.5 py-1.5">
                            Meaning caution: {s.meaningRiskNote}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* TAB 2: VERIFIED CITATION ASSISTANT */}
      {activeTab === "citations" && (
        <WritingCitationsTab
          citationStyle={citationStyle}
          onChangeCitationStyle={setCitationStyle}
          citedSourceIds={citedSourceIds}
          onInsertCitation={handleInsertCitation}
          onLoadedSources={setLoadedSources}
          onAppendReferences={(block) => {
            if (revisedText.trim()) setRevisedText((prev) => `${prev.trimEnd()}${block}`);
            else setOriginalText((prev) => `${prev.trimEnd()}${block}`);
            notify("Appended formatted References section.", "success");
          }}
        />
      )}

      {/* TAB 3: READABILITY, CONSISTENCY & TERMINOLOGY */}
      {activeTab === "insights" && (
        <WritingInsightsTab
          activeText={activeDraftForAnalysis}
          documentType={documentType}
          readability={readability}
          issues={consistencyIssues}
          onApplyTerm={handleApplyTerm}
        />
      )}

      {/* TAB 4: OUTLINE & FORMATTING */}
      {activeTab === "outline" && (
        <WritingOutlineFormatTab
          documentType={documentType}
          citationStyle={citationStyle}
          outlineText={outlineText}
          onChangeOutline={setOutlineText}
          formatting={formatting}
          onChangeFormatting={setFormatting}
          onInsertOutlineIntoDraft={(outline) => {
            setOriginalText((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${outline}` : outline));
            setActiveTab("editor");
            notify("Inserted outline into Original Draft.", "success");
          }}
        />
      )}

      {/* TAB 5: REVISION HISTORY */}
      {activeTab === "history" && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#0B132B]">Revision History Snapshots</h2>
              <p className="text-xs text-slate-500">
                {activeDocId
                  ? "Save immutable checkpoints of your draft to compare or restore anytime."
                  : "Save the document first to enable cloud revision snapshots."}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={snapshotLabel}
                onChange={(e) => setSnapshotLabel(e.target.value)}
                placeholder="Snapshot label (optional)..."
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
              <button
                type="button"
                disabled={!activeDocId}
                onClick={handleSaveSnapshot}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Save Snapshot
              </button>
            </div>
          </div>

          {revisions.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">No revision snapshots yet.</p>
          ) : (
            <div className="space-y-2.5">
              {revisions.map((r) => (
                <div
                  key={r.id}
                  className="border border-slate-200 rounded-lg p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#0B132B]">{r.label}</p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {r.wordCount} words · {formatTs(r.createdAt)}
                    </p>
                    <p className="text-[11px] text-slate-600 line-clamp-2 mt-1">
                      {r.contentSnapshot}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRevisedText(r.contentSnapshot);
                      setActiveTab("editor");
                      notify(`Restored snapshot "${r.label}" into Revised Draft.`, "success");
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-md shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Saved Documents Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-[#060B19]/50" onClick={() => setDrawerOpen(false)} />
          <aside className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col z-10">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0B132B]">Saved Writing Documents</h2>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1 text-slate-400 hover:text-[#0B132B]"
                aria-label="Close documents drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {loadingDocs ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading documents...
                </div>
              ) : savedDocs.length === 0 ? (
                <p className="text-xs text-slate-400 py-10 text-center">
                  No saved documents yet. Write or upload a draft and click &ldquo;Save Document&rdquo;.
                </p>
              ) : (
                savedDocs.map((d) => (
                  <div
                    key={d.id}
                    className={`border rounded-xl p-3.5 space-y-1.5 ${
                      activeDocId === d.id
                        ? "border-[#2563EB] bg-blue-50/40"
                        : "border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenDoc(d)}
                        className="text-left min-w-0 flex-1"
                      >
                        <p className="text-xs font-bold text-[#0B132B] truncate">{d.title}</p>
                        <p className="text-[11px] text-slate-500">
                          {DOCUMENT_TYPE_LABELS[d.documentType]} · {d.citationStyle}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteDoc(d)}
                        className="p-1 text-slate-400 hover:text-red-600"
                        aria-label={`Delete ${d.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>{d.wordCount} words</span>
                      <span>{d.revisionCount || 0} snapshot(s)</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
