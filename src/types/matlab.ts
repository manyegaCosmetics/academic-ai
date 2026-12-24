export type MatlabEngineType =
  | "builtin_ts"
  | "octave_local"
  | "octave_remote"
  | "matlab_remote"
  | "none";

export interface MatlabExecutionStatus {
  available: boolean;
  activeEngine: MatlabEngineType;
  engineLabel: string;
  version: string | null;
  localOctaveFound: boolean;
  remoteOctaveConfigured: boolean;
  remoteMatlabConfigured: boolean;
  limits: {
    timeoutMs: number;
    maxMemoryMb: number;
    maxCodeLength: number;
  };
  setupHint: string;
  requiredEnvVars: string[];
}

export interface MatlabWorkspaceVariable {
  name: string;
  className: string;
  size: string;
  bytes: number;
  preview: string;
}

export interface MatlabPlotFigure {
  id: string;
  title: string;
  mimeType: string;
  dataBase64: string;
}

export interface MatlabExecutionResult {
  executed: boolean;
  engine: MatlabEngineType;
  durationMs: number;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  errorMessage: string | null;
  variables: MatlabWorkspaceVariable[];
  figures: MatlabPlotFigure[];
  blockedViolations?: string[];
  setupHint?: string;
}

export interface MatlabDatasetAsset {
  name: string;
  contentText: string;
  sizeBytes: number;
}

export interface MatlabProjectRecord {
  id: string;
  ownerId: string;
  linkedProjectId: string;
  title: string;
  description: string;
  category: string;
  scriptName: string;
  code: string;
  mathDerivation: string;
  explanation: string;
  improvements: string;
  lastRunOutput: string;
  lastRunError: string;
  lastEngine: string;
  datasetCount: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface MatlabRunRecord {
  id: string;
  ownerId: string;
  scriptName: string;
  codeSnapshot: string;
  engine: string;
  exitCode: number;
  durationMs: number;
  stdout: string;
  stderr: string;
  figureCount: number;
  variablesJson: string;
  createdAt: unknown;
}

export interface MatlabAssistResponse {
  title: string;
  category: string;
  mathDerivation: string;
  code: string;
  sectionExplanation: string;
  improvements: string[];
  compatibilityNotes: string;
  model: string;
}

export interface MatlabAutoFixAttempt {
  attempt: number;
  errorBefore: string;
  fixSummary: string;
  codeAfter: string;
  exitCode: number | null;
  errorAfter: string | null;
}

export interface MatlabAutoFixResponse {
  fixed: boolean;
  originalCode: string;
  finalCode: string;
  attempts: MatlabAutoFixAttempt[];
  execution: MatlabExecutionResult;
}

export const MATLAB_LIMITS = {
  titleMax: 180,
  descriptionMax: 2000,
  categoryMax: 80,
  scriptNameMax: 120,
  codeMax: 120000,
  derivationMax: 40000,
  explanationMax: 40000,
  improvementsMax: 20000,
  outputMax: 40000,
  errorMax: 12000,
  variablesJsonMax: 30000,
} as const;

export const MATLAB_CATEGORIES = [
  "Linear Algebra & Matrices",
  "Calculus & Numerical Methods",
  "Differential Equations",
  "Control Systems",
  "Signal Processing & FFT",
  "Statistics & Probability",
  "Data Visualization",
  "Mechanical & Structural",
  "Electrical & Circuits",
  "Optimization",
  "General Scientific Computing",
] as const;
