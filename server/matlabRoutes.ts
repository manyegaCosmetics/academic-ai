import { Router } from "express";
import { execFile } from "child_process";
import fs from "fs/promises";
import path from "path";
import os from "os";
import crypto from "crypto";
import { promisify } from "util";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { runMatlabScriptLocally } from "./matlabEngine.js";

const execFileAsync = promisify(execFile);
const router = Router();

const MAX_CODE_LENGTH = 120_000;
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_TIMEOUT_MS = 30_000;
const MAX_MEMORY_MB = 512;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI features."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

// Detect whether GNU Octave binary exists on this host
let cachedOctavePath: string | null | undefined;
let cachedOctaveVersion: string | null = null;

async function detectLocalOctave(): Promise<{ path: string | null; version: string | null }> {
  if (cachedOctavePath !== undefined) {
    return { path: cachedOctavePath, version: cachedOctaveVersion };
  }
  for (const bin of ["octave-cli", "octave"]) {
    try {
      const { stdout } = await execFileAsync(bin, ["--version"], { timeout: 3000 });
      cachedOctavePath = bin;
      cachedOctaveVersion = (stdout || "").split("\n")[0]?.trim() || bin;
      return { path: cachedOctavePath, version: cachedOctaveVersion };
    } catch {
      // not installed
    }
  }
  cachedOctavePath = null;
  cachedOctaveVersion = null;
  return { path: null, version: null };
}

// Strip MATLAB/Octave comments and single-quoted strings before static safety inspection
function stripCommentsAndStrings(code: string): string {
  return code
    .replace(/%\{[\s\S]*?%\}/g, " ")
    .replace(/%[^\n]*/g, " ")
    .replace(/'(?:''|[^'])*'/g, "''")
    .replace(/"(?:""|[^"])*"/g, '""');
}

