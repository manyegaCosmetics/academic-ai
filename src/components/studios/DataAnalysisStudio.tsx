import React, { useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Loader2, Save, Send, Upload, X } from "lucide-react";
import { AcademicProject, SavedFile } from "../../types/academic";
import { generateAIResponse } from "../../lib/aiClient";
import { createSavedFile } from "../../lib/firestore";
import { formatReadableFirestoreError } from "../../lib/firebase";
import { useNotification } from "../../contexts/NotificationContext";
import { MarkdownRenderer } from "../MarkdownRenderer";

interface DataAnalysisStudioProps {
  projects: AcademicProject[];
  onFileSaved: (file: SavedFile) => void;
}

interface ColumnStats {
  column: string;
  count: number;
  missing: number;
  mean: number;
  median: number;
  stdDev: number;
  min: number;
  max: number;
}

function computeStats(rows: Record<string, unknown>[], numericCols: string[]): ColumnStats[] {
  return numericCols.map((col) => {
    const vals: number[] = [];
    let missing = 0;
    for (const r of rows) {
      const raw = r[col];
      if (raw === null || raw === undefined || raw === "") {
        missing++;
        continue;
      }
      const num = Number(raw);
      if (Number.isFinite(num)) vals.push(num);
      else missing++;
    }
    if (vals.length === 0) {
      return { column: col, count: 0, missing, mean: 0, median: 0, stdDev: 0, min: 0, max: 0 };
    }
    const sorted = [...vals].sort((a, b) => a - b);
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    const variance =
      vals.length > 1
        ? vals.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / (vals.length - 1)
        : 0;
    const mid = Math.floor(sorted.length / 2);
    const median =
      sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];

    return {
      column: col,
      count: vals.length,
      missing,
      mean,
      median,
      stdDev: Math.sqrt(variance),
      min: sorted[0],
      max: sorted[sorted.length - 1],
    };
  });
}

const SAMPLE_LAB_CSV = `Cohort,StudyHours,LabScore,ExamScore,AttendancePct
Group_A,4.5,78,74,88
Group_A,6.2,84,81,92
Group_A,7.8,91,87,96
Group_A,3.1,68,65,80
Group_B,5.4,82,79,90
Group_B,8.5,95,93,98
Group_B,6.0,85,80,91
Group_B,2.8,64,61,76
Group_C,9.1,96,94,99
Group_C,4.0,73,70,84
Group_C,7.2,89,86,95
Group_C,5.9,80,78,89`;

