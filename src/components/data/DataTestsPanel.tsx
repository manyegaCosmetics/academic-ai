import React, { useState } from "react";
import {
  ComposedChart,
  CartesianGrid,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Loader2, Play, Sparkles } from "lucide-react";
import {
  CorrelationMatrixResult,
  CrossTabResult,
  HypothesisTestResult,
  HypothesisTestType,
  RegressionResult,
} from "../../types/dataAnalysis";
import {
  computeCorrelationMatrix,
  computeCrossTab,
  computeRegression,
  formatPValue,
  runHypothesisTest,
} from "../../lib/statEngine";
import { interpretStatisticalOutput } from "../../lib/dataApi";
import { MarkdownRenderer } from "../MarkdownRenderer";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  datasetName: string;
  rows: Record<string, unknown>[];
  columns: string[];
  numericColumns: string[];
  categoricalColumns: string[];
  correlation: CorrelationMatrixResult | null;
  crossTab: CrossTabResult | null;
  regression: RegressionResult | null;
  hypothesis: HypothesisTestResult | null;
  onResult: (payload: {
    correlation?: CorrelationMatrixResult;
    crossTab?: CrossTabResult;
    regression?: RegressionResult;
    hypothesis?: HypothesisTestResult;
    kind: "correlation" | "crosstab" | "regression" | "hypothesis";
    label: string;
    config: unknown;
    result: unknown;
  }) => void;
  onSaveInterpretation: (label: string, kind: "correlation" | "crosstab" | "regression" | "hypothesis", config: unknown, result: unknown, text: string) => Promise<void>;
  controlledSubTab?: "hypothesis" | "regression" | "correlation" | "crosstab";
  onSubTabChange?: (tab: "hypothesis" | "regression" | "correlation" | "crosstab") => void;
}