const FORBIDDEN_PATTERNS: { regex: RegExp; reason: string }[] = [
  { regex: /\bsystem\s*\(/i, reason: "Shell execution via system() is disabled." },
  { regex: /\bunix\s*\(/i, reason: "Shell execution via unix() is disabled." },
  { regex: /\bdos\s*\(/i, reason: "Shell execution via dos() is disabled." },
  { regex: /\bpopen2?\s*\(/i, reason: "Process spawning via popen() is disabled." },
  { regex: /\burlread\s*\(|\burlwrite\s*\(|\bwebread\s*\(|\bwebwrite\s*\(|\bwebsave\s*\(/i, reason: "Network requests are blocked inside the isolated runner." },
  { regex: /\bdelete\s*\(|\brmdir\s*\(|\bmkdir\s*\(|\bmovefile\s*\(|\bcopyfile\s*\(/i, reason: "Filesystem mutation commands are restricted." },
  { regex: /\baddpath\s*\(|\brmpath\s*\(|\bsavepath\b|\bcd\s*\(/i, reason: "Path modification outside the sandbox directory is blocked." },
  { regex: /\bpkg\s+/i, reason: "Runtime package management is disabled." },
  { regex: /\bjavaObject\b|\bjavaMethod\b|\bpython\s*\(/i, reason: "External runtime bridges are blocked." },
  { regex: /\.\.[/\\]/, reason: "Parent directory traversal paths are blocked." },
];

function checkScriptSafety(code: string): string[] {
  const scrubbed = stripCommentsAndStrings(code);
  const violations: string[] = [];
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.regex.test(scrubbed)) {
      violations.push(rule.reason);
    }
  }
  return violations;
}

// Build Octave wrapper that isolates execution, dumps plots as PNGs, and snapshots workspace vars
function buildOctaveHarness(scriptFileName: string, outDir: string): string {
  const escapedScript = scriptFileName.replace(/'/g, "''");
  const escapedOut = outDir.replace(/'/g, "''");
  return `
try
  more off;
  page_screen_output(0);
  set(0, 'defaultfigurevisible', 'off');
  warning('off', 'all');
  run('${escapedScript}');
  __figs__ = findall(0, 'type', 'figure');
  for __i__ = 1:length(__figs__)
    __f__ = __figs__(__i__);
    try
      __png__ = fullfile('${escapedOut}', sprintf('__plot_%02d.png', __i__));
      print(__f__, '-dpng', '-r140', __png__);
    catch
    end
  end
  __vars__ = whos();
  __fid__ = fopen(fullfile('${escapedOut}', '__vars.tsv'), 'w');
  if __fid__ > 0
    for __k__ = 1:length(__vars__)
      __v__ = __vars__(__k__);
      if strncmp(__v__.name, '__', 2)
        continue;
      end
      __sz__ = sprintf('%dx', __v__.size);
      __sz__ = __sz__(1:end-1);
      __prev__ = '';
      try
        __val__ = evalin('base', __v__.name);
        if isnumeric(__val__) || islogical(__val__)
          if numel(__val__) == 1
            __prev__ = sprintf('%g', double(__val__));
          elseif numel(__val__) <= 8
            __prev__ = strtrim(mat2str(double(__val__), 4));
          else
            __prev__ = sprintf('[%s %s]', __sz__, __v__.class);
          end
        elseif ischar(__val__)
          __prev__ = strrep(strrep(__val__(1:min(end, 40)), sprintf('\\n'), ' '), sprintf('\\t'), ' ');
        else
          __prev__ = sprintf('<%s>', __v__.class);
        end
      catch
      end
      fprintf(__fid__, '%s\\t%s\\t%s\\t%d\\t%s\\n', __v__.name, __v__.class, __sz__, __v__.bytes, __prev__);
    end
    fclose(__fid__);
  end
catch __err__
  fprintf(2, 'Error: %s\\n', __err__.message);
  if isfield(__err__, 'stack') && !isempty(__err__.stack)
    fprintf(2, '  at %s (line %d)\\n', __err__.stack(1).name, __err__.stack(1).line);
  end
  exit(1);
end
exit(0);
`;
}

// =========================================================
// 1. EXECUTION ENGINE STATUS
// =========================================================
router.get("/status", async (_req, res) => {
  const local = await detectLocalOctave();
  const remoteOctaveConfigured = Boolean(process.env.OCTAVE_RUNNER_URL);
  const remoteMatlabConfigured = Boolean(process.env.MATLAB_EXECUTION_URL);

  let activeEngine: "builtin_ts" | "octave_local" | "octave_remote" | "matlab_remote" | "none" =
    "builtin_ts";
  let engineLabel = "Built-in Isolated MATLAB/Octave Runtime";
  let version: string | null = "Academic AI Math Engine (mathjs + RK4 + FFT + SVG)";

  if (remoteMatlabConfigured && process.env.MATLAB_ENGINE === "matlab") {
    activeEngine = "matlab_remote";
    engineLabel = "Licensed MATLAB Execution Service";
    version = null;
  } else if (remoteOctaveConfigured) {
    activeEngine = "octave_remote";
    engineLabel = "Isolated GNU Octave Runner";
    version = null;
  } else if (local.path) {
    activeEngine = "octave_local";
    engineLabel = "Local GNU Octave Sandbox";
    version = local.version;
  } else if (remoteMatlabConfigured) {
    activeEngine = "matlab_remote";
    engineLabel = "Licensed MATLAB Execution Service";
    version = null;
  }

  const setupHint =
    activeEngine === "builtin_ts"
      ? "Running inside the built-in isolated MATLAB/Octave runtime right here—no external server required. Supports matrices, linear algebra, ODE45, FFT, roots, polyfit, integral, fzero, statistics, CSV datasets, and live plots. Optional: set OCTAVE_RUNNER_URL or MATLAB_EXECUTION_URL to connect an external GNU Octave or licensed MATLAB backend."
      : `Connected to ${engineLabel}. Scripts run inside an isolated workspace with time and memory limits.`;

  res.json({
    available: true,
    activeEngine,
    engineLabel,
    version,
    localOctaveFound: Boolean(local.path),
    remoteOctaveConfigured,
    remoteMatlabConfigured,
    limits: {
      timeoutMs: DEFAULT_TIMEOUT_MS,
      maxMemoryMb: MAX_MEMORY_MB,
      maxCodeLength: MAX_CODE_LENGTH,
    },
    setupHint,
    requiredEnvVars: [
      "OCTAVE_RUNNER_URL",
      "OCTAVE_RUNNER_API_KEY",
      "MATLAB_EXECUTION_URL",
      "MATLAB_EXECUTION_API_KEY",
    ],
  });
});

// =========================================================
// 2. ISOLATED CODE EXECUTION
// =========================================================
const ExecuteSchema = z.object({
  code: z.string().min(1).max(MAX_CODE_LENGTH),
  scriptName: z.string().max(120).optional(),
  timeoutMs: z.number().int().min(1000).max(MAX_TIMEOUT_MS).optional(),
  datasets: z
    .array(
      z.object({
        name: z.string().min(1).max(80),
        contentText: z.string().max(250_000),
      })
    )
    .max(5)
    .optional(),
});

router.post("/execute", async (req, res) => {
  const parsed = ExecuteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid script execution payload." });
    return;
  }

  const { code, scriptName = "main.m", timeoutMs = DEFAULT_TIMEOUT_MS, datasets = [] } = parsed.data;
  const safeScriptName =
    scriptName.replace(/[^a-zA-Z0-9_.-]/g, "_").replace(/\.m$/i, "") + ".m";

  // Pre-execution static security check
  const violations = checkScriptSafety(code);
  if (violations.length > 0) {
    res.status(400).json({
      executed: false,
      engine: "none",
      durationMs: 0,
      exitCode: 1,
      stdout: "",
      stderr: violations.join("\n"),
      errorMessage: "Script blocked by sandbox security policy.",
      variables: [],
      figures: [],
      blockedViolations: violations,
    });
    return;
  }

  const startTime = Date.now();

  // Adapter 1: Remote Licensed MATLAB Execution Service
  if (
    process.env.MATLAB_EXECUTION_URL &&
    (process.env.MATLAB_ENGINE === "matlab" || !process.env.OCTAVE_RUNNER_URL)
  ) {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (process.env.MATLAB_EXECUTION_API_KEY) {
        headers.Authorization = `Bearer ${process.env.MATLAB_EXECUTION_API_KEY}`;
      }
      const upstream = await fetch(`${process.env.MATLAB_EXECUTION_URL.replace(/\/$/, "")}/execute`, {
        method: "POST",
        headers,
        body: JSON.stringify({ code, scriptName: safeScriptName, timeoutMs, datasets }),
        signal: AbortSignal.timeout(timeoutMs + 5000),
      });
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        res.status(upstream.status).json({
          executed: false,
          engine: "matlab_remote",
          durationMs: Date.now() - startTime,
          exitCode: 1,
          stdout: data.stdout || "",
          stderr: data.stderr || data.error || "MATLAB execution service returned an error.",
          errorMessage: data.error || "MATLAB execution failed.",
          variables: [],
          figures: [],
        });
        return;
      }
      res.json({
        executed: true,
        engine: "matlab_remote",
        durationMs: data.durationMs ?? Date.now() - startTime,
        exitCode: data.exitCode ?? 0,
        stdout: data.stdout || "",
        stderr: data.stderr || "",
        errorMessage: data.errorMessage || null,
        variables: Array.isArray(data.variables) ? data.variables : [],
        figures: Array.isArray(data.figures) ? data.figures : [],
      });
      return;
    } catch (err) {
      res.status(502).json({
        executed: false,
        engine: "matlab_remote",
        durationMs: Date.now() - startTime,
        exitCode: null,
        stdout: "",
        stderr: err instanceof Error ? err.message : "Failed to reach MATLAB execution service.",
        errorMessage: "Unable to connect to licensed MATLAB execution backend.",
        variables: [],
        figures: [],
      });
      return;
    }
  }

  // Adapter 2: Remote Isolated GNU Octave Runner
  if (process.env.OCTAVE_RUNNER_URL) {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (process.env.OCTAVE_RUNNER_API_KEY) {
        headers.Authorization = `Bearer ${process.env.OCTAVE_RUNNER_API_KEY}`;
      }
      const upstream = await fetch(`${process.env.OCTAVE_RUNNER_URL.replace(/\/$/, "")}/execute`, {
        method: "POST",
        headers,
        body: JSON.stringify({ code, scriptName: safeScriptName, timeoutMs, datasets }),
        signal: AbortSignal.timeout(timeoutMs + 5000),
      });
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        res.status(upstream.status).json({
          executed: false,
          engine: "octave_remote",
          durationMs: Date.now() - startTime,
          exitCode: 1,
          stdout: data.stdout || "",
          stderr: data.stderr || data.error || "Octave runner returned an error.",
          errorMessage: data.error || "Octave execution failed.",
          variables: [],
          figures: [],
        });
        return;
      }
      res.json({
        executed: true,
        engine: "octave_remote",
        durationMs: data.durationMs ?? Date.now() - startTime,
        exitCode: data.exitCode ?? 0,
        stdout: data.stdout || "",
        stderr: data.stderr || "",
        errorMessage: data.errorMessage || null,
        variables: Array.isArray(data.variables) ? data.variables : [],
        figures: Array.isArray(data.figures) ? data.figures : [],
      });
      return;
    } catch (err) {
      res.status(502).json({
        executed: false,
        engine: "octave_remote",
        durationMs: Date.now() - startTime,
        exitCode: null,
        stdout: "",
        stderr: err instanceof Error ? err.message : "Failed to reach Octave runner.",
        errorMessage: "Unable to connect to remote GNU Octave runner.",
        variables: [],
        figures: [],
      });
      return;
    }
  }

  // Adapter 3: Local GNU Octave Sandbox (if installed on host)
  const local = await detectLocalOctave();
  if (!local.path) {
    // Adapter 4: Built-in Isolated MATLAB/Octave Runtime (runs right here with real mathjs/ODE/FFT/SVG plotting!)
    const builtIn = await runMatlabScriptLocally({ code, timeoutMs, datasets });
    res.json({
      executed: true,
      engine: "builtin_ts",
      durationMs: builtIn.durationMs,
      exitCode: builtIn.exitCode,
      stdout: builtIn.stdout,
      stderr: builtIn.stderr,
      errorMessage: builtIn.errorMessage,
      variables: builtIn.variables,
      figures: builtIn.figures,
    });
    return;
  }

  const workDir = path.join(os.tmpdir(), `academic-octave-${crypto.randomUUID()}`);
  try {
    await fs.mkdir(workDir, { recursive: true });
    const scriptPath = path.join(workDir, safeScriptName);
    const harnessPath = path.join(workDir, "__harness.m");
    await fs.writeFile(scriptPath, code, "utf8");
    await fs.writeFile(harnessPath, buildOctaveHarness(scriptPath, workDir), "utf8");

    for (const ds of datasets) {
      const safeName = path.basename(ds.name).replace(/[^a-zA-Z0-9_.-]/g, "_");
      if (safeName) {
        await fs.writeFile(path.join(workDir, safeName), ds.contentText, "utf8");
      }
    }

    let stdout = "";
    let stderr = "";
    let exitCode = 0;

    try {
      const result = await execFileAsync(
        local.path,
        ["--no-gui", "--no-history", "--no-window-system", "--quiet", "--path", workDir, harnessPath],
        {
          cwd: workDir,
          timeout: timeoutMs,
          maxBuffer: 2 * 1024 * 1024,
          env: {
            PATH: "/usr/bin:/bin",
            HOME: workDir,
            TMPDIR: workDir,
            GNUTERM: "dumb",
          },
        }
      );
      stdout = result.stdout || "";
      stderr = result.stderr || "";
    } catch (err: unknown) {
      const e = err as { stdout?: string; stderr?: string; code?: number | string; killed?: boolean };
      stdout = e.stdout || "";
      stderr = e.stderr || (e.killed ? `Execution timed out after ${timeoutMs / 1000}s.` : "Execution failed.");
      exitCode = typeof e.code === "number" ? e.code : 1;
    }

    // Collect real workspace variables
    const variables: { name: string; className: string; size: string; bytes: number; preview: string }[] = [];
    try {
      const tsv = await fs.readFile(path.join(workDir, "__vars.tsv"), "utf8");
      for (const line of tsv.split("\n")) {
        if (!line.trim()) continue;
        const [name, className, size, bytesStr, preview = ""] = line.split("\t");
        if (name) {
          variables.push({
            name,
            className: className || "unknown",
            size: size || "0x0",
            bytes: Number(bytesStr) || 0,
            preview,
          });
        }
      }
    } catch {
      // script failed before var dump
    }

    // Collect real generated PNG plots
    const figures: { id: string; title: string; mimeType: string; dataBase64: string }[] = [];
    const entries = await fs.readdir(workDir);
    const pngs = entries.filter((f) => /^__plot_\d+\.png$/i.test(f)).sort();
    for (let i = 0; i < Math.min(pngs.length, 6); i++) {
      const buf = await fs.readFile(path.join(workDir, pngs[i]));
      figures.push({
        id: `fig_${i + 1}`,
        title: `Figure ${i + 1}`,
        mimeType: "image/png",
        dataBase64: buf.toString("base64"),
      });
    }

    res.json({
      executed: true,
      engine: "octave_local",
      durationMs: Date.now() - startTime,
      exitCode,
      stdout: stdout.slice(0, 40_000),
      stderr: stderr.slice(0, 12_000),
      errorMessage: exitCode !== 0 ? stderr.trim() || "Script exited with a non-zero status." : null,
      variables,
      figures,
    });
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
});

// =========================================================
// 3. AI CODING ASSISTANT (GENERATE / EXPLAIN / DEBUG / IMPROVE)
// =========================================================
const AssistSchema = z.object({
  mode: z.enum(["generate", "explain", "debug", "improve"]),
  prompt: z.string().min(1).max(40_000),
  currentCode: z.string().max(MAX_CODE_LENGTH).optional(),
  errorOutput: z.string().max(16_000).optional(),
  fileData: z.string().max(16_000_000).optional(),
  mimeType: z.string().max(100).optional(),
  fileName: z.string().max(180).optional(),
  category: z.string().max(80).optional(),
  datasetNames: z.array(z.string().max(80)).max(5).optional(),
});

router.post("/assist", async (req, res) => {
  const parsed = AssistSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid AI assistant request." });
    return;
  }

  const {
    mode,
    prompt,
    currentCode = "",
    errorOutput = "",
    fileData,
    mimeType,
    fileName,
    category = "General Scientific Computing",
    datasetNames = [],
  } = parsed.data;

  try {
    const ai = getGeminiClient();

    const modeDirectives: Record<string, string> = {
      generate:
        "Interpret the mathematical/engineering problem, derive the governing equations and numerical method step by step, and generate clean, complete, MATLAB- AND GNU Octave-compatible .m script code with clear plotting and fprintf output.",
      explain:
        "Analyze the provided MATLAB/Octave script thoroughly. Explain the governing mathematical model, walk through every major section and variable dimension, and suggest conceptual checks.",
      debug:
        "Diagnose the exact root cause of the error message using the provided MATLAB/Octave script. Produce the complete corrected script in `code`, explain what caused the bug, and recommend defensive checks to prevent it.",
      improve:
        "Refactor and optimize the provided MATLAB/Octave script for vectorization, numerical stability, readability, proper axis labels/units, and compatibility with both MATLAB and GNU Octave.",
    };

    const systemInstruction = `You are Academic AI's senior computational engineering assistant specializing in MATLAB and GNU Octave.
Active task: ${modeDirectives[mode]}
Compatibility rules:
- Produce valid MATLAB-compatible .m source code inside the \`code\` field (no markdown code fences inside the JSON string).
- Prefer portable syntax that runs identically in both MATLAB and GNU Octave (avoid toolbox-only black-box functions unless clearly noted in compatibilityNotes; prefer base matrix math, ode45, roots, eig, svd, fft, polyfit, interp1, fzero, quad/integral, plot, subplot, surf, meshgrid, histogram/hist).
- Never use system(), unix(), urlread(), or network calls.
- Label all plot titles, axes with units, legends, and grids cleanly.
- Never fabricate simulation output numbers or fake computed results.`;

    const responseSchema = {
      type: "object",
      properties: {
        title: { type: "string" },
        category: { type: "string" },
        mathDerivation: { type: "string" },
        code: { type: "string" },
        sectionExplanation: { type: "string" },
        improvements: { type: "array", items: { type: "string" } },
        compatibilityNotes: { type: "string" },
      },
      required: [
        "title",
        "category",
        "mathDerivation",
        "code",
        "sectionExplanation",
        "improvements",
        "compatibilityNotes",
      ],
    };

    const textParts = [
      `Requested category: ${category}`,
      fileName ? `Uploaded reference file: ${fileName}` : "",
      datasetNames.length > 0 ? `Available datasets in working directory: ${datasetNames.join(", ")}` : "",
      `User Request:\n${prompt}`,
      currentCode.trim() ? `\nCurrent Script in Editor:\n${currentCode}` : "",
      errorOutput.trim() ? `\nExecution Error / Console Output:\n${errorOutput}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    let input: unknown;
    if (fileData && mimeType && (mimeType === "application/pdf" || mimeType.startsWith("image/"))) {
      input = [
        {
          type: mimeType === "application/pdf" ? "document" : "image",
          mime_type: mimeType,
          data: fileData,
        },
        {
          type: "text",
          text: `${textParts}\n\nCarefully read any equations, matrices, tables, boundary conditions, or prompts inside the attached document/image.`,
        },
      ];
    } else {
      input = textParts;
    }

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: input as Parameters<typeof ai.interactions.create>[0]["input"],
      system_instruction: systemInstruction,
      generation_config: {
        thinking_level: mode === "debug" || mode === "improve" ? "high" : "medium",
      },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: responseSchema,
      },
      store: false,
    });

    const data = JSON.parse(interaction.output_text?.trim() || "{}");
    const rawCode = String(data.code || "")
      .replace(/^```(?:matlab|octave)?\s*\n/i, "")
      .replace(/\n```$/i, "")
      .trim();

    res.json({
      title: String(data.title || "MATLAB Script").slice(0, 180),
      category: String(data.category || category).slice(0, 80),
      mathDerivation: String(data.mathDerivation || ""),
      code: rawCode,
      sectionExplanation: String(data.sectionExplanation || ""),
      improvements: Array.isArray(data.improvements)
        ? data.improvements.map((s: unknown) => String(s)).slice(0, 10)
        : [],
      compatibilityNotes: String(data.compatibilityNotes || ""),
      model: "gemini-helium",
    });
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    console.error("[AI /api/matlab/assist]", err);
    const status = raw.includes("GEMINI_API_KEY")
      ? 503
      : raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")
      ? 429
      : 500;
    res.status(status).json({ error: raw || "Unable to complete MATLAB AI request." });
  }
});

// =========================================================
// 4. AUTOMATIC ERROR DIAGNOSE, FIX & RE-EXECUTE LOOP
// =========================================================
const AutoFixSchema = z.object({
  code: z.string().min(1).max(MAX_CODE_LENGTH),
  scriptName: z.string().max(120).optional(),
  timeoutMs: z.number().int().min(1000).max(MAX_TIMEOUT_MS).optional(),
  maxAttempts: z.number().int().min(1).max(3).optional(),
  errorHint: z.string().max(12_000).optional(),
  datasets: z
    .array(
      z.object({
        name: z.string().min(1).max(80),
        contentText: z.string().max(250_000),
      })
    )
    .max(5)
    .optional(),
});

async function executeBestAvailable(params: {
  code: string;
  scriptName: string;
  timeoutMs: number;
  datasets: { name: string; contentText: string }[];
}): Promise<{
  executed: boolean;
  engine: "builtin_ts" | "octave_local" | "octave_remote" | "matlab_remote" | "none";
  durationMs: number;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  errorMessage: string | null;
  variables: { name: string; className: string; size: string; bytes: number; preview: string }[];
  figures: { id: string; title: string; mimeType: string; dataBase64: string }[];
}> {
  const startTime = Date.now();
  const safeScriptName =
    params.scriptName.replace(/[^a-zA-Z0-9_.-]/g, "_").replace(/\.m$/i, "") + ".m";

  if (
    process.env.MATLAB_EXECUTION_URL &&
    (process.env.MATLAB_ENGINE === "matlab" || !process.env.OCTAVE_RUNNER_URL)
  ) {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (process.env.MATLAB_EXECUTION_API_KEY) {
      headers.Authorization = `Bearer ${process.env.MATLAB_EXECUTION_API_KEY}`;
    }
    const upstream = await fetch(`${process.env.MATLAB_EXECUTION_URL.replace(/\/$/, "")}/execute`, {
      method: "POST",
      headers,
      body: JSON.stringify({ ...params, scriptName: safeScriptName }),
      signal: AbortSignal.timeout(params.timeoutMs + 5000),
    });
    const data = await upstream.json().catch(() => ({}));
    return {
      executed: upstream.ok,
      engine: "matlab_remote",
      durationMs: data.durationMs ?? Date.now() - startTime,
      exitCode: data.exitCode ?? (upstream.ok ? 0 : 1),
      stdout: data.stdout || "",
      stderr: data.stderr || data.error || "",
      errorMessage: data.errorMessage || null,
      variables: Array.isArray(data.variables) ? data.variables : [],
      figures: Array.isArray(data.figures) ? data.figures : [],
    };
  }

  if (process.env.OCTAVE_RUNNER_URL) {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (process.env.OCTAVE_RUNNER_API_KEY) {
      headers.Authorization = `Bearer ${process.env.OCTAVE_RUNNER_API_KEY}`;
    }
    const upstream = await fetch(`${process.env.OCTAVE_RUNNER_URL.replace(/\/$/, "")}/execute`, {
      method: "POST",
      headers,
      body: JSON.stringify({ ...params, scriptName: safeScriptName }),
      signal: AbortSignal.timeout(params.timeoutMs + 5000),
    });
    const data = await upstream.json().catch(() => ({}));
    return {
      executed: upstream.ok,
      engine: "octave_remote",
      durationMs: data.durationMs ?? Date.now() - startTime,
      exitCode: data.exitCode ?? (upstream.ok ? 0 : 1),
      stdout: data.stdout || "",
      stderr: data.stderr || data.error || "",
      errorMessage: data.errorMessage || null,
      variables: Array.isArray(data.variables) ? data.variables : [],
      figures: Array.isArray(data.figures) ? data.figures : [],
    };
  }

  const builtIn = await runMatlabScriptLocally({
    code: params.code,
    timeoutMs: params.timeoutMs,
    datasets: params.datasets,
  });
  return {
    executed: true,
    engine: "builtin_ts",
    durationMs: builtIn.durationMs,
    exitCode: builtIn.exitCode,
    stdout: builtIn.stdout,
    stderr: builtIn.stderr,
    errorMessage: builtIn.errorMessage,
    variables: builtIn.variables,
    figures: builtIn.figures,
  };
}

router.post("/autofix", async (req, res) => {
  const parsed = AutoFixSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid auto-fix request payload." });
    return;
  }

  const {
    code: originalCode,
    scriptName = "main.m",
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxAttempts = 2,
    datasets = [],
  } = parsed.data;

  const attempts: {
    attempt: number;
    errorBefore: string;
    fixSummary: string;
    codeAfter: string;
    exitCode: number | null;
    errorAfter: string | null;
  }[] = [];

  try {
    let currentCode = originalCode;
    let execRes = await executeBestAvailable({
      code: currentCode,
      scriptName,
      timeoutMs,
      datasets,
    });

    if (execRes.executed && execRes.exitCode === 0) {
      res.json({
        fixed: true,
        originalCode,
        finalCode: currentCode,
        attempts: [],
        execution: execRes,
      });
      return;
    }

    const ai = getGeminiClient();
    const fixSchema = {
      type: "object",
      properties: {
        fixSummary: { type: "string" },
        fixedCode: { type: "string" },
      },
      required: ["fixSummary", "fixedCode"],
    };

    for (let i = 1; i <= maxAttempts; i++) {
      const errorBefore = [execRes.errorMessage, execRes.stderr].filter(Boolean).join("\n").trim() ||
        "Script exited with a non-zero error status.";

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction: `You are Academic AI's autonomous MATLAB/Octave error-fixing engine.
Your job is to fix the exact syntax or runtime error while preserving the user's mathematical intent.
Runtime capabilities to target cleanly:
- Standard MATLAB/Octave syntax, matrices, element-wise ops (.* ./ .^), backslash solve (A \\ b), transpose (').
- Built-in functions: zeros, ones, eye, rand, randn, diag, linspace, logspace, meshgrid, size, length, numel, reshape, find, sort, diff, cumsum, sum, prod, mean, median, var, std, min, max, det, inv, trace, norm, dot, cross, eig, lu, qr, rank, fft, ifft, fftshift, roots, polyval, polyfit, conv, ode45, ode23, trapz, integral, quad, fzero, interp1, csvread, readmatrix, disp, fprintf, sprintf, plot, semilogy, loglog, scatter, bar, stem, hist, histogram, surf, mesh, contour, subplot, figure, hold, grid, title, xlabel, ylabel, legend, xlim, ylim.
- Avoid toolbox-only functions (no symbolic syms/dsolve/solve, no Simulink, no system()/unix()/webread()).
- Return ONLY valid raw MATLAB/Octave source code inside fixedCode (no markdown fences) and a concise 1-2 sentence explanation of what was fixed in fixSummary.`,
        input: [
          `Attempt ${i} of ${maxAttempts}.`,
          datasets.length > 0 ? `Available datasets: ${datasets.map((d) => d.name).join(", ")}` : "",
          `Current Script:\n${currentCode}`,
          `Execution Error:\n${errorBefore}`,
        ]
          .filter(Boolean)
          .join("\n\n"),
        generation_config: { thinking_level: "high" },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: fixSchema,
        },
        store: false,
      });

      const parsedFix = JSON.parse(interaction.output_text?.trim() || "{}");
      const candidateCode = String(parsedFix.fixedCode || "")
        .replace(/^```(?:matlab|octave)?\s*\n/i, "")
        .replace(/\n```$/i, "")
        .trim();
      const fixSummary = String(parsedFix.fixSummary || "Applied syntax/runtime correction.");

      if (!candidateCode) break;

      const violations = checkScriptSafety(candidateCode);
      if (violations.length > 0) {
        attempts.push({
          attempt: i,
          errorBefore,
          fixSummary: `Suggested fix blocked by sandbox policy: ${violations.join("; ")}`,
          codeAfter: currentCode,
          exitCode: 1,
          errorAfter: violations.join("\n"),
        });
        break;
      }

      currentCode = candidateCode;
      execRes = await executeBestAvailable({
        code: currentCode,
        scriptName,
        timeoutMs,
        datasets,
      });

      attempts.push({
        attempt: i,
        errorBefore,
        fixSummary,
        codeAfter: currentCode,
        exitCode: execRes.exitCode,
        errorAfter: execRes.exitCode === 0 ? null : execRes.errorMessage || execRes.stderr || "Still failing",
      });

      if (execRes.executed && execRes.exitCode === 0) {
        break;
      }
    }

    res.json({
      fixed: execRes.executed && execRes.exitCode === 0,
      originalCode,
      finalCode: currentCode,
      attempts,
      execution: execRes,
    });
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    console.error("[AI /api/matlab/autofix]", err);
    res.status(500).json({ error: raw || "Automatic error fixing failed." });
  }
});

export default router;
