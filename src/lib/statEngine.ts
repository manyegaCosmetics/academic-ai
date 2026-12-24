import { inv as mathInv, multiply as mathMultiply, transpose as mathTranspose } from "mathjs";
import {
  CorrelationMatrixResult,
  CorrelationPair,
  CrossTabResult,
  DatasetInspection,
  DescriptiveStats,
  FrequencyRow,
  GroupSummary,
  HypothesisTestResult,
  RegressionCoefficient,
  RegressionResult,
  VariableProfile,
  VariableType,
} from "../types/dataAnalysis";

// ======================================================
// NUMERICAL SPECIAL FUNCTIONS (TEXTBOOK-ACCURATE P-VALUES)
// ======================================================

function logGamma(z: number): number {
  const g = 7;
  const p = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  z -= 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) x += p[i] / (z + i);
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

// Regularized lower incomplete gamma function P(a, x)
function gammaLowerReg(a: number, x: number): number {
  if (x <= 0) return 0;
  if (a <= 0) return 1;
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 1; n <= 200; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-12) break;
    }
    return Math.min(1, Math.max(0, sum * Math.exp(-x + a * Math.log(x) - logGamma(a))));
  }
  // Continued fraction for Q(a, x) = 1 - P(a, x)
  const fpMin = 1e-30;
  let b = x + 1 - a;
  let c = 1 / fpMin;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = b + an / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  const q = Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
  return Math.min(1, Math.max(0, 1 - q));
}

function betaCF(x: number, a: number, b: number): number {
  const fpMin = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpMin) d = fpMin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    h *= d * c;

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return h;
}

// Regularized incomplete beta function I_x(a, b)
function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betaCF(x, a, b)) / a;
  }
  return 1 - (bt * betaCF(1 - x, b, a)) / b;
}

// Two-tailed p-value from Student's t
export function tTestPValue(t: number, df: number): number {
  if (!Number.isFinite(t) || df <= 0) return 1;
  const x = df / (df + t * t);
  return Math.min(1, Math.max(0, betaInc(x, df / 2, 0.5)));
}

// Critical t value (two-tailed 95% CI) via bisection
export function tCritical95(df: number): number {
  if (df <= 0) return 1.96;
  let lo = 1.5;
  let hi = 100;
  if (df > 100) return 1.96;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (tTestPValue(mid, df) > 0.05) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// Upper-tail p-value from F-distribution
export function fTestPValue(f: number, df1: number, df2: number): number {
  if (!Number.isFinite(f) || f <= 0 || df1 <= 0 || df2 <= 0) return 1;
  const x = df2 / (df2 + df1 * f);
  return Math.min(1, Math.max(0, betaInc(x, df2 / 2, df1 / 2)));
}

// Upper-tail p-value from Chi-square
export function chiSquarePValue(chi2: number, df: number): number {
  if (!Number.isFinite(chi2) || chi2 <= 0 || df <= 0) return 1;
  return Math.min(1, Math.max(0, 1 - gammaLowerReg(df / 2, chi2 / 2)));
}

// Two-tailed p-value from standard normal z
export function normalTwoTailP(z: number): number {
  const absZ = Math.abs(z);
  const t = 1 / (1 + 0.2316419 * absZ);
  const d = 0.3989422804014327 * Math.exp((-absZ * absZ) / 2);
  const p =
    d *
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return Math.min(1, Math.max(0, 2 * p));
}

// ======================================================
// HELPER UTILITIES
// ======================================================

function isMissing(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === "string") {
    const t = val.trim().toLowerCase();
    return t === "" || t === "na" || t === "n/a" || t === "null" || t === "nan" || t === "missing";
  }
  return typeof val === "number" && !Number.isFinite(val);
}

