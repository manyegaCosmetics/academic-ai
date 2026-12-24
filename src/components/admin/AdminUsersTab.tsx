import React, { useMemo, useState } from "react";
import { Ban, CheckCircle2, Eye, EyeOff, Search, Shield, ShieldOff } from "lucide-react";
import { SubscriptionTier } from "../../types/academic";
import { maskEmail, UserAdminSummary } from "../../types/admin";
import {
  grantAdminRole,
  revokeAdminRole,
  setUserControlByAdmin,
  updateUserTierByAdmin,
} from "../../lib/adminFirestore";
import { useNotification } from "../../contexts/NotificationContext";
import { useAuth } from "../../contexts/AuthContext";

interface Props {
  users: UserAdminSummary[];
  onRefresh: () => Promise<void>;
}

export const AdminUsersTab: React.FC<Props> = ({ users, onRefresh }) => {
  const { user: currentUser } = useAuth();
  const { notify, confirm } = useNotification();

  const [query, setQuery] = useState("");
  const [tierFilter, setTierFilter] = useState<"all" | SubscriptionTier>("all");
  const [revealEmails, setRevealEmails] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (tierFilter !== "all" && u.subscriptionTier !== tierFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.institution.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [users, query, tierFilter]);

  const handleChangeTier = async (u: UserAdminSummary, nextTier: SubscriptionTier) => {
    if (nextTier === u.subscriptionTier) return;
    setBusyUid(u.uid);
    try {
      await updateUserTierByAdmin(u.uid, nextTier, u.displayName || u.uid);
      notify(`Updated ${u.displayName} to ${nextTier} tier.`, "success");
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not update user tier.", "error");
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleSuspend = async (u: UserAdminSummary) => {
    if (u.uid === currentUser?.uid) {
      notify("You cannot suspend your own administrator account.", "error");
      return;
    }
    const nextSuspended = !u.suspended;
    const ok = await confirm({
      title: nextSuspended ? `Suspend ${u.displayName}?` : `Reactivate ${u.displayName}?`,
      description: nextSuspended
        ? "This flags the account as suspended in userControls and records an immutable audit log."
        : "This restores account standing and records an immutable audit log.",
      confirmLabel: nextSuspended ? "Suspend Account" : "Reactivate",
      destructive: nextSuspended,
    });
    if (!ok) return;

    setBusyUid(u.uid);
    try {
      await setUserControlByAdmin({
        targetUid: u.uid,
        suspended: nextSuspended,
        reason: nextSuspended ? "Administrative review" : "",
        dailyAiQuotaOverride: u.dailyAiQuotaOverride,
        summaryLabel: u.displayName || u.uid,
      });
      notify(
        nextSuspended ? `Suspended ${u.displayName}.` : `Reactivated ${u.displayName}.`,
        "success"
      );
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not update account status.", "error");
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleAdmin = async (u: UserAdminSummary) => {
    if (u.uid === currentUser?.uid) {
      notify("You cannot revoke your own administrator role.", "error");
      return;
    }
    if (u.email.toLowerCase() === "marykwambokaontieri@gmail.com") {
      notify("The primary platform owner cannot be demoted.", "info");
      return;
    }

    const ok = await confirm({
      title: u.isAdmin ? `Revoke admin role from ${u.displayName}?` : `Grant admin role to ${u.displayName}?`,
      description: u.isAdmin
        ? "This removes management console access immediately and records an audit event."
        : "This grants full platform administration rights across billing, settings, and users.",
      confirmLabel: u.isAdmin ? "Revoke Admin" : "Grant Admin",
      destructive: u.isAdmin,
    });
    if (!ok) return;

    setBusyUid(u.uid);
    try {
      if (u.isAdmin) {
        await revokeAdminRole(u.uid, u.displayName || u.uid);
        notify(`Revoked admin role from ${u.displayName}.`, "success");
      } else {
        await grantAdminRole({
          uid: u.uid,
          email: u.email,
          displayName: u.displayName,
        });
        notify(`Granted admin role to ${u.displayName}.`, "success");
      }
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not change admin role.", "error");
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, institution, UID..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
            />
          </div>
          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value as "all" | SubscriptionTier)}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="all">All Plans</option>
            <option value="free">Free</option>
            <option value="student">Student Pro</option>
            <option value="researcher">Researcher</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => setRevealEmails((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg shrink-0"
        >
          {revealEmails ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          {revealEmails ? "Mask Emails" : "Reveal Emails"}
        </button>
      </div>

      <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F8FAFC] border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Institution</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    No users match the current filter.
                  </td>
                </tr>
              ) : (
                filtered.map((u) => {
                  const busy = busyUid === u.uid;
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#0B132B]">{u.displayName}</p>
                        <p className="text-[10px] font-mono text-slate-400">
                          {u.uid.slice(0, 12)}… · {u.academicLevel}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                        {revealEmails ? u.email : maskEmail(u.email)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {u.institution || <span className="text-slate-300">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          disabled={busy}
                          value={u.subscriptionTier}
                          onChange={(e) => handleChangeTier(u, e.target.value as SubscriptionTier)}
                          className="px-2 py-1 text-[11px] bg-white border border-slate-200 rounded font-medium"
                        >
                          <option value="free">Free</option>
                          <option value="student">Student Pro</option>
                          <option value="researcher">Researcher</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 font-medium">
                        {u.isAdmin ? (
                          <span className="text-[#6D28D9] font-semibold">Admin</span>
                        ) : (
                          <span className="text-slate-500">Student</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {u.suspended ? (
                          <span className="text-rose-700 font-semibold">Suspended</span>
                        ) : (
                          <span className="text-emerald-700 font-medium">Active</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleAdmin(u)}
                            className="p-1.5 text-slate-500 hover:text-[#6D28D9] hover:bg-purple-50 rounded"
                            title={u.isAdmin ? "Revoke admin role" : "Grant admin role"}
                          >
                            {u.isAdmin ? (
                              <ShieldOff className="w-3.5 h-3.5" />
                            ) : (
                              <Shield className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleSuspend(u)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded"
                            title={u.suspended ? "Reactivate account" : "Suspend account"}
                          >
                            {u.suspended ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : (
                              <Ban className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 bg-[#F8FAFC] border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
          <span>Privacy safeguard: private user documents and credentials are never accessible here.</span>
          <span className="tabular-nums">{filtered.length} user(s)</span>
        </div>
      </div>
    </div>
  );
};
