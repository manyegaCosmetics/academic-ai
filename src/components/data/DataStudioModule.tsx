import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { saveAs } from "file-saver";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FolderOpen,
  History,
  ImageDown,
  Loader2,
  Lock,
  MessageSquareQuote,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { AcademicProject, SavedFile } from "../../types/academic";
import {
  CorrelationMatrixResult,
  CrossTabResult,
  DATA_LIMITS,
  DataAnalysisRunRecord,
  DataProjectRecord,
  DatasetInspection,
  HypothesisTestResult,
  HypothesisTestType,
  QualitativeCode,
  RegressionResult,
} from "../../types/dataAnalysis";
import { parseUploadedDataset } from "../../lib/dataParser";
import {
  computeCorrelationMatrix,
  computeCrossTab,
  computeDescriptiveStats,
  computeFrequencyDistribution,
  computeRegression,
  inspectDataset,
  runHypothesisTest,
} from "../../lib/statEngine";
import {
  addDataRun,
  createDataProject,
  deleteDataProject,
  listDataProjects,
  listDataRuns,
  updateDataProject,
} from "../../lib/dataFirestore";
import { recommendStatisticalTest } from "../../lib/dataApi";
import { exportReportDocx, exportReportExcel, exportReportPdf } from "../../lib/dataExport";
import { createSavedFile } from "../../lib/firestore";
import { useNotification } from "../../contexts/NotificationContext";
import { MarkdownRenderer } from "../MarkdownRenderer";
import { DataTestsPanel } from "./DataTestsPanel";
import { DataQualitativeTab } from "./DataQualitativeTab";

interface Props {
  projects: AcademicProject[];
  onFileSaved: (file: SavedFile) => void;
}

type StudioTab = "inspect" | "descriptives" | "tests" | "charts" | "qualitative" | "advisor";
type ChartKind = "bar" | "line" | "scatter" | "area" | "pie";

const CHART_COLORS = ["#2563EB", "#6D28D9", "#0B132B", "#0EA5E9", "#10B981", "#F59E0B", "#EC4899"];

const SAMPLE_DATASET_ROWS: Record<string, unknown>[] = [
  { Cohort: "Hybrid", Gender: "Female", StudyHours: 14.5, PreScore: 62, PostScore: 84, AttendancePct: 94, Satisfaction: "High", Feedback: "Flexible recorded lectures helped me review complex derivations at my own pace." },
  { Cohort: "Hybrid", Gender: "Male", StudyHours: 12.0, PreScore: 58, PostScore: 79, AttendancePct: 88, Satisfaction: "High", Feedback: "Weekly in-person labs combined with online quizzes kept me accountable." },
  { Cohort: "Hybrid", Gender: "Female", StudyHours: 16.2, PreScore: 68, PostScore: 91, AttendancePct: 97, Satisfaction: "High", Feedback: "Worked examples during live sessions clarified every formula." },
  { Cohort: "Hybrid", Gender: "Male", StudyHours: 10.8, PreScore: 55, PostScore: 74, AttendancePct: 85, Satisfaction: "Medium", Feedback: "Good balance overall though lab turnaround time could be faster." },
  { Cohort: "Hybrid", Gender: "Female", StudyHours: 13.5, PreScore: 64, PostScore: 85, AttendancePct: 92, Satisfaction: "High", Feedback: "I appreciated having downloadable datasets for practicing statistics." },
  { Cohort: "Hybrid", Gender: "Male", StudyHours: 11.4, PreScore: 60, PostScore: 78, AttendancePct: 89, Satisfaction: "Medium", Feedback: "Online discussion forums were active but needed quicker instructor replies." },
  { Cohort: "Hybrid", Gender: "Female", StudyHours: 15.0, PreScore: 66, PostScore: 88, AttendancePct: 95, Satisfaction: "High", Feedback: "Recorded walkthroughs saved me hours before the midterm exam." },
  { Cohort: "Hybrid", Gender: "Male", StudyHours: 9.8, PreScore: 54, PostScore: 72, AttendancePct: 82, Satisfaction: "Medium", Feedback: "Flexible scheduling made it easier to balance my part-time job." },
  { Cohort: "Traditional", Gender: "Female", StudyHours: 10.2, PreScore: 61, PostScore: 75, AttendancePct: 86, Satisfaction: "Medium", Feedback: "Face-to-face lectures were engaging but hard to revisit after class." },
  { Cohort: "Traditional", Gender: "Male", StudyHours: 8.5, PreScore: 57, PostScore: 68, AttendancePct: 79, Satisfaction: "Low", Feedback: "Missed one lecture due to illness and struggled to catch up without recordings." },
  { Cohort: "Traditional", Gender: "Female", StudyHours: 11.8, PreScore: 65, PostScore: 78, AttendancePct: 90, Satisfaction: "Medium", Feedback: "Peer collaboration in the classroom was the strongest part of the course." },
  { Cohort: "Traditional", Gender: "Male", StudyHours: 9.2, PreScore: 59, PostScore: 71, AttendancePct: 81, Satisfaction: "Low", Feedback: "Too much theory packed into single ninety-minute sessions." },
  { Cohort: "Traditional", Gender: "Female", StudyHours: 12.1, PreScore: 63, PostScore: 77, AttendancePct: 88, Satisfaction: "Medium", Feedback: "Instructor office hours helped clarify difficult proofs." },
  { Cohort: "Traditional", Gender: "Male", StudyHours: 7.9, PreScore: 52, PostScore: 64, AttendancePct: 74, Satisfaction: "Low", Feedback: "Lab software setup took too long during scheduled class hours." },
  { Cohort: "Traditional", Gender: "Female", StudyHours: 10.9, PreScore: 60, PostScore: 73, AttendancePct: 84, Satisfaction: "Medium", Feedback: "Consistent classroom routine helped me stay organized all semester." },
  { Cohort: "Traditional", Gender: "Male", StudyHours: 9.6, PreScore: 58, PostScore: 70, AttendancePct: 82, Satisfaction: "Low", Feedback: "Would have benefited greatly from video recaps of problem sets." },
  { Cohort: "Online", Gender: "Female", StudyHours: 13.0, PreScore: 63, PostScore: 81, AttendancePct: 91, Satisfaction: "High", Feedback: "Self-paced modules let me spend extra time on regression analysis." },
  { Cohort: "Online", Gender: "Male", StudyHours: 11.2, PreScore: 56, PostScore: 73, AttendancePct: 84, Satisfaction: "Medium", Feedback: "Convenient access from home, though I missed live lab camaraderie." },
  { Cohort: "Online", Gender: "Female", StudyHours: 14.1, PreScore: 67, PostScore: 86, AttendancePct: 93, Satisfaction: "High", Feedback: "Clear rubrics and instant quiz feedback improved my confidence." },
  { Cohort: "Online", Gender: "Male", StudyHours: 10.1, PreScore: 55, PostScore: 70, AttendancePct: 80, Satisfaction: "Medium", Feedback: "Sometimes felt isolated when debugging difficult statistical models." },
  { Cohort: "Online", Gender: "Female", StudyHours: 12.7, PreScore: 62, PostScore: 80, AttendancePct: 89, Satisfaction: "High", Feedback: "Digital transcripts made note-taking and exam revision very efficient." },
  { Cohort: "Online", Gender: "Male", StudyHours: 8.9, PreScore: 53, PostScore: 67, AttendancePct: 77, Satisfaction: "Low", Feedback: "Harder to stay motivated without scheduled in-person attendance." },
  { Cohort: "Online", Gender: "Female", StudyHours: 13.8, PreScore: 64, PostScore: 83, AttendancePct: 92, Satisfaction: "High", Feedback: "Flexible lab deadlines reduced stress during peak assignment weeks." },
  { Cohort: "Online", Gender: "Male", StudyHours: 11.5, PreScore: 59, PostScore: 75, AttendancePct: 86, Satisfaction: "Medium", Feedback: "Live Q&A webinars were helpful whenever I could attend." },
];