function toNum(val: unknown): number | null {
  if (isMissing(val)) return null;
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (typeof val === "string") {
    const cleaned = val.replace(/,/g, "").trim();
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function getNumericValues(rows: Record<string, unknown>[], col: string): number[] {
  const out: number[] = [];
  for (const r of rows) {
    const n = toNum(r[col]);
    if (n !== null) out.push(n);
  }
  return out;
}

function calcMean(vals: number[]): number {
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
}

function calcVariance(vals: number[]): number {
  if (vals.length < 2) return 0;
  const m = calcMean(vals);
  return vals.reduce((s, v) => s + (v - m) ** 2, 0) / (vals.length - 1);
}

function calcQuantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function averageRanks(values: number[]): number[] {
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(values.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) j++;
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[indexed[k].i] = avgRank;
    i = j + 1;
  }
  return ranks;
}

export function formatPValue(p: number): string {
  if (!Number.isFinite(p)) return "—";
  if (p < 0.001) return "< 0.001";
  return p.toFixed(4);
}

// ======================================================
// 1. DATASET INSPECTOR
// ======================================================
export function inspectDataset(
  rows: Record<string, unknown>[],
  columns: string[]
): DatasetInspection {
  const seenHashes = new Map<string, number>();
  const duplicateRowIndices: number[] = [];

  rows.forEach((row, idx) => {
    const key = columns.map((c) => String(row[c] ?? "")).join("\u001F");
    if (seenHashes.has(key)) duplicateRowIndices.push(idx + 1);
    else seenHashes.set(key, idx + 1);
  });

  let totalMissingCells = 0;
  const variables: VariableProfile[] = [];
  const warnings: string[] = [];

  for (const col of columns) {
    let missingCount = 0;
    let numCount = 0;
    let boolCount = 0;
    let dateCount = 0;
    let textCount = 0;
    const uniqueRaw = new Set<string>();
    const trimmedLowerMap = new Map<string, Set<string>>();
    let leadingTrailingWhitespace = 0;

    for (const r of rows) {
      const val = r[col];
      if (isMissing(val)) {
        missingCount++;
        totalMissingCells++;
        continue;
      }
      const str = String(val);
      uniqueRaw.add(str);
      if (str !== str.trim()) leadingTrailingWhitespace++;
      const norm = str.trim().toLowerCase();
      if (!trimmedLowerMap.has(norm)) trimmedLowerMap.set(norm, new Set());
      trimmedLowerMap.get(norm)!.add(str);

      if (toNum(val) !== null) numCount++;
      else if (["true", "false", "yes", "no"].includes(norm)) boolCount++;
      else if (!Number.isNaN(Date.parse(str)) && /\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(str)) {
        dateCount++;
      } else {
        textCount++;
      }
    }

    const nonNullCount = rows.length - missingCount;
    let type: VariableType = "text";
    if (nonNullCount === 0) type = "categorical";
    else if (numCount / nonNullCount >= 0.85) type = "numeric";
    else if (boolCount / nonNullCount >= 0.85) type = "boolean";
    else if (dateCount / nonNullCount >= 0.8) type = "date";
    else if (uniqueRaw.size <= Math.min(25, Math.max(2, Math.floor(nonNullCount * 0.4)))) {
      type = "categorical";
    } else {
      type = "text";
    }

    const inconsistencies: string[] = [];
    if (type === "numeric" && textCount > 0) {
      inconsistencies.push(`${textCount} non-numeric text value(s) in numeric column`);
    }
    if (leadingTrailingWhitespace > 0) {
      inconsistencies.push(`${leadingTrailingWhitespace} cell(s) have extra whitespace`);
    }
    let caseConflicts = 0;
    if (type === "categorical" || type === "boolean") {
      trimmedLowerMap.forEach((variants) => {
        if (variants.size > 1) caseConflicts++;
      });
      if (caseConflicts > 0) {
        inconsistencies.push(`${caseConflicts} category label(s) have mixed casing/spacing variants`);
      }
    }
    if (missingCount > 0 && rows.length > 0 && missingCount / rows.length >= 0.1) {
      inconsistencies.push(
        `High missingness (${((missingCount / rows.length) * 100).toFixed(1)}%)`
      );
    }

    variables.push({
      name: col,
      type,
      nonNullCount,
      missingCount,
      missingPercent: rows.length ? (missingCount / rows.length) * 100 : 0,
      uniqueCount: uniqueRaw.size,
      sampleValues: Array.from(uniqueRaw).slice(0, 4),
      inconsistencies,
    });
  }

  if (duplicateRowIndices.length > 0) {
    warnings.push(
      `Detected ${duplicateRowIndices.length} duplicate record(s) (original dataset preserved unchanged).`
    );
  }
  const missingTotalPct =
    rows.length * columns.length > 0
      ? (totalMissingCells / (rows.length * columns.length)) * 100
      : 0;
  if (missingTotalPct > 5) {
    warnings.push(`Dataset contains ${missingTotalPct.toFixed(1)}% missing cells.`);
  }
  const inconsistentCols = variables.filter((v) => v.inconsistencies.length > 0).length;
  if (inconsistentCols > 0) {
    warnings.push(`${inconsistentCols} variable(s) flagged with possible formatting or type inconsistencies.`);
  }

  return {
    rowCount: rows.length,
    columnCount: columns.length,
    duplicateRowCount: duplicateRowIndices.length,
    duplicateRowIndices: duplicateRowIndices.slice(0, 50),
    totalMissingCells,
    missingCellPercent: missingTotalPct,
    variables,
    warnings,
  };
}

// ======================================================
// 2. DESCRIPTIVE STATISTICS
// ======================================================
export function computeDescriptiveStats(
  rows: Record<string, unknown>[],
  numericColumns: string[]
): DescriptiveStats[] {
  return numericColumns.map((col) => {
    const vals = getNumericValues(rows, col);
    const missing = rows.length - vals.length;
    if (vals.length === 0) {
      return {
        column: col,
        n: 0,
        missing,
        mean: 0,
        sem: 0,
        ci95Low: 0,
        ci95High: 0,
        median: 0,
        mode: "—",
        stdDev: 0,
        variance: 0,
        min: 0,
        q1: 0,
        q3: 0,
        iqr: 0,
        max: 0,
        skewness: 0,
        kurtosis: 0,
        outlierCount: 0,
      };
    }

    const sorted = [...vals].sort((a, b) => a - b);
    const n = vals.length;
    const mean = calcMean(vals);
    const variance = calcVariance(vals);
    const stdDev = Math.sqrt(variance);
    const sem = n > 0 ? stdDev / Math.sqrt(n) : 0;
    const tCrit = tCritical95(Math.max(1, n - 1));
    const q1 = calcQuantile(sorted, 0.25);
    const median = calcQuantile(sorted, 0.5);
    const q3 = calcQuantile(sorted, 0.75);
    const iqr = q3 - q1;

    const counts = new Map<number, number>();
    let bestVal = vals[0];
    let bestCount = 0;
    vals.forEach((v) => {
      const c = (counts.get(v) || 0) + 1;
      counts.set(v, c);
      if (c > bestCount) {
        bestCount = c;
        bestVal = v;
      }
    });
    const mode = bestCount > 1 ? String(bestVal) : "None";

    let skewness = 0;
    let kurtosis = 0;
    if (n >= 3 && stdDev > 0) {
      const m3 = vals.reduce((s, v) => s + ((v - mean) / stdDev) ** 3, 0);
      skewness = (n / ((n - 1) * (n - 2))) * m3;
    }
    if (n >= 4 && stdDev > 0) {
      const m4 = vals.reduce((s, v) => s + ((v - mean) / stdDev) ** 4, 0);
      kurtosis =
        ((n * (n + 1)) / ((n - 1) * (n - 2) * (n - 3))) * m4 -
        (3 * (n - 1) ** 2) / ((n - 2) * (n - 3));
    }

    const lowerFence = q1 - 1.5 * iqr;
    const upperFence = q3 + 1.5 * iqr;
    const outlierCount = vals.filter((v) => v < lowerFence || v > upperFence).length;

    return {
      column: col,
      n,
      missing,
      mean,
      sem,
      ci95Low: mean - tCrit * sem,
      ci95High: mean + tCrit * sem,
      median,
      mode,
      stdDev,
      variance,
      min: sorted[0],
      q1,
      q3,
      iqr,
      max: sorted[n - 1],
      skewness,
      kurtosis,
      outlierCount,
    };
  });
}

// ======================================================
// 3. FREQUENCY DISTRIBUTIONS (CATEGORICAL & NUMERIC BINS)
// ======================================================
export function computeFrequencyDistribution(
  rows: Record<string, unknown>[],
  column: string,
  varType: VariableType
): FrequencyRow[] {
  if (varType === "numeric") {
    const vals = getNumericValues(rows, column);
    if (vals.length === 0) return [];
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    if (min === max) {
      return [{ label: String(min), count: vals.length, percent: 100, cumulativePercent: 100 }];
    }
    const bins = Math.min(12, Math.max(4, Math.ceil(1 + 3.322 * Math.log10(vals.length))));
    const width = (max - min) / bins;
    const counts = new Array<number>(bins).fill(0);
    for (const v of vals) {
      const idx = Math.min(bins - 1, Math.floor((v - min) / width));
      counts[idx]++;
    }
    let cum = 0;
    return counts.map((c, idx) => {
      const lo = min + idx * width;
      const hi = lo + width;
      const pct = (c / vals.length) * 100;
      cum += pct;
      return {
        label: `${lo.toFixed(1)}–${hi.toFixed(1)}`,
        count: c,
        percent: pct,
        cumulativePercent: Math.min(100, cum),
      };
    });
  }

  const map = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    const raw = r[column];
    const label = isMissing(raw) ? "(Missing)" : String(raw).trim();
    map.set(label, (map.get(label) || 0) + 1);
    total++;
  }
  const sorted = Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 30);
  let cum = 0;
  return sorted.map(([label, count]) => {
    const pct = total ? (count / total) * 100 : 0;
    cum += pct;
    return {
      label,
      count,
      percent: pct,
      cumulativePercent: Math.min(100, cum),
    };
  });
}

