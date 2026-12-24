import React, { useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  CheckCircle2,
  Eye,
  FileUp,
  History,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  ChapterSectionType,
  ResearchChapterRecord,
  ResearchProjectRecord,
  ResearchRevisionRecord,
  ResearchSourceRecord,
  countWords,
} from "../../types/research";
import { generateResearchChapter, toSourceSummaryPayload } from "../../lib/researchApi";
import { formatInTextCitation, sortSourcesForStyle } from "../../lib/researchCitations";
import { prepareUploadedDocument } from "../../lib/documentParser";
import { MarkdownRenderer } from "../MarkdownRenderer";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  project: ResearchProjectRecord;
  chapters: ResearchChapterRecord[];
  activeChapterId: string | null;
  sources: ResearchSourceRecord[];
  revisions: ResearchRevisionRecord[];
  onSelectChapter: (chapterId: string) => void;
  onUpdateChapterLocal: (chapterId: string, patch: Partial<ResearchChapterRecord>) => void;
  onSaveChapter: (chapter: ResearchChapterRecord) => Promise<void>;
  onAddChapter: (title: string, sectionType: ChapterSectionType) => Promise<void>;
  onDeleteChapter: (chapterId: string) => Promise<void>;
  onMoveChapter: (chapterId: string, direction: "up" | "down") => Promise<void>;
  onCreateRevision: (chapter: ResearchChapterRecord, label: string) => Promise<void>;
}

const SECTION_TYPE_OPTIONS: { value: ChapterSectionType; label: string }[] = [
  { value: "abstract", label: "Abstract" },
  { value: "introduction", label: "Introduction" },
  { value: "literature_review", label: "Literature Review" },
  { value: "methodology", label: "Methodology" },
  { value: "results", label: "Results & Discussion" },
  { value: "conclusion", label: "Conclusions" },
  { value: "appendix", label: "Appendix" },
  { value: "custom", label: "Custom Section" },
];

