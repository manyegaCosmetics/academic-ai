export type VariableType = "numeric" | "categorical" | "boolean" | "date" | "text";

export interface VariableProfile {
  name: string;
  type: VariableType;
  nonNullCount: number;
  missingCount: number;
  missingPercent: number;
  uniqueCount: number;
  sampleValues: string[];
  inconsistencies: string[];
}

export interface DatasetInspection {
  rowCount: number;
  columnCount: number;
  duplicateRowCount: number;
  duplicateRowIndices: number[];
  totalMissingCells: number;
  missingCellPercent: number;
  variables: VariableProfile[];
  warnings: string[];
}

export interface DescriptiveStats {
  column: string;
  n: number;
  missing: number;
  mean: number;
  sem: number;
  ci95Low: number;
  ci95High: number;
  median: number;
  mode: string;
  stdDev: number;
  variance: number;
  min: number;
  q1: number;
  q3: number;
  iqr: number;
  max: number;
  skewness: number;
  kurtosis: number;
  outlierCount: number;
}

export interface FrequencyRow {
  label: string;
  count: number;
  percent: number;
  cumulativePercent: number;
}

export interface CrossTabResult {
  rowVar: string;
  colVar: string;
  rowLabels: string[];
  colLabels: string[];
  observed: number[][];
  expected: number[][];
  rowTotals: number[];
  colTotals: number[];
  grandTotal: number;
  chiSquare: number;
  df: number;
  pValue: number;
  cramersV: number;
  lowExpectedCount: number;
}

export interface CorrelationPair {
  varA: string;
  varB: string;
  n: number;
  r: number;
  tStat: number;
  df: number;
  pValue: number;
}

export interface CorrelationMatrixResult {
  method: "pearson" | "spearman";
  columns: string[];
  matrix: number[][];
  pMatrix: number[][];
  nMatrix: number[][];
  pairs: CorrelationPair[];
}

export interface RegressionCoefficient {
  term: string;
  estimate: number;
  stdError: number;
  tStat: number;
  pValue: number;
  ci95Low: number;
  ci95High: number;
  vif?: number;
}

export interface RegressionResult {
  kind: "simple" | "multiple";
  dependentVar: string;
  predictors: string[];
  n: number;
  rSquared: number;
  adjRSquared: number;
  fStat: number;
  fDf1: number;
  fDf2: number;
  fPValue: number;
  residualStdErr: number;
  coefficients: RegressionCoefficient[];
  equationText: string;
  scatterPoints?: { x: number; y: number; fitted: number }[];
}

export type HypothesisTestType =
  | "one_sample_t"
  | "independent_t"
  | "paired_t"
  | "one_way_anova"
  | "chi_square"
  | "mann_whitney";

export interface GroupSummary {
  group: string;
  n: number;
  mean: number;
  stdDev: number;
  median: number;
  min: number;
  max: number;
}

export interface HypothesisTestResult {
  testType: HypothesisTestType;
  title: string;
  alpha: number;
  statisticLabel: string;
  statistic: number;
  dfLabel: string;
  pValue: number;
  effectSizeLabel: string;
  effectSize: number;
  significant: boolean;
  summaryText: string;
  assumptionsNote: string;
  groups?: GroupSummary[];
  anovaTable?: {
    source: string;
    ss: number;
    df: number;
    ms: number;
    f?: number;
    p?: number;
  }[];
  crossTab?: CrossTabResult;
}

export interface QualitativeCode {
  id: string;
  code: string;
  theme: string;
  description: string;
  quotes: { ref: string; text: string }[];
  frequency: number;
}

export interface AnalysisHistoryEntry {
  id: string;
  label: string;
  kind: "descriptive" | "correlation" | "regression" | "hypothesis" | "crosstab" | "qualitative";
  configJson: string; // reproducible parameters
  resultJson: string;
  interpretation: string;
  createdAtIso: string;
}

export interface DataProjectRecord {
  id: string;
  ownerId: string;
  linkedProjectId: string;
  title: string;
  datasetName: string;
  sourceFormat: "csv" | "xlsx" | "json" | "tsv" | "text" | "docx";
  rowCount: number;
  columnCount: number;
  originalDataJson: string; // immutable original snapshot (up to 450KB)
  columnsJson: string;
  inspectionJson: string;
  qualitativeText: string;
  themesJson: string;
  notes: string;
  analysisCount: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface DataAnalysisRunRecord {
  id: string;
  ownerId: string;
  label: string;
  kind: "descriptive" | "correlation" | "regression" | "hypothesis" | "crosstab" | "qualitative";
  configJson: string;
  resultJson: string;
  aiInterpretation: string;
  createdAt: unknown;
}

export const DATA_LIMITS = {
  titleMax: 200,
  datasetNameMax: 180,
  originalDataJsonMax: 450000,
  columnsJsonMax: 20000,
  inspectionJsonMax: 60000,
  qualitativeTextMax: 150000,
  themesJsonMax: 60000,
  notesMax: 12000,
  runLabelMax: 180,
  configJsonMax: 20000,
  resultJsonMax: 90000,
  interpretationMax: 30000,
} as const;