// ======================================================
// 4. CROSS-TABULATION & CHI-SQUARE
// ======================================================
export function computeCrossTab(
  rows: Record<string, unknown>[],
  rowVar: string,
  colVar: string
): CrossTabResult {
  const rowSet = new Set<string>();
  const colSet = new Set<string>();
  const validPairs: [string, string][] = [];

  for (const r of rows) {
    if (isMissing(r[rowVar]) || isMissing(r[colVar])) continue;
    const rv = String(r[rowVar]).trim();
    const cv = String(r[colVar]).trim();
    rowSet.add(rv);
    colSet.add(cv);
    validPairs.push([rv, cv]);
  }

  const rowLabels = Array.from(rowSet).sort().slice(0, 12);
  const colLabels = Array.from(colSet).sort().slice(0, 12);
  const rIdx = new Map(rowLabels.map((l, i) => [l, i]));
  const cIdx = new Map(colLabels.map((l, i) => [l, i]));

  const observed = rowLabels.map(() => new Array<number>(colLabels.length).fill(0));
  for (const [rv, cv] of validPairs) {
    const ri = rIdx.get(rv);
    const ci = cIdx.get(cv);
    if (ri !== undefined && ci !== undefined) observed[ri][ci]++;
  }

  const rowTotals = observed.map((row) => row.reduce((a, b) => a + b, 0));
  const colTotals = colLabels.map((_, ci) => observed.reduce((s, row) => s + row[ci], 0));
  const grandTotal = rowTotals.reduce((a, b) => a + b, 0);

  let chiSquare = 0;
  let lowExpectedCount = 0;
  const expected = rowLabels.map((_, ri) =>
    colLabels.map((__, ci) => {
      const exp = grandTotal > 0 ? (rowTotals[ri] * colTotals[ci]) / grandTotal : 0;
      if (exp < 5) lowExpectedCount++;
      if (exp > 0) chiSquare += (observed[ri][ci] - exp) ** 2 / exp;
      return exp;
    })
  );

  const df = Math.max(1, (rowLabels.length - 1) * (colLabels.length - 1));
  const pValue = grandTotal > 0 ? chiSquarePValue(chiSquare, df) : 1;
  const minDim = Math.max(1, Math.min(rowLabels.length - 1, colLabels.length - 1));
  const cramersV = grandTotal > 0 ? Math.sqrt(chiSquare / (grandTotal * minDim)) : 0;

  return {
    rowVar,
    colVar,
    rowLabels,
    colLabels,
    observed,
    expected,
    rowTotals,
    colTotals,
    grandTotal,
    chiSquare,
    df,
    pValue,
    cramersV,
    lowExpectedCount,
  };
}

