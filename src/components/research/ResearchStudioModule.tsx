import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookMarked,
  BookOpen,
  Compass,
  Download,
  FileCode,
  FileText,
  FolderOpen,
  Loader2,
  Plus,
  Save,
  Settings2,
  Trash2,
  FlaskConical,
  X,
} from "lucide-react";
import { AcademicProject, SavedFile } from "../../types/academic";
import {
  ChapterSectionType,
  DEFAULT_FORMATTING_TEMPLATE,
  METHODOLOGY_OPTIONS,
  MethodologyType,
  RESEARCH_CITATION_STYLES,
  RESEARCH_DISCIPLINES,
  ResearchChapterRecord,
  ResearchCitationStyle,
  ResearchProjectRecord,
  ResearchRevisionRecord,
  ResearchSourceRecord,
  ResearchStatus,
  UniversityFormattingTemplate,
  countWords,
  parseTemplateJson,
} from "../../types/research";
import {
  createResearchChapter,
  createResearchProject,
  createResearchRevision,
  createResearchSource,
  deleteResearchChapter,
  deleteResearchProject,
  deleteResearchSource,
  listResearchChapters,
  listResearchProjects,
  listResearchRevisions,
  listResearchSources,
  updateResearchChapter,
  updateResearchProject,
  updateResearchSource,
} from "../../lib/researchFirestore";
import { createSavedFile } from "../../lib/firestore";
import { formatReadableFirestoreError } from "../../lib/firebase";
import {
  buildPlainTextManuscript,
  exportResearchBibtex,
  exportResearchDocx,
  exportResearchLatex,
  exportResearchPdf,
  exportResearchRis,
} from "../../lib/researchExport";
import { useNotification } from "../../contexts/NotificationContext";
import { ResearchFoundationTab } from "./ResearchFoundationTab";
import { ResearchChaptersTab } from "./ResearchChaptersTab";
import { ResearchLiteratureTab } from "./ResearchLiteratureTab";
import { ResearchReferencesTab } from "./ResearchReferencesTab";
import { ResearchMethodologyTab } from "./ResearchMethodologyTab";
import { ResearchFormattingTab } from "./ResearchFormattingTab";

interface Props {
  projects: AcademicProject[];
  onFileSaved: (file: SavedFile) => void;
}

type StudioTab =
  | "foundation"
  | "chapters"
  | "literature"
  | "references"
  | "methodology"
  | "formatting";

