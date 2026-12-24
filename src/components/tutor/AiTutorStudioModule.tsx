import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookMarked,
  BookOpen,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Download,
  FileUp,
  FolderOpen,
  GraduationCap,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Eye,
  X,
} from "lucide-react";
import { saveAs } from "file-saver";
import { AcademicProject, SavedFile } from "../../types/academic";
import {
  EMPTY_LESSON,
  TUTOR_DISCIPLINES,
  TUTOR_LEVELS,
  TUTOR_MODES,
  TutorChapterOutline,
  TutorFlashcard,
  TutorLessonPayload,
  TutorLevel,
  TutorMessageRecord,
  TutorMode,
  TutorQuizAttemptRecord,
  TutorQuizQuestion,
  TutorReference,
  TutorSessionRecord,
  TutorSourceFileType,
  computeMasteryScore,
  safeJsonParse,
} from "../../types/tutor";
import {
  askTutorFollowUp,
  generateStudyMaterials,
  generateTutorLesson,
} from "../../lib/tutorApi";
import {
  addTutorAttempt,
  addTutorMessage,
  createTutorSession,
  deleteTutorSession,
  listTutorAttempts,
  listTutorMessages,
  listTutorSessions,
  updateTutorSession,
} from "../../lib/tutorFirestore";
import { createSavedFile } from "../../lib/firestore";
import { formatReadableFirestoreError } from "../../lib/firebase";
import { MarkdownRenderer } from "../MarkdownRenderer";
import { useNotification } from "../../contexts/NotificationContext";
import { TutorVisualLab } from "./TutorVisualLab";
import { TutorReferencesTab } from "./TutorReferencesTab";
import { TutorDocumentPanel } from "./TutorDocumentPanel";
import { TutorPracticeTab } from "./TutorPracticeTab";

interface Props {
  projects: AcademicProject[];
  onFileSaved: (file: SavedFile) => void;
}

type TutorTab = "lesson" | "visual" | "documents" | "practice" | "references";

function buildStudyGuideMarkdown(
  session: TutorSessionRecord,
  lesson: TutorLessonPayload,
  refs: TutorReference[]
): string {
  const lines: string[] = [
    `# ${session.title}`,
    `**Discipline:** ${session.discipline} | **Level:** ${session.level} | **Mode:** ${session.mode}`,
    "",
    `## Overview`,
    lesson.overview || "No overview generated yet.",
    "",
  ];
  if (lesson.stages.length > 0) {
    lines.push("## Learning Stages");
    lesson.stages.forEach((st, i) => {
      lines.push(`### Stage ${i + 1}: ${st.title} (${st.depth})`);
      lines.push(st.explanation);
      if (st.keyTakeaways.length) {
        lines.push(st.keyTakeaways.map((k) => `- ${k}`).join("\n"));
      }
      lines.push("");
    });
  }
  if (lesson.formulas.length > 0) {
    lines.push("## Formulas & Core Models");
    lesson.formulas.forEach((f) => {
      lines.push(`### ${f.name}\n\`${f.expression}\`\n- **Variables:** ${f.variables}\n- **Assumptions:** ${f.assumptions}\n- **Derivation:** ${f.derivation}\n`);
    });
  }
  if (lesson.workedExamples.length > 0) {
    lines.push("## Worked Examples");
    lesson.workedExamples.forEach((ex, i) => {
      lines.push(`### Example ${i + 1}: ${ex.title}`);
      lines.push(`**Problem:** ${ex.problem}`);
      lines.push(ex.steps.map((s, si) => `${si + 1}. ${s}`).join("\n"));
      lines.push(`**Final Answer:** ${ex.finalAnswer}\n`);
    });
  }
  if (refs.length > 0) {
    lines.push("## Verified References");
    refs.forEach((r) => {
      lines.push(
        `- ${r.authors.join(", ") || "Unknown"} (${r.year || "n.d."}). *${r.title}*. ${r.venue} ${r.doi ? `https://doi.org/${r.doi}` : r.url}`
      );
    });
  }
  return lines.join("\n\n");
}

