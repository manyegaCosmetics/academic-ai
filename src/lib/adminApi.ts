import { auth } from "./firebase";
import {
  ApiTelemetrySnapshot,
  BlockedClientEntry,
  EnabledToolsMap,
  PlatformConfigDoc,
  RateLimitEvent,
  SanitizedErrorLog,
  SystemHealthSnapshot,
} from "../types/admin";

async function adminFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("Please sign in as an administrator.");
  }
  const token = await user.getIdToken();
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Admin request failed (${res.status}).`);
  }
  return data as T;
}

export interface PublicPlatformStatus {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  enabledTools: EnabledToolsMap;
  activeModel: string;
  maxPromptChars: number;
}

export async function fetchPublicPlatformStatus(): Promise<PublicPlatformStatus | null> {
  try {
    const res = await fetch("/api/platform/status");
    if (!res.ok) return null;
    return (await res.json()) as PublicPlatformStatus;
  } catch {
    return null;
  }
}

export async function fetchAdminOverview(): Promise<SystemHealthSnapshot> {
  return adminFetch<SystemHealthSnapshot>("/api/admin/overview");
}

export async function fetchAdminTelemetry(): Promise<ApiTelemetrySnapshot> {
  return adminFetch<ApiTelemetrySnapshot>("/api/admin/telemetry");
}

export async function fetchAdminErrors(): Promise<SanitizedErrorLog[]> {
  const data = await adminFetch<{ errors: SanitizedErrorLog[] }>("/api/admin/errors");
  return data.errors || [];
}

export async function clearAdminErrors(): Promise<void> {
  await adminFetch("/api/admin/errors", { method: "DELETE" });
}

export async function fetchAdminRateLimits(): Promise<{
  events: RateLimitEvent[];
  blocked: BlockedClientEntry[];
}> {
  return adminFetch("/api/admin/rate-limits");
}

export async function blockClientKeyApi(input: {
  clientKey: string;
  reason: string;
  durationMinutes?: number;
}): Promise<BlockedClientEntry> {
  const data = await adminFetch<{ entry: BlockedClientEntry }>("/api/admin/rate-limits/block", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return data.entry;
}

export async function unblockClientKeyApi(clientKey: string): Promise<void> {
  await adminFetch(`/api/admin/rate-limits/block/${encodeURIComponent(clientKey)}`, {
    method: "DELETE",
  });
}

export async function patchRuntimeConfigApi(
  patch: Partial<Omit<PlatformConfigDoc, "updatedBy" | "updatedAt">>
): Promise<Omit<PlatformConfigDoc, "updatedBy" | "updatedAt">> {
  const data = await adminFetch<{
    config: Omit<PlatformConfigDoc, "updatedBy" | "updatedAt">;
  }>("/api/admin/config", {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
  return data.config;
}
