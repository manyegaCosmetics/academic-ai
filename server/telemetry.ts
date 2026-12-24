import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";

export type SupportedModel = "gemini-helium" | "gemini-2.5-flash" | "gemini-2.5-pro";
export type ThinkingLevel = "low" | "medium" | "high";

export interface RuntimePlatformConfig {
  activeModel: SupportedModel;
  defaultThinkingLevel: ThinkingLevel;
  maxPromptChars: number;
  requestsPerMinute: number;
  aiRequestsPerMinute: number;
  dailyBudgetAlertUsd: number;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  enabledTools: {
    assignment: boolean;
    matlab: boolean;
    research: boolean;
    ai_studio: boolean;
    data: boolean;
    writing: boolean;
  };
  tierQuotas: {
    free: { dailyAiRequests: number; maxStorageMb: number };
    student: { dailyAiRequests: number; maxStorageMb: number };
    researcher: { dailyAiRequests: number; maxStorageMb: number };
  };
}

interface TelemetryRecord {
  id: string;
  timestamp: string;
  hourKey: string;
  method: string;
  path: string;
  studio: string;
  status: number;
  durationMs: number;
  estTokens: number;
  estCostUsd: number;
}

export interface SanitizedErrorRecord {
  id: string;
  timestamp: string;
  route: string;
  method: string;
  status: number;
  category: string;
  message: string;
}

export interface RateLimitEventRecord {
  id: string;
  timestamp: string;
  clientKey: string;
  route: string;
  limit: number;
  reason: string;
}

export interface BlockedClientRecord {
  clientKey: string;
  reason: string;
  blockedAt: string;
  expiresAt: string | null;
}

const DEFAULT_CONFIG: RuntimePlatformConfig = {
  activeModel: "gemini-helium",
  defaultThinkingLevel: "medium",
  maxPromptChars: 50000,
  requestsPerMinute: 120,
  aiRequestsPerMinute: 30,
  dailyBudgetAlertUsd: 25,
  maintenanceMode: false,
  maintenanceMessage: "",
  enabledTools: {
    assignment: true,
    matlab: true,
    research: true,
    ai_studio: true,
    data: true,
    writing: true,
  },
  tierQuotas: {
    free: { dailyAiRequests: 25, maxStorageMb: 25 },
    student: { dailyAiRequests: 150, maxStorageMb: 250 },
    researcher: { dailyAiRequests: 500, maxStorageMb: 1024 },
  },
};

// Blended indicative cost per 1M tokens for operational budgeting (no secrets)
const MODEL_COST_PER_1M_TOKENS_USD: Record<SupportedModel, number> = {
  "gemini-helium": 0.65,
  "gemini-2.5-flash": 0.35,
  "gemini-2.5-pro": 3.5,
};

let runtimeConfig: RuntimePlatformConfig = structuredClone(DEFAULT_CONFIG);

const requestHistory: TelemetryRecord[] = [];
const errorHistory: SanitizedErrorRecord[] = [];
const rateLimitHistory: RateLimitEventRecord[] = [];
const blockedClients = new Map<string, BlockedClientRecord>();

const windowBuckets = new Map<string, { timestamps: number[] }>();

let totalRequests = 0;
let totalAiRequests = 0;
let totalErrors = 0;
let rateLimitHits = 0;
let totalEstimatedTokens = 0;
let totalEstimatedCostUsd = 0;
let cumulativeLatencyMs = 0;

export function getRuntimeConfig(): RuntimePlatformConfig {
  return runtimeConfig;
}

export function updateRuntimeConfig(
  patch: Partial<RuntimePlatformConfig>
): RuntimePlatformConfig {
  runtimeConfig = {
    ...runtimeConfig,
    ...patch,
    enabledTools: patch.enabledTools
      ? { ...runtimeConfig.enabledTools, ...patch.enabledTools }
      : runtimeConfig.enabledTools,
    tierQuotas: patch.tierQuotas
      ? {
          free: { ...runtimeConfig.tierQuotas.free, ...patch.tierQuotas.free },
          student: { ...runtimeConfig.tierQuotas.student, ...patch.tierQuotas.student },
          researcher: { ...runtimeConfig.tierQuotas.researcher, ...patch.tierQuotas.researcher },
        }
      : runtimeConfig.tierQuotas,
  };
  return runtimeConfig;
}

