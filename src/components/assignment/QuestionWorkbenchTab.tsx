import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  Edit3,
  GitCompareArrows,
  Lightbulb,
  Loader2,
  Play,
  RefreshCw,
  Save,
  Send,
  Sparkles,
} from "lucide-react";
import {
  AssignmentFollowup,
  AssignmentQuestion,
  AssignmentRecord,
} from "../../types/assignment";
import {
  sendAssignmentFollowup,
  solveAssignmentQuestion,
} from "../../lib/assignmentApi";
import {
  addAssignmentFollowup,
  updateAssignmentMeta,
  updateAssignmentQuestion,
} from "../../lib/assignmentFirestore";
import { createSavedFile } from "../../lib/firestore";
import { sanitizeSvgForDisplay } from "../../lib/assignmentExport";
import { formatReadableFirestoreError } from "../../lib/firebase";
import { useNotification } from "../../contexts/NotificationContext";
import { MarkdownRenderer } from "../MarkdownRenderer";
import { SavedFile } from "../../types/academic";

interface QuestionWorkbenchTabProps {
  assignment: AssignmentRecord;
  questions: AssignmentQuestion[];
  followups: AssignmentFollowup[];
  onQuestionsChange: (questions: AssignmentQuestion[]) => void;
  onAssignmentChange: (a: AssignmentRecord) => void;
  onFollowupAdded: (msg: AssignmentFollowup) => void;
  onFileSaved: (file: SavedFile) => void;
  onOpenEditor: () => void;
}

