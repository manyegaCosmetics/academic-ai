import React from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  HardDrive,
  Server,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ApiTelemetrySnapshot,
  PlatformStorageStats,
  SystemHealthSnapshot,
} from "../../types/admin";

interface Props {
  health: SystemHealthSnapshot | null;
  telemetry: ApiTelemetrySnapshot | null;
  storage: PlatformStorageStats | null;
  loading: boolean;
}

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${sec % 60}s`;
}

export const AdminOverviewTab: React.FC<Props> = ({
  health,
  telemetry,
  storage,
  loading,
}) => {
  const totalMb = storage ? storage.totalFileBytes / (1024 * 1024) : 0;
  const totalWorkspaces = storage
    ? storage.counts.projects +
      storage.counts.assignments +
      storage.counts.matlabProjects +
      storage.counts.researchProjects +
      storage.counts.tutorSessions +
      storage.counts.dataProjects +
      storage.counts.writingDocuments
    : 0;

  const isHealthy = health?.status === "healthy";
  const overBudget = Boolean(
    health && health.stats.estimatedCostUsd >= health.config.dailyBudgetAlertUsd
  );

  return (
    <div className="space-y-6">
      {/* Live Health Banner */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-xl bg-white border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`p-2.5 rounded-lg shrink-0 ${
                isHealthy ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
              }`}
            >
              {isHealthy ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <AlertTriangle className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#0B132B]">
                System Status: {loading ? "Checking..." : isHealthy ? "Operational" : "Attention Needed"}
              </h3>
              <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                Model: <span className="font-mono font-semibold">{health?.config.activeModel || "—"}</span> ·
                Uptime: {health ? formatUptime(health.uptimeSec) : "—"} · Node {health?.nodeVersion || "—"}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-slate-600">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      health?.integrations.geminiConfigured ? "bg-emerald-500" : "bg-rose-500"
                    }`}
                  />
                  Gemini API {health?.integrations.geminiConfigured ? "Configured" : "Missing"}
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-600">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      health?.integrations.stripeConfigured ? "bg-emerald-500" : "bg-amber-400"
                    }`}
                  />
                  Stripe Billing {health?.integrations.stripeConfigured ? "Configured" : "Setup Pending"}
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-600">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      health?.config.maintenanceMode ? "bg-amber-500" : "bg-emerald-500"
                    }`}
                  />
                  Maintenance {health?.config.maintenanceMode ? "Active" : "Off"}
                </span>
              </div>
            </div>
          </div>

          <div className="text-left sm:text-right text-xs text-slate-500 shrink-0 tabular-nums">
            <p className="font-mono text-sm font-bold text-[#0B132B]">
              {health ? `${health.stats.avgLatencyMs} ms` : "—"}
            </p>
            <p>Avg API latency</p>
          </div>
        </div>

        <div className="rounded-xl bg-[#0B132B] text-white p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-blue-200 flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5" />
              Server Resources
            </span>
            <Cpu className="w-4 h-4 text-slate-400" />
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs tabular-nums">
            <div>
              <p className="text-slate-400 text-[11px]">Memory RSS</p>
              <p className="font-mono font-bold text-base">
                {health ? `${health.memoryRssMb} MB` : "—"}
              </p>
            </div>
            <div>
              <p className="text-slate-400 text-[11px]">Heap Used</p>
              <p className="font-mono font-bold text-base">
                {health ? `${health.memoryHeapUsedMb} MB` : "—"}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        {[
          {
            label: "Registered Users",
            value: storage?.totalUsers ?? 0,
            sub: storage
              ? `${storage.tierCounts.student + storage.tierCounts.researcher} paid tiers`
              : "Metadata only",
            icon: <Users className="w-4 h-4 text-[#2563EB]" />,
          },
          {
            label: "Studio Items",
            value: totalWorkspaces,
            sub: storage ? `${storage.counts.projects} projects` : "All 6 modules",
            icon: <Activity className="w-4 h-4 text-[#6D28D9]" />,
          },
          {
            label: "Document Storage",
            value: `${totalMb.toFixed(2)} MB`,
            sub: storage ? `${storage.counts.files} saved files` : "Metadata only",
            icon: <HardDrive className="w-4 h-4 text-[#0B132B]" />,
          },
          {
            label: "Est. AI Cost",
            value: health ? `$${health.stats.estimatedCostUsd.toFixed(4)}` : "$0.0000",
            sub: health
              ? `Alert: $${health.config.dailyBudgetAlertUsd}/day`
              : "Operational estimate",
            icon: (
              <ShieldCheck
                className={`w-4 h-4 ${overBudget ? "text-rose-600" : "text-emerald-600"}`}
              />
            ),
          },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl bg-white border border-slate-200 p-4">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-slate-500">{kpi.label}</p>
              {kpi.icon}
            </div>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#0B132B]">
              {loading ? "—" : kpi.value}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400 truncate">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-[#0B132B]">API Traffic by Hour</h3>
              <p className="text-[11px] text-slate-500">Live runtime telemetry (excludes admin polling)</p>
            </div>
            <span className="text-xs font-mono font-semibold text-[#2563EB] tabular-nums">
              {telemetry?.totals.requests ?? 0} req
            </span>
          </div>
          {!telemetry || telemetry.hourly.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              No student API traffic recorded since last server start.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={telemetry.hourly}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="hour" tick={{ fontSize: 11, fill: "#64748B" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748B" }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="requests" name="Total Requests" fill="#2563EB" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="aiRequests" name="AI Requests" fill="#6D28D9" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="errors" name="Errors" fill="#E11D48" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-[#0B132B]">Subscription Distribution</h3>
              <p className="text-[11px] text-slate-500">Active account plans from Firestore profiles</p>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {storage?.totalUsers ?? 0} accounts
            </span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={[
                  { tier: "Free", count: storage?.tierCounts.free ?? 0 },
                  { tier: "Student Pro", count: storage?.tierCounts.student ?? 0 },
                  { tier: "Researcher", count: storage?.tierCounts.researcher ?? 0 },
                ]}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="tier" tick={{ fontSize: 11, fill: "#64748B" }} />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" name="Users" fill="#0B132B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