// ======================================================
// 5. CORRELATION MATRIX (PEARSON & SPEARMAN)
// ======================================================
export function computeCorrelationMatrix(
  rows: Record<string, unknown>[],
  numericColumns: string[],
  method: "pearson" | "spearman" = "pearson"
): CorrelationMatrixResult {
  const cols = numericColumns.slice(0, 12);
  const k = cols.length;
  const matrix = cols.map(() => new Array<number>(k).fill(0));
  const pMatrix = cols.map(() => new Array<number>(k).fill(1));
  const nMatrix = cols.map(() => new Array<number>(k).fill(0));
  const pairs: CorrelationPair[] = [];

  for (let i = 0; i < k; i++) {
    for (let j = i; j < k; j++) {
      if (i === j) {
        matrix[i][j] = 1;
        pMatrix[i][j] = 0;
        nMatrix[i][j] = getNumericValues(rows, cols[i]).length;
        continue;
      }

      const xRaw: number[] = [];
      const yRaw: number[] = [];
      for (const r of rows) {
        const xv = toNum(r[cols[i]]);
        const yv = toNum(r[cols[j]]);
        if (xv !== null && yv !== null) {
          xRaw.push(xv);
          yRaw.push(yv);
        }
      }

      const n = xRaw.length;
      if (n < 3) {
        matrix[i][j] = matrix[j][i] = 0;
        pMatrix[i][j] = pMatrix[j][i] = 1;
        nMatrix[i][j] = nMatrix[j][i] = n;
        continue;
      }

      const x = method === "spearman" ? averageRanks(xRaw) : xRaw;
      const y = method === "spearman" ? averageRanks(yRaw) : yRaw;
      const mx = calcMean(x);
      const my = calcMean(y);
      let num = 0;
      let dx = 0;
      let dy = 0;
      for (let t = 0; t < n; t++) {
        num += (x[t] - mx) * (y[t] - my);
        dx += (x[t] - mx) ** 2;
        dy += (y[t] - my) ** 2;
      }
      const r = dx > 0 && dy > 0 ? Math.max(-1, Math.min(1, num / Math.sqrt(dx * dy))) : 0;
      const df = n - 2;
      const tStat =
        Math.abs(r) >= 0.999999 ? (r > 0 ? 1e6 : -1e6) : r * Math.sqrt(df / (1 - r * r));
      const pValue = Math.abs(r) >= 0.999999 ? 0 : tTestPValue(tStat, df);

      matrix[i][j] = matrix[j][i] = r;
      pMatrix[i][j] = pMatrix[j][i] = pValue;
      nMatrix[i][j] = nMatrix[j][i] = n;

      pairs.push({ varA: cols[i], varB: cols[j], n, r, tStat, df, pValue });
    }
  }

  pairs.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
  return { method, columns: cols, matrix, pMatrix, nMatrix, pairs };
}

