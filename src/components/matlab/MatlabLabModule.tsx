import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Code2,
  Database,
  Download,
  FileArchive,
  FileCode2,
  FileText,
  FolderOpen,
  History,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Play,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Terminal,
  Trash2,
  Undo2,
  Upload,
  Wand2,
  Wrench,
  X,
} from "lucide-react";
import { AcademicProject, SavedFile } from "../../types/academic";
import {
  MATLAB_CATEGORIES,
  MatlabAutoFixAttempt,
  MatlabDatasetAsset,
  MatlabExecutionResult,
  MatlabExecutionStatus,
  MatlabPlotFigure,
  MatlabProjectRecord,
  MatlabRunRecord,
  MatlabWorkspaceVariable,
} from "../../types/matlab";
import {
  autoFixMatlabScript,
  executeMatlabScript,
  fetchMatlabStatus,
  MatlabAssistMode,
  requestMatlabAssist,
} from "../../lib/matlabApi";
import {
  createMatlabProject,
  deleteMatlabProject,
  listMatlabProjects,
  listMatlabRuns,
  recordMatlabRun,
  sanitizeScriptName,
  updateMatlabProject,
} from "../../lib/matlabFirestore";
import {
  exportMatlabDocxReport,
  exportMatlabMFile,
  exportMatlabPdfReport,
  exportMatlabZipPackage,
  figureToPngBase64,
  MatlabExportContext,
} from "../../lib/matlabExport";
import { createSavedFile } from "../../lib/firestore";
import { prepareUploadedDocument, PreparedDocumentPayload } from "../../lib/documentParser";
import { formatReadableFirestoreError } from "../../lib/firebase";
import { useNotification } from "../../contexts/NotificationContext";
import { MarkdownRenderer } from "../MarkdownRenderer";
import { MatlabCodeEditor } from "./MatlabCodeEditor";

interface MatlabLabModuleProps {
  projects: AcademicProject[];
  onFileSaved: (file: SavedFile) => void;
}

type BottomTab = "console" | "figures" | "variables" | "history";
type AssistTab = "derivation" | "explanation" | "improvements";

const DEFAULT_SCRIPT_TEMPLATE = `%% Damped Harmonic Oscillator Response
% Edit this script or use the AI Assistant on the left to generate a new solution.

m = 1.0;        % mass (kg)
c = 0.6;        % damping coefficient (N*s/m)
k = 16.0;       % spring stiffness (N/m)

wn = sqrt(k / m);
zeta = c / (2 * sqrt(k * m));
fprintf('Natural frequency wn = %.4f rad/s\\n', wn);
fprintf('Damping ratio zeta   = %.4f\\n', zeta);

odefun = @(t, y) [y(2); -(c/m)*y(2) - (k/m)*y(1)];
[t, y] = ode45(odefun, [0 8], [1; 0]);

figure;
plot(t, y(:, 1), 'LineWidth', 1.8);
grid on;
xlabel('Time (s)');
ylabel('Displacement x(t) (m)');
title('Damped Harmonic Oscillator Step Response');
`;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimestamp(ts: unknown): string {
  if (!ts) return "Just now";
  if (ts instanceof Date) return ts.toLocaleString();
  if (typeof ts === "object" && ts !== null && "toDate" in ts && typeof (ts as { toDate: () => Date }).toDate === "function") {
    return (ts as { toDate: () => Date }).toDate().toLocaleString();
  }
  return "Saved";
}

