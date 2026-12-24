import React, { useEffect, useState } from "react";
import { Loader2, Save, Sparkles } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ApiTelemetrySnapshot, PlatformConfigDoc } from "../../types/admin";
import { patchRuntimeConfigApi } from "../../lib/adminApi";
import { savePlatformConfigDoc } from "../../lib/adminFirestore";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  telemetry: ApiTelemetrySnapshot | null;
  config: Omit<PlatformConfigDoc, "updatedBy" | "updatedAt">;
  onConfigUpdated: (cfg: Omit<PlatformConfigDoc, "updatedBy" | "updatedAt">) => void;
}

export const AdminUsageTab: React.FC<Props> = ({ telemetry, config, onConfigUpdated }) => {
  const { notify } = useNotification();
  const [draft, setDraft] = useState(config);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  const handleSaveModelConfig = async () => {
    setSaving(true);
    try {
      const updated = await patchRuntimeConfigApi({
        activeModel: draft.activeModel,
        defaultThinkingLevel: draft.defaultThinkingLevel,
        maxPromptChars: draft.maxPromptChars,
        dailyBudgetAlertUsd: draft.dailyBudgetAlertUsd,
        tierQuotas: draft.tierQuotas,
      });
      await savePlatformConfigDoc(updated);
      onConfigUpdated(updated);
      notify(`Active AI model set to ${updated.activeModel}.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save model configuration.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Totals */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          { label: "Total API Requests", value: telemetry?.totals.requests ?? 0 },
          { label: "AI Generations", value: telemetry?.totals.aiRequests ?? 0 },
          { label: "Estimated Tokens", value: (telemetry?.totals.estTokens ?? 0).toLocaleString() },
          {
            label: "Estimated Cost (USD)",
            value: `$${(telemetry?.totals.estCostUsd ?? 0).toFixed(4)}`,
          },
        ].map((k) => (
          <div key={k.label} className="rounded-xl bg-white border border-slate-200 p-4">
            <p className="text-[11px] font-medium text-slate-500">{k.label}</p>
            <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#0B132B]">
              {k.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* Studio Usage Chart */}
        <div className="lg:col-span-3 rounded-xl bg-white border border-slate-200 p-5">
          <h3 className="text-sm font-bold text-[#0B132B]">AI Requests & Latency by Studio</h3>
          <p className="text-[11px] text-slate-500 mb-4">
            Operational request distribution (zero user prompts stored)
          </p>
          {!telemetry || telemetry.byStudio.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              No studio API activity recorded yet in this runtime session.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={telemetry.byStudio}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="studio" tick={{ fontSize: 11, fill: "#64748B" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748B" }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="requests" name="Requests" fill="#2563EB" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Model Configuration & Cost Guardrails */}
        <div className="lg:col-span-2 rounded-xl bg-white border border-slate-200 p-5 space-y-4 text-xs">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#6D28D9]" />
            <h3 className="text-sm font-bold text-[#0B132B]">Model Config & Cost Controls</h3>
          </div>

          <label className="block">
            <span className="text-[11px] font-medium text-slate-600">Active Server Model</span>
            <select
              value={draft.activeModel}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  activeModel: e.target.value as PlatformConfigDoc["activeModel"],
                })
              }
              className="mt-1 w-full px-3 py-2 bg-white border border-slate-200 rounded-lg font-mono"
            >
              <option value="gemini-helium">gemini-helium (Default)</option>
              <option value="gemini-2.5-flash">gemini-2.5-flash (Low cost)</option>
              <option value="gemini-2.5-pro">gemini-2.5-pro (High reasoning)</option>
            </select>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-[11px] font-medium text-slate-600">Default Thinking</span>
              <select
                value={draft.defaultThinkingLevel}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    defaultThinkingLevel: e.target.value as PlatformConfigDoc["defaultThinkingLevel"],
                  })
                }
                className="mt-1 w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </label>
            <label className="block">
              <span className="text-[11px] font-medium text-slate-600">Budget Alert ($/day)</span>
              <input
                type="number"
                min={0}
                step="1"
                value={draft.dailyBudgetAlertUsd}
                onChange={(e) =>
                  setDraft({ ...draft, dailyBudgetAlertUsd: Number(e.target.value) || 0 })
                }
                className="mt-1 w-full px-2.5 py-2 border border-slate-200 rounded-lg tabular-nums"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-[11px] font-medium text-slate-600">Max Prompt Length (chars)</span>
            <input
              type="number"
              min={1000}
              max={200000}
              step={1000}
              value={draft.maxPromptChars}
              onChange={(e) =>
                setDraft({ ...draft, maxPromptChars: Number(e.target.value) || 50000 })
              }
              className="mt-1 w-full px-2.5 py-2 border border-slate-200 rounded-lg tabular-nums"
            />
          </label>

          <div className="pt-1 space-y-2 border-t border-slate-100">
            <p className="text-[11px] font-semibold text-slate-600">Daily AI Quotas by Tier</p>
            {(["free", "student", "researcher"] as const).map((tier) => (
              <div key={tier} className="flex items-center justify-between gap-2">
                <span className="capitalize text-slate-600 w-24">{tier}</span>
                <input
                  type="number"
                  min={0}
                  value={draft.tierQuotas[tier].dailyAiRequests}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      tierQuotas: {
                        ...draft.tierQuotas,
                        [tier]: {
                          ...draft.tierQuotas[tier],
                          dailyAiRequests: Number(e.target.value) || 0,
                        },
                      },
                    })
                  }
                  className="w-24 px-2 py-1 border border-slate-200 rounded text-right font-mono tabular-nums"
                />
                <span className="text-[10px] text-slate-400">req/day</span>
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={handleSaveModelConfig}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Apply Model Config
          </button>
        </div>
      </div>

      {/* Recent Sanitized API Requests */}
      <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100">
          <h3 className="text-sm font-bold text-[#0B132B]">Recent API Requests (Metadata Only)</h3>
        </div>
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F8FAFC] border-b border-slate-100 text-[11px] text-slate-500 sticky top-0">
              <tr>
                <th className="px-4 py-2">Time</th>
                <th className="px-4 py-2">Route</th>
                <th className="px-4 py-2">Studio</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2 text-right">Latency</th>
                <th className="px-4 py-2 text-right">Est. Tokens</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
              {!telemetry || telemetry.recentRequests.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center font-sans text-slate-400">
                    No student requests logged yet.
                  </td>
                </tr>
              ) : (
                telemetry.recentRequests.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2 text-slate-500 tabular-nums">
                      {new Date(r.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="px-4 py-2 text-[#0B132B]">
                      {r.method} {r.path}
                    </td>
                    <td className="px-4 py-2 font-sans capitalize text-slate-600">
                      {r.studio.replace("_", " ")}
                    </td>
                    <td
                      className={`px-4 py-2 font-semibold tabular-nums ${
                        r.status >= 400 ? "text-rose-600" : "text-emerald-700"
                      }`}
                    >
                      {r.status}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-600">
                      {r.durationMs} ms
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-500">
                      {r.estTokens > 0 ? r.estTokens.toLocaleString() : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
