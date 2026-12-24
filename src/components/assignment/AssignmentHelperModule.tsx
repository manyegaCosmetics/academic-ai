import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  FileText,
  Loader2,
  Trash2,
} from "lucide-react";
import {
  AcademicProject,
  SavedFile,
  UserProfile,
  UserSettings,
} from "../../types/academic";
import {
  AssignmentFollowup,
  AssignmentQuestion,
  AssignmentRecord,
  AssignmentSourceType,
} from "../../types/assignment";
import {
  createAssignmentWithQuestions,
  deleteAssignment,
  listAssignmentFollowups,
  listAssignmentQuestions,
  listAssignments,
} from "../../lib/assignmentFirestore";
import { formatReadableFirestoreError } from "../../lib/firebase";
import { useNotification } from "../../contexts/NotificationContext";
import { ImportExtractTab } from "./ImportExtractTab";
import { QuestionWorkbenchTab } from "./QuestionWorkbenchTab";
import { DocumentEditorTab } from "./DocumentEditorTab";

interface AssignmentHelperModuleProps {
  projects: AcademicProject[];
  profile: UserProfile | null;
  settings: UserSettings | null;
  onFileSaved: (file: SavedFile) => void;
}

type HelperTab = "import" | "workbench" | "editor" | "saved";

export const AssignmentHelperModule: React.FC<AssignmentHelperModuleProps> = ({
  projects,
  profile,
  settings,
  onFileSaved,
}) => {
  const { notify, confirm } = useNotification();

  const [tab, setTab] = useState<HelperTab>("import");
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  const [activeAssignment, setActiveAssignment] = useState<AssignmentRecord | null>(null);
  const [activeQuestions, setActiveQuestions] = useState<AssignmentQuestion[]>([]);
  const [activeFollowups, setActiveFollowups] = useState<AssignmentFollowup[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const refreshAssignments = useCallback(async () => {
    setLoadingList(true);
    try {
      const list = await listAssignments();
      setAssignments(list);
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    } finally {
      setLoadingList(false);
    }
  }, [notify]);

  useEffect(() => {
    refreshAssignments();
  }, [refreshAssignments]);

  const openAssignment = async (rec: AssignmentRecord) => {
    setActiveAssignment(rec);
    setLoadingDetail(true);
    try {
      const [qs, fus] = await Promise.all([
        listAssignmentQuestions(rec.id),
        listAssignmentFollowups(rec.id),
      ]);
      setActiveQuestions(qs);
      setActiveFollowups(fus);
      setTab("workbench");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleCreateAssignment = async (payload: {
    projectId: string;
    title: string;
    subject: string;
    academicLevel: AssignmentRecord["academicLevel"];
    responseDepth: AssignmentRecord["responseDepth"];
    citationStyle: AssignmentRecord["citationStyle"];
    sourceFileName: string;
    sourceFileType: AssignmentSourceType;
    extractedText: string;
    questions: { label: string; promptText: string; topic: string }[];
  }) => {
    try {
      const { assignment, questions } = await createAssignmentWithQuestions(payload);
      setAssignments((prev) => [assignment, ...prev]);
      setActiveAssignment(assignment);
      setActiveQuestions(questions);
      setActiveFollowups([]);
      setTab("workbench");
      notify(
        `Saved "${assignment.title}" with ${questions.length} question(s).`,
        "success"
      );
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  const handleDeleteAssignment = async (rec: AssignmentRecord) => {
    const ok = await confirm({
      title: "Delete assignment?",
      description: `Permanently delete "${rec.title}" along with all extracted questions, answers, and follow-up chats?`,
      confirmLabel: "Delete Assignment",
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteAssignment(rec.id);
      setAssignments((prev) => prev.filter((a) => a.id !== rec.id));
      if (activeAssignment?.id === rec.id) {
        setActiveAssignment(null);
        setActiveQuestions([]);
        setActiveFollowups([]);
        setTab("saved");
      }
      notify("Assignment deleted.", "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  const updateAssignmentInList = (updated: AssignmentRecord) => {
    setActiveAssignment(updated);
    setAssignments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-[#0B132B] tracking-tight">
            Assignment Helper
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload PDF, DOCX, or worksheet images, extract individual questions, learn with
            step-by-step explanations and diagrams, edit, and export to PDF or Word.
          </p>
        </div>

        {activeAssignment && (
          <p className="text-xs text-slate-500 truncate max-w-xs">
            Active: <strong className="text-[#0B132B]">{activeAssignment.title}</strong>
          </p>
        )}
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg overflow-x-auto w-fit max-w-full">
        {(
          [
            { id: "import", label: "Import & Extract", disabled: false },
            { id: "workbench", label: "Question Workbench", disabled: !activeAssignment },
            { id: "editor", label: "Document Editor & Export", disabled: !activeAssignment },
            { id: "saved", label: `Saved Assignments (${assignments.length})`, disabled: false },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={item.disabled}
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
              tab === item.id
                ? "bg-white text-[#0B132B] shadow-sm"
                : "text-slate-600 hover:text-[#0B132B]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {loadingDetail ? (
        <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
          <span>Loading assignment workspace...</span>
        </div>
      ) : tab === "import" ? (
        <ImportExtractTab
          projects={projects}
          defaultLevel={profile?.academicLevel || "Undergraduate"}
          defaultDepth={settings?.responseDepth || "balanced"}
          defaultCitation={settings?.defaultCitation || profile?.preferredCitation || "APA 7"}
          onCreateAssignment={handleCreateAssignment}
        />
      ) : tab === "workbench" && activeAssignment ? (
        <QuestionWorkbenchTab
          assignment={activeAssignment}
          questions={activeQuestions}
          followups={activeFollowups}
          onQuestionsChange={setActiveQuestions}
          onAssignmentChange={updateAssignmentInList}
          onFollowupAdded={(m) => setActiveFollowups((prev) => [...prev, m])}
          onFileSaved={onFileSaved}
          onOpenEditor={() => setTab("editor")}
        />
      ) : tab === "editor" && activeAssignment ? (
        <DocumentEditorTab
          assignment={activeAssignment}
          questions={activeQuestions}
          onAssignmentChange={updateAssignmentInList}
        />
      ) : (
        <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          {loadingList ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-14 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : assignments.length === 0 ? (
            <div className="py-16 px-6 text-center">
              <BookOpen className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-[#0B132B]">No saved assignments yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Upload a document or paste questions in Import &amp; Extract to create your first
                assignment.
              </p>
              <button
                type="button"
                onClick={() => setTab("import")}
                className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
              >
                Import First Assignment
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {assignments.map((rec) => (
                <div
                  key={rec.id}
                  className="px-5 py-4 hover:bg-slate-50 transition-colors flex items-center justify-between gap-4"
                >
                  <button
                    type="button"
                    onClick={() => openAssignment(rec)}
                    className="flex items-start gap-3 min-w-0 flex-1 text-left"
                  >
                    <FileText className="w-4 h-4 text-[#2563EB] shrink-0 mt-1" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0B132B] truncate">{rec.title}</p>
                      <p className="mt-0.5 text-xs text-slate-500 truncate">
                        {rec.subject} · {rec.academicLevel} ·{" "}
                        <span className="tabular-nums">
                          {rec.solvedCount}/{rec.questionCount} solved
                        </span>{" "}
                        · {rec.sourceFileName}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openAssignment(rec)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-50 rounded-md"
                    >
                      Open
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAssignment(rec)}
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                      aria-label={`Delete ${rec.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
