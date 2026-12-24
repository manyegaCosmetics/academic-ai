import React, { useRef, useState } from "react";
import {
  FileText,
  FileUp,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  ACADEMIC_LEVELS,
  AcademicLevel,
  AcademicProject,
  CITATION_STYLES,
  CitationStyle,
  ResponseDepth,
} from "../../types/academic";
import {
  ASSIGNMENT_SUBJECTS,
  AssignmentSourceType,
} from "../../types/assignment";
import { prepareUploadedDocument, PreparedDocumentPayload } from "../../lib/documentParser";
import { extractAssignmentQuestions } from "../../lib/assignmentApi";
import { useNotification } from "../../contexts/NotificationContext";

interface DraftQuestion {
  id: string;
  label: string;
  promptText: string;
  topic: string;
}

interface ImportExtractTabProps {
  projects: AcademicProject[];
  defaultLevel: AcademicLevel;
  defaultDepth: ResponseDepth;
  defaultCitation: CitationStyle;
  onCreateAssignment: (payload: {
    projectId: string;
    title: string;
    subject: string;
    academicLevel: AcademicLevel;
    responseDepth: ResponseDepth;
    citationStyle: CitationStyle;
    sourceFileName: string;
    sourceFileType: AssignmentSourceType;
    extractedText: string;
    questions: { label: string; promptText: string; topic: string }[];
  }) => Promise<void>;
}

