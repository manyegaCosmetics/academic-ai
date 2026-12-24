import { StudioId, SubscriptionTier } from "./academic";

export type AdminTabId =
  | "overview"
  | "users"
  | "billing"
  | "usage"
  | "storage"
  | "controls"
  | "security";

export interface AdminRecord {
  uid: string;
  email: string;
  displayName: string;
  role: "owner" | "admin";
  grantedBy: string;
  createdAt: unknown;
}

export interface UserControlRecord {
  uid: string;
  suspended: boolean;
  reason: string;
  dailyAiQuotaOverride: number; // 0 = use tier default
  updatedBy: string;
  updatedAt: unknown;
}

export interface UserAdminSummary {
  uid: string;
  displayName: string;
  email: string;
  institution: string;
  department: string;
  academicLevel: string;
  subscriptionTier: SubscriptionTier;
  createdAt: unknown;
  updatedAt: unknown;
  suspended: boolean;
  suspendReason: string;
  dailyAiQuotaOverride: number;
  isAdmin: boolean;
}

export interface EnabledToolsMap {
  assignment: boolean;
  matlab: boolean;
  research: boolean;
  ai_studio: boolean;
  data: boolean;
  writing: boolean;
}

export interface PlatformConfigDoc {
  activeModel: "gemini-helium" | "gemini-2.5-flash" | "gemini-2.5-pro";
  defaultThinkingLevel: "low" | "medium" | "high";
  maxPromptChars: number;
  requestsPerMinute: number;
  aiRequestsPerMinute: number;
  dailyBudgetAlertUsd: number;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  enabledTools: EnabledToolsMap;
  tierQuotas: {
    free: { dailyAiRequests: number; maxStorageMb: number };
    student: { dailyAiRequests: number; maxStorageMb: number };
    researcher: { dailyAiRequests: number; maxStorageMb: number };
  };
  updatedBy: string;
  updatedAt: unknown;
}

export interface PricingPlanDoc {
  id: SubscriptionTier;
  name: string;
  priceMonthlyUsd: number;
  audience: string;
  dailyAiRequests: number;
  maxStorageMb: number;
  features: string[];
  active: boolean;
  updatedAt: unknown;
}

export type AnnouncementKind = "info" | "warning" | "maintenance" | "feature";

export interface PlatformAnnouncement {
  id: string;
  title: string;
  message: string;
  kind: AnnouncementKind;
  active: boolean;
  createdBy: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface PaymentEventDoc {
  id: string;
  userId: string;
  planId: SubscriptionTier;
  amountUsd: number;
  currency: string;
  status: "succeeded" | "pending" | "failed" | "refunded";
  provider: "stripe" | "manual";
  referenceId: string;
  createdAt: unknown;
}

export interface AdminAuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType:
    | "user"
    | "admin"
    | "plan"
    | "config"
    | "announcement"
    | "rate_limit"
    | "system";
  targetId: string;
  summary: string;
  createdAt: unknown;
}

export interface SystemHealthSnapshot {
  status: "healthy" | "degraded";
  uptimeSec: number;
  nodeVersion: string;
  memoryRssMb: number;
  memoryHeapUsedMb: number;
  memoryHeapTotalMb: number;
  cpuUserMs: number;
  cpuSystemMs: number;
  integrations: {
    geminiConfigured: boolean;
    stripeConfigured: boolean;
  };
  config: Omit<PlatformConfigDoc, "updatedBy" | "updatedAt">;
  stats: {
    totalRequests: number;
    totalAiRequests: number;
    totalErrors: number;
    rateLimitHits: number;
    blockedClientsCount: number;
    avgLatencyMs: number;
    estimatedCostUsd: number;
  };
}

export interface HourlyTelemetryPoint {
  hour: string;
  requests: number;
  aiRequests: number;
  errors: number;
  estCostUsd: number;
}

export interface StudioUsagePoint {
  studio: StudioId | "api";
  requests: number;
  estTokens: number;
  estCostUsd: number;
  avgLatencyMs: number;
}

export interface ApiTelemetrySnapshot {
  hourly: HourlyTelemetryPoint[];
  byStudio: StudioUsagePoint[];
  recentRequests: {
    id: string;
    timestamp: string;
    method: string;
    path: string;
    studio: string;
    status: number;
    durationMs: number;
    estTokens: number;
    estCostUsd: number;
  }[];
  totals: {
    requests: number;
    aiRequests: number;
    estTokens: number;
    estCostUsd: number;
    errors: number;
    rateLimitHits: number;
  };
}

export interface SanitizedErrorLog {
  id: string;
  timestamp: string;
  route: string;
  method: string;
  status: number;
  category: string;
  message: string;
}

export interface RateLimitEvent {
  id: string;
  timestamp: string;
  clientKey: string;
  route: string;
  limit: number;
  reason: string;
}

export interface BlockedClientEntry {
  clientKey: string;
  reason: string;
  blockedAt: string;
  expiresAt: string | null;
}

export interface PlatformStorageStats {
  totalUsers: number;
  tierCounts: Record<SubscriptionTier, number>;
  counts: {
    projects: number;
    files: number;
    conversations: number;
    assignments: number;
    matlabProjects: number;
    researchProjects: number;
    tutorSessions: number;
    dataProjects: number;
    writingDocuments: number;
  };
  totalFileBytes: number;
  fileTypeBreakdown: { fileType: string; count: number; bytes: number }[];
  studioFileBreakdown: { studio: string; count: number; bytes: number }[];
}

export const ADMIN_LIMITS = {
  emailMax: 200,
  displayNameMax: 120,
  reasonMax: 300,
  summaryMax: 500,
  titleMax: 160,
  messageMax: 1000,
  audienceMax: 160,
  featureMax: 160,
  featuresListMax: 12,
  maintenanceMessageMax: 400,
  referenceIdMax: 160,
} as const;

export const DEFAULT_PLATFORM_CONFIG: Omit<PlatformConfigDoc, "updatedBy" | "updatedAt"> = {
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

export const DEFAULT_PRICING_PLANS: Omit<PricingPlanDoc, "updatedAt">[] = [
  {
    id: "free",
    name: "Free",
    priceMonthlyUsd: 0,
    audience: "For coursework & daily study",
    dailyAiRequests: 25,
    maxStorageMb: 25,
    features: [
      "Access to all 6 academic studios",
      "Cloud-synced projects & saved files",
      "CSV parsing & interactive charts",
      "Conversation history & exports",
    ],
    active: true,
  },
  {
    id: "student",
    name: "Student Pro",
    priceMonthlyUsd: 12,
    audience: "For intensive semesters & labs",
    dailyAiRequests: 150,
    maxStorageMb: 250,
    features: [
      "Everything in Free Workspace",
      "Extended context window for full drafts",
      "Priority comprehensive reasoning mode",
      "Unlimited project folders & file versions",
    ],
    active: true,
  },
  {
    id: "researcher",
    name: "Researcher",
    priceMonthlyUsd: 29,
    audience: "For thesis, PhD & faculty teams",
    dailyAiRequests: 500,
    maxStorageMb: 1024,
    features: [
      "Everything in Student Pro",
      "High-volume dataset & manuscript review",
      "Institutional invoicing support",
      "Early access to new computational labs",
    ],
    active: true,
  },
];

export function maskEmail(email: string): string {
  if (!email || !email.includes("@")) return "***";
  const [local, domain] = email.split("@");
  if (local.length <= 2) return `${local[0] || "*"}***@${domain}`;
  return `${local.slice(0, 2)}${"*".repeat(Math.min(5, local.length - 2))}@${domain}`;
}