export const AiTutorStudioModule: React.FC<Props> = ({ projects, onFileSaved }) => {
  const { notify, confirm } = useNotification();
  const followUpEndRef = useRef<HTMLDivElement>(null);

  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState<TutorSessionRecord[]>([]);
  const [activeSession, setActiveSession] = useState<TutorSessionRecord | null>(null);
  const [messages, setMessages] = useState<TutorMessageRecord[]>([]);
  const [attempts, setAttempts] = useState<TutorQuizAttemptRecord[]>([]);

  // Composer inputs
  const [topicInput, setTopicInput] = useState("");
  const [discipline, setDiscipline] = useState<string>(TUTOR_DISCIPLINES[0]);
  const [level, setLevel] = useState<TutorLevel>("university");
  const [mode, setMode] = useState<TutorMode>("university");
  const [linkedProjectId, setLinkedProjectId] = useState("");

  // Active chapter context from uploaded document
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);

  // UI state
  const [tab, setTab] = useState<TutorTab>("lesson");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [generatingLesson, setGeneratingLesson] = useState(false);
  const [generatingPractice, setGeneratingPractice] = useState(false);
  const [followUpText, setFollowUpText] = useState("");
  const [sendingFollowUp, setSendingFollowUp] = useState(false);

  const lesson = useMemo(
    () => safeJsonParse<TutorLessonPayload>(activeSession?.lessonJson, EMPTY_LESSON),
    [activeSession?.lessonJson]
  );
  const chapters = useMemo(
    () => safeJsonParse<TutorChapterOutline[]>(activeSession?.chaptersJson, []),
    [activeSession?.chaptersJson]
  );
  const references = useMemo(
    () => safeJsonParse<TutorReference[]>(activeSession?.referencesJson, []),
    [activeSession?.referencesJson]
  );
  const flashcards = useMemo(
    () => safeJsonParse<TutorFlashcard[]>(activeSession?.flashcardsJson, []),
    [activeSession?.flashcardsJson]
  );
  const quiz = useMemo(
    () => safeJsonParse<TutorQuizQuestion[]>(activeSession?.quizJson, []),
    [activeSession?.quizJson]
  );
  const completedStages = useMemo(
    () => safeJsonParse<string[]>(activeSession?.stagesCompletedJson, []),
    [activeSession?.stagesCompletedJson]
  );

  const activeChapter = useMemo(
    () => chapters.find((c) => c.id === activeChapterId) || null,
    [chapters, activeChapterId]
  );

  const openSession = useCallback(
    async (ses: TutorSessionRecord) => {
      setActiveSession(ses);
      setTopicInput(ses.topic);
      setDiscipline(ses.discipline);
      setLevel(ses.level);
      setMode(ses.mode);
      setLinkedProjectId(ses.linkedProjectId || "");
      setActiveChapterId(null);
      try {
        const [msgs, atts] = await Promise.all([
          listTutorMessages(ses.id),
          listTutorAttempts(ses.id),
        ]);
        setMessages(msgs);
        setAttempts(atts);
      } catch (err) {
        notify(formatReadableFirestoreError(err), "error");
      }
    },
    [notify]
  );

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listTutorSessions();
      setSessions(list);
      if (list.length > 0 && !activeSession) {
        await openSession(list[0]);
      }
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    } finally {
      setLoading(false);
    }
  }, [activeSession, notify, openSession]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const patchActiveSessionLocalAndCloud = async (
    sessionId: string,
    patch: Parameters<typeof updateTutorSession>[1]
  ) => {
    await updateTutorSession(sessionId, patch);
    setActiveSession((prev) => (prev && prev.id === sessionId ? { ...prev, ...patch } : prev));
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, ...patch } : s))
    );
  };

  const handleTeachMe = async (override?: {
    topic?: string;
    chapter?: TutorChapterOutline | null;
    customMode?: TutorMode;
  }) => {
    const targetTopic = (override?.topic ?? topicInput).trim();
    const targetMode = override?.customMode ?? mode;
    if (targetTopic.length < 2) {
      notify("Enter any topic, concept, equation, or academic question to learn.", "info");
      return;
    }

    setGeneratingLesson(true);
    try {
      let ses = activeSession;
      if (!ses) {
        ses = await createTutorSession({
          title: targetTopic.slice(0, 90),
          topic: targetTopic,
          discipline,
          level,
          mode: targetMode,
          linkedProjectId,
        });
        setSessions((prev) => [ses!, ...prev]);
        setActiveSession(ses);
        setMessages([]);
        setAttempts([]);
      }

      const targetChapter = override?.chapter !== undefined ? override.chapter : activeChapter;
      const docCtx = targetChapter
        ? `${targetChapter.label} (${targetChapter.pageRef}): ${targetChapter.title}\n${targetChapter.excerpt}`
        : ses.documentText || undefined;

      const res = await generateTutorLesson({
        topic: targetTopic,
        discipline,
        level,
        mode: targetMode,
        documentContext: docCtx,
        chapterLabel: targetChapter ? `${targetChapter.label}: ${targetChapter.title}` : undefined,
        references: references.slice(0, 8).map((r) => ({
          title: r.title,
          authors: r.authors,
          year: r.year,
          doi: r.doi,
        })),
      });

      const lessonJson = JSON.stringify(res.lesson);
      const nextMastery = computeMasteryScore(
        0,
        res.lesson.stages.length,
        flashcards,
        attempts[0]?.scorePercent ?? null
      );

      await patchActiveSessionLocalAndCloud(ses.id, {
        title: res.suggestedTitle,
        topic: targetTopic,
        discipline,
        level,
        mode: targetMode,
        linkedProjectId,
        lessonJson,
        visualSvg: res.visualSvg,
        stagesCompletedJson: "[]",
        masteryScore: nextMastery,
        studyMinutes: (ses.studyMinutes || 0) + 5,
      });
      setTab("lesson");
      notify("Structured progressive lesson ready!", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not generate lesson.", "error");
    } finally {
      setGeneratingLesson(false);
    }
  };

  const handleNewLesson = async () => {
    setActiveSession(null);
    setTopicInput("");
    setMessages([]);
    setAttempts([]);
    setActiveChapterId(null);
    setTab("lesson");
  };

  const handleDeleteSession = async (ses: TutorSessionRecord) => {
    const ok = await confirm({
      title: "Delete study lesson?",
      description: `Permanently delete "${ses.title}", its chat history, flashcards, and quiz attempts?`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    await deleteTutorSession(ses.id);
    const rest = sessions.filter((s) => s.id !== ses.id);
    setSessions(rest);
    if (activeSession?.id === ses.id) {
      if (rest.length > 0) await openSession(rest[0]);
      else {
        setActiveSession(null);
        setMessages([]);
        setAttempts([]);
      }
    }
    notify("Lesson deleted.", "info");
  };

  const toggleStageComplete = async (stageId: string) => {
    if (!activeSession) return;
    const next = completedStages.includes(stageId)
      ? completedStages.filter((id) => id !== stageId)
      : [...completedStages, stageId];
    const masteryScore = computeMasteryScore(
      next.length,
      lesson.stages.length,
      flashcards,
      attempts[0]?.scorePercent ?? null
    );
    await patchActiveSessionLocalAndCloud(activeSession.id, {
      stagesCompletedJson: JSON.stringify(next),
      masteryScore,
    });
  };

  const handleAskFollowUp = async (questionOverride?: string) => {
    const q = (questionOverride ?? followUpText).trim();
    if (!q || !activeSession) return;
    setSendingFollowUp(true);
    setFollowUpText("");
    try {
      const userMsg = await addTutorMessage(activeSession.id, {
        role: "user",
        content: q,
      });
      setMessages((prev) => [...prev, userMsg]);

      const historyPayload = messages.slice(-12).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const res = await askTutorFollowUp({
        topic: activeSession.topic || activeSession.title,
        discipline: activeSession.discipline,
        level: activeSession.level,
        mode: activeSession.mode,
        lessonOverview: lesson.overview,
        documentText: activeChapter
          ? `${activeChapter.label} (${activeChapter.pageRef}):\n${activeChapter.excerpt}`
          : activeSession.documentText || undefined,
        activeChapterLabel: activeChapter
          ? `${activeChapter.label}: ${activeChapter.title} (${activeChapter.pageRef})`
          : undefined,
        history: historyPayload,
        question: q,
      });

      const assistantMsg = await addTutorMessage(activeSession.id, {
        role: "assistant",
        content: res.answer,
        citedPages: res.citedPages,
        model: res.model,
      });
      setMessages((prev) => [...prev, assistantMsg]);
      setTimeout(() => followUpEndRef.current?.scrollIntoView({ behavior: "smooth" }), 120);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not send follow-up question.", "error");
    } finally {
      setSendingFollowUp(false);
    }
  };

  const handleDocumentUploaded = async (payload: {
    fileName: string;
    fileType: TutorSourceFileType;
    suggestedTitle: string;
    suggestedDiscipline: string;
    extractedText: string;
    chapters: TutorChapterOutline[];
  }) => {
    if (activeSession) {
      await patchActiveSessionLocalAndCloud(activeSession.id, {
        sourceFileName: payload.fileName,
        sourceFileType: payload.fileType,
        documentText: payload.extractedText,
        chaptersJson: JSON.stringify(payload.chapters),
        title: activeSession.title || payload.suggestedTitle,
      });
    } else {
      const ses = await createTutorSession({
        title: payload.suggestedTitle || payload.fileName,
        topic: payload.suggestedTitle || payload.fileName,
        discipline: payload.suggestedDiscipline || discipline,
        level,
        mode,
        linkedProjectId,
        sourceFileName: payload.fileName,
        sourceFileType: payload.fileType,
        documentText: payload.extractedText,
        chaptersJson: JSON.stringify(payload.chapters),
      });
      setSessions((prev) => [ses, ...prev]);
      setActiveSession(ses);
      setTopicInput(ses.topic);
      setMessages([]);
      setAttempts([]);
    }
  };

  const handleGenerateStudyMaterials = async (
    kind: "flashcards" | "quiz" | "both",
    count = 6,
    chapterOverride?: TutorChapterOutline
  ) => {
    if (!activeSession) {
      notify("Generate a lesson or upload study notes first.", "info");
      return;
    }
    setGeneratingPractice(true);
    try {
      const targetChapter = chapterOverride || activeChapter;
      const res = await generateStudyMaterials({
        kind,
        topic: targetChapter ? `${activeSession.topic} — ${targetChapter.title}` : activeSession.topic,
        discipline: activeSession.discipline,
        level: activeSession.level,
        lessonContext: lesson.overview
          ? `${lesson.overview}\n\n${lesson.stages.map((s) => `${s.title}: ${s.explanation}`).join("\n\n")}`
          : undefined,
        documentText: targetChapter
          ? `${targetChapter.label} (${targetChapter.pageRef}): ${targetChapter.excerpt}`
          : activeSession.documentText || undefined,
        chapterLabel: targetChapter ? `${targetChapter.label}: ${targetChapter.title}` : undefined,
        count,
      });

      const patch: Parameters<typeof updateTutorSession>[1] = {};
      if (kind === "flashcards" || kind === "both") {
        patch.flashcardsJson = JSON.stringify(res.flashcards);
      }
      if (kind === "quiz" || kind === "both") {
        patch.quizJson = JSON.stringify(res.quiz);
      }
      await patchActiveSessionLocalAndCloud(activeSession.id, patch);
      setTab("practice");
      notify("Study materials ready for active practice!", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not generate study materials.", "error");
    } finally {
      setGeneratingPractice(false);
    }
  };

  const handleSaveStudyGuideToFiles = async () => {
    if (!activeSession) return;
    try {
      const md = buildStudyGuideMarkdown(activeSession, lesson, references);
      const saved = await createSavedFile({
        name: `${activeSession.title.slice(0, 60)}-study-guide.md`,
        fileType: "markdown",
        mimeType: "text/markdown",
        contentText: md,
        studio: "ai_studio",
        projectId: activeSession.linkedProjectId || undefined,
      });
      onFileSaved(saved);
      notify("Study guide saved to Saved Files.", "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  const handleExportMarkdown = () => {
    if (!activeSession) return;
    const md = buildStudyGuideMarkdown(activeSession, lesson, references);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    saveAs(blob, `${activeSession.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 50) || "lesson"}.md`);
  };

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="w-6 h-6 animate-spin text-[#2563EB]" />
        <p className="text-sm font-medium">Loading AI Studio Personal Tutor...</p>
      </div>
    );
  }

  const tabs: { id: TutorTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: "lesson", label: "Lesson & Stages", icon: <GraduationCap className="w-4 h-4" /> },
    { id: "visual", label: "Visual Lab", icon: <Eye className="w-4 h-4" /> },
    {
      id: "documents",
      label: "Study Materials",
      icon: <FileUp className="w-4 h-4" />,
      count: chapters.length || undefined,
    },
    {
      id: "practice",
      label: "Practice & Quizzes",
      icon: <ClipboardCheck className="w-4 h-4" />,
      count: flashcards.length + quiz.length || undefined,
    },
    {
      id: "references",
      label: "References",
      icon: <BookMarked className="w-4 h-4" />,
      count: references.length || undefined,
    },
  ];

  const masteredCards = flashcards.filter((f) => f.mastery === "mastered").length;

  return (
    <div className="space-y-5">
      {/* Header & Progress Bar */}
      <header className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Lessons ({sessions.length})
            </button>
            <button
              type="button"
              onClick={handleNewLesson}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              New Lesson
            </button>
            {activeSession && (
              <span className="text-sm font-bold text-[#0B132B] truncate max-w-[320px] px-1">
                {activeSession.title}
              </span>
            )}
          </div>

          {activeSession && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Export Guide
              </button>
              <button
                type="button"
                onClick={handleSaveStudyGuideToFiles}
                className="px-3 py-1.5 text-xs font-semibold text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg"
              >
                Save to Files
              </button>
            </div>
          )}
        </div>

        {/* Topic Composer */}
        <div className="space-y-3 border-t border-slate-100 pt-3">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={topicInput}
              onChange={(e) => setTopicInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleTeachMe();
                }
              }}
              placeholder="Enter any topic, concept, equation, or academic question (e.g., Fourier Transform, Keynesian multiplier, CRISPR-Cas9)..."
              className="lg:col-span-6 px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
            />
            <select
              value={discipline}
              onChange={(e) => setDiscipline(e.target.value)}
              className="lg:col-span-2 px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              {TUTOR_DISCIPLINES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value as TutorLevel)}
              className="lg:col-span-2 px-2.5 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-lg"
            >
              {TUTOR_LEVELS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label} Level
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={generatingLesson}
              onClick={() => handleTeachMe()}
              className="lg:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-60"
            >
              {generatingLesson ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              {generatingLesson ? "Teaching..." : "Teach Me"}
            </button>
          </div>

          {/* 7 Dedicated Teaching Modes */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {TUTOR_MODES.map((m) => {
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  title={m.description}
                  className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg whitespace-nowrap transition-colors ${
                    active
                      ? "bg-[#6D28D9] text-white"
                      : "bg-slate-100 text-slate-600 hover:text-[#0B132B]"
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
            <select
              value={linkedProjectId}
              onChange={(e) => setLinkedProjectId(e.target.value)}
              className="ml-auto px-2 py-1 text-[11px] bg-white border border-slate-200 rounded-lg text-slate-600 shrink-0"
              title="Link to workspace project"
            >
              <option value="">No linked project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Metrics & Tab Strip */}
        {activeSession && (
          <div className="space-y-3 border-t border-slate-100 pt-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-lg px-3 py-2">
                <p className="text-[11px] text-slate-500">Mastery Progress</p>
                <div className="flex items-center gap-2 mt-1">
                  <div className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#2563EB] transition-all"
                      style={{ width: `${activeSession.masteryScore || 0}%` }}
                    />
                  </div>
                  <span className="text-xs font-bold text-[#0B132B] tabular-nums">
                    {activeSession.masteryScore || 0}%
                  </span>
                </div>
              </div>
              <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-lg px-3 py-2">
                <p className="text-[11px] text-slate-500">Stages Completed</p>
                <p className="text-sm font-bold text-[#0B132B] tabular-nums mt-0.5">
                  {completedStages.length} / {lesson.stages.length}
                </p>
              </div>
              <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-lg px-3 py-2">
                <p className="text-[11px] text-slate-500">Flashcards Mastered</p>
                <p className="text-sm font-bold text-[#0B132B] tabular-nums mt-0.5">
                  {masteredCards} / {flashcards.length}
                </p>
              </div>
              <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-lg px-3 py-2">
                <p className="text-[11px] text-slate-500">Latest Quiz Score</p>
                <p className="text-sm font-bold text-[#0B132B] tabular-nums mt-0.5">
                  {attempts.length > 0 ? `${attempts[0].scorePercent}%` : "—"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 overflow-x-auto -mb-1">
              {tabs.map((t) => {
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                      active
                        ? "bg-[#0B132B] text-white"
                        : "text-slate-600 hover:text-[#0B132B] hover:bg-slate-100"
                    }`}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                    {t.count ? (
                      <span className={`text-[11px] tabular-nums ${active ? "text-slate-300" : "text-slate-400"}`}>
                        ({t.count})
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      {!activeSession && !generatingLesson ? (
        <section className="bg-white border border-slate-200 rounded-xl p-10 sm:p-14 text-center space-y-5">
          <div className="max-w-2xl mx-auto space-y-3">
            <h2 className="text-xl font-bold text-[#0B132B]">
              Personal Academic Tutor Across Every Discipline
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Enter any topic, equation, or concept above — select your academic level and teaching
              mode — to get progressive foundational-to-advanced lessons, derivations, visual
              diagrams, verified textbooks &amp; journal articles, document-grounded chapter study,
              flashcards, quizzes, and personalized feedback.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {[
              "Laplace Transform & Stability",
              "Supply, Demand & Elasticity",
              "Neural Network Backpropagation",
              "Thermodynamic Entropy",
              "CRISPR-Cas9 Gene Editing",
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setTopicInput(sample);
                  handleTeachMe({ topic: sample });
                }}
                className="px-3 py-1.5 text-xs font-medium text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg"
              >
                {sample}
              </button>
            ))}
          </div>
          <div>
            <button
              type="button"
              onClick={() => setTab("documents")}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#0B132B] underline"
            >
              <FileUp className="w-3.5 h-3.5" />
              Or start by uploading lecture notes, PDF textbook, or DOCX
            </button>
          </div>
        </section>
      ) : generatingLesson ? (
        <div className="bg-white border border-slate-200 rounded-xl py-20 flex flex-col items-center gap-3 text-slate-500">
          <Loader2 className="w-7 h-7 animate-spin text-[#2563EB]" />
          <p className="text-sm font-semibold text-[#0B132B]">
            Building progressive lesson stages, derivations, and visual diagram...
          </p>
          <p className="text-xs text-slate-400">
            Tailored to {level} level • {TUTOR_MODES.find((m) => m.id === mode)?.label}
          </p>
        </div>
      ) : (
        <>
          {tab === "documents" && (
            <TutorDocumentPanel
              sourceFileName={activeSession?.sourceFileName || ""}
              documentText={activeSession?.documentText || ""}
              chapters={chapters}
              activeChapterId={activeChapterId}
              onSelectChapter={(ch) => setActiveChapterId(ch?.id || null)}
              onDocumentUploaded={handleDocumentUploaded}
              onStudyChapter={(ch) => {
                setActiveChapterId(ch.id);
                setTopicInput(`${ch.label}: ${ch.title}`);
                handleTeachMe({ topic: `${ch.label}: ${ch.title}`, chapter: ch });
              }}
              onGenerateQuizFromDoc={(ch) => handleGenerateStudyMaterials("both", 6, ch)}
            />
          )}

          {tab === "visual" && activeSession && (
            <TutorVisualLab
              topic={activeSession.topic || activeSession.title}
              discipline={activeSession.discipline}
              visualSvg={activeSession.visualSvg}
              visualCaption={lesson.visualCaption}
              onVisualUpdated={async (svg, caption) => {
                const updatedLesson = { ...lesson, visualCaption: caption };
                await patchActiveSessionLocalAndCloud(activeSession.id, {
                  visualSvg: svg,
                  lessonJson: JSON.stringify(updatedLesson),
                });
              }}
            />
          )}

          {tab === "practice" && activeSession && (
            <TutorPracticeTab
              topic={activeSession.topic || activeSession.title}
              discipline={activeSession.discipline}
              level={activeSession.level}
              flashcards={flashcards}
              quiz={quiz}
              attempts={attempts}
              generating={generatingPractice}
              onGenerate={(kind, count) => handleGenerateStudyMaterials(kind, count)}
              onUpdateFlashcards={async (next) => {
                const masteryScore = computeMasteryScore(
                  completedStages.length,
                  lesson.stages.length,
                  next,
                  attempts[0]?.scorePercent ?? null
                );
                await patchActiveSessionLocalAndCloud(activeSession.id, {
                  flashcardsJson: JSON.stringify(next),
                  masteryScore,
                });
              }}
              onRecordAttempt={async (att) => {
                const saved = await addTutorAttempt(activeSession.id, att);
                setAttempts((prev) => [saved, ...prev]);
                const masteryScore = computeMasteryScore(
                  completedStages.length,
                  lesson.stages.length,
                  flashcards,
                  att.scorePercent
                );
                await patchActiveSessionLocalAndCloud(activeSession.id, {
                  quizAttemptsCount: (activeSession.quizAttemptsCount || 0) + 1,
                  masteryScore,
                });
              }}
            />
          )}

          {tab === "references" && activeSession && (
            <TutorReferencesTab
              defaultQuery={activeSession.topic || activeSession.title}
              savedReferences={references}
              onSaveReferences={async (next) => {
                await patchActiveSessionLocalAndCloud(activeSession.id, {
                  referencesJson: JSON.stringify(next),
                });
              }}
            />
          )}

          {tab === "lesson" && activeSession && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* Left: Structured Lesson Stages */}
              <div className="xl:col-span-8 space-y-5">
                {!lesson.overview ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                    <p className="text-sm font-semibold text-[#0B132B]">
                      Document loaded — ready to generate your lesson!
                    </p>
                    <p className="text-xs text-slate-500">
                      Click <strong>Teach Me</strong> above or open <strong>Study Materials</strong>{" "}
                      to study a specific chapter individually.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Overview & Prerequisites */}
                    <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-base font-bold text-[#0B132B]">Lesson Overview</h2>
                        <span className="text-[11px] font-semibold text-[#6D28D9] uppercase tracking-wider">
                          {activeSession.level} • {TUTOR_MODES.find((m) => m.id === activeSession.mode)?.label}
                        </span>
                      </div>
                      <div className="text-sm leading-relaxed text-slate-700">
                        <MarkdownRenderer content={lesson.overview} />
                      </div>
                      {lesson.prerequisites.length > 0 && (
                        <div className="pt-2 border-t border-slate-100">
                          <p className="text-[11px] font-semibold text-slate-500 mb-1">
                            Prerequisites:
                          </p>
                          <p className="text-xs text-slate-700">
                            {lesson.prerequisites.join(" • ")}
                          </p>
                        </div>
                      )}
                    </section>

                    {/* Embedded Visual Preview */}
                    {activeSession.visualSvg && (
                      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-bold text-[#0B132B]">Visual Model</h3>
                          <button
                            type="button"
                            onClick={() => setTab("visual")}
                            className="text-xs font-semibold text-[#2563EB] hover:underline"
                          >
                            Open Visual Lab
                          </button>
                        </div>
                        <img
                          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(activeSession.visualSvg)}`}
                          alt={lesson.visualCaption || activeSession.title}
                          className="w-full h-auto rounded-lg border border-slate-100"
                        />
                        {lesson.visualCaption && (
                          <p className="text-xs text-slate-500 text-center">
                            {lesson.visualCaption}
                          </p>
                        )}
                      </section>
                    )}

                    {/* Progressive Learning Stages */}
                    <section className="space-y-3">
                      <h3 className="text-sm font-bold text-[#0B132B]">
                        Progressive Learning Stages
                      </h3>
                      {lesson.stages.map((st, idx) => {
                        const done = completedStages.includes(st.id);
                        return (
                          <article
                            key={st.id}
                            className={`bg-white border rounded-xl p-5 space-y-3 transition-colors ${
                              done ? "border-emerald-200" : "border-slate-200"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                                  <span className="font-bold text-[#2563EB]">Stage {idx + 1}</span>
                                  <span>•</span>
                                  <span className="capitalize font-medium">{st.depth}</span>
                                </div>
                                <h4 className="text-sm sm:text-base font-bold text-[#0B132B] mt-0.5">
                                  {st.title}
                                </h4>
                                <p className="text-xs text-slate-500 mt-0.5">{st.summary}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => toggleStageComplete(st.id)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg shrink-0 ${
                                  done
                                    ? "bg-emerald-50 text-emerald-700"
                                    : "bg-slate-100 text-slate-600 hover:text-[#0B132B]"
                                }`}
                              >
                                {done ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <Circle className="w-3.5 h-3.5" />
                                )}
                                {done ? "Completed" : "Mark Done"}
                              </button>
                            </div>
                            <div className="text-sm text-slate-700 leading-relaxed">
                              <MarkdownRenderer content={st.explanation} />
                            </div>
                            {st.keyTakeaways.length > 0 && (
                              <ul className="pt-2 border-t border-slate-100 space-y-1 text-xs text-slate-600 list-disc list-inside">
                                {st.keyTakeaways.map((kt, ki) => (
                                  <li key={ki}>{kt}</li>
                                ))}
                              </ul>
                            )}
                          </article>
                        );
                      })}
                    </section>

                    {/* Formulas, Variables, Assumptions & Derivations */}
                    {lesson.formulas.length > 0 && (
                      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                        <h3 className="text-sm font-bold text-[#0B132B]">
                          Key Formulas, Models &amp; Derivations
                        </h3>
                        <div className="space-y-4">
                          {lesson.formulas.map((f, fi) => (
                            <div key={fi} className="rounded-lg border border-slate-200 p-4 space-y-2 bg-[#F8FAFC]">
                              <p className="text-xs font-bold text-[#0B132B]">{f.name}</p>
                              <pre className="font-mono text-xs sm:text-sm bg-white border border-slate-200 rounded-lg px-3 py-2 overflow-x-auto text-[#0B132B]">
                                {f.expression}
                              </pre>
                              <p className="text-xs text-slate-700">
                                <strong>Variables:</strong> {f.variables}
                              </p>
                              <p className="text-xs text-slate-700">
                                <strong>Assumptions:</strong> {f.assumptions}
                              </p>
                              <p className="text-xs text-slate-700 leading-relaxed">
                                <strong>Derivation / Logic:</strong> {f.derivation}
                              </p>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* Worked Examples */}
                    {lesson.workedExamples.length > 0 && (
                      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                        <h3 className="text-sm font-bold text-[#0B132B]">Worked Examples</h3>
                        {lesson.workedExamples.map((ex, ei) => (
                          <div key={ei} className="rounded-lg border border-slate-200 p-4 space-y-2">
                            <p className="text-xs font-bold text-[#2563EB]">
                              Example {ei + 1}: {ex.title}
                            </p>
                            <p className="text-xs font-medium text-[#0B132B]">{ex.problem}</p>
                            <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-700 leading-relaxed pt-1">
                              {ex.steps.map((s, si) => (
                                <li key={si}>{s}</li>
                              ))}
                            </ol>
                            <p className="text-xs font-bold text-emerald-700 pt-2 border-t border-slate-100">
                              Final Answer: {ex.finalAnswer}
                            </p>
                          </div>
                        ))}
                      </section>
                    )}

                    {/* Terminology Glossary */}
                    {lesson.terminology.length > 0 && (
                      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                        <h3 className="text-sm font-bold text-[#0B132B]">Technical Terminology</h3>
                        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          {lesson.terminology.map((t, ti) => (
                            <div key={ti} className="border-b border-slate-100 pb-2">
                              <dt className="font-bold text-[#0B132B]">{t.term}</dt>
                              <dd className="text-slate-600 mt-0.5 leading-relaxed">{t.definition}</dd>
                            </div>
                          ))}
                        </dl>
                      </section>
                    )}

                    {/* Real-world Applications, Misconceptions & Exam Tips */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {lesson.realWorldApplications.length > 0 && (
                        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                          <h4 className="text-xs font-bold text-[#0B132B]">Real-World Applications</h4>
                          <ul className="text-xs text-slate-600 space-y-1.5 list-disc list-inside">
                            {lesson.realWorldApplications.map((a, i) => (
                              <li key={i}>{a}</li>
                            ))}
                          </ul>
                        </section>
                      )}
                      {lesson.commonMisconceptions.length > 0 && (
                        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                          <h4 className="text-xs font-bold text-amber-800">Common Pitfalls</h4>
                          <ul className="text-xs text-slate-600 space-y-1.5 list-disc list-inside">
                            {lesson.commonMisconceptions.map((a, i) => (
                              <li key={i}>{a}</li>
                            ))}
                          </ul>
                        </section>
                      )}
                      {lesson.examTips.length > 0 && (
                        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                          <h4 className="text-xs font-bold text-[#6D28D9]">Exam Prep Tips</h4>
                          <ul className="text-xs text-slate-600 space-y-1.5 list-disc list-inside">
                            {lesson.examTips.map((a, i) => (
                              <li key={i}>{a}</li>
                            ))}
                          </ul>
                        </section>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Right: Context-Preserving Follow-Up Tutor Chat */}
              <aside className="xl:col-span-4 xl:sticky xl:top-20 bg-white border border-slate-200 rounded-xl flex flex-col max-h-[78vh]">
                <div className="p-4 border-b border-slate-100">
                  <h3 className="text-sm font-bold text-[#0B132B]">Follow-Up Tutor</h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {activeChapter
                      ? `Grounded in ${activeChapter.label} (${activeChapter.pageRef})`
                      : activeSession.documentText
                      ? `Grounded in ${activeSession.sourceFileName || "uploaded material"}`
                      : "Maintains full lesson context across questions"}
                  </p>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {messages.length === 0 ? (
                    <div className="space-y-2">
                      <p className="text-xs text-slate-400">
                        Ask why a step works, request an alternative analogy, or probe a tricky edge
                        case:
                      </p>
                      {(lesson.suggestedFollowUps.length > 0
                        ? lesson.suggestedFollowUps
                        : [
                            "Explain the core intuition in simpler terms",
                            "Show another worked example step-by-step",
                            "What common exam question tests this?",
                          ]
                      ).map((s, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => handleAskFollowUp(s)}
                          className="w-full text-left px-3 py-2 text-xs text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  ) : (
                    messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-lg p-3 text-xs leading-relaxed ${
                          m.role === "user"
                            ? "bg-[#0B132B] text-white ml-6"
                            : "bg-slate-50 border border-slate-200 text-slate-800 mr-2"
                        }`}
                      >
                        {m.role === "assistant" ? (
                          <>
                            <MarkdownRenderer content={m.content} />
                            {m.citedPages && (
                              <p className="mt-2 pt-1.5 border-t border-slate-200 text-[10px] font-mono text-[#2563EB]">
                                Document refs: {m.citedPages}
                              </p>
                            )}
                          </>
                        ) : (
                          <p>{m.content}</p>
                        )}
                      </div>
                    ))
                  )}
                  {sendingFollowUp && (
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
                      Thinking with lesson context...
                    </div>
                  )}
                  <div ref={followUpEndRef} />
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAskFollowUp();
                  }}
                  className="p-3 border-t border-slate-100 flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={followUpText}
                    onChange={(e) => setFollowUpText(e.target.value)}
                    placeholder="Ask a follow-up question..."
                    className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                  />
                  <button
                    type="submit"
                    disabled={sendingFollowUp || !followUpText.trim()}
                    className="p-2 text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-50"
                    aria-label="Send follow-up question"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </aside>
            </div>
          )}
        </>
      )}

      {/* Saved Lessons Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-[#060B19]/60" onClick={() => setDrawerOpen(false)} />
          <aside className="relative w-80 max-w-[85vw] h-full bg-white shadow-2xl z-10 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B132B]">Learning History</h3>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="text-slate-400 hover:text-[#0B132B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {sessions.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-8">No saved lessons yet.</p>
              ) : (
                sessions.map((ses) => {
                  const active = activeSession?.id === ses.id;
                  return (
                    <div
                      key={ses.id}
                      className={`rounded-lg border p-3 ${
                        active
                          ? "bg-[#0B132B] text-white border-[#0B132B]"
                          : "bg-white text-[#0B132B] border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={async () => {
                          await openSession(ses);
                          setDrawerOpen(false);
                        }}
                        className="w-full text-left"
                      >
                        <p className="text-xs font-bold line-clamp-2">{ses.title}</p>
                        <p className={`text-[11px] mt-1 ${active ? "text-slate-300" : "text-slate-500"}`}>
                          {ses.discipline} • {ses.level}
                        </p>
                        <div className="flex items-center justify-between mt-1.5 text-[11px] tabular-nums">
                          <span className={active ? "text-slate-300" : "text-slate-400"}>
                            Mastery: {ses.masteryScore || 0}%
                          </span>
                          <span className={active ? "text-slate-300" : "text-slate-400"}>
                            {ses.quizAttemptsCount || 0} quizzes
                          </span>
                        </div>
                      </button>
                      <div className="flex justify-end mt-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteSession(ses)}
                          className={`p-1 rounded ${
                            active
                              ? "text-slate-400 hover:text-red-300"
                              : "text-slate-400 hover:text-red-600"
                          }`}
                          title="Delete lesson"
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
    </div>
  );
};