// Scrub potential API keys, secrets, bearer tokens, or emails from error logs
export function sanitizeLogMessage(raw: string): string {
  return String(raw || "Unexpected server error")
    .replace(/AIza[0-9A-Za-z\-_]{16,}/g, "[REDACTED_KEY]")
    .replace(/sk-[0-9A-Za-z\-_]{12,}/g, "[REDACTED_KEY]")
    .replace(/whsec_[0-9A-Za-z\-_]{8,}/g, "[REDACTED_SECRET]")
    .replace(/Bearer\s+[0-9A-Za-z\-_.]{12,}/gi, "Bearer [REDACTED_TOKEN]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]")
    .slice(0, 400);
}

export function getClientKey(req: Request): string {
  const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  const rawIp = fwd || req.socket.remoteAddress || "unknown";
  const hash = crypto.createHash("sha256").update(rawIp).digest("hex").slice(0, 12);
  return `cli_${hash}`;
}

function inferStudioFromPath(routePath: string, bodyStudio?: unknown): string {
  if (typeof bodyStudio === "string" && bodyStudio in runtimeConfig.enabledTools) {
    return bodyStudio;
  }
  if (routePath.includes("/assignments")) return "assignment";
  if (routePath.includes("/matlab")) return "matlab";
  if (routePath.includes("/research")) return "research";
  if (routePath.includes("/tutor")) return "ai_studio";
  if (routePath.includes("/data")) return "data";
  if (routePath.includes("/writing")) return "writing";
  return "api";
}

function isAiEndpoint(method: string, routePath: string): boolean {
  if (method !== "POST") return false;
  if (routePath.startsWith("/api/ai/")) return true;
  if (routePath.startsWith("/api/assignments/")) return true;
  if (routePath.startsWith("/api/research/ai") || routePath.includes("/generate") || routePath.includes("/summarize")) return true;
  if (routePath.startsWith("/api/tutor/")) return true;
  if (routePath.startsWith("/api/data/interpret") || routePath.startsWith("/api/data/recommend") || routePath.startsWith("/api/data/themes")) return true;
  if (routePath.startsWith("/api/writing/")) return true;
  if (routePath.startsWith("/api/matlab/assist") || routePath.startsWith("/api/matlab/autofix")) return true;
  return false;
}

