import React, { useEffect, useState } from "react";
import { Download, Eye, FileText, Loader2, RefreshCw, Save } from "lucide-react";
import { AssignmentQuestion, AssignmentRecord } from "../../types/assignment";
import {
  buildUnifiedDraftMarkdown,
  exportAssignmentToDocx,
  exportAssignmentToMarkdown,
  exportAssignmentToPdf,
} from "../../lib/assignmentExport";
import { updateAssignmentMeta } from "../../lib/assignmentFirestore";
import { formatReadableFirestoreError } from "../../lib/firebase";
import { useNotification } from "../../contexts/NotificationContext";
import { MarkdownRenderer } from "../MarkdownRenderer";

interface DocumentEditorTabProps {
  assignment: AssignmentRecord;
  questions: AssignmentQuestion[];
  onAssignmentChange: (a: AssignmentRecord) => void;
}

export const DocumentEditorTab: React.FC<DocumentEditorTabProps> = ({
  assignment,
  questions,
  onAssignmentChange,
}) => {
  const { notify, confirm } = useNotification();
  const [draft, setDraft] = useState("");
  const [mode, setMode] = useState<"split" | "edit" | "preview">("split");
  const [saving, setSaving] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);

  useEffect(() => {
    if (assignment.documentDraft && assignment.documentDraft.trim()) {
      setDraft(assignment.documentDraft);
    } else {
      setDraft(buildUnifiedDraftMarkdown(assignment, questions));
    }
  }, [assignment.id]);

  const handleRebuild = async () => {
    const ok = await confirm({
      title: "Rebuild draft from solved questions?",
      description:
        "This replaces the current editor text with the latest compiled version of all extracted questions and their saved/edited answers.",
      confirmLabel: "Rebuild Draft",
    });
    if (!ok) return;
    setDraft(buildUnifiedDraftMarkdown(assignment, questions));
    notify("Draft rebuilt from current question solutions.", "info");
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateAssignmentMeta(assignment.id, { documentDraft: draft });
      onAssignmentChange({ ...assignment, documentDraft: draft });
      notify("Assignment draft saved to cloud.", "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleExportPdf = () => {
    try {
      exportAssignmentToPdf(assignment, draft);
      notify("PDF exported successfully.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "PDF export failed.", "error");
    }
  };

  const handleExportDocx = async () => {
    setExportingDocx(true);
    try {
      await exportAssignmentToDocx(assignment, draft);
      notify("Word (.docx) document exported successfully.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "DOCX export failed.", "error");
    } finally {
      setExportingDocx(false);
    }
  };

  const wordCount = draft.trim() ? draft.trim().split(/\s+/).length : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFC] border border-slate-200 rounded-xl p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-white border border-slate-200 p-0.5">
            {(["edit", "split", "preview"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                  mode === m
                    ? "bg-[#0B132B] text-white"
                    : "text-slate-600 hover:text-[#0B132B]"
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleRebuild}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Rebuild from Solutions
          </button>

          <span className="text-xs text-slate-500 tabular-nums pl-1">
            {wordCount.toLocaleString()} words
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B132B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save Draft
          </button>

          <button
            type="button"
            onClick={() => exportAssignmentToMarkdown(assignment, draft)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
          >
            <FileText className="w-3.5 h-3.5" />
            .MD
          </button>

          <button
            type="button"
            disabled={exportingDocx}
            onClick={handleExportDocx}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg disabled:opacity-60"
          >
            {exportingDocx ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            Export Word (.docx)
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg"
          >
            <Download className="w-3.5 h-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      <div
        className={`grid gap-4 ${
          mode === "split" ? "lg:grid-cols-2" : "grid-cols-1"
        }`}
      >
        {(mode === "edit" || mode === "split") && (
          <div className="rounded-xl bg-white border border-slate-200 overflow-hidden flex flex-col">
            <div className="px-4 py-2 border-b border-slate-100 bg-[#F8FAFC] text-xs font-semibold text-slate-600">
              Markdown Document Editor
            </div>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={24}
              className="flex-1 w-full p-4 font-mono text-xs leading-relaxed text-[#0B132B] focus:outline-none resize-y"
            />
          </div>
        )}

        {(mode === "preview" || mode === "split") && (
          <div className="rounded-xl bg-white border border-slate-200 overflow-hidden flex flex-col">
            <div className="px-4 py-2 border-b border-slate-100 bg-[#F8FAFC] text-xs font-semibold text-slate-600 flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5" />
              Formatted Preview
            </div>
            <div className="p-5 overflow-y-auto max-h-[640px]">
              <MarkdownRenderer content={draft} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
