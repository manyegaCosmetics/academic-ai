import {
  MatlabAssistResponse,
  MatlabAutoFixResponse,
  MatlabDatasetAsset,
  MatlabExecutionResult,
  MatlabExecutionStatus,
} from "../types/matlab";

export type MatlabAssistMode = "generate" | "explain" | "debug" | "improve";

export async function fetchMatlabStatus(): Promise<MatlabExecutionStatus> {
  const res = await fetch("/api/matlab/status", {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error("Could not check execution backend status.");
  }
  return (await res.json()) as MatlabExecutionStatus;
}

export async function executeMatlabScript(params: {
  code: string;
  scriptName: string;
  timeoutMs?: number;
  datasets?: MatlabDatasetAsset[];
}): Promise<MatlabExecutionResult> {
  const res = await fetch("/api/matlab/execute", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      code: params.code,
      scriptName: params.scriptName,
      timeoutMs: params.timeoutMs,
      datasets: (params.datasets || []).slice(0, 5).map((d) => ({
        name: d.name,
        contentText: d.contentText.slice(0, 250_000),
      })),
    }),
  });

  const data = (await res.json().catch(() => null)) as
    | (MatlabExecutionResult & { error?: string })
    | null;

  if (data && typeof data.executed === "boolean") {
    return {
      executed: data.executed,
      engine: data.engine || "none",
      durationMs: data.durationMs ?? 0,
      exitCode: data.exitCode ?? null,
      stdout: data.stdout || "",
      stderr: data.stderr || "",
      errorMessage: data.errorMessage || data.error || null,
      variables: Array.isArray(data.variables) ? data.variables : [],
      figures: Array.isArray(data.figures) ? data.figures : [],
      blockedViolations: Array.isArray(data.blockedViolations) ? data.blockedViolations : undefined,
      setupHint: data.setupHint,
    };
  }

  throw new Error(data?.error || `Execution service returned HTTP ${res.status}.`);
}

export async function autoFixMatlabScript(params: {
  code: string;
  scriptName: string;
  timeoutMs?: number;
  maxAttempts?: number;
  datasets?: MatlabDatasetAsset[];
}): Promise<MatlabAutoFixResponse> {
  const res = await fetch("/api/matlab/autofix", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      code: params.code,
      scriptName: params.scriptName,
      timeoutMs: params.timeoutMs,
      maxAttempts: params.maxAttempts ?? 2,
      datasets: (params.datasets || []).slice(0, 5).map((d) => ({
        name: d.name,
        contentText: d.contentText.slice(0, 250_000),
      })),
    }),
  });

  const data = (await res.json().catch(() => null)) as
    | (MatlabAutoFixResponse & { error?: string })
    | null;

  if (!res.ok) {
    throw new Error(data?.error || `Auto-fix service returned HTTP ${res.status}.`);
  }
  if (!data) {
    throw new Error("Empty response from auto-fix service.");
  }
  return data;
}

export async function requestMatlabAssist(params: {
  mode: MatlabAssistMode;
  prompt: string;
  currentCode?: string;
  errorOutput?: string;
  fileData?: string;
  mimeType?: string;
  fileName?: string;
  category?: string;
  datasetNames?: string[];
}): Promise<MatlabAssistResponse> {
  const res = await fetch("/api/matlab/assist", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });

  const data = (await res.json().catch(() => null)) as
    | (MatlabAssistResponse & { error?: string })
    | null;

  if (!res.ok) {
    throw new Error(data?.error || `AI assistant returned HTTP ${res.status}.`);
  }
  if (!data) {
    throw new Error("Empty response from AI assistant.");
  }

  return data;
}