export function recordError(params: {
  route: string;
  method: string;
  status: number;
  category: string;
  message: string;
}): void {
  errorHistory.unshift({
    id: `err_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
    timestamp: new Date().toISOString(),
    route: params.route.split("?")[0].slice(0, 120),
    method: params.method.slice(0, 10),
    status: params.status,
    category: params.category.slice(0, 40),
    message: sanitizeLogMessage(params.message),
  });
  if (errorHistory.length > 120) errorHistory.length = 120;
}

export function clearErrorLogs(): void {
  errorHistory.length = 0;
}

function pruneAndCheckBucket(key: string, maxPerMin: number): boolean {
  const now = Date.now();
  const cutoff = now - 60_000;
  let bucket = windowBuckets.get(key);
  if (!bucket) {
    bucket = { timestamps: [] };
    windowBuckets.set(key, bucket);
  }
  bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);
  if (bucket.timestamps.length >= maxPerMin) {
    return false;
  }
  bucket.timestamps.push(now);
  // Periodic memory guard
  if (windowBuckets.size > 2000) {
    for (const [k, v] of windowBuckets.entries()) {
      if (v.timestamps.every((ts) => ts <= cutoff)) windowBuckets.delete(k);
    }
  }
  return true;
}

export function blockClient(clientKey: string, reason: string, minutes = 60): BlockedClientRecord {
  const now = new Date();
  const expiresAt =
    minutes > 0 ? new Date(now.getTime() + minutes * 60_000).toISOString() : null;
  const entry: BlockedClientRecord = {
    clientKey: clientKey.slice(0, 40),
    reason: sanitizeLogMessage(reason || "Manual admin block"),
    blockedAt: now.toISOString(),
    expiresAt,
  };
  blockedClients.set(entry.clientKey, entry);
  return entry;
}

export function unblockClient(clientKey: string): boolean {
  return blockedClients.delete(clientKey);
}

export function listBlockedClients(): BlockedClientRecord[] {
  const now = Date.now();
  for (const [key, entry] of blockedClients.entries()) {
    if (entry.expiresAt && new Date(entry.expiresAt).getTime() <= now) {
      blockedClients.delete(key);
    }
  }
  return Array.from(blockedClients.values());
}

export function listRateLimitEvents(): RateLimitEventRecord[] {
  return rateLimitHistory.slice(0, 80);
}

export function listErrorLogs(): SanitizedErrorRecord[] {
  return errorHistory.slice(0, 100);
}

export function telemetryAndRateLimitMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const cleanPath = (req.originalUrl || req.path || "").split("?")[0];
  if (!cleanPath.startsWith("/api/")) {
    next();
    return;
  }

  // Exempt health checks, public status, and admin console routes from self-lockout
  const isExempt =
    cleanPath === "/api/health" ||
    cleanPath === "/api/platform/status" ||
    cleanPath.startsWith("/api/admin/");

  const clientKey = getClientKey(req);

  if (!isExempt) {
    const blocked = blockedClients.get(clientKey);
    if (blocked) {
      if (blocked.expiresAt && new Date(blocked.expiresAt).getTime() <= Date.now()) {
        blockedClients.delete(clientKey);
      } else {
        rateLimitHits++;
        rateLimitHistory.unshift({
          id: `rl_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
          timestamp: new Date().toISOString(),
          clientKey,
          route: cleanPath,
          limit: 0,
          reason: "Blocked client",
        });
        if (rateLimitHistory.length > 100) rateLimitHistory.length = 100;
        res.status(429).json({
          error: "Access temporarily restricted by platform rate protection.",
        });
        return;
      }
    }

    if (!pruneAndCheckBucket(`global:${clientKey}`, runtimeConfig.requestsPerMinute)) {
      rateLimitHits++;
      rateLimitHistory.unshift({
        id: `rl_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        timestamp: new Date().toISOString(),
        clientKey,
        route: cleanPath,
        limit: runtimeConfig.requestsPerMinute,
        reason: "Global RPM exceeded",
      });
      if (rateLimitHistory.length > 100) rateLimitHistory.length = 100;
      res.setHeader("Retry-After", "60");
      res.status(429).json({
        error: "Rate limit exceeded. Please wait a moment before sending more requests.",
      });
      return;
    }

    if (
      isAiEndpoint(req.method, cleanPath) &&
      !pruneAndCheckBucket(`ai:${clientKey}`, runtimeConfig.aiRequestsPerMinute)
    ) {
      rateLimitHits++;
      rateLimitHistory.unshift({
        id: `rl_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        timestamp: new Date().toISOString(),
        clientKey,
        route: cleanPath,
        limit: runtimeConfig.aiRequestsPerMinute,
        reason: "AI RPM exceeded",
      });
      if (rateLimitHistory.length > 100) rateLimitHistory.length = 100;
      res.setHeader("Retry-After", "60");
      res.status(429).json({
        error: "AI request limit reached for this minute. Please pause briefly and try again.",
      });
      return;
    }
  }

  const start = Date.now();
  const isAi = isAiEndpoint(req.method, cleanPath);

  res.on("finish", () => {
    const durationMs = Math.max(1, Date.now() - start);
    const status = res.statusCode;

    // Never count admin polling in student usage charts to keep analytics clean
    if (cleanPath.startsWith("/api/admin/") || cleanPath === "/api/health") {
      return;
    }

    totalRequests++;
    cumulativeLatencyMs += durationMs;

    const studio = inferStudioFromPath(cleanPath, req.body?.studio);

    // Estimate tokens conservatively from request payload size + typical output length
    let estTokens = 0;
    let estCostUsd = 0;
    if (isAi) {
      totalAiRequests++;
      const reqBytes = Number(req.headers["content-length"] || 0) || 400;
      estTokens = Math.max(180, Math.round(reqBytes / 4) + (status < 400 ? 650 : 0));
      const rate = MODEL_COST_PER_1M_TOKENS_USD[runtimeConfig.activeModel] || 0.65;
      estCostUsd = Number(((estTokens / 1_000_000) * rate).toFixed(6));
      totalEstimatedTokens += estTokens;
      totalEstimatedCostUsd += estCostUsd;
    }

    if (status >= 400) {
      totalErrors++;
      if (status >= 500 || status === 403 || status === 429) {
        recordError({
          route: cleanPath,
          method: req.method,
          status,
          category: status === 429 ? "rate_limit" : status === 403 ? "auth" : "server",
          message: `HTTP ${status} on ${req.method} ${cleanPath}`,
        });
      }
    }

    const now = new Date();
    const hourKey = `${String(now.getHours()).padStart(2, "0")}:00`;
    requestHistory.unshift({
      id: `req_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
      timestamp: now.toISOString(),
      hourKey,
      method: req.method,
      path: cleanPath,
      studio,
      status,
      durationMs,
      estTokens,
      estCostUsd,
    });
    if (requestHistory.length > 400) requestHistory.length = 400;
  });

  next();
}

export function getSystemHealthSnapshot() {
  const mem = process.memoryUsage();
  const cpu = process.cpuUsage();
  const hasGemini = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY"
  );
  const hasStripe = Boolean(
    process.env.STRIPE_SECRET_KEY &&
      process.env.STRIPE_PRICE_STUDENT_MONTHLY &&
      process.env.STRIPE_PRICE_RESEARCHER_MONTHLY
  );
  const avgLatencyMs =
    totalRequests > 0 ? Math.round(cumulativeLatencyMs / totalRequests) : 0;

  return {
    status: hasGemini && totalErrors < Math.max(20, totalRequests * 0.25) ? "healthy" : "degraded",
    uptimeSec: Math.round(process.uptime()),
    nodeVersion: process.version,
    memoryRssMb: Number((mem.rss / 1024 / 1024).toFixed(1)),
    memoryHeapUsedMb: Number((mem.heapUsed / 1024 / 1024).toFixed(1)),
    memoryHeapTotalMb: Number((mem.heapTotal / 1024 / 1024).toFixed(1)),
    cpuUserMs: Math.round(cpu.user / 1000),
    cpuSystemMs: Math.round(cpu.system / 1000),
    integrations: {
      geminiConfigured: hasGemini,
      stripeConfigured: hasStripe,
    },
    config: runtimeConfig,
    stats: {
      totalRequests,
      totalAiRequests,
      totalErrors,
      rateLimitHits,
      blockedClientsCount: listBlockedClients().length,
      avgLatencyMs,
      estimatedCostUsd: Number(totalEstimatedCostUsd.toFixed(4)),
    },
  };
}

export function getTelemetrySnapshot() {
  const hourMap = new Map<string, { hour: string; requests: number; aiRequests: number; errors: number; estCostUsd: number }>();
  const studioMap = new Map<string, { studio: string; requests: number; estTokens: number; estCostUsd: number; latencySum: number }>();

  for (const r of requestHistory) {
    const h = hourMap.get(r.hourKey) || {
      hour: r.hourKey,
      requests: 0,
      aiRequests: 0,
      errors: 0,
      estCostUsd: 0,
    };
    h.requests++;
    if (r.estTokens > 0) h.aiRequests++;
    if (r.status >= 400) h.errors++;
    h.estCostUsd = Number((h.estCostUsd + r.estCostUsd).toFixed(6));
    hourMap.set(r.hourKey, h);

    const s = studioMap.get(r.studio) || {
      studio: r.studio,
      requests: 0,
      estTokens: 0,
      estCostUsd: 0,
      latencySum: 0,
    };
    s.requests++;
    s.estTokens += r.estTokens;
    s.estCostUsd = Number((s.estCostUsd + r.estCostUsd).toFixed(6));
    s.latencySum += r.durationMs;
    studioMap.set(r.studio, s);
  }

  return {
    hourly: Array.from(hourMap.values()).sort((a, b) => a.hour.localeCompare(b.hour)),
    byStudio: Array.from(studioMap.values()).map((s) => ({
      studio: s.studio,
      requests: s.requests,
      estTokens: s.estTokens,
      estCostUsd: s.estCostUsd,
      avgLatencyMs: s.requests > 0 ? Math.round(s.latencySum / s.requests) : 0,
    })),
    recentRequests: requestHistory.slice(0, 40).map((r) => ({
      id: r.id,
      timestamp: r.timestamp,
      method: r.method,
      path: r.path,
      studio: r.studio,
      status: r.status,
      durationMs: r.durationMs,
      estTokens: r.estTokens,
      estCostUsd: r.estCostUsd,
    })),
    totals: {
      requests: totalRequests,
      aiRequests: totalAiRequests,
      estTokens: totalEstimatedTokens,
      estCostUsd: Number(totalEstimatedCostUsd.toFixed(4)),
      errors: totalErrors,
      rateLimitHits,
    },
  };
}
