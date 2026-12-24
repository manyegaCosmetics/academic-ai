// Isolated GNU Octave Execution Microservice (Deployable to Cloud Run / Docker)
// Configure OCTAVE_RUNNER_URL and OCTAVE_RUNNER_API_KEY in Academic AI server env.
import http from "http";
import { execFile } from "child_process";
import fs from "fs/promises";
import path from "path";
import os from "os";
import crypto from "crypto";
import { promisify } from "util";

const execFileAsync = promisify(execFile);
const PORT = Number(process.env.PORT) || 8080;
const API_KEY = process.env.OCTAVE_RUNNER_API_KEY || "";
const MAX_TIMEOUT_MS = 25_000;

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > 2 * 1024 * 1024) {
        req.destroy();
        reject(new Error("Payload too large"));
      }
      chunks.push(c);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

function buildHarness(scriptPath, outDir) {
  const s = scriptPath.replace(/'/g, "''");
  const o = outDir.replace(/'/g, "''");
  return `
try
  more off;
  page_screen_output(0);
  graphics_toolkit('gnuplot');
  set(0, 'defaultfigurevisible', 'off');
  warning('off', 'all');
  run('${s}');
  __figs__ = findall(0, 'type', 'figure');
  for __i__ = 1:length(__figs__)
    try
      print(__figs__(__i__), '-dpng', '-r140', fullfile('${o}', sprintf('__plot_%02d.png', __i__)));
    catch
    end
  end
  __vars__ = whos();
  __fid__ = fopen(fullfile('${o}', '__vars.tsv'), 'w');
  if __fid__ > 0
    for __k__ = 1:length(__vars__)
      __v__ = __vars__(__k__);
      if strncmp(__v__.name, '__', 2), continue; end
      __sz__ = sprintf('%dx', __v__.size); __sz__ = __sz__(1:end-1);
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
          __prev__ = strrep(__val__(1:min(end, 40)), sprintf('\\n'), ' ');
        end
      catch
      end
      fprintf(__fid__, '%s\\t%s\\t%s\\t%d\\t%s\\n', __v__.name, __v__.class, __sz__, __v__.bytes, __prev__);
    end
    fclose(__fid__);
  end
catch __err__
  fprintf(2, 'Error: %s\\n', __err__.message);
  exit(1);
end
exit(0);
`;
}

http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    return sendJson(res, 200, { ok: true, engine: "gnu-octave" });
  }

  if (req.method !== "POST" || req.url !== "/execute") {
    return sendJson(res, 404, { error: "Not found" });
  }

  if (API_KEY && req.headers.authorization !== `Bearer ${API_KEY}`) {
    return sendJson(res, 401, { error: "Unauthorized" });
  }

  const start = Date.now();
  const workDir = path.join(os.tmpdir(), `oct-${crypto.randomUUID()}`);

  try {
    const body = await readJson(req);
    const code = String(body.code || "");
    const scriptName = path.basename(String(body.scriptName || "main.m")).replace(/[^a-zA-Z0-9_.-]/g, "_");
    const timeoutMs = Math.min(Math.max(Number(body.timeoutMs) || 15000, 1000), MAX_TIMEOUT_MS);
    const datasets = Array.isArray(body.datasets) ? body.datasets.slice(0, 5) : [];

    await fs.mkdir(workDir, { recursive: true });
    const scriptPath = path.join(workDir, scriptName);
    const harnessPath = path.join(workDir, "__harness.m");
    await fs.writeFile(scriptPath, code, "utf8");
    await fs.writeFile(harnessPath, buildHarness(scriptPath, workDir), "utf8");

    for (const ds of datasets) {
      const dsName = path.basename(String(ds.name || "")).replace(/[^a-zA-Z0-9_.-]/g, "_");
      if (dsName) {
        await fs.writeFile(path.join(workDir, dsName), String(ds.contentText || ""), "utf8");
      }
    }

    let stdout = "";
    let stderr = "";
    let exitCode = 0;
    try {
      const out = await execFileAsync(
        "octave-cli",
        ["--no-gui", "--no-history", "--no-window-system", "--quiet", "--path", workDir, harnessPath],
        {
          cwd: workDir,
          timeout: timeoutMs,
          maxBuffer: 2 * 1024 * 1024,
          env: { PATH: "/usr/bin:/bin", HOME: workDir, TMPDIR: workDir, GNUTERM: "dumb" },
        }
      );
      stdout = out.stdout || "";
      stderr = out.stderr || "";
    } catch (err) {
      stdout = err.stdout || "";
      stderr = err.stderr || (err.killed ? `Execution timed out after ${timeoutMs / 1000}s.` : err.message);
      exitCode = typeof err.code === "number" ? err.code : 1;
    }

    const variables = [];
    try {
      const tsv = await fs.readFile(path.join(workDir, "__vars.tsv"), "utf8");
      for (const line of tsv.split("\n")) {
        if (!line.trim()) continue;
        const [name, className, size, bytesStr, preview = ""] = line.split("\t");
        if (name) {
          variables.push({ name, className, size, bytes: Number(bytesStr) || 0, preview });
        }
      }
    } catch {}

    const figures = [];
    const files = (await fs.readdir(workDir)).filter((f) => /^__plot_\d+\.png$/i.test(f)).sort();
    for (let i = 0; i < Math.min(files.length, 6); i++) {
      const buf = await fs.readFile(path.join(workDir, files[i]));
      figures.push({
        id: `fig_${i + 1}`,
        title: `Figure ${i + 1}`,
        mimeType: "image/png",
        dataBase64: buf.toString("base64"),
      });
    }

    sendJson(res, 200, {
      executed: true,
      durationMs: Date.now() - start,
      exitCode,
      stdout,
      stderr,
      errorMessage: exitCode !== 0 ? stderr.trim() || "Non-zero exit code" : null,
      variables,
      figures,
    });
  } catch (err) {
    sendJson(res, 500, { error: err.message || "Runner error" });
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}).listen(PORT, "0.0.0.0", () => {
  console.log(`Isolated GNU Octave runner listening on :${PORT}`);
});