export const ImportExtractTab: React.FC<ImportExtractTabProps> = ({
  projects,
  defaultLevel,
  defaultDepth,
  defaultCitation,
  onCreateAssignment,
}) => {
  const { notify } = useNotification();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [preparedDoc, setPreparedDoc] = useState<PreparedDocumentPayload | null>(null);
  const [pastedText, setPastedText] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [creating, setCreating] = useState(false);

  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState<string>("General Studies");
  const [academicLevel, setAcademicLevel] = useState<AcademicLevel>(defaultLevel);
  const [responseDepth, setResponseDepth] = useState<ResponseDepth>(defaultDepth);
  const [citationStyle, setCitationStyle] = useState<CitationStyle>(defaultCitation);
  const [projectId, setProjectId] = useState<string>("");

  const [extractedText, setExtractedText] = useState("");
  const [questions, setQuestions] = useState<DraftQuestion[]>([]);
  const [step, setStep] = useState<"input" | "review">("input");

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    try {
      const prep = await prepareUploadedDocument(file);
      setPreparedDoc(prep);
      if (prep.text) {
        setPastedText(prep.text);
      }
      if (!title) {
        setTitle(file.name.replace(/\.[^.]+$/, ""));
      }
      notify(`Loaded "${file.name}" (${(file.size / 1024).toFixed(0)} KB).`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not load file.", "error");
    }
  };

  const handleExtract = async () => {
    if (!preparedDoc && !pastedText.trim()) {
      notify("Upload a document or paste your assignment questions first.", "info");
      return;
    }

    setExtracting(true);
    try {
      const res = await extractAssignmentQuestions({
        fileName: preparedDoc?.fileName || "Direct Input",
        text: preparedDoc?.fileData ? undefined : pastedText || preparedDoc?.text,
        fileData: preparedDoc?.fileData,
        mimeType: preparedDoc?.fileData ? preparedDoc.mimeType : undefined,
      });

      setTitle(title.trim() || res.suggestedTitle);
      setSubject(
        ASSIGNMENT_SUBJECTS.includes(res.suggestedSubject as (typeof ASSIGNMENT_SUBJECTS)[number])
          ? res.suggestedSubject
          : "General Studies"
      );
      setExtractedText(res.extractedText);
      setQuestions(
        res.questions.map((q, idx) => ({
          id: `draft_${Date.now()}_${idx}`,
          label: q.label,
          promptText: q.promptText,
          topic: q.topic,
        }))
      );
      setStep("review");
      notify(`Detected ${res.questions.length} question(s). Review before starting.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Extraction failed.", "error");
    } finally {
      setExtracting(false);
    }
  };

  const handleAddQuestion = () => {
    setQuestions((prev) => [
      ...prev,
      {
        id: `draft_${Date.now()}`,
        label: `Q${prev.length + 1}`,
        promptText: "",
        topic: subject,
      },
    ]);
  };

  const handleConfirmCreate = async () => {
    const validQuestions = questions.filter((q) => q.promptText.trim().length > 0);
    if (validQuestions.length === 0) {
      notify("Keep at least one question before creating the assignment.", "error");
      return;
    }
    setCreating(true);
    try {
      await onCreateAssignment({
        projectId,
        title: title.trim() || "Untitled Assignment",
        subject,
        academicLevel,
        responseDepth,
        citationStyle,
        sourceFileName: preparedDoc?.fileName || "Direct Input",
        sourceFileType: preparedDoc?.sourceFileType || "text",
        extractedText: extractedText || pastedText,
        questions: validQuestions.map(({ label, promptText, topic }) => ({
          label: label.trim() || "Q",
          promptText: promptText.trim(),
          topic: topic.trim() || subject,
        })),
      });
    } finally {
      setCreating(false);
    }
  };

  if (step === "review") {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-bold text-[#0B132B]">
              Review Extracted Questions ({questions.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Edit wording, remove duplicates, or add missing sub-questions before saving.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setStep("input")}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Back to Input
            </button>
            <button
              type="button"
              disabled={creating}
              onClick={handleConfirmCreate}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg disabled:opacity-60"
            >
              {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Assignment &amp; Open Workbench
            </button>
          </div>
        </div>

        {/* Assignment Metadata */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#F8FAFC] border border-slate-200 rounded-xl p-4">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Assignment Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Subject</label>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
            >
              {ASSIGNMENT_SUBJECTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Link Project
            </label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
            >
              <option value="">No project linked</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Editable Question List */}
        <div className="space-y-3">
          {questions.map((q, idx) => (
            <div
              key={q.id}
              className="rounded-xl bg-white border border-slate-200 p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={q.label}
                    onChange={(e) =>
                      setQuestions((prev) =>
                        prev.map((item) =>
                          item.id === q.id ? { ...item, label: e.target.value } : item
                        )
                      )
                    }
                    className="w-24 px-2.5 py-1 text-xs font-semibold text-[#0B132B] bg-[#F8FAFC] border border-slate-300 rounded-md"
                  />
                  <input
                    type="text"
                    value={q.topic}
                    onChange={(e) =>
                      setQuestions((prev) =>
                        prev.map((item) =>
                          item.id === q.id ? { ...item, topic: e.target.value } : item
                        )
                      )
                    }
                    placeholder="Topic"
                    className="w-48 px-2.5 py-1 text-xs text-slate-600 bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setQuestions((prev) => prev.filter((item) => item.id !== q.id))}
                  className="p-1 text-slate-400 hover:text-rose-600"
                  aria-label={`Remove question ${idx + 1}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <textarea
                rows={3}
                value={q.promptText}
                onChange={(e) =>
                  setQuestions((prev) =>
                    prev.map((item) =>
                      item.id === q.id ? { ...item, promptText: e.target.value } : item
                    )
                  )
                }
                placeholder="Question prompt..."
                className="w-full px-3 py-2 text-sm text-[#0B132B] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
              />
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={handleAddQuestion}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B132B] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Question
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Settings Row */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#F8FAFC] border border-slate-200 rounded-xl p-4">
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Subject</label>
          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
          >
            {ASSIGNMENT_SUBJECTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">
            Academic Level
          </label>
          <select
            value={academicLevel}
            onChange={(e) => setAcademicLevel(e.target.value as AcademicLevel)}
            className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
          >
            {ACADEMIC_LEVELS.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">
            Response Depth
          </label>
          <select
            value={responseDepth}
            onChange={(e) => setResponseDepth(e.target.value as ResponseDepth)}
            className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
          >
            <option value="concise">Concise</option>
            <option value="balanced">Balanced</option>
            <option value="comprehensive">Comprehensive</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">
            Citation Style
          </label>
          <select
            value={citationStyle}
            onChange={(e) => setCitationStyle(e.target.value as CitationStyle)}
            className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
          >
            {CITATION_STYLES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Upload Dropzone */}
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.txt,.md,.tex,.csv"
          className="hidden"
          onChange={handleFileChange}
        />
        <FileUp className="w-8 h-8 text-[#2563EB] mx-auto mb-2.5" />
        <h3 className="text-base font-bold text-[#0B132B]">
          Upload an assignment document or worksheet photo
        </h3>
        <p className="mt-1 text-xs text-slate-500 max-w-lg mx-auto">
          Supports PDF (up to 10 MB, including scanned sheets), DOCX, PNG, JPG, WEBP, TXT, MD,
          and LaTeX (.tex).
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg transition-colors"
          >
            Choose File
          </button>
          {preparedDoc && (
            <div className="inline-flex items-center gap-2 text-xs text-slate-700 bg-slate-100 px-3 py-2 rounded-lg">
              <FileText className="w-3.5 h-3.5 text-[#2563EB]" />
              <span className="font-medium truncate max-w-[200px]">{preparedDoc.fileName}</span>
              <span className="text-slate-500 tabular-nums">
                ({(preparedDoc.sizeBytes / 1024).toFixed(0)} KB)
              </span>
              <button
                type="button"
                onClick={() => setPreparedDoc(null)}
                className="text-slate-400 hover:text-[#0B132B]"
                aria-label="Remove uploaded file"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Direct Paste Box */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label
            htmlFor="assignment-paste-input"
            className="text-sm font-semibold text-[#0B132B]"
          >
            Or type / paste assignment questions directly
          </label>
          <span className="text-xs text-slate-400 tabular-nums">
            {pastedText.length.toLocaleString()} chars
          </span>
        </div>
        <textarea
          id="assignment-paste-input"
          rows={7}
          value={pastedText}
          onChange={(e) => setPastedText(e.target.value)}
          placeholder="Example:&#10;1. Solve dy/dx + 2y = e^(-x) with y(0) = 1.&#10;2. Explain how market equilibrium shifts when a per-unit excise tax is imposed on producers.&#10;3. Derive the time complexity of merge sort using the Master Theorem."
          className="w-full px-4 py-3 text-sm text-[#0B132B] bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 resize-y"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <p className="text-xs text-slate-500">
          AI extracts text and splits individual questions so you can solve one at a time or the
          entire sheet.
        </p>
        <button
          type="button"
          disabled={extracting || (!preparedDoc && !pastedText.trim())}
          onClick={handleExtract}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap"
        >
          {extracting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          {extracting ? "Extracting Questions..." : "Extract & Detect Questions"}
        </button>
      </div>
    </div>
  );
};