export const ResearchStudioModule: React.FC<Props> = ({ projects: workspaceProjects, onFileSaved }) => {
  const { notify, confirm } = useNotification();

  const [loading, setLoading] = useState(true);
  const [researchProjects, setResearchProjects] = useState<ResearchProjectRecord[]>([]);
  const [activeProject, setActiveProject] = useState<ResearchProjectRecord | null>(null);
  const [chapters, setChapters] = useState<ResearchChapterRecord[]>([]);
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [sources, setSources] = useState<ResearchSourceRecord[]>([]);
  const [revisions, setRevisions] = useState<ResearchRevisionRecord[]>([]);
  const [template, setTemplate] = useState<UniversityFormattingTemplate>(DEFAULT_FORMATTING_TEMPLATE);

  const [activeTab, setActiveTab] = useState<StudioTab>("foundation");
  const [savingProject, setSavingProject] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDiscipline, setNewDiscipline] = useState<string>(RESEARCH_DISCIPLINES[0]);
  const [newTopic, setNewTopic] = useState("");
  const [newMethodology, setNewMethodology] = useState<MethodologyType>("mixed");
  const [newCitation, setNewCitation] = useState<ResearchCitationStyle>("APA 7");
  const [newLinkedId, setNewLinkedId] = useState("");
  const [creating, setCreating] = useState(false);

  const openProject = useCallback(
    async (proj: ResearchProjectRecord) => {
      setActiveProject(proj);
      setTemplate(parseTemplateJson(proj.templateJson));
      try {
        const [chs, srcs, revs] = await Promise.all([
          listResearchChapters(proj.id),
          listResearchSources(proj.id),
          listResearchRevisions(proj.id),
        ]);
        setChapters(chs);
        setActiveChapterId(chs[0]?.id || null);
        setSources(srcs);
        setRevisions(revs);
      } catch (err) {
        notify(formatReadableFirestoreError(err), "error");
      }
    },
    [notify]
  );

  const loadAllProjects = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listResearchProjects();
      setResearchProjects(list);
      if (list.length > 0 && !activeProject) {
        await openProject(list[0]);
      }
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    } finally {
      setLoading(false);
    }
  }, [activeProject, notify, openProject]);

  useEffect(() => {
    loadAllProjects();
  }, [loadAllProjects]);

  const totalWordCount = useMemo(
    () => chapters.reduce((acc, ch) => acc + countWords(ch.content), 0),
    [chapters]
  );

  const syncProjectCounts = useCallback(
    async (projectId: string, nextChapters: number, nextSources: number, nextWords: number) => {
      await updateResearchProject(projectId, {
        chapterCount: nextChapters,
        sourceCount: nextSources,
        wordCount: nextWords,
      });
      setResearchProjects((prev) =>
        prev.map((p) =>
          p.id === projectId
            ? {
                ...p,
                chapterCount: nextChapters,
                sourceCount: nextSources,
                wordCount: nextWords,
              }
            : p
        )
      );
      setActiveProject((prev) =>
        prev && prev.id === projectId
          ? {
              ...prev,
              chapterCount: nextChapters,
              sourceCount: nextSources,
              wordCount: nextWords,
            }
          : prev
      );
    },
    []
  );

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      notify("Enter a title for your research project.", "error");
      return;
    }
    setCreating(true);
    try {
      const { project, chapters: seeded } = await createResearchProject({
        title: newTitle.trim(),
        discipline: newDiscipline,
        topic: newTopic.trim(),
        methodologyType: newMethodology,
        citationStyle: newCitation,
        linkedProjectId: newLinkedId,
      });
      setResearchProjects((prev) => [project, ...prev]);
      setActiveProject(project);
      setTemplate(parseTemplateJson(project.templateJson));
      setChapters(seeded);
      setActiveChapterId(seeded[0]?.id || null);
      setSources([]);
      setRevisions([]);
      setCreateOpen(false);
      setNewTitle("");
      setNewTopic("");
      setActiveTab("foundation");
      notify("Research project created with standard 5-chapter structure.", "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    } finally {
      setCreating(false);
    }
  };

  const handleSaveProject = async (overridePatch?: Partial<ResearchProjectRecord>) => {
    if (!activeProject) return;
    setSavingProject(true);
    try {
      const merged = { ...activeProject, ...overridePatch };
      await updateResearchProject(activeProject.id, {
        title: merged.title,
        subtitle: merged.subtitle,
        discipline: merged.discipline,
        topic: merged.topic,
        problemStatement: merged.problemStatement,
        background: merged.background,
        objectives: merged.objectives,
        researchQuestions: merged.researchQuestions,
        hypotheses: merged.hypotheses,
        significance: merged.significance,
        scope: merged.scope,
        methodologyType: merged.methodologyType,
        citationStyle: merged.citationStyle,
        status: merged.status,
        templateJson: JSON.stringify(template),
        chapterCount: chapters.length,
        sourceCount: sources.length,
        wordCount: totalWordCount,
      });
      setActiveProject(merged);
      setResearchProjects((prev) =>
        prev.map((p) => (p.id === merged.id ? { ...merged, wordCount: totalWordCount } : p))
      );
      notify("Research project saved.", "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    } finally {
      setSavingProject(false);
    }
  };

  const handleDeleteProject = async (proj: ResearchProjectRecord) => {
    const ok = await confirm({
      title: "Delete research project?",
      description: `Permanently delete "${proj.title}", all chapters, saved references, and revision snapshots?`,
      confirmLabel: "Delete Project",
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteResearchProject(proj.id);
      const remaining = researchProjects.filter((p) => p.id !== proj.id);
      setResearchProjects(remaining);
      if (activeProject?.id === proj.id) {
        if (remaining.length > 0) {
          await openProject(remaining[0]);
        } else {
          setActiveProject(null);
          setChapters([]);
          setSources([]);
          setRevisions([]);
          setActiveChapterId(null);
        }
      }
      notify("Research project deleted.", "info");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  // Chapter Handlers
  const handleUpdateChapterLocal = (chapterId: string, patch: Partial<ResearchChapterRecord>) => {
    setChapters((prev) =>
      prev.map((ch) => (ch.id === chapterId ? { ...ch, ...patch } : ch))
    );
  };

  const handleSaveChapter = async (ch: ResearchChapterRecord) => {
    if (!activeProject) return;
    await updateResearchChapter(activeProject.id, ch.id, {
      orderIndex: ch.orderIndex,
      title: ch.title,
      sectionType: ch.sectionType,
      content: ch.content,
      notes: ch.notes,
      aiOrigin: ch.aiOrigin,
    });
    const nextWords = chapters.reduce(
      (sum, c) => sum + countWords(c.id === ch.id ? ch.content : c.content),
      0
    );
    await syncProjectCounts(activeProject.id, chapters.length, sources.length, nextWords);
  };

  const handleAddChapter = async (title: string, sectionType: ChapterSectionType) => {
    if (!activeProject) return;
    const ch = await createResearchChapter(activeProject.id, {
      orderIndex: chapters.length,
      title,
      sectionType,
    });
    const next = [...chapters, ch];
    setChapters(next);
    setActiveChapterId(ch.id);
    await syncProjectCounts(activeProject.id, next.length, sources.length, totalWordCount);
    notify(`Added "${title}".`, "success");
  };

  const handleDeleteChapter = async (chapterId: string) => {
    if (!activeProject) return;
    await deleteResearchChapter(activeProject.id, chapterId);
    const next = chapters
      .filter((c) => c.id !== chapterId)
      .map((c, idx) => ({ ...c, orderIndex: idx }));
    setChapters(next);
    if (activeChapterId === chapterId) setActiveChapterId(next[0]?.id || null);
    const nextWords = next.reduce((acc, c) => acc + countWords(c.content), 0);
    await syncProjectCounts(activeProject.id, next.length, sources.length, nextWords);
  };

  const handleMoveChapter = async (chapterId: string, direction: "up" | "down") => {
    if (!activeProject) return;
    const idx = chapters.findIndex((c) => c.id === chapterId);
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= chapters.length) return;
    const reordered = [...chapters];
    const [item] = reordered.splice(idx, 1);
    reordered.splice(swapIdx, 0, item);
    const normalized = reordered.map((c, i) => ({ ...c, orderIndex: i }));
    setChapters(normalized);
    await Promise.all([
      updateResearchChapter(activeProject.id, normalized[idx].id, { orderIndex: idx }),
      updateResearchChapter(activeProject.id, normalized[swapIdx].id, { orderIndex: swapIdx }),
    ]);
  };

  const handleCreateRevision = async (chapter: ResearchChapterRecord, label: string) => {
    if (!activeProject) return;
    const rev = await createResearchRevision(activeProject.id, {
      label,
      chapterId: chapter.id,
      chapterTitle: chapter.title,
      contentSnapshot: chapter.content,
    });
    setRevisions((prev) => [rev, ...prev]);
  };

  const appendTextToSectionType = async (
    targetType: ChapterSectionType,
    fallbackTitle: string,
    text: string
  ) => {
    if (!activeProject) return;
    let target = chapters.find((c) => c.sectionType === targetType);
    if (!target) {
      target = await createResearchChapter(activeProject.id, {
        orderIndex: chapters.length,
        title: fallbackTitle,
        sectionType: targetType,
        content: text,
        aiOrigin: "ai_draft",
      });
      setChapters((prev) => [...prev, target!]);
    } else {
      const updatedContent = target.content.trim()
        ? `${target.content.trim()}\n\n${text}`
        : text;
      const updated: ResearchChapterRecord = {
        ...target,
        content: updatedContent,
        aiOrigin: target.content.trim() ? "mixed" : "ai_draft",
        wordCount: countWords(updatedContent),
      };
      setChapters((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      await updateResearchChapter(activeProject.id, updated.id, {
        content: updatedContent,
        aiOrigin: updated.aiOrigin,
      });
    }
    setActiveChapterId(target.id);
    setActiveTab("chapters");
    notify(`Appended to ${target.title}.`, "success");
  };

  // Source Handlers
  const handleSaveSource = async (input: Parameters<typeof createResearchSource>[1]) => {
    if (!activeProject) return;
    const created = await createResearchSource(activeProject.id, input);
    const next = [created, ...sources];
    setSources(next);
    await syncProjectCounts(activeProject.id, chapters.length, next.length, totalWordCount);
  };

  const handleUpdateSource = async (
    sourceId: string,
    patch: Parameters<typeof updateResearchSource>[2]
  ) => {
    if (!activeProject) return;
    await updateResearchSource(activeProject.id, sourceId, patch);
    setSources((prev) =>
      prev.map((s) =>
        s.id === sourceId
          ? {
              ...s,
              ...patch,
              authorsJson: patch.authors ? JSON.stringify(patch.authors) : s.authorsJson,
            }
          : s
      )
    );
  };

  const handleDeleteSource = async (sourceId: string) => {
    if (!activeProject) return;
    await deleteResearchSource(activeProject.id, sourceId);
    const next = sources.filter((s) => s.id !== sourceId);
    setSources(next);
    await syncProjectCounts(activeProject.id, chapters.length, next.length, totalWordCount);
  };

  const handleSaveManuscriptToFiles = async () => {
    if (!activeProject) return;
    try {
      const text = buildPlainTextManuscript(activeProject, chapters, sources);
      const saved = await createSavedFile({
        name: `${activeProject.title.slice(0, 60)}.md`,
        fileType: "markdown",
        mimeType: "text/markdown",
        contentText: text,
        studio: "research",
        projectId: activeProject.linkedProjectId || undefined,
      });
      onFileSaved(saved);
      setExportMenuOpen(false);
      notify("Research manuscript saved to Saved Files.", "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="w-6 h-6 animate-spin text-[#2563EB]" />
        <p className="text-sm font-medium">Loading AI Research Studio...</p>
      </div>
    );
  }

  const tabs: { id: StudioTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: "foundation", label: "Foundation & Topic", icon: <Compass className="w-4 h-4" /> },
    {
      id: "chapters",
      label: "Chapters & Writing",
      icon: <BookOpen className="w-4 h-4" />,
      count: chapters.length,
    },
    { id: "literature", label: "Literature Review", icon: <FileText className="w-4 h-4" /> },
    {
      id: "references",
      label: "Reference Manager",
      icon: <BookMarked className="w-4 h-4" />,
      count: sources.length,
    },
    { id: "methodology", label: "Methodology Lab", icon: <FlaskConical className="w-4 h-4" /> },
    { id: "formatting", label: "Formatting & Export", icon: <Settings2 className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-5">
      {/* Studio Header */}
      <header className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg shrink-0"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Projects ({researchProjects.length})
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Research
            </button>

            {activeProject && (
              <input
                type="text"
                value={activeProject.title}
                onChange={(e) =>
                  setActiveProject((prev) => (prev ? { ...prev, title: e.target.value } : prev))
                }
                className="flex-1 min-w-[200px] text-base font-bold text-[#0B132B] bg-transparent border border-transparent hover:border-slate-200 focus:border-[#2563EB] rounded-lg px-2 py-1 focus:outline-none"
              />
            )}
          </div>

          {activeProject && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                value={activeProject.citationStyle}
                onChange={(e) =>
                  setActiveProject((prev) =>
                    prev
                      ? { ...prev, citationStyle: e.target.value as ResearchCitationStyle }
                      : prev
                  )
                }
                className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg"
                title="Active citation style"
              >
                {RESEARCH_CITATION_STYLES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>

              <select
                value={activeProject.status}
                onChange={(e) =>
                  setActiveProject((prev) =>
                    prev ? { ...prev, status: e.target.value as ResearchStatus } : prev
                  )
                }
                className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg capitalize"
              >
                <option value="planning">Planning</option>
                <option value="drafting">Drafting</option>
                <option value="review">In Review</option>
                <option value="completed">Completed</option>
              </select>

              <button
                type="button"
                disabled={savingProject}
                onClick={() => handleSaveProject()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-60"
              >
                {savingProject ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Save
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setExportMenuOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export
                </button>
                {exportMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-52 bg-white border border-slate-200 rounded-lg shadow-xl py-1.5 z-40 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        exportResearchPdf(activeProject, chapters, sources, template);
                        setExportMenuOpen(false);
                        notify("PDF manuscript exported.", "success");
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <FileText className="w-3.5 h-3.5 text-red-600" />
                      Export PDF Manuscript
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setExportMenuOpen(false);
                        await exportResearchDocx(activeProject, chapters, sources, template);
                        notify("DOCX manuscript exported.", "success");
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#2563EB]" />
                      Export Word (.docx)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        exportResearchLatex(activeProject, chapters, sources, template);
                        setExportMenuOpen(false);
                        notify("LaTeX (.tex) exported.", "success");
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <FileCode className="w-3.5 h-3.5 text-[#0B132B]" />
                      Export LaTeX (.tex)
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      disabled={sources.length === 0}
                      onClick={() => {
                        exportResearchBibtex(activeProject, sources);
                        setExportMenuOpen(false);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50 disabled:opacity-40"
                    >
                      Export BibTeX (.bib)
                    </button>
                    <button
                      type="button"
                      disabled={sources.length === 0}
                      onClick={() => {
                        exportResearchRis(activeProject, sources);
                        setExportMenuOpen(false);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50 disabled:opacity-40"
                    >
                      Export RIS (.ris)
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      onClick={handleSaveManuscriptToFiles}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50 font-semibold text-[#2563EB]"
                    >
                      Save Copy to Saved Files
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Navigation Tabs */}
        {activeProject && (
          <div className="flex items-center gap-1 overflow-x-auto border-t border-slate-100 pt-3 -mb-1">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                    active
                      ? "bg-[#0B132B] text-white"
                      : "text-slate-600 hover:text-[#0B132B] hover:bg-slate-100"
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {typeof tab.count === "number" && (
                    <span
                      className={`text-[11px] tabular-nums ${
                        active ? "text-slate-300" : "text-slate-400"
                      }`}
                    >
                      ({tab.count})
                    </span>
                  )}
                </button>
              );
            })}
            <span className="ml-auto hidden sm:inline text-xs text-slate-400 tabular-nums pl-4 whitespace-nowrap">
              {totalWordCount.toLocaleString()} words • {activeProject.discipline}
            </span>
          </div>
        )}
      </header>

      {/* Empty State */}
      {!activeProject ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 sm:p-16 text-center max-w-2xl mx-auto space-y-4">
          <h2 className="text-xl font-bold text-[#0B132B]">Welcome to AI Research Studio</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Conduct rigorous university research across engineering, medicine, computer science,
            economics, education, humanities, and more. Search live scholarly metadata from
            Crossref, OpenAlex, and Semantic Scholar, draft chapters with zero fabricated
            citations, manage 8 referencing styles, and export university-formatted PDF, DOCX,
            LaTeX, BibTeX, and RIS files.
          </p>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg"
          >
            <Plus className="w-4 h-4" />
            Create Your First Research Project
          </button>
        </div>
      ) : (
        <>
          {activeTab === "foundation" && (
            <ResearchFoundationTab
              project={activeProject}
              sources={sources}
              onChange={(patch) =>
                setActiveProject((prev) => (prev ? { ...prev, ...patch } : prev))
              }
              onSave={handleSaveProject}
              saving={savingProject}
            />
          )}

          {activeTab === "chapters" && (
            <ResearchChaptersTab
              project={activeProject}
              chapters={chapters}
              activeChapterId={activeChapterId}
              sources={sources}
              revisions={revisions}
              onSelectChapter={setActiveChapterId}
              onUpdateChapterLocal={handleUpdateChapterLocal}
              onSaveChapter={handleSaveChapter}
              onAddChapter={handleAddChapter}
              onDeleteChapter={handleDeleteChapter}
              onMoveChapter={handleMoveChapter}
              onCreateRevision={handleCreateRevision}
            />
          )}

          {activeTab === "literature" && (
            <ResearchLiteratureTab
              project={activeProject}
              sources={sources}
              onSaveSource={handleSaveSource}
              onInsertToLitReview={(text) =>
                appendTextToSectionType("literature_review", "Chapter Two: Literature Review", text)
              }
            />
          )}

          {activeTab === "references" && (
            <ResearchReferencesTab
              project={activeProject}
              sources={sources}
              onStyleChange={(style) =>
                setActiveProject((prev) => (prev ? { ...prev, citationStyle: style } : prev))
              }
              onAddManualSource={(input) =>
                handleSaveSource({
                  verificationStatus: "manual",
                  discoveryProvider: "manual",
                  ...input,
                })
              }
              onUpdateSource={handleUpdateSource}
              onDeleteSource={handleDeleteSource}
            />
          )}

          {activeTab === "methodology" && (
            <ResearchMethodologyTab
              project={activeProject}
              onMethodologyChange={(methodologyType) =>
                setActiveProject((prev) => (prev ? { ...prev, methodologyType } : prev))
              }
              onAppendToChapterThree={(text) =>
                appendTextToSectionType("methodology", "Chapter Three: Research Methodology", text)
              }
            />
          )}

          {activeTab === "formatting" && (
            <ResearchFormattingTab
              project={activeProject}
              chapters={chapters}
              sources={sources}
              template={template}
              onTemplateChange={setTemplate}
              onSaveTemplate={() =>
                handleSaveProject({ templateJson: JSON.stringify(template) })
              }
              saving={savingProject}
            />
          )}
        </>
      )}

      {/* Projects Switcher Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-[#060B19]/60"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative w-80 max-w-[85vw] h-full bg-white shadow-2xl z-10 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B132B]">Saved Research Projects</h3>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="text-slate-400 hover:text-[#0B132B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {researchProjects.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-8">
                  No research projects saved yet.
                </p>
              ) : (
                researchProjects.map((proj) => {
                  const active = activeProject?.id === proj.id;
                  return (
                    <div
                      key={proj.id}
                      className={`rounded-lg border p-3 ${
                        active
                          ? "bg-[#0B132B] text-white border-[#0B132B]"
                          : "bg-white text-[#0B132B] border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={async () => {
                          await openProject(proj);
                          setDrawerOpen(false);
                        }}
                        className="w-full text-left"
                      >
                        <p className="text-xs font-bold line-clamp-2">{proj.title}</p>
                        <p
                          className={`text-[11px] mt-1 ${
                            active ? "text-slate-300" : "text-slate-500"
                          }`}
                        >
                          {proj.discipline} • {proj.citationStyle}
                        </p>
                        <p
                          className={`text-[11px] mt-0.5 tabular-nums ${
                            active ? "text-slate-400" : "text-slate-400"
                          }`}
                        >
                          {proj.chapterCount} ch • {proj.sourceCount} refs •{" "}
                          {proj.wordCount.toLocaleString()} words
                        </p>
                      </button>
                      <div className="flex justify-end mt-1.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteProject(proj)}
                          className={`p-1 rounded ${
                            active
                              ? "text-slate-400 hover:text-red-300"
                              : "text-slate-400 hover:text-red-600"
                          }`}
                          title="Delete project"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}

      {/* New Research Project Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#060B19]/60">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-[#0B132B]">New Research Project</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="text-slate-400 hover:text-[#0B132B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateProject} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Research Title *
                </label>
                <input
                  required
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., Predictive Maintenance in Wind Turbines Using Vibration Spectra"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Working Topic / Research Area
                </label>
                <input
                  type="text"
                  value={newTopic}
                  onChange={(e) => setNewTopic(e.target.value)}
                  placeholder="Optional concise keywords used to seed literature search"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Discipline
                  </label>
                  <select
                    value={newDiscipline}
                    onChange={(e) => setNewDiscipline(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  >
                    {RESEARCH_DISCIPLINES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Methodology
                  </label>
                  <select
                    value={newMethodology}
                    onChange={(e) => setNewMethodology(e.target.value as MethodologyType)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  >
                    {METHODOLOGY_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Citation Style
                  </label>
                  <select
                    value={newCitation}
                    onChange={(e) => setNewCitation(e.target.value as ResearchCitationStyle)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  >
                    {RESEARCH_CITATION_STYLES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Link Workspace Project
                  </label>
                  <select
                    value={newLinkedId}
                    onChange={(e) => setNewLinkedId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="">None</option>
                    {workspaceProjects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg disabled:opacity-60"
                >
                  {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Create Project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