export const QuestionWorkbenchTab: React.FC<QuestionWorkbenchTabProps> = ({
  assignment,
  questions,
  followups,
  onQuestionsChange,
  onAssignmentChange,
  onFollowupAdded,
  onFileSaved,
  onOpenEditor,
}) => {
  const { notify } = useNotification();
  const [activeId, setActiveId] = useState<string>(questions[0]?.id || "");
  const [subTab, setSubTab] = useState<"solution" | "simplify" | "alternatives">("solution");
  const [solvingId, setSolvingId] = useState<string | null>(null);
  const [solvingAll, setSolvingAll] = useState(false);

  const [editing, setEditing] = useState(false);
  const [draftEdit, setDraftEdit] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [followupText, setFollowupText] = useState("");
  const [sendingFollowup, setSendingFollowup] = useState(false);

  const activeQuestion = useMemo(
    () => questions.find((q) => q.id === activeId) || questions[0] || null,
    [questions, activeId]
  );

  const questionFollowups = useMemo(
    () => (activeQuestion ? followups.filter((f) => f.questionId === activeQuestion.id) : []),
    [followups, activeQuestion]
  );

  const solvedCount = questions.filter((q) => q.status === "solved").length;

  const runActionOnQuestion = async (
    q: AssignmentQuestion,
    mode: "solve" | "simplify" | "alternatives" | "regenerate"
  ) => {
    setSolvingId(q.id);
    try {
      const res = await solveAssignmentQuestion({
        label: q.label,
        promptText: q.promptText,
        subject: assignment.subject,
        academicLevel: assignment.academicLevel,
        responseDepth: assignment.responseDepth,
        citationStyle: assignment.citationStyle,
        contextText: assignment.extractedText.slice(0, 12000),
        mode,
      });

      if (res.mode === "simplify") {
        await updateAssignmentQuestion(assignment.id, q.id, {
          simplerExplanation: res.markdown,
        });
        onQuestionsChange(
          questions.map((item) =>
            item.id === q.id ? { ...item, simplerExplanation: res.markdown } : item
          )
        );
        setSubTab("simplify");
        notify("Plain-language explanation generated.", "success");
      } else if (res.mode === "alternatives") {
        await updateAssignmentQuestion(assignment.id, q.id, {
          alternativeMethods: res.markdown,
        });
        onQuestionsChange(
          questions.map((item) =>
            item.id === q.id ? { ...item, alternativeMethods: res.markdown } : item
          )
        );
        setSubTab("alternatives");
        notify("Alternative methods comparison ready.", "success");
      } else if (res.mode === "solve" || res.mode === "regenerate") {
        const nextQuestions = questions.map((item) =>
          item.id === q.id
            ? {
                ...item,
                status: "solved" as const,
                solutionMarkdown: res.fullMarkdown,
                editedMarkdown: "",
                diagramSvg: res.diagramSvg || "",
                referencesText: res.referencesText || "",
                model: res.model,
              }
            : item
        );
        const newSolved = nextQuestions.filter((item) => item.status === "solved").length;

        await updateAssignmentQuestion(assignment.id, q.id, {
          status: "solved",
          solutionMarkdown: res.fullMarkdown,
          editedMarkdown: "",
          diagramSvg: res.diagramSvg || "",
          referencesText: res.referencesText || "",
          model: res.model,
        });
        await updateAssignmentMeta(assignment.id, { solvedCount: newSolved });

        onQuestionsChange(nextQuestions);
        onAssignmentChange({ ...assignment, solvedCount: newSolved });
        setSubTab("solution");
        setEditing(false);
        notify(
          mode === "regenerate" ? "Fresh explanation generated." : `${q.label} solved.`,
          "success"
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not process question.", "error");
    } finally {
      setSolvingId(null);
    }
  };

  const handleSolveAllPending = async () => {
    const pending = questions.filter((q) => q.status !== "solved");
    if (pending.length === 0) {
      notify("All questions are already solved.", "info");
      return;
    }
    setSolvingAll(true);
    let working = [...questions];
    try {
      for (const q of pending) {
        setActiveId(q.id);
        setSolvingId(q.id);
        const res = await solveAssignmentQuestion({
          label: q.label,
          promptText: q.promptText,
          subject: assignment.subject,
          academicLevel: assignment.academicLevel,
          responseDepth: assignment.responseDepth,
          citationStyle: assignment.citationStyle,
          contextText: assignment.extractedText.slice(0, 12000),
          mode: "solve",
        });
        if (res.mode === "solve" || res.mode === "regenerate") {
          await updateAssignmentQuestion(assignment.id, q.id, {
            status: "solved",
            solutionMarkdown: res.fullMarkdown,
            editedMarkdown: "",
            diagramSvg: res.diagramSvg || "",
            referencesText: res.referencesText || "",
            model: res.model,
          });
          working = working.map((item) =>
            item.id === q.id
              ? {
                  ...item,
                  status: "solved",
                  solutionMarkdown: res.fullMarkdown,
                  editedMarkdown: "",
                  diagramSvg: res.diagramSvg || "",
                  referencesText: res.referencesText || "",
                  model: res.model,
                }
              : item
          );
          onQuestionsChange(working);
          const count = working.filter((item) => item.status === "solved").length;
          await updateAssignmentMeta(assignment.id, { solvedCount: count });
          onAssignmentChange({ ...assignment, solvedCount: count });
        }
      }
      notify(`Completed all ${pending.length} pending question(s).`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Batch solving stopped early.", "error");
    } finally {
      setSolvingAll(false);
      setSolvingId(null);
    }
  };

  const handleSaveEdit = async () => {
    if (!activeQuestion) return;
    setSavingEdit(true);
    try {
      await updateAssignmentQuestion(assignment.id, activeQuestion.id, {
        editedMarkdown: draftEdit,
      });
      onQuestionsChange(
        questions.map((item) =>
          item.id === activeQuestion.id ? { ...item, editedMarkdown: draftEdit } : item
        )
      );
      setEditing(false);
      notify("Edited answer saved.", "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveToSavedFiles = async () => {
    if (!activeQuestion) return;
    const content = activeQuestion.editedMarkdown || activeQuestion.solutionMarkdown;
    if (!content) return;
    try {
      const saved = await createSavedFile({
        name: `${assignment.title.slice(0, 32)}_${activeQuestion.label}.md`.replace(/\s+/g, "_"),
        fileType: "markdown",
        mimeType: "text/markdown",
        contentText: `# ${activeQuestion.label}: ${activeQuestion.promptText}\n\n${content}`,
        studio: "assignment",
        projectId: assignment.projectId,
      });
      onFileSaved(saved);
      notify(`Saved "${saved.name}" to Saved Files.`, "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  const handleSendFollowup = async () => {
    if (!activeQuestion || !followupText.trim() || sendingFollowup) return;
    const text = followupText.trim();
    setFollowupText("");
    setSendingFollowup(true);
    try {
      const userMsg = await addAssignmentFollowup(assignment.id, {
        questionId: activeQuestion.id,
        role: "user",
        content: text,
        model: "user",
      });
      onFollowupAdded(userMsg);

      const historyPayload = questionFollowups.slice(-10).map((f) => ({
        role: f.role,
        content: f.content,
      }));

      const aiRes = await sendAssignmentFollowup({
        questionLabel: activeQuestion.label,
        questionText: activeQuestion.promptText,
        solutionText: activeQuestion.editedMarkdown || activeQuestion.solutionMarkdown,
        subject: assignment.subject,
        academicLevel: assignment.academicLevel,
        responseDepth: assignment.responseDepth,
        history: historyPayload,
        prompt: text,
      });

      const assistantMsg = await addAssignmentFollowup(assignment.id, {
        questionId: activeQuestion.id,
        role: "assistant",
        content: aiRes.text,
        model: aiRes.model,
      });
      onFollowupAdded(assistantMsg);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Follow-up failed.", "error");
    } finally {
      setSendingFollowup(false);
    }
  };

  if (!activeQuestion) {
    return (
      <div className="py-12 text-center text-sm text-slate-500">
        No questions found in this assignment.
      </div>
    );
  }

  const displayedMarkdown =
    subTab === "solution"
      ? activeQuestion.editedMarkdown || activeQuestion.solutionMarkdown
      : subTab === "simplify"
      ? activeQuestion.simplerExplanation
      : activeQuestion.alternativeMethods;

  const safeSvg = sanitizeSvgForDisplay(activeQuestion.diagramSvg);
  const busy = solvingId === activeQuestion.id;

  return (
    <div className="grid lg:grid-cols-12 gap-5 items-start">
      {/* Left: Question Selector Sidebar */}
      <div className="lg:col-span-4 xl:col-span-3 rounded-xl bg-white border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-[#F8FAFC]">
          <div className="flex items-center justify-between text-xs text-slate-600 mb-2">
            <span className="font-semibold text-[#0B132B]">Questions</span>
            <span className="tabular-nums">
              {solvedCount} / {questions.length} solved
            </span>
          </div>
          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#2563EB] transition-all duration-300"
              style={{
                width: `${questions.length ? (solvedCount / questions.length) * 100 : 0}%`,
              }}
            />
          </div>
          <button
            type="button"
            disabled={solvingAll || solvedCount === questions.length}
            onClick={handleSolveAllPending}
            className="mt-3 w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] disabled:bg-slate-300 rounded-lg transition-colors"
          >
            {solvingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            {solvingAll ? "Solving Assignment..." : "Solve All Pending"}
          </button>
        </div>

        <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
          {questions.map((q) => {
            const isActive = q.id === activeQuestion.id;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => {
                  setActiveId(q.id);
                  setEditing(false);
                  setSubTab("solution");
                }}
                className={`w-full px-4 py-3 text-left transition-colors flex items-start justify-between gap-2 ${
                  isActive ? "bg-[#2563EB]/8" : "hover:bg-slate-50"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#0B132B]">{q.label}</span>
                    {q.status === "solved" && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    )}
                    {solvingId === q.id && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB] shrink-0" />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600 line-clamp-2">{q.promptText}</p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="p-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onOpenEditor}
            className="w-full py-2 text-xs font-semibold text-[#2563EB] hover:bg-blue-50 rounded-lg transition-colors"
          >
            Compile &amp; Export Document
          </button>
        </div>
      </div>

      {/* Right: Question Workspace */}
      <div className="lg:col-span-8 xl:col-span-9 space-y-5">
        {/* Question Card & Action Toolbar */}
        <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              {activeQuestion.label} · {activeQuestion.topic || assignment.subject} ·{" "}
              {assignment.academicLevel} · {assignment.responseDepth}
            </span>
          </div>
          <p className="text-sm sm:text-base font-medium text-[#0B132B] leading-relaxed whitespace-pre-wrap">
            {activeQuestion.promptText}
          </p>

          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
            {activeQuestion.status !== "solved" ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => runActionOnQuestion(activeQuestion, "solve")}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 disabled:bg-slate-300 rounded-lg"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Solve Question
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runActionOnQuestion(activeQuestion, "regenerate")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0B132B] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
                  Regenerate
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runActionOnQuestion(activeQuestion, "simplify")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0B132B] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  <Lightbulb className="w-3.5 h-3.5 text-amber-600" />
                  Explain Simply
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runActionOnQuestion(activeQuestion, "alternatives")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0B132B] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  <GitCompareArrows className="w-3.5 h-3.5 text-[#6D28D9]" />
                  Compare Methods
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftEdit(activeQuestion.editedMarkdown || activeQuestion.solutionMarkdown);
                    setSubTab("solution");
                    setEditing((v) => !v);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0B132B] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  {editing ? "Cancel Edit" : "Edit Answer"}
                </button>
                <button
                  type="button"
                  onClick={handleSaveToSavedFiles}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#2563EB] hover:bg-blue-50 rounded-lg"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save to Files
                </button>
              </>
            )}
          </div>
        </div>

        {/* Solution / Simplify / Alternatives Tabs */}
        <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-4 py-2 border-b border-slate-200 bg-[#F8FAFC] flex items-center gap-1.5 overflow-x-auto">
            {(
              [
                { id: "solution", label: "Structured Solution" },
                { id: "simplify", label: "Simpler Explanation" },
                { id: "alternatives", label: "Alternative Methods" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSubTab(tab.id);
                  setEditing(false);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  subTab === tab.id
                    ? "bg-[#0B132B] text-white"
                    : "text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-5 sm:p-6">
            {busy && !editing ? (
              <div className="py-12 flex items-center justify-center gap-2.5 text-sm text-slate-600">
                <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
                <span>Working through {activeQuestion.label}...</span>
              </div>
            ) : editing && subTab === "solution" ? (
              <div className="space-y-3">
                <textarea
                  rows={14}
                  value={draftEdit}
                  onChange={(e) => setDraftEdit(e.target.value)}
                  className="w-full p-4 font-mono text-xs leading-relaxed text-[#0B132B] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={handleSaveEdit}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
                  >
                    {savingEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Save Edited Answer
                  </button>
                </div>
              </div>
            ) : displayedMarkdown ? (
              <div className="space-y-6">
                {subTab === "solution" && safeSvg && (
                  <div className="rounded-lg border border-slate-200 bg-white p-4">
                    <p className="text-xs font-semibold text-slate-500 mb-3">
                      Conceptual Diagram
                    </p>
                    <div
                      className="w-full overflow-x-auto flex justify-center [&>svg]:max-w-full [&>svg]:h-auto"
                      dangerouslySetInnerHTML={{ __html: safeSvg }}
                    />
                  </div>
                )}
                <MarkdownRenderer content={displayedMarkdown} />
              </div>
            ) : (
              <div className="py-10 text-center space-y-3">
                <p className="text-sm text-slate-600">
                  {subTab === "solution"
                    ? "Click Solve Question above to generate a step-by-step explanation, formulas, verification example, and study pointers."
                    : subTab === "simplify"
                    ? "No simpler explanation generated yet."
                    : "No alternative methods comparison generated yet."}
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runActionOnQuestion(
                      activeQuestion,
                      subTab === "solution"
                        ? "solve"
                        : subTab === "simplify"
                        ? "simplify"
                        : "alternatives"
                    )
                  }
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
                >
                  {subTab === "solution"
                    ? "Generate Structured Solution"
                    : subTab === "simplify"
                    ? "Generate Simpler Explanation"
                    : "Compare Alternative Methods"}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Follow-Up Tutor Chat */}
        <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-[#0B132B]">
              Follow-Up Tutor Q&amp;A ({activeQuestion.label})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ask why a step works, test your own attempt, or request hints before checking the
              final answer.
            </p>
          </div>

          {questionFollowups.length > 0 && (
            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {questionFollowups.map((msg) => (
                <div
                  key={msg.id}
                  className={msg.role === "user" ? "flex justify-end" : "flex justify-start"}
                >
                  {msg.role === "user" ? (
                    <div className="max-w-[85%] rounded-lg bg-[#0B132B] text-white px-3.5 py-2 text-sm">
                      {msg.content}
                    </div>
                  ) : (
                    <div className="w-full rounded-lg bg-[#F8FAFC] border border-slate-200 px-4 py-3 text-sm">
                      <MarkdownRenderer content={msg.content} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={followupText}
              onChange={(e) => setFollowupText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSendFollowup();
                }
              }}
              placeholder={`Ask a follow-up question about ${activeQuestion.label}...`}
              className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
            />
            <button
              type="button"
              disabled={!followupText.trim() || sendingFollowup}
              onClick={handleSendFollowup}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] disabled:bg-slate-300 rounded-lg whitespace-nowrap"
            >
              {sendingFollowup ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              Ask
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