export const ResearchChaptersTab: React.FC<Props> = ({
  project,
  chapters,
  activeChapterId,
  sources,
  revisions,
  onSelectChapter,
  onUpdateChapterLocal,
  onSaveChapter,
  onAddChapter,
  onDeleteChapter,
  onMoveChapter,
  onCreateRevision,
}) => {
  const { notify, confirm } = useNotification();
  const guidelineFileRef = useRef<HTMLInputElement>(null);

  const activeChapter = useMemo(
    () => chapters.find((c) => c.id === activeChapterId) || chapters[0] || null,
    [chapters, activeChapterId]
  );

  const [viewMode, setViewMode] = useState<"edit" | "preview">("edit");
  const [aiInstructions, setAiInstructions] = useState("");
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [auditReview, setAuditReview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [showAddModal, setShowAddModal] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newType, setNewType] = useState<ChapterSectionType>("custom");

  const [showCitePicker, setShowCitePicker] = useState(false);
  const [showRevisions, setShowRevisions] = useState(false);
  const [revLabel, setRevLabel] = useState("");

  const [guideline, setGuideline] = useState<{
    fileName: string;
    text?: string;
    fileData?: string;
    mimeType?: string;
  } | null>(null);

  const sortedSources = useMemo(
    () => sortSourcesForStyle(sources, project.citationStyle),
    [sources, project.citationStyle]
  );

  const chapterRevisions = useMemo(
    () => (activeChapter ? revisions.filter((r) => r.chapterId === activeChapter.id) : []),
    [revisions, activeChapter]
  );

  const totalWords = useMemo(
    () => chapters.reduce((acc, ch) => acc + countWords(ch.content), 0),
    [chapters]
  );

  const handleSave = async () => {
    if (!activeChapter) return;
    setSaving(true);
    try {
      await onSaveChapter(activeChapter);
      notify(`Saved "${activeChapter.title}".`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save chapter.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleRunAi = async (
    action: "draft" | "improve" | "expand" | "tighten" | "consistency_check"
  ) => {
    if (!activeChapter) return;
    if ((action === "improve" || action === "expand" || action === "tighten") && !activeChapter.content.trim()) {
      notify("Add some draft text first or use Draft Section.", "info");
      return;
    }
    setAiBusy(action);
    try {
      const otherOutline = chapters
        .filter((c) => c.id !== activeChapter.id)
        .map((c) => ({
          title: c.title,
          sectionType: c.sectionType,
          summarySnippet: c.content.trim().slice(0, 320),
        }));

      const res = await generateResearchChapter({
        action,
        discipline: project.discipline,
        projectTitle: project.title,
        topic: project.topic,
        citationStyle: project.citationStyle,
        methodologyType: project.methodologyType,
        foundation: {
          problemStatement: project.problemStatement,
          background: project.background,
          objectives: project.objectives,
          researchQuestions: project.researchQuestions,
          hypotheses: project.hypotheses,
          significance: project.significance,
          scope: project.scope,
        },
        chapterTitle: activeChapter.title,
        sectionType: activeChapter.sectionType,
        currentContent: activeChapter.content,
        instructions: aiInstructions,
        otherChaptersOutline: otherOutline,
        sources: sources.slice(0, 25).map(toSourceSummaryPayload),
        guidelineText: guideline?.text,
        guidelineFileData: guideline?.fileData,
        guidelineMimeType: guideline?.mimeType,
      });

      if (action === "consistency_check") {
        setAuditReview(res.text);
        notify("Consistency review ready.", "info");
      } else {
        // Save automatic snapshot before replacing existing text
        if (activeChapter.content.trim().length > 40) {
          await onCreateRevision(activeChapter, `Before AI ${action}`);
        }
        const nextOrigin =
          activeChapter.content.trim().length > 0 && action !== "draft" ? "mixed" : "ai_draft";
        onUpdateChapterLocal(activeChapter.id, {
          content: res.text,
          aiOrigin: nextOrigin,
          wordCount: countWords(res.text),
        });
        notify(`Chapter updated (${action}) — previous draft snapshotted.`, "success");
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "AI chapter action failed.", "error");
    } finally {
      setAiBusy(null);
    }
  };

  const handleInsertCitation = (src: ResearchSourceRecord, idx: number) => {
    if (!activeChapter) return;
    const token = formatInTextCitation(src, project.citationStyle, idx + 1);
    const nextContent = `${activeChapter.content}${activeChapter.content.endsWith(" ") || !activeChapter.content ? "" : " "}${token}`;
    onUpdateChapterLocal(activeChapter.id, {
      content: nextContent,
      wordCount: countWords(nextContent),
    });
    setShowCitePicker(false);
    notify(`Inserted ${token}`, "info");
  };

  const handleGuidelineUpload = async (file: File) => {
    try {
      const prepared = await prepareUploadedDocument(file);
      setGuideline({
        fileName: prepared.fileName,
        text: prepared.text,
        fileData: prepared.fileData,
        mimeType: prepared.mimeType,
      });
      notify(`Attached guideline: ${prepared.fileName}`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to attach guideline.", "error");
    } finally {
      if (guidelineFileRef.current) guidelineFileRef.current.value = "";
    }
  };

  const handleDelete = async (ch: ResearchChapterRecord) => {
    const ok = await confirm({
      title: "Delete chapter?",
      description: `Permanently delete "${ch.title}" and its drafted text from this project?`,
      confirmLabel: "Delete Chapter",
      destructive: true,
    });
    if (!ok) return;
    await onDeleteChapter(ch.id);
    notify("Chapter deleted.", "info");
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Rail: Chapter Outline */}
      <aside className="lg:col-span-4 xl:col-span-3 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-[#0B132B]">Chapters</h3>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {chapters.length} sections • {totalWords.toLocaleString()} words
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setNewTitle("");
              setNewType("custom");
              setShowAddModal(true);
            }}
            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>

        <div className="space-y-1.5">
          {chapters.map((ch, idx) => {
            const selected = activeChapter?.id === ch.id;
            const words = countWords(ch.content);
            return (
              <div
                key={ch.id}
                className={`rounded-lg border transition-colors ${
                  selected
                    ? "bg-[#0B132B] text-white border-[#0B132B]"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectChapter(ch.id);
                    setAuditReview(null);
                  }}
                  className="w-full text-left px-3 py-2.5"
                >
                  <p className="text-xs font-semibold truncate">{ch.title}</p>
                  <div
                    className={`flex items-center justify-between text-[11px] mt-1 tabular-nums ${
                      selected ? "text-slate-300" : "text-slate-400"
                    }`}
                  >
                    <span>{words} words</span>
                    <span className="capitalize">
                      {ch.aiOrigin === "ai_draft"
                        ? "AI Draft"
                        : ch.aiOrigin === "mixed"
                        ? "Mixed"
                        : "Author"}
                    </span>
                  </div>
                </button>
                {selected && (
                  <div className="flex items-center justify-end gap-1 px-2 pb-2 border-t border-white/10 pt-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onMoveChapter(ch.id, "up")}
                      className="p-1 text-slate-300 hover:text-white disabled:opacity-30"
                      title="Move up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === chapters.length - 1}
                      onClick={() => onMoveChapter(ch.id, "down")}
                      className="p-1 text-slate-300 hover:text-white disabled:opacity-30"
                      title="Move down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(ch)}
                      className="p-1 text-slate-300 hover:text-red-300"
                      title="Delete chapter"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      {/* Right Workspace: Editor & AI Tools */}
      <div className="lg:col-span-8 xl:col-span-9 space-y-4">
        {!activeChapter ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-400">
            Select or create a chapter to begin writing.
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            {/* Chapter Title Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex-1 min-w-[220px] flex flex-wrap gap-2 items-center">
                <input
                  type="text"
                  value={activeChapter.title}
                  onChange={(e) =>
                    onUpdateChapterLocal(activeChapter.id, { title: e.target.value })
                  }
                  className="flex-1 min-w-[180px] text-base font-bold text-[#0B132B] bg-transparent border border-transparent hover:border-slate-200 focus:border-[#2563EB] rounded-lg px-2 py-1 focus:outline-none"
                />
                <select
                  value={activeChapter.sectionType}
                  onChange={(e) =>
                    onUpdateChapterLocal(activeChapter.id, {
                      sectionType: e.target.value as ChapterSectionType,
                    })
                  }
                  className="px-2.5 py-1 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {SECTION_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setViewMode(viewMode === "edit" ? "preview" : "edit")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  {viewMode === "edit" ? (
                    <>
                      <Eye className="w-3.5 h-3.5" /> Preview
                    </>
                  ) : (
                    <>
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowRevisions((s) => !s)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <History className="w-3.5 h-3.5" />
                  Revisions ({chapterRevisions.length})
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  Save
                </button>
              </div>
            </div>

            {/* AI Drafting & Citation Toolbar */}
            <div className="space-y-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={aiBusy !== null}
                  onClick={() => handleRunAi("draft")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-60"
                >
                  {aiBusy === "draft" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  Draft Section
                </button>
                <button
                  type="button"
                  disabled={aiBusy !== null}
                  onClick={() => handleRunAi("improve")}
                  className="px-2.5 py-1.5 text-xs font-semibold text-[#0B132B] bg-white border border-slate-200 hover:bg-slate-100 rounded-lg disabled:opacity-60"
                >
                  {aiBusy === "improve" ? "Polishing..." : "Improve & Polish"}
                </button>
                <button
                  type="button"
                  disabled={aiBusy !== null}
                  onClick={() => handleRunAi("expand")}
                  className="px-2.5 py-1.5 text-xs font-semibold text-[#0B132B] bg-white border border-slate-200 hover:bg-slate-100 rounded-lg disabled:opacity-60"
                >
                  {aiBusy === "expand" ? "Expanding..." : "Expand"}
                </button>
                <button
                  type="button"
                  disabled={aiBusy !== null}
                  onClick={() => handleRunAi("tighten")}
                  className="px-2.5 py-1.5 text-xs font-semibold text-[#0B132B] bg-white border border-slate-200 hover:bg-slate-100 rounded-lg disabled:opacity-60"
                >
                  {aiBusy === "tighten" ? "Tightening..." : "Tighten"}
                </button>
                <button
                  type="button"
                  disabled={aiBusy !== null}
                  onClick={() => handleRunAi("consistency_check")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#6D28D9] bg-purple-50 hover:bg-purple-100 rounded-lg disabled:opacity-60"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {aiBusy === "consistency_check" ? "Checking..." : "Check Consistency"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCitePicker((s) => !s)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg"
                >
                  <BookMarked className="w-3.5 h-3.5" />
                  Insert Citation ({sources.length})
                </button>
                <input
                  ref={guidelineFileRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.tex"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleGuidelineUpload(f);
                  }}
                />
                <button
                  type="button"
                  onClick={() => guidelineFileRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-[#0B132B]"
                  title="Attach university formatting guidelines"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  {guideline ? guideline.fileName : "Attach Guideline"}
                </button>
              </div>
              <input
                type="text"
                value={aiInstructions}
                onChange={(e) => setAiInstructions(e.target.value)}
                placeholder="Optional section focus or supervisor instructions (e.g., emphasize theoretical framework and energy equity)..."
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
              />

              {/* Citation Picker Popover */}
              {showCitePicker && (
                <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#0B132B]">
                      Insert verified {project.citationStyle} citation
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowCitePicker(false)}
                      className="text-slate-400 hover:text-[#0B132B]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  {sortedSources.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      No saved sources yet. Save verified papers in Literature Review first.
                    </p>
                  ) : (
                    <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                      {sortedSources.map((src, idx) => (
                        <button
                          key={src.id}
                          type="button"
                          onClick={() => handleInsertCitation(src, idx)}
                          className="w-full text-left py-2 px-1 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="truncate text-[#0B132B]">{src.title}</span>
                          <span className="font-mono text-[#2563EB] shrink-0">
                            {formatInTextCitation(src, project.citationStyle, idx + 1)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Editor / Preview Area */}
            {viewMode === "edit" ? (
              <textarea
                rows={18}
                value={activeChapter.content}
                onChange={(e) =>
                  onUpdateChapterLocal(activeChapter.id, {
                    content: e.target.value,
                    wordCount: countWords(e.target.value),
                    aiOrigin:
                      activeChapter.aiOrigin === "ai_draft" ? "mixed" : activeChapter.aiOrigin,
                  })
                }
                placeholder="Write or click Draft Section to generate a structured academic chapter anchored to your project foundation and verified sources..."
                className="w-full px-4 py-3 text-sm leading-relaxed font-serif bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 resize-y"
              />
            ) : (
              <div className="min-h-[360px] p-5 border border-slate-200 rounded-lg bg-white">
                {activeChapter.content.trim() ? (
                  <MarkdownRenderer content={activeChapter.content} />
                ) : (
                  <p className="text-sm text-slate-400 italic">This chapter is currently empty.</p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span className="tabular-nums">
                {countWords(activeChapter.content).toLocaleString()} words • Origin:{" "}
                <strong className="text-[#0B132B] capitalize">
                  {activeChapter.aiOrigin === "ai_draft"
                    ? "AI Draft (review & verify)"
                    : activeChapter.aiOrigin === "mixed"
                    ? "Mixed Author + AI"
                    : "Author"}
                </strong>
              </span>
              <span className="text-[11px] text-slate-400">
                Uses only your {sources.length} saved source{sources.length === 1 ? "" : "s"} — missing citations marked [Citation needed]
              </span>
            </div>

            {/* Notes */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Private Chapter Notes / Supervisor Feedback
              </label>
              <textarea
                rows={2}
                value={activeChapter.notes}
                onChange={(e) =>
                  onUpdateChapterLocal(activeChapter.id, { notes: e.target.value })
                }
                placeholder="Track supervisor comments, pending figures, or citations to verify..."
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none"
              />
            </div>

            {/* Consistency Audit Output */}
            {auditReview && (
              <div className="border border-purple-200 bg-purple-50/40 rounded-lg p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#6D28D9]">
                    Cross-Chapter Consistency & Integrity Audit
                  </span>
                  <button
                    type="button"
                    onClick={() => setAuditReview(null)}
                    className="text-slate-400 hover:text-[#0B132B]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="text-xs max-h-72 overflow-y-auto pr-1">
                  <MarkdownRenderer content={auditReview} />
                </div>
              </div>
            )}

            {/* Revisions Drawer */}
            {showRevisions && (
              <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-[#0B132B]">Version Snapshots</h4>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={revLabel}
                      onChange={(e) => setRevLabel(e.target.value)}
                      placeholder="Snapshot label..."
                      className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await onCreateRevision(
                          activeChapter,
                          revLabel.trim() || "Manual Snapshot"
                        );
                        setRevLabel("");
                        notify("Snapshot saved.", "success");
                      }}
                      className="px-2.5 py-1 text-xs font-semibold text-white bg-[#0B132B] rounded-lg"
                    >
                      Save Snapshot
                    </button>
                  </div>
                </div>
                {chapterRevisions.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No snapshots saved for this chapter yet. Snapshots are created automatically
                    before AI edits.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 max-h-48 overflow-y-auto">
                    {chapterRevisions.map((rev) => (
                      <div key={rev.id} className="py-2 flex items-center justify-between gap-3">
                        <div className="text-xs">
                          <p className="font-semibold text-[#0B132B]">{rev.label}</p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            {rev.wordCount.toLocaleString()} words
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateChapterLocal(activeChapter.id, {
                              content: rev.contentSnapshot,
                              wordCount: rev.wordCount,
                            });
                            notify(`Restored "${rev.label}". Click Save to persist.`, "info");
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#2563EB] hover:bg-blue-50 rounded"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Restore
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add Chapter Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#060B19]/60">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0B132B]">Add Chapter / Section</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-[#0B132B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Section Title
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., Chapter Six: Policy Framework or Appendix A"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Section Type
                </label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as ChapterSectionType)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  {SECTION_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!newTitle.trim()) return;
                  await onAddChapter(newTitle.trim(), newType);
                  setShowAddModal(false);
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg"
              >
                Add Section
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
