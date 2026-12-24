import React, { useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ClipboardList,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  AdminAuditLog,
  BlockedClientEntry,
  RateLimitEvent,
  SanitizedErrorLog,
} from "../../types/admin";
import {
  blockClientKeyApi,
  clearAdminErrors,
  unblockClientKeyApi,
} from "../../lib/adminApi";
import { appendAdminAuditLog } from "../../lib/adminFirestore";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  errors: SanitizedErrorLog[];
  rateEvents: RateLimitEvent[];
  blockedClients: BlockedClientEntry[];
  auditLogs: AdminAuditLog[];
  onRefresh: () => Promise<void>;
}

function formatTs(ts: unknown): string {
  if (!ts) return "—";
  if (typeof ts === "string") return new Date(ts).toLocaleString();
  if (typeof ts === "object" && ts !== null && "toDate" in ts && typeof (ts as { toDate: () => Date }).toDate === "function") {
    return (ts as { toDate: () => Date }).toDate().toLocaleString();
  }
  return "Recent";
}

export const AdminSecurityTab: React.FC<Props> = ({
  errors,
  rateEvents,
  blockedClients,
  auditLogs,
  onRefresh,
}) => {
  const { notify } = useNotification();
  const [blockKey, setBlockKey] = useState("");
  const [blockReason, setBlockReason] = useState("Abusive request burst");
  const [blockMinutes, setBlockMinutes] = useState("60");

  const handleClearErrors = async () => {
    try {
      await clearAdminErrors();
      await appendAdminAuditLog({
        action: "Cleared error log buffer",
        targetType: "system",
        targetId: "error_logs",
        summary: `Cleared ${errors.length} sanitized runtime error records`,
      });
      notify("Sanitized error log buffer cleared.", "success");
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not clear error logs.", "error");
    }
  };

  const handleBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockKey.trim()) return;
    try {
      await blockClientKeyApi({
        clientKey: blockKey.trim(),
        reason: blockReason.trim() || "Abuse protection",
        durationMinutes: Number(blockMinutes) || 60,
      });
      await appendAdminAuditLog({
        action: "Blocked client key",
        targetType: "rate_limit",
        targetId: blockKey.trim(),
        summary: `Blocked for ${blockMinutes} min: ${blockReason}`,
      });
      setBlockKey("");
      notify("Client key temporarily blocked.", "success");
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not block client key.", "error");
    }
  };

  const handleUnblock = async (key: string) => {
    try {
      await unblockClientKeyApi(key);
      await appendAdminAuditLog({
        action: "Unblocked client key",
        targetType: "rate_limit",
        targetId: key,
        summary: "Removed temporary rate-limit restriction",
      });
      notify("Client key unblocked.", "success");
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not unblock client key.", "error");
    }
  };

  return (
    <div className="space-y-6">
      {/* Privacy & Security Posture */}
      <div className="rounded-xl bg-[#0B132B] text-white p-5">
        <h3 className="text-sm font-bold flex items-center gap-2 mb-3">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          Active Security & Privacy Safeguards
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs text-slate-200">
          {[
            "API keys & payment secrets stay strictly server-side",
            "Server verifies Firebase ID tokens cryptographically",
            "Private student document text is never exposed here",
            "User emails are masked by default in the directory",
            "Error logs scrub tokens, keys, and email addresses",
            "Admin audit trail is immutable (append-only rules)",
          ].map((item) => (
            <div key={item} className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
              <span>{item}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Rate Limiting & Abuse Protection */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-[#0B132B] flex items-center gap-2">
            <Ban className="w-4 h-4 text-rose-600" />
            Abuse Prevention & Blocked Keys
          </h3>

          <form onSubmit={handleBlock} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              type="text"
              value={blockKey}
              onChange={(e) => setBlockKey(e.target.value)}
              placeholder="cli_abc123…"
              className="sm:col-span-2 px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
            />
            <input
              type="number"
              min={1}
              max={10080}
              value={blockMinutes}
              onChange={(e) => setBlockMinutes(e.target.value)}
              placeholder="Min"
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg tabular-nums"
            />
            <button
              type="submit"
              className="px-3 py-1.5 font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
            >
              Block
            </button>
          </form>

          {blockedClients.length === 0 ? (
            <p className="py-4 text-slate-400 text-center">No client keys currently blocked.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {blockedClients.map((b) => (
                <div key={b.clientKey} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-mono font-semibold text-[#0B132B]">{b.clientKey}</p>
                    <p className="text-[11px] text-slate-500">{b.reason}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUnblock(b.clientKey)}
                    className="px-2.5 py-1 text-[11px] font-medium text-[#2563EB] bg-blue-50 rounded"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 border-t border-slate-100">
            <p className="text-[11px] font-semibold text-slate-500 mb-2">
              Recent Rate-Limit Triggers ({rateEvents.length})
            </p>
            {rateEvents.length === 0 ? (
              <p className="text-slate-400 text-[11px]">No rate-limit triggers recorded.</p>
            ) : (
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 font-mono text-[10px]">
                {rateEvents.slice(0, 12).map((ev) => (
                  <div key={ev.id} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="truncate">
                      {ev.clientKey} · {ev.route}
                    </span>
                    <span className="text-amber-700 shrink-0">{ev.reason}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Sanitized Error Logs */}
        <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0B132B] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Sanitized Error Logs ({errors.length})
            </h3>
            {errors.length > 0 && (
              <button
                type="button"
                onClick={handleClearErrors}
                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-rose-600"
              >
                <Trash2 className="w-3 h-3" />
                Clear
              </button>
            )}
          </div>
          {errors.length === 0 ? (
            <p className="py-10 text-center text-slate-400">
              No sanitized backend errors logged since server startup.
            </p>
          ) : (
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
              {errors.map((err) => (
                <div key={err.id} className="py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span className="font-bold text-rose-600">
                      {err.status} · {err.method} {err.route}
                    </span>
                    <span className="text-slate-400 tabular-nums">
                      {new Date(err.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 break-words">{err.message}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Immutable Audit Trail */}
      <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#0B132B] flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#6D28D9]" />
            Immutable Administrative Audit Logs
          </h3>
          <span className="text-[11px] text-slate-400 tabular-nums">
            {auditLogs.length} record(s) · Append-only
          </span>
        </div>
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F8FAFC] border-b border-slate-100 text-[11px] text-slate-500 sticky top-0">
              <tr>
                <th className="px-4 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Target</th>
                <th className="px-4 py-2.5">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-slate-400">
                    Sensitive administrative actions will be permanently recorded here.
                  </td>
                </tr>
              ) : (
                auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                      {formatTs(log.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-[#0B132B] whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                      {log.targetType}: {log.targetId.slice(0, 14)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{log.summary}</td>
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
