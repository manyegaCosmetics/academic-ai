import crypto from "crypto";
import fs from "fs";
import path from "path";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import {
  blockClient,
  clearErrorLogs,
  getRuntimeConfig,
  getSystemHealthSnapshot,
  getTelemetrySnapshot,
  listBlockedClients,
  listErrorLogs,
  listRateLimitEvents,
  unblockClient,
  updateRuntimeConfig,
} from "./telemetry";

const router = Router();

interface FirebaseConfigLite {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseConfigLite {
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), "firebase-applet-config.json"), "utf8");
    return JSON.parse(raw) as FirebaseConfigLite;
  } catch {
    return {
      projectId: process.env.FIREBASE_PROJECT_ID || "",
      firestoreDatabaseId: process.env.FIREBASE_DATABASE_ID || "(default)",
    };
  }
}

const fbConfig = loadFirebaseConfig();
const OWNER_ADMIN_EMAIL = (
  process.env.ADMIN_EMAIL || "marykwambokaontieri@gmail.com"
)
  .trim()
  .toLowerCase();

// Cache Google's public x509 certs for cryptographic Firebase ID token verification (zero IAM needed)
let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"
  );
  if (!resp.ok) {
    throw new Error("Unable to fetch Firebase public verification certificates.");
  }
  const cacheHeader = resp.headers.get("cache-control") || "";
  const match = cacheHeader.match(/max-age=(\d+)/);
  const ttlSec = match ? Math.min(Number(match[1]), 3600) : 1800;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = Date.now() + ttlSec * 1000;
  return cachedCerts;
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

function decodeBase64Url(str: string): string {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(padded, "base64").toString("utf8");
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("Malformed token.");

  const header = JSON.parse(decodeBase64Url(parts[0])) as { alg?: string; kid?: string };
  const payload = JSON.parse(decodeBase64Url(parts[1])) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };

  if (header.alg !== "RS256" || !header.kid) {
    throw new Error("Unsupported token signing algorithm.");
  }

  const projectId = fbConfig.projectId || process.env.FIREBASE_PROJECT_ID || "";
  if (!projectId) {
    throw new Error("Firebase project ID is not configured.");
  }

  const certs = await getGooglePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error("Token signing certificate not recognized.");
  }

  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();
  const signature = Buffer.from(parts[2].replace(/-/g, "+").replace(/_/g, "/"), "base64");
  if (!verifier.verify(cert, signature)) {
    throw new Error("Invalid token signature.");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) throw new Error("Invalid token audience.");
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error("Invalid token issuer.");
  }
  if (!payload.sub || typeof payload.sub !== "string") throw new Error("Missing token subject.");
  if (!payload.exp || payload.exp <= nowSec) throw new Error("Token has expired.");
  if (!payload.iat || payload.iat > nowSec + 300) throw new Error("Invalid token issued-at time.");

  return {
    uid: payload.sub,
    email: String(payload.email || "").toLowerCase(),
    emailVerified: Boolean(payload.email_verified),
  };
}

// Check if UID exists in /admins/{uid} using the caller's own verified ID token (no IAM key needed)
async function checkFirestoreAdminDoc(uid: string, idToken: string): Promise<boolean> {
  const projectId = fbConfig.projectId;
  const databaseId = fbConfig.firestoreDatabaseId || "(default)";
  if (!projectId || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return false;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(databaseId)}/documents/admins/${encodeURIComponent(uid)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    return res.ok;
  } catch {
    return false;
  }
}

interface AuthedRequest extends Request {
  adminUser?: VerifiedFirebaseUser;
}

async function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = String(req.headers.authorization || "");
  if (!authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required for administrative access." });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: "Missing authentication token." });
    return;
  }

  try {
    const decoded = await verifyFirebaseIdToken(token);
    if (!decoded.emailVerified) {
      res.status(403).json({ error: "Verified email address is required." });
      return;
    }

    const isOwnerEmail = Boolean(OWNER_ADMIN_EMAIL && decoded.email === OWNER_ADMIN_EMAIL);
    const isDelegatedAdmin = isOwnerEmail ? true : await checkFirestoreAdminDoc(decoded.uid, token);
    if (!isDelegatedAdmin) {
      res.status(403).json({ error: "Administrator privileges are required for this endpoint." });
      return;
    }

    req.adminUser = decoded;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired authentication token." });
  }
}