// ======================================================
// 6. LINEAR & MULTIPLE OLS REGRESSION
// ======================================================
export function computeRegression(
  rows: Record<string, unknown>[],
  dependentVar: string,
  predictors: string[]
): RegressionResult {
  const cleanPredictors = predictors.filter((p) => p && p !== dependentVar).slice(0, 8);
  if (cleanPredictors.length === 0) {
    throw new Error("Select at least one predictor (X) variable.");
  }

  const X: number[][] = [];
  const y: number[] = [];

  for (const r of rows) {
    const yv = toNum(r[dependentVar]);
    if (yv === null) continue;
    const xVals = cleanPredictors.map((p) => toNum(r[p]));
    if (xVals.some((v) => v === null)) continue;
    X.push([1, ...(xVals as number[])]);
    y.push(yv);
  }

  const n = y.length;
  const pCount = cleanPredictors.length;
  const dfRes = n - pCount - 1;
  if (dfRes <= 1) {
    throw new Error(
      `Insufficient complete observations (n=${n}) for ${pCount} predictor(s). Need at least ${pCount + 3}.`
    );
  }

  const Xt = mathTranspose(X) as number[][];
  const XtX = mathMultiply(Xt, X) as number[][];
  let XtXInv: number[][];
  try {
    XtXInv = mathInv(XtX) as number[][];
  } catch {
    throw new Error("Predictors are collinear / singular matrix — remove duplicate or constant variables.");
  }

  const Xty = mathMultiply(Xt, y) as number[];
  const beta = mathMultiply(XtXInv, Xty) as number[];

  const yMean = calcMean(y);
  let sse = 0;
  let sst = 0;
  const fittedVals: number[] = [];
  for (let i = 0; i < n; i++) {
    let yhat = 0;
    for (let j = 0; j < beta.length; j++) yhat += X[i][j] * beta[j];
    fittedVals.push(yhat);
    sse += (y[i] - yhat) ** 2;
    sst += (y[i] - yMean) ** 2;
  }

  const mse = sse / dfRes;
  const residualStdErr = Math.sqrt(mse);
  const rSquared = sst > 0 ? Math.max(0, 1 - sse / sst) : 0;
  const adjRSquared = 1 - ((1 - rSquared) * (n - 1)) / dfRes;
  const msr = (sst - sse) / pCount;
  const fStat = mse > 0 ? Math.max(0, msr / mse) : 0;
  const fPValue = fTestPValue(fStat, pCount, dfRes);
  const tCrit = tCritical95(dfRes);

  const terms = ["(Intercept)", ...cleanPredictors];
  const coefficients: RegressionCoefficient[] = terms.map((term, j) => {
    const estimate = beta[j];
    const stdError = Math.sqrt(Math.max(0, mse * XtXInv[j][j]));
    const tStat = stdError > 0 ? estimate / stdError : 0;
    const pValue = tTestPValue(tStat, dfRes);
    return {
      term,
      estimate,
      stdError,
      tStat,
      pValue,
      ci95Low: estimate - tCrit * stdError,
      ci95High: estimate + tCrit * stdError,
    };
  });

  const eqParts = coefficients.map((c, idx) =>
    idx === 0
      ? c.estimate.toFixed(4)
      : `${c.estimate >= 0 ? "+" : "-"} ${Math.abs(c.estimate).toFixed(4)}·${c.term}`
  );

  const scatterPoints =
    cleanPredictors.length === 1
      ? X.map((row, idx) => ({
          x: row[1],
          y: y[idx],
          fitted: fittedVals[idx],
        })).sort((a, b) => a.x - b.x)
      : undefined;

  return {
    kind: cleanPredictors.length === 1 ? "simple" : "multiple",
    dependentVar,
    predictors: cleanPredictors,
    n,
    rSquared,
    adjRSquared,
    fStat,
    fDf1: pCount,
    fDf2: dfRes,
    fPValue,
    residualStdErr,
    coefficients,
    equationText: `${dependentVar} = ${eqParts.join(" ")}`,
    scatterPoints,
  };
}

