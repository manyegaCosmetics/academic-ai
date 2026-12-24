import React, { useEffect, useState } from "react";
import { AlertCircle, CreditCard, Loader2, Plus, Save } from "lucide-react";
import { SubscriptionTier } from "../../types/academic";
import { PaymentEventDoc, PricingPlanDoc } from "../../types/admin";
import { recordManualPaymentEvent, savePricingPlan } from "../../lib/adminFirestore";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  plans: PricingPlanDoc[];
  payments: PaymentEventDoc[];
  stripeConfigured: boolean;
  onRefresh: () => Promise<void>;
}

export const AdminBillingTab: React.FC<Props> = ({
  plans,
  payments,
  stripeConfigured,
  onRefresh,
}) => {
  const { notify } = useNotification();
  const [drafts, setDrafts] = useState<PricingPlanDoc[]>(plans);
  const [savingId, setSavingId] = useState<string | null>(null);

  const [payUserId, setPayUserId] = useState("");
  const [payPlan, setPayPlan] = useState<SubscriptionTier>("student");
  const [payAmount, setPayAmount] = useState("12");
  const [payStatus, setPayStatus] = useState<PaymentEventDoc["status"]>("succeeded");
  const [payRef, setPayRef] = useState("");
  const [addingPay, setAddingPay] = useState(false);

  useEffect(() => {
    setDrafts(plans);
  }, [plans]);

  const updateDraft = (id: SubscriptionTier, patch: Partial<PricingPlanDoc>) => {
    setDrafts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const handleSavePlan = async (plan: PricingPlanDoc) => {
    setSavingId(plan.id);
    try {
      await savePricingPlan({
        id: plan.id,
        name: plan.name,
        priceMonthlyUsd: plan.priceMonthlyUsd,
        audience: plan.audience,
        dailyAiRequests: plan.dailyAiRequests,
        maxStorageMb: plan.maxStorageMb,
        features: plan.features,
        active: plan.active,
      });
      notify(`Saved "${plan.name}" pricing plan. Synced live to billing page.`, "success");
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save pricing plan.", "error");
    } finally {
      setSavingId(null);
    }
  };

  const handleAddManualPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payUserId.trim()) {
      notify("Enter the target user ID.", "error");
      return;
    }
    setAddingPay(true);
    try {
      await recordManualPaymentEvent({
        userId: payUserId.trim(),
        planId: payPlan,
        amountUsd: Number(payAmount) || 0,
        status: payStatus,
        referenceId: payRef.trim(),
      });
      setPayUserId("");
      setPayRef("");
      notify("Recorded manual billing entry.", "success");
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not record billing entry.", "error");
    } finally {
      setAddingPay(false);
    }
  };

  const totalRevenue = payments
    .filter((p) => p.status === "succeeded")
    .reduce((sum, p) => sum + (p.amountUsd || 0), 0);

  return (
    <div className="space-y-6">
      {/* Stripe Integration Notice */}
      <div
        className={`rounded-xl border p-4 flex items-start gap-3 text-xs ${
          stripeConfigured
            ? "bg-emerald-50 border-emerald-200 text-emerald-900"
            : "bg-amber-50 border-amber-200 text-amber-900"
        }`}
      >
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        <div>
          <p className="font-bold">
            {stripeConfigured
              ? "Stripe credentials detected on the server"
              : "Stripe live checkout is not configured yet"}
          </p>
          <p className="mt-0.5 leading-relaxed">
            {stripeConfigured
              ? "Payment secrets remain strictly server-side and are never sent to the browser."
              : "Set STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_STUDENT_MONTHLY, and STRIPE_PRICE_RESEARCHER_MONTHLY in server environment secrets to capture live payments."}
          </p>
        </div>
      </div>

      {/* Pricing Plans Editor */}
      <section className="space-y-3">
        <h3 className="text-sm font-bold text-[#0B132B]">Pricing Plans & Tier Quotas</h3>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {drafts.map((plan) => (
            <div key={plan.id} className="rounded-xl bg-white border border-slate-200 p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase font-bold text-[#2563EB]">
                  {plan.id}
                </span>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
                  <input
                    type="checkbox"
                    checked={plan.active}
                    onChange={(e) => updateDraft(plan.id, { active: e.target.checked })}
                  />
                  Active
                </label>
              </div>

              <div className="space-y-2">
                <label className="block">
                  <span className="text-[11px] text-slate-500">Display Name</span>
                  <input
                    type="text"
                    value={plan.name}
                    onChange={(e) => updateDraft(plan.id, { name: e.target.value })}
                    className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[11px] text-slate-500">Price ($/mo)</span>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={plan.priceMonthlyUsd}
                      onChange={(e) =>
                        updateDraft(plan.id, { priceMonthlyUsd: Number(e.target.value) || 0 })
                      }
                      className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-lg tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-slate-500">AI Req / Day</span>
                    <input
                      type="number"
                      min={0}
                      value={plan.dailyAiRequests}
                      onChange={(e) =>
                        updateDraft(plan.id, { dailyAiRequests: Number(e.target.value) || 0 })
                      }
                      className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-lg tabular-nums"
                    />
                  </label>
                </div>
                <label className="block">
                  <span className="text-[11px] text-slate-500">Storage Limit (MB)</span>
                  <input
                    type="number"
                    min={1}
                    value={plan.maxStorageMb}
                    onChange={(e) =>
                      updateDraft(plan.id, { maxStorageMb: Number(e.target.value) || 1 })
                    }
                    className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-lg tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500">Subtitle / Audience</span>
                  <input
                    type="text"
                    value={plan.audience}
                    onChange={(e) => updateDraft(plan.id, { audience: e.target.value })}
                    className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500">Features (one per line)</span>
                  <textarea
                    rows={4}
                    value={plan.features.join("\n")}
                    onChange={(e) =>
                      updateDraft(plan.id, {
                        features: e.target.value.split("\n"),
                      })
                    }
                    className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[11px]"
                  />
                </label>
              </div>

              <button
                type="button"
                disabled={savingId === plan.id}
                onClick={() => handleSavePlan(plan)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg disabled:opacity-60"
              >
                {savingId === plan.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Save Plan
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Payment Monitoring & Manual Ledger Entry */}
      <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#0B132B] flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-[#2563EB]" />
              Payment Events Monitor
            </h3>
            <p className="text-[11px] text-slate-500">
              Recorded real transactions and manual invoicing entries (no mock transactions)
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-emerald-700 tabular-nums">
            Confirmed: ${totalRevenue.toFixed(2)} USD
          </span>
        </div>

        <form
          onSubmit={handleAddManualPayment}
          className="px-5 py-3 bg-[#F8FAFC] border-b border-slate-100 grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs"
        >
          <input
            type="text"
            value={payUserId}
            onChange={(e) => setPayUserId(e.target.value)}
            placeholder="User UID"
            className="sm:col-span-2 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-mono"
          />
          <select
            value={payPlan}
            onChange={(e) => setPayPlan(e.target.value as SubscriptionTier)}
            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
          >
            <option value="student">Student</option>
            <option value="researcher">Researcher</option>
            <option value="free">Free</option>
          </select>
          <input
            type="number"
            min={0}
            step="0.01"
            value={payAmount}
            onChange={(e) => setPayAmount(e.target.value)}
            placeholder="Amount USD"
            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg tabular-nums"
          />
          <select
            value={payStatus}
            onChange={(e) => setPayStatus(e.target.value as PaymentEventDoc["status"])}
            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
          >
            <option value="succeeded">Succeeded</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
            <option value="refunded">Refunded</option>
          </select>
          <button
            type="submit"
            disabled={addingPay}
            className="inline-flex items-center justify-center gap-1 px-3 py-1.5 font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg disabled:opacity-60"
          >
            <Plus className="w-3.5 h-3.5" />
            Log Entry
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-100 text-[11px] text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Reference</th>
                <th className="px-4 py-2.5">User ID</th>
                <th className="px-4 py-2.5">Plan</th>
                <th className="px-4 py-2.5">Amount</th>
                <th className="px-4 py-2.5">Provider</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    No payment records logged yet.
                  </td>
                </tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-700">
                      {p.referenceId}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                      {p.userId.slice(0, 12)}…
                    </td>
                    <td className="px-4 py-2.5 capitalize">{p.planId}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums">
                      ${p.amountUsd.toFixed(2)} {p.currency}
                    </td>
                    <td className="px-4 py-2.5 capitalize text-slate-500">{p.provider}</td>
                    <td className="px-4 py-2.5 capitalize font-semibold">
                      <span
                        className={
                          p.status === "succeeded"
                            ? "text-emerald-700"
                            : p.status === "failed"
                            ? "text-rose-600"
                            : "text-amber-700"
                        }
                      >
                        {p.status}
                      </span>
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