function maskServerEmail(email: string): string {
  if (!email.includes("@")) return "***";
  const [local, domain] = email.split("@");
  return `${local.slice(0, 2)}***@${domain}`;
}

const ConfigUpdateSchema = z.object({
  activeModel: z.enum(["gemini-helium", "gemini-2.5-flash", "gemini-2.5-pro"]).optional(),
  defaultThinkingLevel: z.enum(["low", "medium", "high"]).optional(),
  maxPromptChars: z.number().int().min(1000).max(200000).optional(),
  requestsPerMinute: z.number().int().min(10).max(5000).optional(),
  aiRequestsPerMinute: z.number().int().min(1).max(1000).optional(),
  dailyBudgetAlertUsd: z.number().min(0).max(100000).optional(),
  maintenanceMode: z.boolean().optional(),
  maintenanceMessage: z.string().max(400).optional(),
  enabledTools: z
    .object({
      assignment: z.boolean(),
      matlab: z.boolean(),
      research: z.boolean(),
      ai_studio: z.boolean(),
      data: z.boolean(),
      writing: z.boolean(),
    })
    .optional(),
  tierQuotas: z
    .object({
      free: z.object({
        dailyAiRequests: z.number().int().min(0).max(100000),
        maxStorageMb: z.number().int().min(1).max(1000000),
      }),
      student: z.object({
        dailyAiRequests: z.number().int().min(0).max(100000),
        maxStorageMb: z.number().int().min(1).max(1000000),
      }),
      researcher: z.object({
        dailyAiRequests: z.number().int().min(0).max(100000),
        maxStorageMb: z.number().int().min(1).max(1000000),
      }),
    })
    .optional(),
});

const BlockClientSchema = z.object({
  clientKey: z.string().regex(/^[a-zA-Z0-9_-]{3,40}$/),
  reason: z.string().min(1).max(240),
  durationMinutes: z.number().int().min(0).max(10080).optional(),
});

router.use(requireAdmin);

router.get("/verify", (req: AuthedRequest, res) => {
  res.json({
    ok: true,
    isAdmin: true,
    emailMasked: maskServerEmail(req.adminUser?.email || ""),
  });
});

router.get("/overview", (_req, res) => {
  res.json(getSystemHealthSnapshot());
});

router.get("/telemetry", (_req, res) => {
  res.json(getTelemetrySnapshot());
});

router.get("/errors", (_req, res) => {
  res.json({ errors: listErrorLogs() });
});

router.delete("/errors", (_req, res) => {
  clearErrorLogs();
  res.json({ ok: true });
});

router.get("/rate-limits", (_req, res) => {
  res.json({
    events: listRateLimitEvents(),
    blocked: listBlockedClients(),
  });
});

router.post("/rate-limits/block", (req, res) => {
  const parsed = BlockClientSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid client key or duration." });
    return;
  }
  const entry = blockClient(
    parsed.data.clientKey,
    parsed.data.reason,
    parsed.data.durationMinutes ?? 60
  );
  res.json({ entry });
});

router.delete("/rate-limits/block/:clientKey", (req, res) => {
  const key = String(req.params.clientKey || "");
  if (!/^[a-zA-Z0-9_-]{3,40}$/.test(key)) {
    res.status(400).json({ error: "Invalid client key." });
    return;
  }
  const removed = unblockClient(key);
  res.json({ ok: true, removed });
});

router.get("/config", (_req, res) => {
  res.json({ config: getRuntimeConfig() });
});

router.patch("/config", (req, res) => {
  const parsed = ConfigUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid configuration values.",
      details: parsed.error.flatten().fieldErrors,
    });
    return;
  }
  const updated = updateRuntimeConfig(parsed.data);
  res.json({ config: updated });
});

export default router;