export const DataAnalysisStudio: React.FC<DataAnalysisStudioProps> = ({
  projects,
  onFileSaved,
}) => {
  const { notify } = useNotification();
  const fileRef = useRef<HTMLInputElement>(null);

  const [datasetName, setDatasetName] = useState<string>("");
  const [rawCsv, setRawCsv] = useState<string>("");
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [chartType, setChartType] = useState<"bar" | "line" | "scatter">("bar");
  const [xCol, setXCol] = useState<string>("");
  const [yCol, setYCol] = useState<string>("");
  const [projectId, setProjectId] = useState<string>("");

  const [question, setQuestion] = useState("");
  const [analysisText, setAnalysisText] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);

  const parseCsvText = (name: string, text: string) => {
    const result = Papa.parse<Record<string, unknown>>(text.trim(), {
      header: true,
      dynamicTyping: true,
      skipEmptyLines: true,
    });
    if (!result.data || result.data.length === 0) {
      notify("CSV appears empty or invalid.", "error");
      return;
    }
    const cols = result.meta.fields || Object.keys(result.data[0] || {});
    setDatasetName(name);
    setRawCsv(text);
    setRows(result.data.slice(0, 500));
    setColumns(cols);

    const nums = cols.filter((c) => result.data.some((r) => typeof r[c] === "number"));
    setXCol(cols[0] || "");
    setYCol(nums[0] || cols[1] || cols[0] || "");
    setAnalysisText("");
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 450_000) {
      notify("Please upload CSV files under 450 KB.", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => parseCsvText(file.name, String(reader.result || ""));
    reader.readAsText(file);
    e.target.value = "";
  };

  const numericColumns = useMemo(
    () => columns.filter((c) => rows.some((r) => typeof r[c] === "number" && Number.isFinite(r[c]))),
    [columns, rows]
  );

  const stats = useMemo(() => computeStats(rows, numericColumns), [rows, numericColumns]);

  const handleSaveCsv = async () => {
    if (!rawCsv) return;
    setSaving(true);
    try {
      const saved = await createSavedFile({
        name: datasetName || "dataset.csv",
        fileType: "csv",
        mimeType: "text/csv",
        contentText: rawCsv,
        studio: "data",
        projectId,
      });
      onFileSaved(saved);
      notify(`Saved "${saved.name}" to Saved Files.`, "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleRunAIAnalysis = async () => {
    if (rows.length === 0) {
      notify("Upload a CSV dataset or load the sample lab dataset first.", "info");
      return;
    }
    setAnalyzing(true);
    try {
      const statsTable = stats
        .map(
          (s) =>
            `${s.column}: n=${s.count}, missing=${s.missing}, mean=${s.mean.toFixed(
              3
            )}, median=${s.median.toFixed(3)}, sd=${s.stdDev.toFixed(3)}, min=${s.min}, max=${s.max}`
        )
        .join("\n");

      const samplePreview = rows
        .slice(0, 12)
        .map((r) => JSON.stringify(r))
        .join("\n");

      const contextText = `Dataset: ${datasetName} (${rows.length} rows, ${columns.length} columns)
Columns: ${columns.join(", ")}

Exact Computed Descriptive Statistics:
${statsTable}

First 12 Rows:
${samplePreview}`;

      const userPrompt =
        question.trim() ||
        "Analyze these descriptive statistics, identify potential relationships or outliers, recommend appropriate hypothesis tests with their assumptions, and provide reproducible Python (scipy/pandas) code to run the analysis.";

      const res = await generateAIResponse({
        studio: "data",
        prompt: userPrompt,
        contextText,
        depth: "balanced",
      });
      setAnalysisText(res.text);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Analysis failed.", "error");
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-[#0B132B] tracking-tight">
            Data Analysis Studio
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Compute exact descriptive statistics, visualize CSV datasets, and request statistical
            test guidance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            aria-label="Link to project"
            className="text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg px-3 py-2"
          >
            <option value="">No project linked</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>

          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={handleUpload}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            Upload CSV
          </button>
          <button
            type="button"
            onClick={() => parseCsvText("sample_study_hours.csv", SAMPLE_LAB_CSV)}
            className="px-4 py-2 text-sm font-medium text-[#0B132B] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            Load Sample CSV
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] py-16 px-6 text-center">
          <Upload className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-[#0B132B]">No dataset loaded</h2>
          <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
            Upload any CSV file under 450 KB to calculate real statistics locally and plot
            interactive charts, or load the sample lab CSV to try the workflow.
          </p>
        </div>
      ) : (
        <>
          {/* Dataset header */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700">
              <strong className="text-[#0B132B]">{datasetName}</strong>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{rows.length} rows</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{columns.length} columns</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B132B] bg-white border border-slate-300 hover:bg-slate-100 rounded-md"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Save CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  setRows([]);
                  setColumns([]);
                  setRawCsv("");
                  setAnalysisText("");
                }}
                className="p-1.5 text-slate-500 hover:text-[#0B132B]"
                aria-label="Clear dataset"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Interactive Chart */}
          <div className="rounded-xl bg-white border border-slate-200 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <h2 className="text-base font-bold text-[#0B132B]">Interactive Visualization</h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                  {(["bar", "line", "scatter"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setChartType(t)}
                      className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                        chartType === t
                          ? "bg-white text-[#0B132B] shadow-sm"
                          : "text-slate-600 hover:text-[#0B132B]"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <select
                  value={xCol}
                  onChange={(e) => setXCol(e.target.value)}
                  aria-label="X axis column"
                  className="text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5"
                >
                  {columns.map((c) => (
                    <option key={c} value={c}>
                      X: {c}
                    </option>
                  ))}
                </select>
                <select
                  value={yCol}
                  onChange={(e) => setYCol(e.target.value)}
                  aria-label="Y axis column"
                  className="text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5"
                >
                  {numericColumns.map((c) => (
                    <option key={c} value={c}>
                      Y: {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {chartType === "bar" ? (
                  <BarChart data={rows.slice(0, 40)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey={xCol} tick={{ fontSize: 12, fill: "#475569" }} />
                    <YAxis tick={{ fontSize: 12, fill: "#475569" }} />
                    <Tooltip />
                    <Bar dataKey={yCol} fill="#2563EB" radius={[4, 4, 0, 0]} />
                  </BarChart>
                ) : chartType === "line" ? (
                  <LineChart data={rows.slice(0, 60)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey={xCol} tick={{ fontSize: 12, fill: "#475569" }} />
                    <YAxis tick={{ fontSize: 12, fill: "#475569" }} />
                    <Tooltip />
                    <Line
                      type="monotone"
                      dataKey={yCol}
                      stroke="#2563EB"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                ) : (
                  <ScatterChart>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis type="number" dataKey={xCol} name={xCol} tick={{ fontSize: 12 }} />
                    <YAxis type="number" dataKey={yCol} name={yCol} tick={{ fontSize: 12 }} />
                    <Tooltip cursor={{ strokeDasharray: "3 3" }} />
                    <Scatter data={rows} fill="#6D28D9" />
                  </ScatterChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          {/* Exact Descriptive Statistics Table */}
          <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-base font-bold text-[#0B132B]">
                Descriptive Statistics (Numeric Columns)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F8FAFC] text-xs font-semibold text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 text-left">Column</th>
                    <th className="px-4 py-2.5 text-right">Count</th>
                    <th className="px-4 py-2.5 text-right">Missing</th>
                    <th className="px-4 py-2.5 text-right">Mean</th>
                    <th className="px-4 py-2.5 text-right">Median</th>
                    <th className="px-4 py-2.5 text-right">Std Dev</th>
                    <th className="px-4 py-2.5 text-right">Min</th>
                    <th className="px-4 py-2.5 text-right">Max</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-xs tabular-nums">
                  {stats.map((s) => (
                    <tr key={s.column} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-sans font-semibold text-[#0B132B]">
                        {s.column}
                      </td>
                      <td className="px-4 py-2.5 text-right">{s.count}</td>
                      <td className="px-4 py-2.5 text-right">{s.missing}</td>
                      <td className="px-4 py-2.5 text-right">{s.mean.toFixed(3)}</td>
                      <td className="px-4 py-2.5 text-right">{s.median.toFixed(3)}</td>
                      <td className="px-4 py-2.5 text-right">{s.stdDev.toFixed(3)}</td>
                      <td className="px-4 py-2.5 text-right">{s.min.toFixed(2)}</td>
                      <td className="px-4 py-2.5 text-right">{s.max.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* AI Statistical Interpretation */}
          <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-4">
            <h2 className="text-base font-bold text-[#0B132B]">
              AI Statistical Interpretation &amp; Test Recommendations
            </h2>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a question about this dataset (e.g., which test compares Group A vs B?)"
                className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
              />
              <button
                type="button"
                disabled={analyzing}
                onClick={handleRunAIAnalysis}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 disabled:bg-slate-300 rounded-lg whitespace-nowrap"
              >
                {analyzing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                Analyze Dataset
              </button>
            </div>

            {analysisText && (
              <div className="mt-4 pt-4 border-t border-slate-100">
                <MarkdownRenderer content={analysisText} />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