const SAMPLE_COLUMNS = Object.keys(SAMPLE_DATASET_ROWS[0]);

function formatTimestampLabel(ts: unknown): string {
  if (!ts) return "Just now";
  if (typeof ts === "object" && ts !== null && "toDate" in ts && typeof (ts as { toDate: () => Date }).toDate === "function") {
    return (ts as { toDate: () => Date }).toDate().toLocaleString();
  }
  if (ts instanceof Date) return ts.toLocaleString();
  return "Saved";
}

export const DataStudioModule: React.FC<Props> = ({ projects, onFileSaved }) => {
  const { notify, confirm } = useNotification();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  // Saved datasets drawer
  const [savedProjects, setSavedProjects] = useState<DataProjectRecord[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [runs, setRuns] = useState<DataAnalysisRunRecord[]>([]);

  // Dataset metadata & immutable original rows
  const [projectTitle, setProjectTitle] = useState("Untitled Analysis");
  const [datasetName, setDatasetName] = useState("");
  const [sourceFormat, setSourceFormat] = useState<DataProjectRecord["sourceFormat"]>("csv");
  const [linkedProjectId, setLinkedProjectId] = useState("");
  const [rawFile, setRawFile] = useState<File | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [activeSheet, setActiveSheet] = useState("");
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [inspection, setInspection] = useState<DatasetInspection | null>(null);
  const [qualitativeText, setQualitativeText] = useState("");
  const [codes, setCodes] = useState<QualitativeCode[]>([]);

  // Analysis outputs (for display + exports)
  const [correlation, setCorrelation] = useState<CorrelationMatrixResult | null>(null);
  const [crossTab, setCrossTab] = useState<CrossTabResult | null>(null);
  const [regression, setRegression] = useState<RegressionResult | null>(null);
  const [hypothesis, setHypothesis] = useState<HypothesisTestResult | null>(null);
  const [lastAiSummary, setLastAiSummary] = useState("");

  // UI state
  const [activeTab, setActiveTab] = useState<StudioTab>("inspect");
  const [testsSubTab, setTestsSubTab] = useState<"hypothesis" | "regression" | "correlation" | "crosstab">("hypothesis");
  const [searchQuery, setSearchQuery] = useState("");
  const [freqCol, setFreqCol] = useState("");
  const [chartType, setChartType] = useState<ChartKind>("bar");
  const [chartX, setChartX] = useState("");
  const [chartY, setChartY] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  // AI Test Selector Advisor
  const [advisorQuestion, setAdvisorQuestion] = useState("");
  const [advisorResult, setAdvisorResult] = useState("");
  const [advisorBusy, setAdvisorBusy] = useState(false);

  // Load saved dataset projects on mount
  const refreshProjects = useCallback(async () => {
    setLoadingProjects(true);
    try {
      const list = await listDataProjects();
      setSavedProjects(list);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not load saved datasets.", "error");
    } finally {
      setLoadingProjects(false);
    }
  }, [notify]);

  useEffect(() => {
    refreshProjects();
  }, [refreshProjects]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const numericColumns = useMemo(
    () => (inspection ? inspection.variables.filter((v) => v.type === "numeric").map((v) => v.name) : []),
    [inspection]
  );

  const categoricalColumns = useMemo(
    () =>
      inspection
        ? inspection.variables
            .filter((v) => v.type === "categorical" || v.type === "boolean")
            .map((v) => v.name)
        : [],
    [inspection]
  );

  const descriptives = useMemo(
    () => (rows.length > 0 && numericColumns.length > 0 ? computeDescriptiveStats(rows, numericColumns) : []),
    [rows, numericColumns]
  );

  const freqDistribution = useMemo(() => {
    if (!rows.length || !freqCol || !inspection) return [];
    const profile = inspection.variables.find((v) => v.name === freqCol);
    return computeFrequencyDistribution(rows, freqCol, profile?.type || "categorical");
  }, [rows, freqCol, inspection]);

  const filteredPreviewRows = useMemo(() => {
    const cap = rows.slice(0, 100);
    if (!searchQuery.trim()) return cap;
    const q = searchQuery.toLowerCase();
    return rows
      .filter((r) => columns.some((c) => String(r[c] ?? "").toLowerCase().includes(q)))
      .slice(0, 100);
  }, [rows, columns, searchQuery]);

  // Apply a newly parsed or loaded dataset
  const applyDataset = (opts: {
    name: string;
    format: DataProjectRecord["sourceFormat"];
    rows: Record<string, unknown>[];
    columns: string[];
    qualText?: string;
    sheets?: string[];
    sheet?: string;
  }) => {
    const insp = opts.rows.length > 0 ? inspectDataset(opts.rows, opts.columns) : null;
    setDatasetName(opts.name);
    setSourceFormat(opts.format);
    setRows(opts.rows);
    setColumns(opts.columns);
    setInspection(insp);
    setSheetNames(opts.sheets || []);
    setActiveSheet(opts.sheet || "");
    if (opts.qualText !== undefined) setQualitativeText(opts.qualText);
    setCorrelation(null);
    setCrossTab(null);
    setRegression(null);
    setHypothesis(null);
    setLastAiSummary("");
    setSearchQuery("");

    const numCols = insp ? insp.variables.filter((v) => v.type === "numeric").map((v) => v.name) : [];
    const catCols = insp ? insp.variables.filter((v) => v.type === "categorical" || v.type === "boolean").map((v) => v.name) : [];
    setFreqCol(catCols[0] || opts.columns[0] || "");
    setChartX(catCols[0] || numCols[0] || opts.columns[0] || "");
    setChartY(numCols[0] || opts.columns[1] || opts.columns[0] || "");
  };

  const handleUploadFile = async (file: File, sheet?: string) => {
    setUploading(true);
    try {
      const parsed = await parseUploadedDataset(file, sheet);
      setRawFile(file);
      setActiveProjectId(null);
      setRuns([]);
      setCodes([]);
      setProjectTitle(parsed.fileName.replace(/\.[^.]+$/, ""));
      applyDataset({
        name: parsed.fileName,
        format: parsed.format,
        rows: parsed.rows,
        columns: parsed.columns,
        qualText: parsed.qualitativeText ?? "",
        sheets: parsed.sheetNames,
        sheet: parsed.activeSheet,
      });
      if (parsed.rows.length === 0 && parsed.qualitativeText) {
        setActiveTab("qualitative");
        notify(`Loaded transcript "${parsed.fileName}" for qualitative analysis.`, "success");
      } else {
        setActiveTab("inspect");
        notify(
          `Loaded ${parsed.rows.length} rows × ${parsed.columns.length} columns from "${parsed.fileName}" (original preserved unchanged).`,
          "success"
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not parse uploaded file.", "error");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSheetChange = async (sheet: string) => {
    if (!rawFile) return;
    await handleUploadFile(rawFile, sheet);
  };

  const handleLoadSample = () => {
    setActiveProjectId(null);
    setRawFile(null);
    setRuns([]);
    setCodes([]);
    setProjectTitle("Instructional Delivery Outcomes Study");
    const qualSample = SAMPLE_DATASET_ROWS.map(
      (r, i) => `[P${i + 1} | ${r.Cohort}] ${String(r.Feedback)}`
    ).join("\n");
    applyDataset({
      name: "instructional_outcomes_sample.csv",
      format: "csv",
      rows: SAMPLE_DATASET_ROWS,
      columns: SAMPLE_COLUMNS,
      qualText: qualSample,
    });
    setActiveTab("inspect");
    notify("Loaded sample mixed-methods dataset (24 records, numeric + categorical + feedback).", "success");
  };

  const handleSaveProject = async () => {
    if (rows.length === 0 && !qualitativeText.trim()) {
      notify("Upload a dataset or add qualitative text before saving.", "info");
      return;
    }
    setSaving(true);
    try {
      if (activeProjectId) {
        await updateDataProject(activeProjectId, {
          title: projectTitle,
          linkedProjectId,
          qualitativeText,
          themesJson: JSON.stringify(codes).slice(0, DATA_LIMITS.themesJsonMax),
        });
        notify("Updated dataset project (original uploaded rows remain immutable).", "success");
      } else {
        const serializedRows = JSON.stringify(rows);
        if (serializedRows.length > DATA_LIMITS.originalDataJsonMax) {
          notify("Dataset exceeds cloud snapshot limit (450 KB). Analysis still runs locally & exports fully.", "info");
        }
        const created = await createDataProject({
          title: projectTitle,
          datasetName: datasetName || "dataset.csv",
          sourceFormat,
          rowCount: rows.length,
          columnCount: columns.length,
          originalDataJson: serializedRows.slice(0, DATA_LIMITS.originalDataJsonMax),
          columnsJson: JSON.stringify(columns),
          inspectionJson: JSON.stringify(inspection),
          qualitativeText,
          linkedProjectId,
        });
        setActiveProjectId(created.id);
        setRuns([]);
        notify("Dataset snapshot saved immutably to your account.", "success");
      }
      await refreshProjects();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save dataset project.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleOpenSavedProject = async (proj: DataProjectRecord) => {
    try {
      const parsedRows = proj.originalDataJson ? (JSON.parse(proj.originalDataJson) as Record<string, unknown>[]) : [];
      const parsedCols = proj.columnsJson ? (JSON.parse(proj.columnsJson) as string[]) : [];
      const parsedCodes = proj.themesJson ? (JSON.parse(proj.themesJson) as QualitativeCode[]) : [];
      setActiveProjectId(proj.id);
      setRawFile(null);
      setProjectTitle(proj.title);
      setLinkedProjectId(proj.linkedProjectId || "");
      setCodes(Array.isArray(parsedCodes) ? parsedCodes : []);
      applyDataset({
        name: proj.datasetName,
        format: proj.sourceFormat,
        rows: Array.isArray(parsedRows) ? parsedRows : [],
        columns: Array.isArray(parsedCols) ? parsedCols : [],
        qualText: proj.qualitativeText || "",
      });
      setDrawerOpen(false);
      setActiveTab(parsedRows.length > 0 ? "inspect" : "qualitative");
      const history = await listDataRuns(proj.id);
      setRuns(history);
      notify(`Loaded "${proj.title}" (${history.length} saved run(s)).`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not open saved dataset.", "error");
    }
  };

  const handleDeleteSavedProject = async (proj: DataProjectRecord) => {
    const ok = await confirm({
      title: `Delete "${proj.title}"?`,
      description: "This permanently removes the immutable dataset snapshot and its analysis history.",
      confirmLabel: "Delete Dataset",
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteDataProject(proj.id);
      if (activeProjectId === proj.id) {
        setActiveProjectId(null);
        setRuns([]);
      }
      await refreshProjects();
      notify("Dataset project deleted.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not delete dataset.", "error");
    }
  };

  const persistAnalysisRun = async (
    label: string,
    kind: DataAnalysisRunRecord["kind"],
    config: unknown,
    result: unknown,
    aiInterpretation: string
  ) => {
    if (!activeProjectId) return;
    try {
      const saved = await addDataRun(activeProjectId, {
        label,
        kind,
        configJson: JSON.stringify(config ?? {}),
        resultJson: JSON.stringify(result ?? {}),
        aiInterpretation,
      });
      setRuns((prev) => [saved, ...prev]);
      await updateDataProject(activeProjectId, {
        analysisCount: runs.length + 1,
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : "Run could not be archived to history.", "error");
    }
  };

  const handleReproduceRun = (run: DataAnalysisRunRecord) => {
    try {
      const cfg = JSON.parse(run.configJson || "{}") as Record<string, unknown>;
      if (run.kind === "hypothesis") {
        const res = runHypothesisTest({
          rows,
          testType: (cfg.testType as HypothesisTestType) || "independent_t",
          alpha: Number(cfg.alpha ?? 0.05),
          var1: String(cfg.var1 || ""),
          var2: String(cfg.var2 || ""),
          groupVar: String(cfg.groupVar || ""),
          mu0: Number(cfg.mu0 ?? 0),
        });
        setHypothesis(res);
        setTestsSubTab("hypothesis");
        setActiveTab("tests");
      } else if (run.kind === "regression") {
        const res = computeRegression(
          rows,
          String(cfg.dependentVar || ""),
          Array.isArray(cfg.predictors) ? (cfg.predictors as string[]) : []
        );
        setRegression(res);
        setTestsSubTab("regression");
        setActiveTab("tests");
      } else if (run.kind === "correlation") {
        const cols = Array.isArray(cfg.columns) ? (cfg.columns as string[]) : numericColumns;
        const res = computeCorrelationMatrix(
          rows,
          cols,
          cfg.method === "spearman" ? "spearman" : "pearson"
        );
        setCorrelation(res);
        setTestsSubTab("correlation");
        setActiveTab("tests");
      } else if (run.kind === "crosstab") {
        const res = computeCrossTab(rows, String(cfg.rowVar || ""), String(cfg.colVar || ""));
        setCrossTab(res);
        setTestsSubTab("crosstab");
        setActiveTab("tests");
      } else if (run.kind === "qualitative") {
        setActiveTab("qualitative");
      }
      if (run.aiInterpretation) setLastAiSummary(run.aiInterpretation);
      notify(`Reproduced "${run.label}" against the untouched original dataset.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not reproduce this run.", "error");
    }
  };

  const handleAskAdvisor = async () => {
    if (!advisorQuestion.trim()) {
      notify("Enter your research question or goal first.", "info");
      return;
    }
    setAdvisorBusy(true);
    try {
      const variablesSummary = inspection
        ? inspection.variables
            .map((v) => `${v.name} (${v.type}, unique=${v.uniqueCount}, missing=${v.missingPercent.toFixed(1)}%)`)
            .join("; ")
        : "No dataset uploaded yet — advise based on general research design.";
      const res = await recommendStatisticalTest({
        researchQuestion: advisorQuestion.trim(),
        rowCount: rows.length,
        variablesSummary,
      });
      setAdvisorResult(res.text);
      setLastAiSummary(res.text);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not generate recommendation.", "error");
    } finally {
      setAdvisorBusy(false);
    }
  };

  const scatterData = useMemo(() => {
    if (!rows.length || !chartX || !chartY) return [];
    return rows
      .map((r) => ({ x: Number(r[chartX]), y: Number(r[chartY]) }))
      .filter((d) => Number.isFinite(d.x) && Number.isFinite(d.y))
      .slice(0, 300);
  }, [rows, chartX, chartY]);

  const seriesData = useMemo(() => {
    if (!rows.length || !chartX) return [];
    const xProfile = inspection?.variables.find((v) => v.name === chartX);
    if (xProfile?.type === "categorical" || xProfile?.type === "boolean" || chartType === "pie") {
      const groups = new Map<string, number[]>();
      rows.forEach((r) => {
        const key = String(r[chartX] ?? "(Missing)").trim() || "(Missing)";
        if (!groups.has(key)) groups.set(key, []);
        const num = Number(r[chartY]);
        groups.get(key)!.push(Number.isFinite(num) ? num : 1);
      });
      const yIsNum = numericColumns.includes(chartY);
      return Array.from(groups.entries())
        .slice(0, 16)
        .map(([name, vals]) => ({
          name,
          value: yIsNum
            ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(3))
            : vals.length,
        }));
    }
    return rows.slice(0, 80).map((r, i) => ({
      name: String(r[chartX] ?? i + 1),
      value: Number(r[chartY]) || 0,
    }));
  }, [rows, chartX, chartY, chartType, inspection, numericColumns]);

  const handleDownloadChartSvg = () => {
    const svg = chartContainerRef.current?.querySelector("svg.recharts-surface");
    if (!svg) {
      notify("Render a chart first before downloading.", "info");
      return;
    }
    const serializer = new XMLSerializer();
    let source = serializer.serializeToString(svg);
    if (!source.includes('xmlns="http://www.w3.org/2000/svg"')) {
      source = source.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    const blob = new Blob([source], { type: "image/svg+xml;charset=utf-8" });
    saveAs(blob, `${(datasetName || "chart").replace(/\.[^.]+$/, "")}-${chartType}.svg`);
    notify("Chart exported as SVG.", "success");
  };

  const buildReportBundle = () => ({
    datasetName: datasetName || projectTitle,
    rows,
    inspection,
    descriptives,
    correlation,
    regression,
    hypothesis,
    qualitativeCodes: codes,
    aiSummary: lastAiSummary,
  });

  const handleSaveSummaryFile = async () => {
    const lines = [
      `# Statistical Analysis Summary: ${projectTitle}`,
      `**Dataset:** ${datasetName || "Untitled"}  `,
      `**Records:** ${rows.length} rows × ${columns.length} columns`,
      "",
      ...(inspection?.warnings.length
        ? ["## Data Quality Warnings", ...inspection.warnings.map((w) => `- ${w}`), ""]
        : []),
      ...(descriptives.length
        ? [
            "## Descriptive Statistics",
            "| Variable | N | Mean | SD | Median | Min | Max | IQR |",
            "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
            ...descriptives.map(
              (s) =>
                `| ${s.column} | ${s.n} | ${s.mean.toFixed(3)} | ${s.stdDev.toFixed(3)} | ${s.median.toFixed(3)} | ${s.min.toFixed(2)} | ${s.max.toFixed(2)} | ${s.iqr.toFixed(3)} |`
            ),
            "",
          ]
        : []),
      ...(hypothesis
        ? [
            `## Hypothesis Test: ${hypothesis.title}`,
            `${hypothesis.statisticLabel} = ${hypothesis.statistic.toFixed(4)}, df = ${hypothesis.dfLabel}, p = ${hypothesis.pValue < 0.001 ? "< 0.001" : hypothesis.pValue.toFixed(4)}, ${hypothesis.effectSizeLabel} = ${hypothesis.effectSize.toFixed(4)}`,
            "",
            hypothesis.summaryText,
            "",
          ]
        : []),
      ...(regression
        ? [
            `## Regression (${regression.kind})`,
            `\`${regression.equationText}\``,
            `R² = ${regression.rSquared.toFixed(4)}, Adjusted R² = ${regression.adjRSquared.toFixed(4)}, F(${regression.fDf1}, ${regression.fDf2}) = ${regression.fStat.toFixed(3)}`,
            "",
          ]
        : []),
      ...(lastAiSummary ? ["## AI Statistical Interpretation", lastAiSummary] : []),
    ];

    try {
      const saved = await createSavedFile({
        name: `${projectTitle.slice(0, 60)} — Analysis Summary.md`,
        fileType: "markdown",
        mimeType: "text/markdown",
        contentText: lines.join("\n"),
        studio: "data",
        projectId: linkedProjectId || undefined,
      });
      onFileSaved(saved);
      notify("Analysis summary saved to Saved Files.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save summary.", "error");
    }
  };

  return (
    <div className="space-y-6 relative">
      {/* Header Toolbar */}
      <header className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-lg bg-[#0B132B] text-white flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                aria-label="Analysis project title"
                className="w-full max-w-md text-lg font-bold text-[#0B132B] bg-transparent border-b border-transparent focus:border-[#2563EB] focus:outline-none truncate"
              />
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                {datasetName ? (
                  <span className="font-mono text-[#0B132B]">{datasetName}</span>
                ) : (
                  <span>Upload Excel, CSV, TSV, JSON, DOCX, or TXT data</span>
                )}
                {rows.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                    <Lock className="w-3 h-3" />
                    Original preserved unchanged
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Datasets ({savedProjects.length})
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.ods,.csv,.tsv,.json,.docx,.txt,.md"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUploadFile(f);
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-60"
            >
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              Upload Dataset
            </button>

            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#6D28D9] bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-lg"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Sample Data
            </button>

            <button
              type="button"
              disabled={saving || (rows.length === 0 && !qualitativeText.trim())}
              onClick={handleSaveProject}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {activeProjectId ? "Save Changes" : "Save Dataset"}
            </button>

            {/* Export Menu */}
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
                      exportReportPdf(buildReportBundle());
                      setExportOpen(false);
                      notify("Downloaded PDF report.", "success");
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 font-medium text-[#0B132B]"
                  >
                    Export PDF Report (.pdf)
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await exportReportDocx(buildReportBundle());
                      setExportOpen(false);
                      notify("Downloaded Word report.", "success");
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 font-medium text-[#0B132B]"
                  >
                    Export Word Report (.docx)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportReportExcel(buildReportBundle());
                      setExportOpen(false);
                      notify("Downloaded multi-sheet Excel report.", "success");
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 font-medium text-[#0B132B]"
                  >
                    Export Excel Workbook (.xlsx)
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      handleSaveSummaryFile();
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 font-medium text-[#2563EB]"
                  >
                    Save Summary to Saved Files
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Secondary row: Link project + Sheet switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-2 text-slate-600">
              <span>Link Project:</span>
              <select
                value={linkedProjectId}
                onChange={(e) => setLinkedProjectId(e.target.value)}
                className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
              >
                <option value="">None</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>

            {sheetNames.length > 1 && (
              <label className="flex items-center gap-2 text-slate-600">
                <span>Excel Sheet:</span>
                <select
                  value={activeSheet}
                  onChange={(e) => handleSheetChange(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono"
                >
                  {sheetNames.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {/* Primary Tabs */}
          <nav className="inline-flex flex-wrap bg-slate-100 p-1 rounded-lg gap-1">
            {(
              [
                ["inspect", "Inspect & Data", Database],
                ["descriptives", "Descriptives", BarChart3],
                ["tests", "Tests & Regression", CheckCircle2],
                ["charts", "Visualizations", BarChart3],
                ["qualitative", "Qualitative", MessageSquareQuote],
                ["advisor", `AI Advisor & History${runs.length ? ` (${runs.length})` : ""}`, History],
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

      {/* Empty State when no dataset and not on qualitative/advisor */}
      {rows.length === 0 && activeTab !== "qualitative" && activeTab !== "advisor" && (
        <section className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center mx-auto">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <h2 className="text-base font-bold text-[#0B132B]">
              Upload a dataset to begin statistical analysis
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Supports Excel (.xlsx, .xls, .ods), CSV, TSV, JSON, plus DOCX/TXT/MD transcripts for
              qualitative coding. All computations run deterministically against your unmodified
              source data.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
            >
              <Upload className="w-4 h-4" />
              Choose File
            </button>
            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#6D28D9] bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-lg"
            >
              <Sparkles className="w-4 h-4" />
              Load Sample Research Dataset
            </button>
          </div>
        </section>
      )}

      {/* TAB 1: INSPECT & ORIGINAL DATA */}
      {activeTab === "inspect" && inspection && rows.length > 0 && (
        <div className="space-y-5">
          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: "Total Records", value: inspection.rowCount.toLocaleString(), accent: "text-[#0B132B]" },
              { label: "Variables (Columns)", value: inspection.columnCount.toLocaleString(), accent: "text-[#2563EB]" },
              {
                label: "Missing Cells",
                value: `${inspection.totalMissingCells.toLocaleString()} (${inspection.missingCellPercent.toFixed(1)}%)`,
                accent: inspection.totalMissingCells > 0 ? "text-amber-700" : "text-emerald-700",
              },
              {
                label: "Duplicate Rows",
                value: inspection.duplicateRowCount.toLocaleString(),
                accent: inspection.duplicateRowCount > 0 ? "text-amber-700" : "text-emerald-700",
              },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">{kpi.label}</p>
                <p className={`mt-1 text-xl font-bold font-mono tabular-nums ${kpi.accent}`}>
                  {kpi.value}
                </p>
              </div>
            ))}
          </div>

          {/* Warnings */}
          {inspection.warnings.length > 0 && (
            <section className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                <AlertTriangle className="w-4 h-4" />
                Automated Data Quality Flags
              </div>
              <ul className="list-disc list-inside text-xs text-amber-800 space-y-1">
                {inspection.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </section>
          )}

          {/* Variable Profiles */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-sm font-bold text-[#0B132B]">Variable Inspection Profile</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 text-left">Variable</th>
                    <th className="px-4 py-2.5 text-left">Inferred Type</th>
                    <th className="px-4 py-2.5 text-right">Non-Missing</th>
                    <th className="px-4 py-2.5 text-right">Missing</th>
                    <th className="px-4 py-2.5 text-right">Unique</th>
                    <th className="px-4 py-2.5 text-left">Sample Values</th>
                    <th className="px-4 py-2.5 text-left">Consistency Flags</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {inspection.variables.map((v) => (
                    <tr key={v.name} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-semibold text-[#0B132B]">{v.name}</td>
                      <td className="px-4 py-2.5 font-mono text-[#2563EB] capitalize">{v.type}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{v.nonNullCount}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {v.missingCount} ({v.missingPercent.toFixed(1)}%)
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{v.uniqueCount}</td>
                      <td className="px-4 py-2.5 text-slate-500 max-w-xs truncate">
                        {v.sampleValues.join(", ")}
                      </td>
                      <td className="px-4 py-2.5 text-amber-700">
                        {v.inconsistencies.length ? v.inconsistencies.join("; ") : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Original Immutable Data Preview */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#0B132B]">
                  Original Dataset Preview{" "}
                  <span className="font-normal text-slate-400">(Read-only · first 100 matching rows)</span>
                </h2>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search records..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                />
              </div>
            </div>
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-xs">
                <thead className="bg-[#F8FAFC] sticky top-0 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 text-right font-mono text-slate-400">#</th>
                    {columns.map((c) => (
                      <th key={c} className="px-3 py-2 text-left whitespace-nowrap">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPreviewRows.map((row, ri) => (
                    <tr key={ri} className="hover:bg-slate-50/60">
                      <td className="px-3 py-2 text-right font-mono text-slate-400 tabular-nums">
                        {ri + 1}
                      </td>
                      {columns.map((c) => (
                        <td key={c} className="px-3 py-2 text-slate-700 whitespace-nowrap max-w-[260px] truncate">
                          {row[c] === null || row[c] === undefined || row[c] === "" ? (
                            <span className="text-slate-300 italic">null</span>
                          ) : (
                            String(row[c])
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: DESCRIPTIVES & FREQUENCIES */}
      {activeTab === "descriptives" && rows.length > 0 && (
        <div className="space-y-5">
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-sm font-bold text-[#0B132B]">Numeric Descriptive Statistics</h2>
            </div>
            {descriptives.length === 0 ? (
              <p className="p-6 text-xs text-slate-500">No numeric columns detected in this dataset.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5 text-left">Variable</th>
                      <th className="px-3 py-2.5 text-right">N</th>
                      <th className="px-3 py-2.5 text-right">Miss</th>
                      <th className="px-3 py-2.5 text-right">Mean</th>
                      <th className="px-3 py-2.5 text-right">SD</th>
                      <th className="px-3 py-2.5 text-right">Var</th>
                      <th className="px-3 py-2.5 text-right">Median</th>
                      <th className="px-3 py-2.5 text-right">Mode</th>
                      <th className="px-3 py-2.5 text-right">Min</th>
                      <th className="px-3 py-2.5 text-right">Q1</th>
                      <th className="px-3 py-2.5 text-right">Q3</th>
                      <th className="px-3 py-2.5 text-right">IQR</th>
                      <th className="px-3 py-2.5 text-right">Max</th>
                      <th className="px-3 py-2.5 text-right">Skew</th>
                      <th className="px-3 py-2.5 text-right">Kurt</th>
                      <th className="px-3 py-2.5 text-right">95% CI</th>
                      <th className="px-3 py-2.5 text-right">Outliers</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {descriptives.map((s) => (
                      <tr key={s.column} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2.5 font-sans font-semibold text-[#0B132B] whitespace-nowrap">{s.column}</td>
                        <td className="px-3 py-2.5 text-right">{s.n}</td>
                        <td className="px-3 py-2.5 text-right">{s.missing}</td>
                        <td className="px-3 py-2.5 text-right text-[#2563EB] font-semibold">{s.mean.toFixed(3)}</td>
                        <td className="px-3 py-2.5 text-right">{s.stdDev.toFixed(3)}</td>
                        <td className="px-3 py-2.5 text-right">{s.variance.toFixed(3)}</td>
                        <td className="px-3 py-2.5 text-right">{s.median.toFixed(3)}</td>
                        <td className="px-3 py-2.5 text-right">{s.mode}</td>
                        <td className="px-3 py-2.5 text-right">{s.min.toFixed(2)}</td>
                        <td className="px-3 py-2.5 text-right">{s.q1.toFixed(2)}</td>
                        <td className="px-3 py-2.5 text-right">{s.q3.toFixed(2)}</td>
                        <td className="px-3 py-2.5 text-right">{s.iqr.toFixed(2)}</td>
                        <td className="px-3 py-2.5 text-right">{s.max.toFixed(2)}</td>
                        <td className="px-3 py-2.5 text-right">{s.skewness.toFixed(2)}</td>
                        <td className="px-3 py-2.5 text-right">{s.kurtosis.toFixed(2)}</td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          [{s.ci95Low.toFixed(2)}, {s.ci95High.toFixed(2)}]
                        </td>
                        <td className="px-3 py-2.5 text-right">{s.outlierCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Frequency Distribution */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-[#0B132B]">Frequency Distribution</h2>
              <select
                value={freqCol}
                onChange={(e) => setFreqCol(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              >
                {columns.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-6 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-left">Value / Bin</th>
                      <th className="px-3 py-2 text-right">Count</th>
                      <th className="px-3 py-2 text-right">%</th>
                      <th className="px-3 py-2 text-right">Cumulative %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {freqDistribution.map((f) => (
                      <tr key={f.label}>
                        <td className="px-3 py-2 font-sans text-[#0B132B]">{f.label}</td>
                        <td className="px-3 py-2 text-right">{f.count}</td>
                        <td className="px-3 py-2 text-right">{f.percent.toFixed(1)}%</td>
                        <td className="px-3 py-2 text-right">{f.cumulativePercent.toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="lg:col-span-6 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={freqDistribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#2563EB" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: TESTS & REGRESSION */}
      {activeTab === "tests" && rows.length > 0 && (
        <DataTestsPanel
          datasetName={datasetName || projectTitle}
          rows={rows}
          columns={columns}
          numericColumns={numericColumns}
          categoricalColumns={categoricalColumns}
          correlation={correlation}
          crossTab={crossTab}
          regression={regression}
          hypothesis={hypothesis}
          controlledSubTab={testsSubTab}
          onSubTabChange={setTestsSubTab}
          onResult={(payload) => {
            if (payload.correlation) setCorrelation(payload.correlation);
            if (payload.crossTab) setCrossTab(payload.crossTab);
            if (payload.regression) setRegression(payload.regression);
            if (payload.hypothesis) setHypothesis(payload.hypothesis);
            persistAnalysisRun(payload.label, payload.kind, payload.config, payload.result, "");
          }}
          onSaveInterpretation={async (label, kind, config, result, text) => {
            setLastAiSummary(text);
            await persistAnalysisRun(label, kind, config, result, text);
          }}
        />
      )}

      {/* TAB 4: VISUALIZATIONS */}
      {activeTab === "charts" && rows.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Chart Type</label>
                <select
                  value={chartType}
                  onChange={(e) => setChartType(e.target.value as ChartKind)}
                  className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  <option value="bar">Bar Chart</option>
                  <option value="line">Line Chart</option>
                  <option value="area">Area Chart</option>
                  <option value="scatter">Scatter Plot</option>
                  <option value="pie">Pie Chart</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {chartType === "pie" ? "Category" : "X-Axis / Group"}
                </label>
                <select
                  value={chartX}
                  onChange={(e) => setChartX(e.target.value)}
                  className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  {columns.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {chartType === "scatter" ? "Y-Axis (Numeric)" : "Y-Axis / Metric"}
                </label>
                <select
                  value={chartY}
                  onChange={(e) => setChartY(e.target.value)}
                  className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  {columns.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownloadChartSvg}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <ImageDown className="w-3.5 h-3.5" />
              Download Chart SVG
            </button>
          </div>

          <div ref={chartContainerRef} className="h-[380px] w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              {chartType === "bar" ? (
                <BarChart data={seriesData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="value" name={chartY || "Count"} fill="#2563EB" radius={[4, 4, 0, 0]} />
                </BarChart>
              ) : chartType === "line" ? (
                <LineChart data={seriesData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="value" name={chartY} stroke="#6D28D9" strokeWidth={2.5} />
                </LineChart>
              ) : chartType === "area" ? (
                <AreaChart data={seriesData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Area type="monotone" dataKey="value" name={chartY} stroke="#2563EB" fill="#2563EB" fillOpacity={0.18} />
                </AreaChart>
              ) : chartType === "scatter" ? (
                <ScatterChart>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="x" name={chartX} type="number" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="y" name={chartY} type="number" tick={{ fontSize: 11 }} />
                  <Tooltip cursor={{ strokeDasharray: "3 3" }} />
                  <Scatter name={`${chartX} vs ${chartY}`} data={scatterData} fill="#6D28D9" />
                </ScatterChart>
              ) : (
                <PieChart>
                  <Pie
                    data={seriesData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={125}
                    label
                  >
                    {seriesData.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              )}
            </ResponsiveContainer>
          </div>
          <p className="text-[11px] text-slate-500">
            Charts are computed directly from your uploaded dataset. Categorical X-axes display group
            means for numeric Y-axes or record counts otherwise.
          </p>
        </section>
      )}

      {/* TAB 5: QUALITATIVE & THEMES */}
      {activeTab === "qualitative" && (
        <DataQualitativeTab
          columns={columns}
          rows={rows}
          qualitativeText={qualitativeText}
          codes={codes}
          onChangeText={setQualitativeText}
          onChangeCodes={async (updated) => {
            setCodes(updated);
            if (activeProjectId) {
              try {
                await updateDataProject(activeProjectId, {
                  themesJson: JSON.stringify(updated).slice(0, DATA_LIMITS.themesJsonMax),
                });
              } catch {
                // ignore transient save errors while editing
              }
            }
          }}
          onSaveRun={async (label, summary, resultObj) => {
            setLastAiSummary(summary);
            if (activeProjectId) {
              await updateDataProject(activeProjectId, {
                qualitativeText,
                themesJson: JSON.stringify((resultObj as { codes?: QualitativeCode[] })?.codes || codes).slice(
                  0,
                  DATA_LIMITS.themesJsonMax
                ),
              });
            }
            await persistAnalysisRun(label, "qualitative", { approach: "thematic" }, resultObj, summary);
          }}
        />
      )}

      {/* TAB 6: AI TEST SELECTOR ADVISOR & REPRODUCIBLE HISTORY */}
      {activeTab === "advisor" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* AI Test Selector */}
          <section className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-[#0B132B]">Statistical Method Selector</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Describe your research question. The advisor inspects your actual variable types,
                sample size, and assumptions to recommend suitable tests.
              </p>
            </div>
            <textarea
              rows={4}
              value={advisorQuestion}
              onChange={(e) => setAdvisorQuestion(e.target.value)}
              placeholder="e.g., Does PostScore differ significantly across Cohort groups (Hybrid, Traditional, Online), and do StudyHours predict PostScore?"
              className="w-full px-3 py-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
            />
            <button
              type="button"
              disabled={advisorBusy}
              onClick={handleAskAdvisor}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#6D28D9] hover:bg-purple-800 rounded-lg disabled:opacity-60"
            >
              {advisorBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Recommend Statistical Technique
            </button>
            {advisorResult && (
              <div className="pt-4 border-t border-slate-100 text-xs leading-relaxed">
                <MarkdownRenderer content={advisorResult} />
              </div>
            )}
          </section>

          {/* Reproducible History */}
          <section className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-[#0B132B]">Reproducible Analysis History</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeProjectId
                  ? "Every test run is archived with its exact parameters. Re-run any entry against the untouched original dataset."
                  : "Click \"Save Dataset\" above to archive reproducible analysis runs to your account."}
              </p>
            </div>

            {runs.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">
                No archived analysis runs yet for this dataset.
              </p>
            ) : (
              <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
                {runs.map((run) => (
                  <div
                    key={run.id}
                    className="border border-slate-200 rounded-lg p-3.5 space-y-2 hover:bg-slate-50/50"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0B132B] truncate">{run.label}</p>
                        <p className="text-[11px] text-slate-500 capitalize">
                          {run.kind} · {formatTimestampLabel(run.createdAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleReproduceRun(run)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-md shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reproduce
                      </button>
                    </div>
                    {run.aiInterpretation && (
                      <p className="text-[11px] text-slate-600 line-clamp-3">
                        {run.aiInterpretation.replace(/[#*`]/g, "")}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Saved Datasets Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-[#060B19]/50" onClick={() => setDrawerOpen(false)} />
          <aside className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col z-10">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0B132B]">Saved Dataset Projects</h2>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1 text-slate-400 hover:text-[#0B132B]"
                aria-label="Close saved datasets drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {loadingProjects ? (
                <div className="py-12 flex items-center justify-center text-xs text-slate-500 gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading datasets...
                </div>
              ) : savedProjects.length === 0 ? (
                <p className="text-xs text-slate-400 py-10 text-center">
                  No saved datasets yet. Upload a dataset and click &ldquo;Save Dataset&rdquo;.
                </p>
              ) : (
                savedProjects.map((p) => (
                  <div
                    key={p.id}
                    className={`border rounded-xl p-3.5 space-y-2 transition-colors ${
                      activeProjectId === p.id
                        ? "border-[#2563EB] bg-blue-50/40"
                        : "border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenSavedProject(p)}
                        className="text-left min-w-0 flex-1"
                      >
                        <p className="text-xs font-bold text-[#0B132B] truncate">{p.title}</p>
                        <p className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                          {p.datasetName}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedProject(p)}
                        className="p-1 text-slate-400 hover:text-red-600"
                        aria-label={`Delete ${p.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>
                        {p.rowCount} rows · {p.columnCount} cols · {p.sourceFormat.toUpperCase()}
                      </span>
                      <span>{p.analysisCount || 0} run(s)</span>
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