export const DataTestsPanel: React.FC<Props> = ({
  datasetName,
  rows,
  columns,
  numericColumns,
  categoricalColumns,
  correlation,
  crossTab,
  regression,
  hypothesis,
  onResult,
  onSaveInterpretation,
  controlledSubTab,
  onSubTabChange,
}) => {
  const { notify } = useNotification();
  const [internalSubTab, setInternalSubTab] = useState<"hypothesis" | "regression" | "correlation" | "crosstab">(
    "hypothesis"
  );
  const subTab = controlledSubTab ?? internalSubTab;
  const setSubTab = (tab: "hypothesis" | "regression" | "correlation" | "crosstab") => {
    setInternalSubTab(tab);
    onSubTabChange?.(tab);
  };

  // Hypothesis test config
  const [testType, setTestType] = useState<HypothesisTestType>("independent_t");
  const [alpha, setAlpha] = useState(0.05);
  const [hVar1, setHVar1] = useState(numericColumns[0] || columns[0] || "");
  const [hVar2, setHVar2] = useState(numericColumns[1] || categoricalColumns[1] || columns[1] || "");
  const [hGroup, setHGroup] = useState(categoricalColumns[0] || columns[0] || "");
  const [mu0, setMu0] = useState(0);

  // Regression config
  const [regY, setRegY] = useState(numericColumns[0] || "");
  const [regX, setRegX] = useState<string[]>(numericColumns.slice(1, 2));

  // Correlation config
  const [corrMethod, setCorrMethod] = useState<"pearson" | "spearman">("pearson");

  // Cross-tab config
  const [ctRow, setCtRow] = useState(categoricalColumns[0] || columns[0] || "");
  const [ctCol, setCtCol] = useState(categoricalColumns[1] || columns[1] || columns[0] || "");

  // AI interpretation
  const [interpreting, setInterpreting] = useState(false);
  const [interpretationText, setInterpretationText] = useState("");

  const execHypothesis = () => {
    try {
      const res = runHypothesisTest({
        rows,
        testType,
        alpha,
        var1: hVar1,
        var2: hVar2,
        groupVar: hGroup,
        mu0,
      });
      onResult({
        hypothesis: res,
        kind: "hypothesis",
        label: res.title,
        config: { testType, alpha, var1: hVar1, var2: hVar2, groupVar: hGroup, mu0 },
        result: res,
      });
      setInterpretationText("");
      notify(`${res.statisticLabel} = ${res.statistic.toFixed(3)}, p = ${formatPValue(res.pValue)}`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not run test.", "error");
    }
  };

  const execRegression = () => {
    try {
      const res = computeRegression(rows, regY, regX);
      onResult({
        regression: res,
        kind: "regression",
        label: `${res.kind === "simple" ? "Simple" : "Multiple"} OLS: ${regY}`,
        config: { dependentVar: regY, predictors: regX },
        result: res,
      });
      setInterpretationText("");
      notify(`R² = ${res.rSquared.toFixed(3)}, F = ${res.fStat.toFixed(2)}`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not fit regression.", "error");
    }
  };

  const execCorrelation = () => {
    if (numericColumns.length < 2) {
      notify("Need at least 2 numeric columns for correlation.", "info");
      return;
    }
    const res = computeCorrelationMatrix(rows, numericColumns, corrMethod);
    onResult({
      correlation: res,
      kind: "correlation",
      label: `${corrMethod === "pearson" ? "Pearson" : "Spearman"} Correlation Matrix`,
      config: { method: corrMethod, columns: res.columns },
      result: res,
    });
    setInterpretationText("");
    notify(`Computed ${corrMethod} matrix for ${res.columns.length} variables.`, "success");
  };

  const execCrossTab = () => {
    if (!ctRow || !ctCol || ctRow === ctCol) {
      notify("Select two distinct variables for cross-tabulation.", "info");
      return;
    }
    const res = computeCrossTab(rows, ctRow, ctCol);
    onResult({
      crossTab: res,
      kind: "crosstab",
      label: `Cross-Tab: ${ctRow} × ${ctCol}`,
      config: { rowVar: ctRow, colVar: ctCol },
      result: res,
    });
    setInterpretationText("");
    notify(`χ² = ${res.chiSquare.toFixed(3)}, p = ${formatPValue(res.pValue)}`, "success");
  };

  const handleInterpretActive = async () => {
    let payload: unknown = null;
    let label = "";
    let kind: "correlation" | "crosstab" | "regression" | "hypothesis" = subTab;
    let config: unknown = {};

    if (subTab === "hypothesis" && hypothesis) {
      payload = hypothesis;
      label = hypothesis.title;
      config = { testType, alpha, var1: hVar1, var2: hVar2, groupVar: hGroup, mu0 };
    } else if (subTab === "regression" && regression) {
      payload = { ...regression, scatterPoints: undefined };
      label = `${regression.kind} OLS: ${regression.dependentVar}`;
      config = { dependentVar: regY, predictors: regX };
    } else if (subTab === "correlation" && correlation) {
      payload = correlation;
      label = `${correlation.method} correlation`;
      config = { method: correlation.method };
    } else if (subTab === "crosstab" && crossTab) {
      payload = crossTab;
      label = `Cross-Tab ${crossTab.rowVar} × ${crossTab.colVar}`;
      config = { rowVar: ctRow, colVar: ctCol };
    } else {
      notify("Run a statistical test first before interpreting.", "info");
      return;
    }

    setInterpreting(true);
    try {
      const res = await interpretStatisticalOutput({
        analysisType: label,
        datasetName,
        computedOutputJson: JSON.stringify(payload).slice(0, 40000),
      });
      setInterpretationText(res.text);
      await onSaveInterpretation(label, kind, config, payload, res.text);
      notify("Interpretation generated from exact computed values & saved to history.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not interpret output.", "error");
    } finally {
      setInterpreting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Test Picker */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap bg-slate-100 p-1 rounded-lg gap-1">
          {(
            [
              ["hypothesis", "Hypothesis Tests"],
              ["regression", "Regression (OLS)"],
              ["correlation", "Correlation Matrix"],
              ["crosstab", "Cross-Tab & χ²"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setSubTab(id);
                setInterpretationText("");
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                subTab === id ? "bg-white text-[#0B132B] shadow-sm" : "text-slate-600 hover:text-[#0B132B]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={interpreting}
          onClick={handleInterpretActive}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#6D28D9] hover:bg-purple-800 rounded-lg disabled:opacity-60"
        >
          {interpreting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          Interpret Active Output
        </button>
      </div>

      {/* HYPOTHESIS TESTS */}
      {subTab === "hypothesis" && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Test</label>
              <select
                value={testType}
                onChange={(e) => setTestType(e.target.value as HypothesisTestType)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="one_sample_t">One-Sample t-Test</option>
                <option value="independent_t">Independent t-Test (Welch)</option>
                <option value="paired_t">Paired-Samples t-Test</option>
                <option value="one_way_anova">One-Way ANOVA</option>
                <option value="chi_square">Chi-Square Independence</option>
                <option value="mann_whitney">Mann-Whitney U (Non-param.)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {testType === "chi_square" ? "Variable 1 (Cat.)" : "Outcome Variable (Y)"}
              </label>
              <select
                value={hVar1}
                onChange={(e) => setHVar1(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                {(testType === "chi_square" ? columns : numericColumns).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            {testType === "one_sample_t" && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Test Value μ₀</label>
                <input
                  type="number"
                  value={mu0}
                  onChange={(e) => setMu0(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
            )}
            {(testType === "paired_t" || testType === "chi_square") && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Variable 2</label>
                <select
                  value={hVar2}
                  onChange={(e) => setHVar2(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  {(testType === "chi_square" ? columns : numericColumns).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            )}
            {(testType === "independent_t" || testType === "one_way_anova" || testType === "mann_whitney") && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Grouping Factor</label>
                <select
                  value={hGroup}
                  onChange={(e) => setHGroup(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  {columns.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Alpha (α)</label>
              <select
                value={alpha}
                onChange={(e) => setAlpha(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg tabular-nums"
              >
                <option value={0.01}>0.01</option>
                <option value={0.05}>0.05</option>
                <option value={0.1}>0.10</option>
              </select>
            </div>
            <button
              type="button"
              onClick={execHypothesis}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
            >
              <Play className="w-3.5 h-3.5" />
              Run Test
            </button>
          </div>

          {hypothesis && (
            <div className="space-y-4 pt-4 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0B132B]">{hypothesis.title}</h3>
                <span
                  className={`text-xs font-bold ${
                    hypothesis.significant ? "text-emerald-700" : "text-slate-600"
                  }`}
                >
                  {hypothesis.significant ? "Statistically Significant (Reject H₀)" : "Not Significant (Retain H₀)"}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-3">
                  <p className="text-slate-500">{hypothesis.statisticLabel}-Statistic</p>
                  <p className="text-base font-bold font-mono text-[#0B132B] tabular-nums">
                    {hypothesis.statistic.toFixed(4)}
                  </p>
                </div>
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-3">
                  <p className="text-slate-500">df / z</p>
                  <p className="text-base font-bold font-mono text-[#0B132B] tabular-nums">
                    {hypothesis.dfLabel}
                  </p>
                </div>
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-3">
                  <p className="text-slate-500">p-Value</p>
                  <p className="text-base font-bold font-mono text-[#2563EB] tabular-nums">
                    {formatPValue(hypothesis.pValue)}
                  </p>
                </div>
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-3">
                  <p className="text-slate-500">{hypothesis.effectSizeLabel}</p>
                  <p className="text-base font-bold font-mono text-[#0B132B] tabular-nums">
                    {hypothesis.effectSize.toFixed(4)}
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-700">{hypothesis.summaryText}</p>
              <p className="text-[11px] text-slate-500 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {hypothesis.assumptionsNote}
              </p>

              {hypothesis.groups && hypothesis.groups.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 text-left">Group</th>
                        <th className="px-3 py-2 text-right">n</th>
                        <th className="px-3 py-2 text-right">Mean</th>
                        <th className="px-3 py-2 text-right">SD</th>
                        <th className="px-3 py-2 text-right">Median</th>
                        <th className="px-3 py-2 text-right">Min</th>
                        <th className="px-3 py-2 text-right">Max</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {hypothesis.groups.map((g) => (
                        <tr key={g.group}>
                          <td className="px-3 py-2 font-sans font-semibold text-[#0B132B]">{g.group}</td>
                          <td className="px-3 py-2 text-right">{g.n}</td>
                          <td className="px-3 py-2 text-right">{g.mean.toFixed(3)}</td>
                          <td className="px-3 py-2 text-right">{g.stdDev.toFixed(3)}</td>
                          <td className="px-3 py-2 text-right">{g.median.toFixed(3)}</td>
                          <td className="px-3 py-2 text-right">{g.min.toFixed(2)}</td>
                          <td className="px-3 py-2 text-right">{g.max.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {hypothesis.anovaTable && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 text-left">Source</th>
                        <th className="px-3 py-2 text-right">SS</th>
                        <th className="px-3 py-2 text-right">df</th>
                        <th className="px-3 py-2 text-right">MS</th>
                        <th className="px-3 py-2 text-right">F</th>
                        <th className="px-3 py-2 text-right">p</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {hypothesis.anovaTable.map((row) => (
                        <tr key={row.source}>
                          <td className="px-3 py-2 font-sans font-semibold">{row.source}</td>
                          <td className="px-3 py-2 text-right">{row.ss.toFixed(3)}</td>
                          <td className="px-3 py-2 text-right">{row.df}</td>
                          <td className="px-3 py-2 text-right">{row.ms.toFixed(3)}</td>
                          <td className="px-3 py-2 text-right">{row.f !== undefined ? row.f.toFixed(3) : "—"}</td>
                          <td className="px-3 py-2 text-right">{row.p !== undefined ? formatPValue(row.p) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* REGRESSION */}
      {subTab === "regression" && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            <div className="md:col-span-4">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Dependent Variable (Y)
              </label>
              <select
                value={regY}
                onChange={(e) => setRegY(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                {numericColumns.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="md:col-span-6">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Predictor(s) (X) — select 1 for simple or multiple for OLS
              </label>
              <div className="flex flex-wrap gap-2">
                {numericColumns
                  .filter((c) => c !== regY)
                  .map((c) => {
                    const checked = regX.includes(c);
                    return (
                      <label
                        key={c}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                          checked ? "bg-blue-50 border-[#2563EB] text-[#0B132B]" : "border-slate-200 text-slate-600"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setRegX((prev) =>
                              prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]
                            )
                          }
                        />
                        {c}
                      </label>
                    );
                  })}
              </div>
            </div>
            <div className="md:col-span-2">
              <button
                type="button"
                onClick={execRegression}
                className="w-full mt-5 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
              >
                <Play className="w-3.5 h-3.5" />
                Fit OLS
              </button>
            </div>
          </div>

          {regression && (
            <div className="space-y-4 pt-4 border-t border-slate-100">
              <pre className="text-xs font-mono bg-[#F8FAFC] border border-slate-200 rounded-lg p-3 overflow-x-auto text-[#0B132B]">
                {regression.equationText}
              </pre>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-3">
                  <p className="text-slate-500">R²</p>
                  <p className="text-base font-bold font-mono tabular-nums">{regression.rSquared.toFixed(4)}</p>
                </div>
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-3">
                  <p className="text-slate-500">Adjusted R²</p>
                  <p className="text-base font-bold font-mono tabular-nums">{regression.adjRSquared.toFixed(4)}</p>
                </div>
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-3">
                  <p className="text-slate-500">F({regression.fDf1}, {regression.fDf2})</p>
                  <p className="text-base font-bold font-mono tabular-nums">{regression.fStat.toFixed(3)}</p>
                </div>
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-3">
                  <p className="text-slate-500">Model p-value</p>
                  <p className="text-base font-bold font-mono text-[#2563EB] tabular-nums">
                    {formatPValue(regression.fPValue)}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-left">Term</th>
                      <th className="px-3 py-2 text-right">Estimate (B)</th>
                      <th className="px-3 py-2 text-right">Std. Error</th>
                      <th className="px-3 py-2 text-right">t</th>
                      <th className="px-3 py-2 text-right">p</th>
                      <th className="px-3 py-2 text-right">95% CI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {regression.coefficients.map((c) => (
                      <tr key={c.term}>
                        <td className="px-3 py-2 font-sans font-semibold text-[#0B132B]">{c.term}</td>
                        <td className="px-3 py-2 text-right">{c.estimate.toFixed(4)}</td>
                        <td className="px-3 py-2 text-right">{c.stdError.toFixed(4)}</td>
                        <td className="px-3 py-2 text-right">{c.tStat.toFixed(3)}</td>
                        <td className="px-3 py-2 text-right text-[#2563EB]">{formatPValue(c.pValue)}</td>
                        <td className="px-3 py-2 text-right">[{c.ci95Low.toFixed(3)}, {c.ci95High.toFixed(3)}]</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {regression.scatterPoints && (
                <div className="h-64 w-full pt-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={regression.scatterPoints}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="x" type="number" domain={["auto", "auto"]} tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Scatter dataKey="y" fill="#6D28D9" name={regression.dependentVar} />
                      <Line dataKey="fitted" stroke="#2563EB" strokeWidth={2} dot={false} name="Fitted Line" />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* CORRELATION */}
      {subTab === "correlation" && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={corrMethod}
              onChange={(e) => setCorrMethod(e.target.value as "pearson" | "spearman")}
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="pearson">Pearson r (linear, numeric)</option>
              <option value="spearman">Spearman ρ (rank, non-parametric)</option>
            </select>
            <button
              type="button"
              onClick={execCorrelation}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
            >
              <Play className="w-3.5 h-3.5" />
              Compute Matrix
            </button>
          </div>

          {correlation && (
            <div className="overflow-x-auto pt-2">
              <table className="w-full text-xs font-mono tabular-nums border border-slate-200">
                <thead className="bg-[#F8FAFC] text-slate-600">
                  <tr>
                    <th className="px-3 py-2 text-left font-sans">Variable</th>
                    {correlation.columns.map((c) => (
                      <th key={c} className="px-3 py-2 text-right font-sans">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {correlation.columns.map((rowC, i) => (
                    <tr key={rowC}>
                      <td className="px-3 py-2 font-sans font-semibold text-[#0B132B]">{rowC}</td>
                      {correlation.columns.map((colC, j) => {
                        const r = correlation.matrix[i][j];
                        const p = correlation.pMatrix[i][j];
                        const bg =
                          i === j
                            ? "bg-slate-100 text-slate-400"
                            : r >= 0.6
                            ? "bg-blue-100 text-blue-900"
                            : r <= -0.6
                            ? "bg-purple-100 text-purple-900"
                            : "bg-white text-slate-700";
                        return (
                          <td
                            key={colC}
                            className={`px-3 py-2 text-right ${bg}`}
                            title={`p = ${formatPValue(p)}, n = ${correlation.nMatrix[i][j]}`}
                          >
                            {r.toFixed(3)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-[11px] text-slate-500 mt-2">
                Hover any cell to view its exact two-tailed p-value and pairwise sample size (n).
              </p>
            </div>
          )}
        </section>
      )}

      {/* CROSS-TABULATION */}
      {subTab === "crosstab" && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={ctRow}
              onChange={(e) => setCtRow(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              {columns.map((c) => <option key={c} value={c}>Row: {c}</option>)}
            </select>
            <select
              value={ctCol}
              onChange={(e) => setCtCol(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              {columns.map((c) => <option key={c} value={c}>Col: {c}</option>)}
            </select>
            <button
              type="button"
              onClick={execCrossTab}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
            >
              <Play className="w-3.5 h-3.5" />
              Compute Cross-Tab
            </button>
          </div>

          {crossTab && (
            <div className="space-y-3 pt-2">
              <p className="text-xs font-semibold text-[#0B132B] tabular-nums">
                χ²({crossTab.df}) = {crossTab.chiSquare.toFixed(4)}, p ={" "}
                {formatPValue(crossTab.pValue)}, Cramér&apos;s V = {crossTab.cramersV.toFixed(4)}{" "}
                (N = {crossTab.grandTotal})
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border border-slate-200">
                  <thead className="bg-[#F8FAFC] text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-left">{crossTab.rowVar} \ {crossTab.colVar}</th>
                      {crossTab.colLabels.map((c) => <th key={c} className="px-3 py-2 text-right">{c}</th>)}
                      <th className="px-3 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {crossTab.rowLabels.map((rl, ri) => (
                      <tr key={rl}>
                        <td className="px-3 py-2 font-sans font-semibold">{rl}</td>
                        {crossTab.colLabels.map((cl, ci) => (
                          <td key={cl} className="px-3 py-2 text-right">
                            {crossTab.observed[ri][ci]}{" "}
                            <span className="text-slate-400">
                              ({crossTab.expected[ri][ci].toFixed(1)})
                            </span>
                          </td>
                        ))}
                        <td className="px-3 py-2 text-right font-semibold">{crossTab.rowTotals[ri]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-500">
                Format: observed count (expected count).{" "}
                {crossTab.lowExpectedCount > 0 &&
                  `Warning: ${crossTab.lowExpectedCount} cell(s) have expected count < 5.`}
              </p>
            </div>
          )}
        </section>
      )}

      {/* AI Interpretation Output */}
      {interpretationText && (
        <section className="bg-white border border-purple-200 rounded-xl p-5 space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#6D28D9]">
            Academic Statistical Interpretation (Grounded in Exact Computed Values)
          </h4>
          <div className="text-sm leading-relaxed">
            <MarkdownRenderer content={interpretationText} />
          </div>
        </section>
      )}
    </div>
  );
};