// ======================================================
// 7. HYPOTHESIS TESTING SUITE
// ======================================================
function summarizeGroup(group: string, vals: number[]): GroupSummary {
  const sorted = [...vals].sort((a, b) => a - b);
  return {
    group,
    n: vals.length,
    mean: calcMean(vals),
    stdDev: Math.sqrt(calcVariance(vals)),
    median: calcQuantile(sorted, 0.5),
    min: sorted[0] ?? 0,
    max: sorted[sorted.length - 1] ?? 0,
  };
}

export function runHypothesisTest(params: {
  rows: Record<string, unknown>[];
  testType: HypothesisTestResult["testType"];
  alpha: number;
  var1: string;
  var2?: string;
  groupVar?: string;
  mu0?: number;
}): HypothesisTestResult {
  const { rows, testType, alpha, var1, var2, groupVar, mu0 = 0 } = params;

  if (testType === "one_sample_t") {
    const vals = getNumericValues(rows, var1);
    if (vals.length < 2) throw new Error("Need at least 2 numeric observations.");
    const n = vals.length;
    const mean = calcMean(vals);
    const sd = Math.sqrt(calcVariance(vals));
    const se = sd / Math.sqrt(n);
    const t = se > 0 ? (mean - mu0) / se : 0;
    const df = n - 1;
    const p = tTestPValue(t, df);
    const d = sd > 0 ? (mean - mu0) / sd : 0;
    return {
      testType,
      title: `One-Sample t-Test (${var1} vs μ₀ = ${mu0})`,
      alpha,
      statisticLabel: "t",
      statistic: t,
      dfLabel: String(df),
      pValue: p,
      effectSizeLabel: "Cohen's d",
      effectSize: d,
      significant: p < alpha,
      summaryText:
        p < alpha
          ? `Reject H₀ at α = ${alpha}: sample mean (${mean.toFixed(3)}) differs significantly from ${mu0}.`
          : `Fail to reject H₀ at α = ${alpha}: insufficient evidence that mean (${mean.toFixed(3)}) differs from ${mu0}.`,
      assumptionsNote: "Assumes independent observations and approximately normal distribution (or n ≥ 30 via CLT).",
      groups: [summarizeGroup(var1, vals)],
    };
  }

  if (testType === "paired_t") {
    if (!var2) throw new Error("Select both paired numeric columns.");
    const diffs: number[] = [];
    const v1: number[] = [];
    const v2: number[] = [];
    for (const r of rows) {
      const a = toNum(r[var1]);
      const b = toNum(r[var2]);
      if (a !== null && b !== null) {
        v1.push(a);
        v2.push(b);
        diffs.push(a - b);
      }
    }
    if (diffs.length < 2) throw new Error("Need at least 2 complete paired rows.");
    const n = diffs.length;
    const md = calcMean(diffs);
    const sd = Math.sqrt(calcVariance(diffs));
    const se = sd / Math.sqrt(n);
    const t = se > 0 ? md / se : 0;
    const df = n - 1;
    const p = tTestPValue(t, df);
    const d = sd > 0 ? md / sd : 0;
    return {
      testType,
      title: `Paired-Samples t-Test (${var1} − ${var2})`,
      alpha,
      statisticLabel: "t",
      statistic: t,
      dfLabel: String(df),
      pValue: p,
      effectSizeLabel: "Cohen's d",
      effectSize: d,
      significant: p < alpha,
      summaryText:
        p < alpha
          ? `Reject H₀ at α = ${alpha}: mean paired difference (${md.toFixed(3)}) is statistically significant.`
          : `Fail to reject H₀ at α = ${alpha}: no statistically significant paired difference detected.`,
      assumptionsNote: "Assumes differences are approximately normally distributed and pairs are independent.",
      groups: [summarizeGroup(var1, v1), summarizeGroup(var2, v2)],
    };
  }

  if (testType === "independent_t" || testType === "mann_whitney") {
    if (!groupVar) throw new Error("Select a grouping (categorical) variable.");
    const groupsMap = new Map<string, number[]>();
    for (const r of rows) {
      if (isMissing(r[groupVar])) continue;
      const g = String(r[groupVar]).trim();
      const val = toNum(r[var1]);
      if (val === null) continue;
      if (!groupsMap.has(g)) groupsMap.set(g, []);
      groupsMap.get(g)!.push(val);
    }
    const keys = Array.from(groupsMap.keys()).sort();
    if (keys.length < 2) throw new Error("Grouping variable needs at least 2 groups with numeric data.");
    const g1 = groupsMap.get(keys[0])!;
    const g2 = groupsMap.get(keys[1])!;
    if (g1.length < 2 || g2.length < 2) throw new Error("Each group requires at least 2 observations.");

    if (testType === "mann_whitney") {
      const combined = [...g1, ...g2];
      const ranks = averageRanks(combined);
      const r1 = ranks.slice(0, g1.length).reduce((s, v) => s + v, 0);
      const n1 = g1.length;
      const n2 = g2.length;
      const u1 = r1 - (n1 * (n1 + 1)) / 2;
      const u2 = n1 * n2 - u1;
      const u = Math.min(u1, u2);
      const muU = (n1 * n2) / 2;
      const sdU = Math.sqrt((n1 * n2 * (n1 + n2 + 1)) / 12);
      const z = sdU > 0 ? (u - muU) / sdU : 0;
      const p = normalTwoTailP(z);
      const rEffect = Math.abs(z) / Math.sqrt(n1 + n2);
      return {
        testType,
        title: `Mann-Whitney U Test (${var1}: ${keys[0]} vs ${keys[1]})`,
        alpha,
        statisticLabel: "U",
        statistic: u,
        dfLabel: `z = ${z.toFixed(3)}`,
        pValue: p,
        effectSizeLabel: "Rank r",
        effectSize: rEffect,
        significant: p < alpha,
        summaryText:
          p < alpha
            ? `Reject H₀ at α = ${alpha}: distributions differ significantly between ${keys[0]} and ${keys[1]}.`
            : `Fail to reject H₀ at α = ${alpha}: insufficient evidence of a distributional difference.`,
        assumptionsNote: "Non-parametric alternative to the t-test. Does not require normality; assumes independent samples.",
        groups: [summarizeGroup(keys[0], g1), summarizeGroup(keys[1], g2)],
      };
    }

    // Welch's Independent Two-Sample t-Test
    const m1 = calcMean(g1);
    const m2 = calcMean(g2);
    const v1 = calcVariance(g1);
    const v2 = calcVariance(g2);
    const se = Math.sqrt(v1 / g1.length + v2 / g2.length);
    const t = se > 0 ? (m1 - m2) / se : 0;
    const dfNum = (v1 / g1.length + v2 / g2.length) ** 2;
    const dfDen =
      (v1 / g1.length) ** 2 / (g1.length - 1) + (v2 / g2.length) ** 2 / (g2.length - 1);
    const df = dfDen > 0 ? dfNum / dfDen : g1.length + g2.length - 2;
    const p = tTestPValue(t, df);
    const pooledSd = Math.sqrt((v1 + v2) / 2);
    const d = pooledSd > 0 ? (m1 - m2) / pooledSd : 0;
    return {
      testType,
      title: `Welch's Independent t-Test (${var1}: ${keys[0]} vs ${keys[1]})`,
      alpha,
      statisticLabel: "t",
      statistic: t,
      dfLabel: df.toFixed(2),
      pValue: p,
      effectSizeLabel: "Cohen's d",
      effectSize: d,
      significant: p < alpha,
      summaryText:
        p < alpha
          ? `Reject H₀ at α = ${alpha}: ${keys[0]} (M=${m1.toFixed(3)}) and ${keys[1]} (M=${m2.toFixed(3)}) differ significantly.`
          : `Fail to reject H₀ at α = ${alpha}: no significant mean difference between ${keys[0]} and ${keys[1]}.`,
      assumptionsNote: "Welch's correction does not assume equal variances. Assumes independent observations and approximate normality.",
      groups: [summarizeGroup(keys[0], g1), summarizeGroup(keys[1], g2)],
    };
  }

  if (testType === "one_way_anova") {
    if (!groupVar) throw new Error("Select a grouping (categorical) variable.");
    const groupsMap = new Map<string, number[]>();
    for (const r of rows) {
      if (isMissing(r[groupVar])) continue;
      const g = String(r[groupVar]).trim();
      const val = toNum(r[var1]);
      if (val === null) continue;
      if (!groupsMap.has(g)) groupsMap.set(g, []);
      groupsMap.get(g)!.push(val);
    }
    const keys = Array.from(groupsMap.keys()).sort();
    if (keys.length < 2) throw new Error("ANOVA requires at least 2 groups.");
    const allVals = keys.flatMap((k) => groupsMap.get(k)!);
    const N = allVals.length;
    const k = keys.length;
    if (N <= k) throw new Error("Not enough observations for within-group degrees of freedom.");

    const grandMean = calcMean(allVals);
    let ssBetween = 0;
    let ssWithin = 0;
    const groups: GroupSummary[] = [];
    for (const key of keys) {
      const vals = groupsMap.get(key)!;
      const gm = calcMean(vals);
      ssBetween += vals.length * (gm - grandMean) ** 2;
      ssWithin += vals.reduce((s, v) => s + (v - gm) ** 2, 0);
      groups.push(summarizeGroup(key, vals));
    }
    const ssTotal = ssBetween + ssWithin;
    const dfBetween = k - 1;
    const dfWithin = N - k;
    const msBetween = ssBetween / dfBetween;
    const msWithin = ssWithin / dfWithin;
    const f = msWithin > 0 ? msBetween / msWithin : 0;
    const p = fTestPValue(f, dfBetween, dfWithin);
    const etaSq = ssTotal > 0 ? ssBetween / ssTotal : 0;

    return {
      testType,
      title: `One-Way ANOVA (${var1} by ${groupVar})`,
      alpha,
      statisticLabel: "F",
      statistic: f,
      dfLabel: `${dfBetween}, ${dfWithin}`,
      pValue: p,
      effectSizeLabel: "η² (Eta-squared)",
      effectSize: etaSq,
      significant: p < alpha,
      summaryText:
        p < alpha
          ? `Reject H₀ at α = ${alpha}: at least one group mean in ${groupVar} differs significantly.`
          : `Fail to reject H₀ at α = ${alpha}: insufficient evidence of differing group means across ${groupVar}.`,
      assumptionsNote: "Assumes independent observations, approximate normality per group, and homogeneity of variance.",
      groups,
      anovaTable: [
        { source: "Between Groups", ss: ssBetween, df: dfBetween, ms: msBetween, f, p },
        { source: "Within Groups", ss: ssWithin, df: dfWithin, ms: msWithin },
        { source: "Total", ss: ssTotal, df: N - 1, ms: ssTotal / (N - 1) },
      ],
    };
  }

  // Chi-Square test of independence
  if (!var2) throw new Error("Select a second categorical variable for Chi-Square.");
  const ct = computeCrossTab(rows, var1, var2);
  return {
    testType: "chi_square",
    title: `Chi-Square Test of Independence (${var1} × ${var2})`,
    alpha,
    statisticLabel: "χ²",
    statistic: ct.chiSquare,
    dfLabel: String(ct.df),
    pValue: ct.pValue,
    effectSizeLabel: "Cramér's V",
    effectSize: ct.cramersV,
    significant: ct.pValue < alpha,
    summaryText:
      ct.pValue < alpha
        ? `Reject H₀ at α = ${alpha}: ${var1} and ${var2} are significantly associated.`
        : `Fail to reject H₀ at α = ${alpha}: no statistically significant association detected.`,
    assumptionsNote:
      ct.lowExpectedCount > 0
        ? `Warning: ${ct.lowExpectedCount} cell(s) have expected frequency < 5; interpret cautiously or consider Fisher's exact test.`
        : "All expected cell frequencies are ≥ 5. Assumes independent observations.",
    crossTab: ct,
  };
}
