import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  CreditCard,
  HardDrive,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useNotification } from "../../contexts/NotificationContext";
import {
  AdminAuditLog,
  AdminTabId,
  ApiTelemetrySnapshot,
  BlockedClientEntry,
  DEFAULT_PLATFORM_CONFIG,
  PaymentEventDoc,
  PlatformAnnouncement,
  PlatformConfigDoc,
  PlatformStorageStats,
  PricingPlanDoc,
  RateLimitEvent,
  SanitizedErrorLog,
  SystemHealthSnapshot,
  UserAdminSummary,
} from "../../types/admin";
import {
  fetchAdminErrors,
  fetchAdminOverview,
  fetchAdminRateLimits,
  fetchAdminTelemetry,
} from "../../lib/adminApi";
import {
  fetchPlatformStorageStats,
  getPlatformConfigDoc,
  listAdminAuditLogs,
  listAdminUsersDirectory,
  listAllAnnouncementsAdmin,
  listPaymentEventsAdmin,
  listPricingPlansAdmin,
} from "../../lib/adminFirestore";
import { AdminOverviewTab } from "./AdminOverviewTab";
import { AdminUsersTab } from "./AdminUsersTab";
import { AdminBillingTab } from "./AdminBillingTab";
import { AdminUsageTab } from "./AdminUsageTab";
import { AdminStorageTab } from "./AdminStorageTab";
import { AdminControlsTab } from "./AdminControlsTab";
import { AdminSecurityTab } from "./AdminSecurityTab";

const TABS: { id: AdminTabId; label: string; icon: React.ReactNode }[] = [
  { id: "overview", label: "Overview", icon: <Activity className="w-3.5 h-3.5" /> },
  { id: "users", label: "Users & RBAC", icon: <Users className="w-3.5 h-3.5" /> },
  { id: "billing", label: "Plans & Payments", icon: <CreditCard className="w-3.5 h-3.5" /> },
  { id: "usage", label: "AI Usage & Models", icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: "storage", label: "Projects & Storage", icon: <HardDrive className="w-3.5 h-3.5" /> },
  { id: "controls", label: "Tools & Notices", icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
  { id: "security", label: "Security & Audit", icon: <ShieldCheck className="w-3.5 h-3.5" /> },
];

export const AdminDashboardModule: React.FC = () => {
  const { isAdmin, emailVerified } = useAuth();
  const { notify } = useNotification();

  const [activeTab, setActiveTab] = useState<AdminTabId>("overview");
  const [loading, setLoading] = useState(true);

  const [health, setHealth] = useState<SystemHealthSnapshot | null>(null);
  const [telemetry, setTelemetry] = useState<ApiTelemetrySnapshot | null>(null);
  const [storage, setStorage] = useState<PlatformStorageStats | null>(null);
  const [users, setUsers] = useState<UserAdminSummary[]>([]);
  const [plans, setPlans] = useState<PricingPlanDoc[]>([]);
  const [payments, setPayments] = useState<PaymentEventDoc[]>([]);
  const [announcements, setAnnouncements] = useState<PlatformAnnouncement[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [errors, setErrors] = useState<SanitizedErrorLog[]>([]);
  const [rateEvents, setRateEvents] = useState<RateLimitEvent[]>([]);
  const [blockedClients, setBlockedClients] = useState<BlockedClientEntry[]>([]);
  const [config, setConfig] = useState<Omit<PlatformConfigDoc, "updatedBy" | "updatedAt">>(
    DEFAULT_PLATFORM_CONFIG
  );

  const loadAll = useCallback(async () => {
    if (!isAdmin || !emailVerified) return;
    setLoading(true);
    try {
      const [h, tel, errs, rl, st, usr, pln, pay, ann, aud, cfg] = await Promise.all([
        fetchAdminOverview().catch(() => null),
        fetchAdminTelemetry().catch(() => null),
        fetchAdminErrors().catch(() => []),
        fetchAdminRateLimits().catch(() => ({ events: [], blocked: [] })),
        fetchPlatformStorageStats().catch(() => null),
        listAdminUsersDirectory().catch(() => []),
        listPricingPlansAdmin().catch(() => []),
        listPaymentEventsAdmin().catch(() => []),
        listAllAnnouncementsAdmin().catch(() => []),
        listAdminAuditLogs().catch(() => []),
        getPlatformConfigDoc().catch(() => DEFAULT_PLATFORM_CONFIG),
      ]);
      setHealth(h);
      setTelemetry(tel);
      setErrors(errs);
      setRateEvents(rl.events);
      setBlockedClients(rl.blocked);
      setStorage(st);
      setUsers(usr);
      setPlans(pln);
      setPayments(pay);
      setAnnouncements(ann);
      setAuditLogs(aud);
      setConfig(h?.config || cfg);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to load admin console.", "error");
    } finally {
      setLoading(false);
    }
  }, [isAdmin, emailVerified, notify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Strict RBAC guard in UI (backed by server token check + Firestore rules)
  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto my-16 bg-white border border-rose-200 rounded-2xl p-8 text-center">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-[#0B132B]">Administrator Access Required</h1>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          This console is restricted to authorized platform administrators. Standard student
          accounts cannot view management analytics, billing controls, or system logs.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <p className="text-xs font-semibold text-[#6D28D9] uppercase tracking-wider">
            Platform Owner Console
          </p>
          <h1 className="mt-0.5 text-2xl font-bold text-[#0B132B] tracking-tight">
            Administration & Security Dashboard
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Manage users, pricing plans, AI costs, rate limits, feature availability, health
            monitoring, and immutable audit logs.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B132B] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg shrink-0 disabled:opacity-60"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          Refresh Console
        </button>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {TABS.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                active
                  ? "bg-[#0B132B] text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:text-[#0B132B] hover:bg-slate-50"
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Active Sub-View */}
      {activeTab === "overview" && (
        <AdminOverviewTab
          health={health}
          telemetry={telemetry}
          storage={storage}
          loading={loading}
        />
      )}

      {activeTab === "users" && <AdminUsersTab users={users} onRefresh={loadAll} />}

      {activeTab === "billing" && (
        <AdminBillingTab
          plans={plans}
          payments={payments}
          stripeConfigured={Boolean(health?.integrations.stripeConfigured)}
          onRefresh={loadAll}
        />
      )}

      {activeTab === "usage" && (
        <AdminUsageTab
          telemetry={telemetry}
          config={config}
          onConfigUpdated={(next) => setConfig(next)}
        />
      )}

      {activeTab === "storage" && <AdminStorageTab storage={storage} />}

      {activeTab === "controls" && (
        <AdminControlsTab
          config={config}
          announcements={announcements}
          onConfigUpdated={(next) => setConfig(next)}
          onRefresh={loadAll}
        />
      )}

      {activeTab === "security" && (
        <AdminSecurityTab
          errors={errors}
          rateEvents={rateEvents}
          blockedClients={blockedClients}
          auditLogs={auditLogs}
          onRefresh={loadAll}
        />
      )}
    </div>
  );
};