function parseVariablesJson(json: string): MatlabWorkspaceVariable[] {
  try {
    const parsed = JSON.parse(json || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const MatlabLabModule: React.FC<MatlabLabModuleProps> = ({ projects, onFileSaved }) => {
  const { notify, confirm } = useNotification();

  // Engine status from backend
  const [engineStatus, setEngineStatus] = useState<MatlabExecutionStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);

  // Saved projects list
  const [savedProjects, setSavedProjects] = useState<MatlabProjectRecord[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Active workspace record
  const [activeId, setActiveId] = useState<string | null>(null);
  const [title, setTitle] = useState("Damped Harmonic Oscillator");
  const [scriptName, setScriptName] = useState("damped_oscillator.m");
  const [category, setCategory] = useState<string>(MATLAB_CATEGORIES[2]);
  const [linkedProjectId, setLinkedProjectId] = useState<string>("");
  const [description, setDescription] = useState("");
  const [code, setCode] = useState(DEFAULT_SCRIPT_TEMPLATE);
  const [mathDerivation, setMathDerivation] = useState("");
  const [explanation, setExplanation] = useState("");
  const [improvements, setImprovements] = useState("");
  const [compatibilityNotes, setCompatibilityNotes] = useState("");
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // AI Assistant state
  const [prompt, setPrompt] = useState("");
  const [attachedDoc, setAttachedDoc] = useState<PreparedDocumentPayload | null>(null);
  const [assistTab, setAssistTab] = useState<AssistTab>("derivation");
  const [assistingMode, setAssistingMode] = useState<MatlabAssistMode | null>(null);
  const [lastAiCode, setLastAiCode] = useState<string | null>(null);

  // Supporting datasets
  const [datasets, setDatasets] = useState<MatlabDatasetAsset[]>([]);

  // Execution results (ONLY populated by real backend responses — never fabricated)
  const [bottomTab, setBottomTab] = useState<BottomTab>("console");
  const [running, setRunning] = useState(false);
  const [execResult, setExecResult] = useState<MatlabExecutionResult | null>(null);
  const [stdout, setStdout] = useState("");
  const [stderr, setStderr] = useState("");
  const [variables, setVariables] = useState<MatlabWorkspaceVariable[]>([]);
  const [figures, setFigures] = useState<MatlabPlotFigure[]>([]);
  const [lastEngine, setLastEngine] = useState<string>("none");
  const [lastDurationMs, setLastDurationMs] = useState<number | null>(null);
  const [lastExitCode, setLastExitCode] = useState<number | null>(null);

  // Automatic Error Diagnose, Fix & Re-Run state
  const [autoFixEnabled, setAutoFixEnabled] = useState(true);
  const [autoFixing, setAutoFixing] = useState(false);
  const [autoFixAttempts, setAutoFixAttempts] = useState<MatlabAutoFixAttempt[]>([]);
  const [autoFixOriginalCode, setAutoFixOriginalCode] = useState<string | null>(null);
  const [autoFixSucceeded, setAutoFixSucceeded] = useState<boolean | null>(null);

  // Run history from Firestore
  const [runs, setRuns] = useState<MatlabRunRecord[]>([]);
  const [runsLoading, setRunsLoading] = useState(false);

  // Export dropdown
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const dataInputRef = useRef<HTMLInputElement>(null);

  const checkStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const status = await fetchMatlabStatus();
      setEngineStatus(status);
    } catch {
      setEngineStatus(null);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const refreshProjects = useCallback(async () => {
    setProjectsLoading(true);
    try {
      const list = await listMatlabProjects();
      setSavedProjects(list);
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    } finally {
      setProjectsLoading(false);
    }
  }, [notify]);

  const refreshRuns = useCallback(async (projectId: string) => {
    setRunsLoading(true);
    try {
      const list = await listMatlabRuns(projectId);
      setRuns(list);
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    } finally {
      setRunsLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    checkStatus();
    refreshProjects();
  }, [checkStatus, refreshProjects]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const handleLoadProject = async (rec: MatlabProjectRecord) => {
    setActiveId(rec.id);
    setTitle(rec.title);
    setScriptName(rec.scriptName);
    setCategory(rec.category || MATLAB_CATEGORIES[0]);
    setLinkedProjectId(rec.linkedProjectId || "");
    setDescription(rec.description || "");
    setCode(rec.code || "");
    setMathDerivation(rec.mathDerivation || "");
    setExplanation(rec.explanation || "");
    setImprovements(rec.improvements || "");
    setCompatibilityNotes("");
    setStdout(rec.lastRunOutput || "");
    setStderr(rec.lastRunError || "");
    setLastEngine(rec.lastEngine || "none");
    setVariables([]);
    setFigures([]);
    setExecResult(null);
    setLastDurationMs(null);
    setLastExitCode(null);
    setLastAiCode(null);
    setIsDirty(false);
    setDrawerOpen(false);
    await refreshRuns(rec.id);
  };

  const handleNewProject = async () => {
    if (isDirty) {
      const ok = await confirm({
        title: "Discard unsaved changes?",
        description: "Start a fresh MATLAB workspace without saving current edits?",
        confirmLabel: "Start Fresh",
      });
      if (!ok) return;
    }
    setActiveId(null);
    setTitle("Untitled MATLAB Script");
    setScriptName("main.m");
    setCategory("General Scientific Computing");
    setLinkedProjectId("");
    setDescription("");
    setCode("%% New MATLAB / GNU Octave Script\n\n");
    setMathDerivation("");
    setExplanation("");
    setImprovements("");
    setCompatibilityNotes("");
    setStdout("");
    setStderr("");
    setVariables([]);
    setFigures([]);
    setExecResult(null);
    setLastEngine("none");
    setLastDurationMs(null);
    setLastExitCode(null);
    setRuns([]);
    setDatasets([]);
    setAttachedDoc(null);
    setLastAiCode(null);
    setIsDirty(false);
    setDrawerOpen(false);
  };

  const handleSaveProject = async (overrides?: {
    lastRunOutput?: string;
    lastRunError?: string;
    lastEngine?: string;
    silent?: boolean;
  }): Promise<string | null> => {
    setSaving(true);
    try {
      const payload = {
        linkedProjectId,
        title: title.trim() || "Untitled MATLAB Script",
        description,
        category,
        scriptName: sanitizeScriptName(scriptName),
        code,
        mathDerivation,
        explanation,
        improvements,
        lastRunOutput: overrides?.lastRunOutput ?? stdout,
        lastRunError: overrides?.lastRunError ?? stderr,
        lastEngine: overrides?.lastEngine ?? lastEngine,
        datasetCount: datasets.length,
      };
      let id = activeId;
      if (id) {
        await updateMatlabProject(id, payload);
      } else {
        const created = await createMatlabProject(payload);
        id = created.id;
        setActiveId(id);
      }
      setScriptName(payload.scriptName);
      setIsDirty(false);
      await refreshProjects();
      if (!overrides?.silent) {
        notify("MATLAB project saved to your account.", "success");
      }
      return id;
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProject = async (rec: MatlabProjectRecord) => {
    const ok = await confirm({
      title: "Delete MATLAB project?",
      description: `Permanently delete "${rec.title}" and its execution history?`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteMatlabProject(rec.id);
      if (activeId === rec.id) {
        setActiveId(null);
        setRuns([]);
      }
      await refreshProjects();
      notify("Project deleted.", "info");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  const handleSaveToFiles = async () => {
    try {
      const safeName = sanitizeScriptName(scriptName);
      const saved = await createSavedFile({
        name: safeName,
        fileType: "matlab",
        mimeType: "text/plain",
        contentText: code,
        studio: "matlab",
        projectId: linkedProjectId || undefined,
      });
      onFileSaved(saved);
      notify(`Saved ${safeName} to Saved Files.`, "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  const handleAttachDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const prepared = await prepareUploadedDocument(file);
      setAttachedDoc(prepared);
      if (prepared.text && !prompt.trim()) {
        setPrompt(`Solve the problem described in ${prepared.fileName}:\n\n${prepared.text.slice(0, 6000)}`);
      }
      notify(`Attached ${prepared.fileName}.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not read uploaded file.", "error");
    }
  };

  const handleAttachDataset = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (datasets.length >= 5) {
      notify("Maximum 5 supporting datasets can be attached per execution.", "info");
      return;
    }
    if (file.size > 250_000) {
      notify("Dataset exceeds the 250 KB isolated runner limit.", "error");
      return;
    }
    try {
      const text = await file.text();
      const safeName = file.name.replace(/[^a-zA-Z0-9_.-]/g, "_");
      setDatasets((prev) => [
        ...prev.filter((d) => d.name !== safeName),
        { name: safeName, contentText: text, sizeBytes: file.size },
      ]);
      setIsDirty(true);
      notify(`Dataset "${safeName}" attached.`, "success");
    } catch {
      notify("Could not read dataset file.", "error");
    }
  };

  const persistRunSnapshot = async (
    result: MatlabExecutionResult,
    snapshotCode: string
  ) => {
    if (!activeId) return;
    await recordMatlabRun(activeId, {
      scriptName,
      codeSnapshot: snapshotCode,
      engine: result.engine,
      exitCode: result.exitCode ?? 0,
      durationMs: result.durationMs,
      stdout: result.stdout,
      stderr: result.stderr,
      figureCount: result.figures.length,
      variables: result.variables,
    });
    await updateMatlabProject(activeId, {
      code: snapshotCode,
      lastRunOutput: result.stdout,
      lastRunError: result.stderr,
      lastEngine: result.engine,
    });
    await refreshRuns(activeId);
  };

  const handleAutoFixAndRun = async (sourceCode?: string) => {
    const targetCode = sourceCode ?? code;
    if (!targetCode.trim()) {
      notify("Enter MATLAB/Octave code first.", "info");
      return;
    }
    setAutoFixing(true);
    setBottomTab("console");
    try {
      const res = await autoFixMatlabScript({
        code: targetCode,
        scriptName: sanitizeScriptName(scriptName),
        maxAttempts: 2,
        datasets,
      });

      setAutoFixAttempts(res.attempts);
      setAutoFixOriginalCode(res.attempts.length > 0 ? res.originalCode : null);
      setAutoFixSucceeded(res.fixed);
      setExecResult(res.execution);
      setLastEngine(res.execution.engine);
      setLastDurationMs(res.execution.durationMs);
      setLastExitCode(res.execution.exitCode);
      setStdout(res.execution.stdout);
      setStderr(res.execution.stderr);
      setVariables(res.execution.variables);
      setFigures(res.execution.figures);

      if (res.finalCode && res.finalCode !== targetCode) {
        setCode(res.finalCode);
        setIsDirty(true);
      }

      if (res.execution.executed) {
        await persistRunSnapshot(res.execution, res.finalCode || targetCode);
      }

      if (res.fixed) {
        if (res.execution.figures.length > 0) setBottomTab("figures");
        if (res.attempts.length > 0) {
          notify(
            `Auto-fixed in ${res.attempts.length} attempt${res.attempts.length === 1 ? "" : "s"} and executed cleanly.`,
            "success"
          );
        } else {
          notify(`Executed cleanly in ${res.execution.durationMs} ms.`, "success");
        }
      } else {
        notify("Automatic fix could not resolve every error. Review the Console tab.", "error");
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Auto-fix failed.", "error");
    } finally {
      setAutoFixing(false);
    }
  };

  const handleRunCode = async () => {
    if (!code.trim()) {
      notify("Enter MATLAB/Octave code before running.", "info");
      return;
    }
    setRunning(true);
    setAutoFixAttempts([]);
    setAutoFixOriginalCode(null);
    setAutoFixSucceeded(null);
    setBottomTab("console");
    try {
      const result = await executeMatlabScript({
        code,
        scriptName: sanitizeScriptName(scriptName),
        datasets,
      });
      setExecResult(result);
      setLastEngine(result.engine);
      setLastDurationMs(result.durationMs);
      setLastExitCode(result.exitCode);

      if (result.executed) {
        setStdout(result.stdout);
        setStderr(result.stderr);
        setVariables(result.variables);
        setFigures(result.figures);
        setIsDirty(true);

        if (result.exitCode !== 0 && autoFixEnabled) {
          setRunning(false);
          await handleAutoFixAndRun(code);
          return;
        }

        if (result.figures.length > 0 && result.exitCode === 0) {
          setBottomTab("figures");
        }

        await persistRunSnapshot(result, code);

        if (result.exitCode === 0) {
          notify(
            `Executed via ${result.engine === "builtin_ts" ? "built-in runtime" : result.engine.replace("_", " ")} in ${result.durationMs} ms.`,
            "success"
          );
        } else {
          notify("Script exited with an error. Click Auto-Fix & Re-Run or inspect Console.", "error");
        }
      } else {
        setStdout(result.stdout || "");
        setStderr(result.stderr || "");
        setVariables([]);
        setFigures([]);
        if (result.blockedViolations && result.blockedViolations.length > 0) {
          notify("Script blocked by sandbox security policy.", "error");
        } else {
          notify(result.errorMessage || "Execution backend returned an error.", "error");
        }
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to run script.", "error");
    } finally {
      setRunning(false);
    }
  };

  const handleAssist = async (mode: MatlabAssistMode, errorOverride?: string) => {
    const effectivePrompt =
      prompt.trim() ||
      (mode === "explain"
        ? "Explain this MATLAB/Octave script thoroughly."
        : mode === "improve"
        ? "Refactor and improve this MATLAB/Octave script for clarity, vectorization, and portability."
        : mode === "debug"
        ? "Diagnose and fix the execution error in this MATLAB/Octave script."
        : attachedDoc
        ? `Analyze and solve the computational problem in ${attachedDoc.fileName}.`
        : "");

    if (!effectivePrompt) {
      notify("Enter a problem statement or attach a document/image first.", "info");
      return;
    }

    if ((mode === "explain" || mode === "improve" || mode === "debug") && !code.trim()) {
      notify("Add code in the editor first before asking the assistant to analyze it.", "info");
      return;
    }

    setAssistingMode(mode);
    try {
      const res = await requestMatlabAssist({
        mode,
        prompt: effectivePrompt,
        currentCode: code,
        errorOutput: errorOverride ?? (mode === "debug" ? [stderr, execResult?.errorMessage].filter(Boolean).join("\n") : undefined),
        fileData: attachedDoc?.fileData,
        mimeType: attachedDoc?.mimeType,
        fileName: attachedDoc?.fileName,
        category,
        datasetNames: datasets.map((d) => d.name),
      });

      if (mode === "generate" && !activeId) {
        setTitle(res.title);
        setCategory(res.category || category);
        const slug = res.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_|_$/g, "")
          .slice(0, 32);
        if (slug) setScriptName(`${slug}.m`);
      }

      if (!description.trim() && mode === "generate") {
        setDescription(effectivePrompt.slice(0, 1800));
      }

      setMathDerivation(res.mathDerivation);
      setExplanation(res.sectionExplanation);
      setImprovements(
        res.improvements.length > 0
          ? res.improvements.map((item) => `- ${item}`).join("\n")
          : ""
      );
      setCompatibilityNotes(res.compatibilityNotes);

      if (res.code) {
        setLastAiCode(res.code);
        if (mode === "generate") {
          setCode(res.code);
          notify("Generated MATLAB/Octave script loaded into the editor.", "success");
        } else if (mode === "debug") {
          notify("Suggested fix ready. Click 'Load Code into Editor' to apply it.", "success");
        } else if (mode === "improve") {
          notify("Improved script ready. Click 'Load Code into Editor' to apply it.", "success");
        } else {
          notify("Script explanation ready.", "success");
        }
      }

      setAssistTab(
        mode === "explain"
          ? "explanation"
          : mode === "improve"
          ? "improvements"
          : "derivation"
      );
      setIsDirty(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "AI assistant request failed.", "error");
    } finally {
      setAssistingMode(null);
    }
  };

  const buildExportContext = (): MatlabExportContext => ({
    title,
    category,
    description,
    scriptName,
    code,
    mathDerivation,
    explanation,
    improvements: [improvements, compatibilityNotes ? `\n**Compatibility Notes:** ${compatibilityNotes}` : ""]
      .filter(Boolean)
      .join("\n"),
    stdout,
    stderr,
    engineLabel:
      lastEngine !== "none"
        ? lastEngine
        : engineStatus?.available
        ? engineStatus.engineLabel
        : "Not executed",
    variables,
    figures,
    datasets,
  });

  const handleExport = async (format: "m" | "pdf" | "docx" | "zip") => {
    setExportOpen(false);
    setExporting(format);
    try {
      const ctx = buildExportContext();
      let fileName = "";
      if (format === "m") fileName = exportMatlabMFile(ctx);
      else if (format === "pdf") fileName = await exportMatlabPdfReport(ctx);
      else if (format === "docx") fileName = await exportMatlabDocxReport(ctx);
      else fileName = await exportMatlabZipPackage(ctx);
      notify(`Exported ${fileName}.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Export failed.", "error");
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadFigure = async (
    fig: MatlabPlotFigure,
    idx: number,
    asPng: boolean
  ) => {
    const prefix = `figure_${String(idx + 1).padStart(2, "0")}`;
    if (asPng && fig.mimeType === "image/svg+xml") {
      const png = await figureToPngBase64(fig);
      if (png) {
        const link = document.createElement("a");
        link.href = `data:image/png;base64,${png}`;
        link.download = `${prefix}.png`;
        link.click();
        return;
      }
    }
    const ext = fig.mimeType === "image/svg+xml" ? "svg" : "png";
    const link = document.createElement("a");
    link.href = `data:${fig.mimeType};base64,${fig.dataBase64}`;
    link.download = `${prefix}.${ext}`;
    link.click();
  };

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-lg bg-[#0B132B] text-white flex items-center justify-center shrink-0">
              <Code2 className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setIsDirty(true);
                }}
                aria-label="MATLAB project title"
                className="w-full max-w-md text-lg font-bold text-[#0B132B] bg-transparent border-b border-transparent hover:border-slate-300 focus:border-[#2563EB] focus:outline-none truncate"
                style={{ fontFamily: "var(--font-display)" }}
              />
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                <label className="inline-flex items-center gap-1">
                  <span>Script:</span>
                  <input
                    type="text"
                    value={scriptName}
                    onChange={(e) => {
                      setScriptName(e.target.value);
                      setIsDirty(true);
                    }}
                    className="font-mono text-[#0B132B] bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 w-44 focus:outline-none focus:border-[#2563EB]"
                  />
                </label>
                <select
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setIsDirty(true);
                  }}
                  aria-label="Engineering category"
                  className="bg-slate-50 border border-slate-200 rounded px-2 py-0.5 text-slate-700 focus:outline-none focus:border-[#2563EB]"
                >
                  {MATLAB_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                {projects.length > 0 && (
                  <select
                    value={linkedProjectId}
                    onChange={(e) => {
                      setLinkedProjectId(e.target.value);
                      setIsDirty(true);
                    }}
                    aria-label="Link to academic project"
                    className="bg-slate-50 border border-slate-200 rounded px-2 py-0.5 text-slate-700 focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="">No linked project</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        Project: {p.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Projects ({savedProjects.length})</span>
            </button>

            <button
              type="button"
              onClick={handleNewProject}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveProject()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{isDirty ? "Save*" : "Save"}</span>
            </button>

            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                disabled={Boolean(exporting)}
                onClick={() => setExportOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-60"
              >
                {exporting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>Export</span>
              </button>
              {exportOpen && (
                <div className="absolute right-0 mt-2 w-60 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 z-40">
                  <button
                    type="button"
                    onClick={() => handleExport("m")}
                    className="w-full px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <FileCode2 className="w-4 h-4 text-[#2563EB]" />
                    <div>
                      <p className="font-semibold text-[#0B132B]">MATLAB Script (.m)</p>
                      <p className="text-[11px] text-slate-500">Valid MATLAB/Octave source</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport("pdf")}
                    className="w-full px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <FileText className="w-4 h-4 text-rose-600" />
                    <div>
                      <p className="font-semibold text-[#0B132B]">PDF Report (.pdf)</p>
                      <p className="text-[11px] text-slate-500">Code, derivation, output &amp; plots</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport("docx")}
                    className="w-full px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <BookOpen className="w-4 h-4 text-[#6D28D9]" />
                    <div>
                      <p className="font-semibold text-[#0B132B]">Word Report (.docx)</p>
                      <p className="text-[11px] text-slate-500">Editable academic report</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport("zip")}
                    className="w-full px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <FileArchive className="w-4 h-4 text-amber-600" />
                    <div>
                      <p className="font-semibold text-[#0B132B]">Project Package (.zip)</p>
                      <p className="text-[11px] text-slate-500">Script, datasets, figures &amp; report</p>
                    </div>
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      handleSaveToFiles();
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <Save className="w-4 h-4 text-slate-500" />
                    <span>Save .m to Saved Files</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={running || autoFixing}
              onClick={handleRunCode}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors disabled:opacity-60"
            >
              {running || autoFixing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              <span>
                {autoFixing ? "Auto-Fixing..." : running ? "Executing..." : "Run Code"}
              </span>
            </button>
          </div>
        </div>

        {/* Live Built-In Runtime Status & Auto-Fix Toggle */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            {statusLoading ? (
              <span className="text-slate-500 inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Initializing runtime...
              </span>
            ) : (
              <span className="text-emerald-700 font-medium inline-flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 shrink-0" />
                {engineStatus?.engineLabel || "Built-in Isolated MATLAB/Octave Runtime"}
                {engineStatus?.version ? (
                  <span className="text-slate-400 font-normal hidden md:inline">
                    — {engineStatus.version}
                  </span>
                ) : null}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-slate-600 shrink-0">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-medium text-[#0B132B]">
              <input
                type="checkbox"
                checked={autoFixEnabled}
                onChange={(e) => setAutoFixEnabled(e.target.checked)}
                className="rounded border-slate-300 text-[#6D28D9] focus:ring-[#6D28D9]"
              />
              <Wand2 className="w-3.5 h-3.5 text-[#6D28D9]" />
              <span>Auto-Fix Errors</span>
            </label>
            {engineStatus && (
              <span className="text-slate-400 tabular-nums hidden sm:inline">
                {Math.round(engineStatus.limits.timeoutMs / 1000)}s limit
              </span>
            )}
            <button
              type="button"
              onClick={checkStatus}
              className="inline-flex items-center gap-1 text-[#2563EB] hover:underline font-medium"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Recheck</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: AI Coding Assistant & Datasets */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#6D28D9]" />
              <h2 className="text-sm font-bold text-[#0B132B]">AI Coding Assistant</h2>
            </div>
            <span className="text-[11px] text-slate-500">MATLAB &amp; Octave compatible</span>
          </div>

          <div className="p-4 space-y-4">
            {/* Problem Input */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="matlab-problem-input"
                  className="text-xs font-semibold text-slate-700"
                >
                  Problem Statement or Instruction
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={docInputRef}
                    type="file"
                    accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.txt,.md,.tex,.m"
                    onChange={handleAttachDoc}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => docInputRef.current?.click()}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Doc/Image</span>
                  </button>
                </div>
              </div>
              <textarea
                id="matlab-problem-input"
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe a mathematical, engineering, matrix, ODE, FFT, statistics, or control systems problem—or upload a PDF, DOCX, or image."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-[#0B132B] placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB] resize-y"
              />
              {attachedDoc && (
                <div className="mt-2 flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Paperclip className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="font-medium text-[#0B132B] truncate">{attachedDoc.fileName}</span>
                    <span className="text-slate-400 tabular-nums shrink-0">
                      {formatBytes(attachedDoc.sizeBytes)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttachedDoc(null)}
                    className="text-slate-400 hover:text-slate-700"
                    aria-label="Remove attached document"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* AI Action Buttons */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={Boolean(assistingMode)}
                onClick={() => handleAssist("generate")}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg transition-colors disabled:opacity-60"
              >
                {assistingMode === "generate" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>Generate Code</span>
              </button>
              <button
                type="button"
                disabled={Boolean(assistingMode)}
                onClick={() => handleAssist("explain")}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors disabled:opacity-60"
              >
                {assistingMode === "explain" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <BookOpen className="w-3.5 h-3.5" />
                )}
                <span>Explain Script</span>
              </button>
              <button
                type="button"
                disabled={Boolean(assistingMode)}
                onClick={() => handleAssist("debug")}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors disabled:opacity-60"
              >
                {assistingMode === "debug" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wrench className="w-3.5 h-3.5" />
                )}
                <span>Debug Error</span>
              </button>
              <button
                type="button"
                disabled={Boolean(assistingMode)}
                onClick={() => handleAssist("improve")}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors disabled:opacity-60"
              >
                {assistingMode === "improve" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ArrowUpRight className="w-3.5 h-3.5" />
                )}
                <span>Improve &amp; Vectorize</span>
              </button>
            </div>

            {/* Load suggested code callout (only when AI returns updated code) */}
            {lastAiCode && lastAiCode.trim() !== code.trim() && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#6D28D9]/8 border border-[#6D28D9]/25 text-xs">
                <span className="text-[#4C1D95] font-medium">Updated AI script ready to review.</span>
                <button
                  type="button"
                  onClick={() => {
                    setCode(lastAiCode);
                    setIsDirty(true);
                    notify("Loaded AI script into editor.", "success");
                  }}
                  className="px-2.5 py-1 font-semibold text-white bg-[#6D28D9] hover:bg-[#5B21B6] rounded-md shrink-0"
                >
                  Load Code into Editor
                </button>
              </div>
            )}

            {/* Supporting Datasets */}
            <div className="pt-3 border-t border-slate-100">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-slate-500" />
                  Supporting Datasets ({datasets.length}/5)
                </span>
                <input
                  ref={dataInputRef}
                  type="file"
                  accept=".csv,.txt,.tsv,.dat"
                  onChange={handleAttachDataset}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => dataInputRef.current?.click()}
                  className="text-xs font-medium text-[#2563EB] hover:underline"
                >
                  + Attach CSV / TXT
                </button>
              </div>
              {datasets.length === 0 ? (
                <p className="text-[11px] text-slate-400">
                  Attach CSV or TXT data files to mount inside the working directory and include in ZIP exports.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {datasets.map((ds) => (
                    <div
                      key={ds.name}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded-md bg-slate-50 border border-slate-200 text-xs"
                    >
                      <span className="font-mono text-[#0B132B] truncate">{ds.name}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-slate-400 tabular-nums">{formatBytes(ds.sizeBytes)}</span>
                        <button
                          type="button"
                          onClick={() => setDatasets((prev) => prev.filter((d) => d.name !== ds.name))}
                          className="text-slate-400 hover:text-rose-600"
                          aria-label={`Remove dataset ${ds.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* AI Guidance Tabs */}
            <div className="pt-3 border-t border-slate-100">
              <div className="flex border-b border-slate-200 gap-4">
                {(
                  [
                    { id: "derivation", label: "Math Derivation" },
                    { id: "explanation", label: "Section Explanation" },
                    { id: "improvements", label: "Improvements" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setAssistTab(t.id)}
                    className={`pb-2 text-xs font-semibold border-b-2 transition-colors ${
                      assistTab === t.id
                        ? "border-[#2563EB] text-[#0B132B]"
                        : "border-transparent text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="pt-3 max-h-[340px] overflow-y-auto text-sm">
                {assistTab === "derivation" && (
                  mathDerivation ? (
                    <MarkdownRenderer content={mathDerivation} />
                  ) : (
                    <p className="text-xs text-slate-400">
                      Generate a script from a problem statement to inspect the step-by-step mathematical derivation here.
                    </p>
                  )
                )}
                {assistTab === "explanation" && (
                  explanation ? (
                    <MarkdownRenderer content={explanation} />
                  ) : (
                    <p className="text-xs text-slate-400">
                      Click &ldquo;Explain Script&rdquo; or generate code to view a section-by-section walkthrough.
                    </p>
                  )
                )}
                {assistTab === "improvements" && (
                  <div className="space-y-3">
                    {improvements ? (
                      <MarkdownRenderer content={improvements} />
                    ) : (
                      <p className="text-xs text-slate-400">
                        Optimization suggestions and vectorization tips will appear here.
                      </p>
                    )}
                    {compatibilityNotes && (
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                        <p className="font-semibold text-[#0B132B] mb-1">MATLAB / Octave Compatibility</p>
                        <p>{compatibilityNotes}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Right: Code Editor + Results Console */}
        <section className="xl:col-span-7 space-y-5 min-w-0">
          <MatlabCodeEditor
            value={code}
            onChange={(next) => {
              setCode(next);
              setIsDirty(true);
            }}
            scriptName={scriptName}
            heightClass="h-[420px]"
          />

          {/* Bottom Tabbed Results Panel */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
              <div className="flex items-center gap-5 overflow-x-auto">
                {(
                  [
                    { id: "console", label: "Console Output", icon: <Terminal className="w-3.5 h-3.5" /> },
                    {
                      id: "figures",
                      label: `Graphical Results (${figures.length})`,
                      icon: <ImageIcon className="w-3.5 h-3.5" />,
                    },
                    {
                      id: "variables",
                      label: `Workspace (${variables.length})`,
                      icon: <Database className="w-3.5 h-3.5" />,
                    },
                    {
                      id: "history",
                      label: `History (${runs.length})`,
                      icon: <History className="w-3.5 h-3.5" />,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setBottomTab(tab.id)}
                    className={`py-3 text-xs font-semibold border-b-2 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      bottomTab === tab.id
                        ? "border-[#2563EB] text-[#0B132B]"
                        : "border-transparent text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                ))}
              </div>
              {lastDurationMs !== null && lastExitCode !== null && (
                <div className="text-[11px] text-slate-500 tabular-nums py-2">
                  exit {lastExitCode} · {lastDurationMs} ms · {lastEngine}
                </div>
              )}
            </div>

            <div className="p-4 min-h-[240px]">
              {/* CONSOLE TAB */}
              {bottomTab === "console" && (
                <div className="space-y-3">
                  {/* Auto-Fix Applied Summary */}
                  {autoFixAttempts.length > 0 && (
                    <div
                      className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                        autoFixSucceeded
                          ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                          : "bg-amber-50 border-amber-200 text-amber-950"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-bold">
                          {autoFixSucceeded ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-amber-600" />
                          )}
                          <span>
                            {autoFixSucceeded
                              ? `Automatically fixed and re-ran (${autoFixAttempts.length} attempt${autoFixAttempts.length === 1 ? "" : "s"})`
                              : `Attempted ${autoFixAttempts.length} automatic fix${autoFixAttempts.length === 1 ? "" : "es"} — review remaining error`}
                          </span>
                        </div>
                        {autoFixOriginalCode && (
                          <button
                            type="button"
                            onClick={() => {
                              setCode(autoFixOriginalCode);
                              setAutoFixAttempts([]);
                              setAutoFixOriginalCode(null);
                              setAutoFixSucceeded(null);
                              setIsDirty(true);
                              notify("Restored original code before auto-fix.", "info");
                            }}
                            className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-[#0B132B]"
                          >
                            <Undo2 className="w-3.5 h-3.5" />
                            <span>Undo Fix</span>
                          </button>
                        )}
                      </div>
                      <ul className="space-y-1 pl-6 list-disc">
                        {autoFixAttempts.map((att) => (
                          <li key={att.attempt}>
                            <span className="font-semibold">Attempt {att.attempt}:</span>{" "}
                            {att.fixSummary}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Sandbox Security Policy Block */}
                  {execResult?.blockedViolations && execResult.blockedViolations.length > 0 && (
                    <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 space-y-2 text-xs text-rose-900">
                      <div className="flex items-center gap-2 font-bold text-sm">
                        <AlertTriangle className="w-4 h-4 text-rose-600" />
                        <span>Blocked by Sandbox Security Policy</span>
                      </div>
                      <ul className="list-disc list-inside space-y-1">
                        {execResult.blockedViolations.map((v, i) => (
                          <li key={i}>{v}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {stdout ? (
                    <div>
                      <p className="text-[11px] font-semibold text-slate-500 mb-1">stdout</p>
                      <pre className="p-3.5 rounded-lg bg-[#0B132B] text-slate-100 font-mono text-xs overflow-x-auto max-h-72 whitespace-pre-wrap">
                        {stdout}
                      </pre>
                    </div>
                  ) : null}

                  {stderr ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] font-semibold text-rose-600">stderr / error output</p>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleAutoFixAndRun()}
                            disabled={autoFixing || running}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#6D28D9] hover:bg-[#5B21B6] rounded-md disabled:opacity-60"
                          >
                            {autoFixing ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Wand2 className="w-3.5 h-3.5" />
                            )}
                            <span>Auto-Fix &amp; Re-Run</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAssist("debug", stderr)}
                            disabled={Boolean(assistingMode)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#6D28D9] hover:underline"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                            <span>Explain Error</span>
                          </button>
                        </div>
                      </div>
                      <pre className="p-3.5 rounded-lg bg-rose-950 text-rose-100 font-mono text-xs overflow-x-auto max-h-60 whitespace-pre-wrap">
                        {stderr}
                      </pre>
                    </div>
                  ) : null}

                  {!stdout && !stderr && !execResult && (
                    <div className="py-10 text-center space-y-2">
                      <Terminal className="w-7 h-7 text-slate-300 mx-auto" />
                      <p className="text-sm font-semibold text-[#0B132B]">Ready to execute right here</p>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        Click <strong>Run Code</strong> to compute real numerical results, matrices, ODE45 solutions, FFTs, and live plots inside the built-in isolated runtime. With <strong>Auto-Fix Errors</strong> enabled, errors are diagnosed, repaired, and re-run automatically.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* FIGURES TAB */}
              {bottomTab === "figures" && (
                <div>
                  {figures.length === 0 ? (
                    <div className="py-10 text-center space-y-2">
                      <ImageIcon className="w-7 h-7 text-slate-300 mx-auto" />
                      <p className="text-sm font-semibold text-[#0B132B]">No generated figures yet</p>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        Run a script containing <code className="font-mono">plot</code>, <code className="font-mono">scatter</code>, <code className="font-mono">bar</code>, <code className="font-mono">stem</code>, <code className="font-mono">histogram</code>, <code className="font-mono">semilogy</code>, or <code className="font-mono">surf</code> to view computed figures here.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {figures.map((fig, idx) => (
                        <div
                          key={fig.id}
                          className="border border-slate-200 rounded-xl overflow-hidden bg-white"
                        >
                          <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between text-xs gap-2">
                            <span className="font-semibold text-[#0B132B] truncate">{fig.title}</span>
                            <div className="flex items-center gap-2.5 shrink-0">
                              {fig.mimeType === "image/svg+xml" && (
                                <button
                                  type="button"
                                  onClick={() => handleDownloadFigure(fig, idx, false)}
                                  className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0B132B] font-medium"
                                >
                                  <Download className="w-3 h-3" />
                                  <span>SVG</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDownloadFigure(fig, idx, true)}
                                className="inline-flex items-center gap-1 text-[#2563EB] hover:underline font-medium"
                              >
                                <Download className="w-3 h-3" />
                                <span>PNG</span>
                              </button>
                            </div>
                          </div>
                          <img
                            src={`data:${fig.mimeType};base64,${fig.dataBase64}`}
                            alt={fig.title}
                            className="w-full h-auto block bg-white"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* WORKSPACE VARIABLES TAB */}
              {bottomTab === "variables" && (
                <div>
                  {variables.length === 0 ? (
                    <div className="py-10 text-center space-y-2">
                      <Database className="w-7 h-7 text-slate-300 mx-auto" />
                      <p className="text-sm font-semibold text-[#0B132B]">Workspace is empty</p>
                      <p className="text-xs text-slate-500">
                        Click Run Code to inspect computed variable names, classes, dimensions, bytes, and previews.
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 pr-3 font-semibold">Name</th>
                            <th className="py-2 px-3 font-semibold">Class</th>
                            <th className="py-2 px-3 font-semibold">Size</th>
                            <th className="py-2 px-3 font-semibold text-right">Bytes</th>
                            <th className="py-2 pl-3 font-semibold">Preview</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {variables.map((v) => (
                            <tr key={v.name} className="hover:bg-slate-50">
                              <td className="py-2 pr-3 font-mono font-semibold text-[#0B132B]">
                                {v.name}
                              </td>
                              <td className="py-2 px-3 text-slate-600 font-mono">{v.className}</td>
                              <td className="py-2 px-3 text-slate-600 tabular-nums">{v.size}</td>
                              <td className="py-2 px-3 text-slate-600 text-right tabular-nums">
                                {v.bytes}
                              </td>
                              <td className="py-2 pl-3 font-mono text-slate-700 max-w-xs truncate">
                                {v.preview}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* EXECUTION HISTORY TAB */}
              {bottomTab === "history" && (
                <div>
                  {!activeId ? (
                    <div className="py-10 text-center space-y-2">
                      <History className="w-7 h-7 text-slate-300 mx-auto" />
                      <p className="text-sm font-semibold text-[#0B132B]">Save project to track run history</p>
                      <p className="text-xs text-slate-500">
                        Execution snapshots are stored under your saved MATLAB project in Firestore.
                      </p>
                    </div>
                  ) : runsLoading ? (
                    <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Loading run history...
                    </div>
                  ) : runs.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-500">
                      No real execution runs recorded for this project yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {runs.map((run) => (
                        <div
                          key={run.id}
                          className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <p className="font-semibold text-[#0B132B]">
                              <span className="font-mono">{run.scriptName}</span>
                              <span className="mx-2 text-slate-300">·</span>
                              <span className={run.exitCode === 0 ? "text-emerald-700" : "text-rose-600"}>
                                exit {run.exitCode}
                              </span>
                            </p>
                            <p className="text-slate-500 tabular-nums">
                              {formatTimestamp(run.createdAt)} · {run.durationMs} ms · {run.engine} ·{" "}
                              {run.figureCount} figure{run.figureCount === 1 ? "" : "s"}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setCode(run.codeSnapshot);
                              setStdout(run.stdout);
                              setStderr(run.stderr);
                              setLastEngine(run.engine);
                              setLastDurationMs(run.durationMs);
                              setLastExitCode(run.exitCode);
                              setVariables(parseVariablesJson(run.variablesJson));
                              setBottomTab("console");
                              notify("Restored snapshot from run history.", "info");
                            }}
                            className="px-2.5 py-1.5 font-semibold text-[#2563EB] hover:bg-blue-50 rounded-md"
                          >
                            Restore Snapshot
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Saved MATLAB Projects Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-[#060B19]/50"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md bg-white h-full shadow-2xl flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#0B132B]">Saved MATLAB Projects</h2>
                <p className="text-xs text-slate-500">Reopen, continue, or remove saved scripts.</p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 text-slate-400 hover:text-[#0B132B]"
                aria-label="Close saved projects drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {projectsLoading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading projects...
                </div>
              ) : savedProjects.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <Code2 className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-[#0B132B]">No saved projects yet</p>
                  <p className="text-xs text-slate-500">
                    Click Save in the toolbar to store your script, derivation, and run history.
                  </p>
                </div>
              ) : (
                savedProjects.map((rec) => (
                  <div
                    key={rec.id}
                    className={`p-3.5 rounded-xl border transition-colors ${
                      activeId === rec.id
                        ? "border-[#2563EB] bg-blue-50/40"
                        : "border-slate-200 hover:border-slate-300 bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleLoadProject(rec)}
                        className="text-left min-w-0 flex-1"
                      >
                        <p className="text-sm font-bold text-[#0B132B] truncate">{rec.title}</p>
                        <p className="text-xs font-mono text-slate-500 truncate mt-0.5">
                          {rec.scriptName}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">
                          {rec.category} · {formatTimestamp(rec.updatedAt)}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProject(rec)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 shrink-0"
                        aria-label={`Delete ${rec.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
