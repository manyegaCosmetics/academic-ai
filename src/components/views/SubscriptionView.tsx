import React, { useEffect, useState } from "react";
import { AlertCircle, Check, Info, Loader2 } from "lucide-react";
import { fetchBillingStatus, requestCheckoutSession } from "../../lib/aiClient";
import { listPricingPlansPublic } from "../../lib/adminFirestore";
import { UserProfile } from "../../types/academic";
import { useNotification } from "../../contexts/NotificationContext";

interface SubscriptionViewProps {
  profile: UserProfile | null;
}

const TIERS = [
  {
    id: "free" as const,
    name: "Free",
    price: "$0",
    cadence: "forever",
    audience: "For coursework & daily study",
    features: [
      "Access to all 6 academic studios",
      "Cloud-synced projects & saved files",
      "CSV parsing & interactive charts",
      "Conversation history & exports",
    ],
  },
  {
    id: "student" as const,
    name: "Student Pro",
    price: "$12",
    cadence: "/ month",
    audience: "For intensive semesters & labs",
    features: [
      "Everything in Free Workspace",
      "Extended context window for full drafts",
      "Priority comprehensive reasoning mode",
      "Unlimited project folders & file versions",
    ],
  },
  {
    id: "researcher" as const,
    name: "Researcher",
    price: "$29",
    cadence: "/ month",
    audience: "For thesis, PhD & faculty teams",
    features: [
      "Everything in Student Pro",
      "High-volume dataset & manuscript review",
      "Institutional invoicing support",
      "Early access to new computational labs",
    ],
  },
];

export const SubscriptionView: React.FC<SubscriptionViewProps> = ({ profile }) => {
  const { notify } = useNotification();
  const [status, setStatus] = useState<{
    stripeConfigured: boolean;
    requiredEnvVars: string[];
  } | null>(null);
  const [loadingTier, setLoadingTier] = useState<string | null>(null);
  const [setupMessage, setSetupMessage] = useState<string | null>(null);
  const [tiers, setTiers] = useState(TIERS);

  useEffect(() => {
    fetchBillingStatus().then(setStatus).catch(() => {});
    listPricingPlansPublic()
      .then((livePlans) => {
        if (livePlans.length > 0) {
          setTiers(
            livePlans.map((p) => ({
              id: p.id,
              name: p.name,
              price: `$${p.priceMonthlyUsd}`,
              cadence: p.priceMonthlyUsd === 0 ? "forever" : "/ month",
              audience: p.audience,
              features: p.features,
            }))
          );
        }
      })
      .catch(() => {});
  }, []);

  const currentTier = profile?.subscriptionTier || "free";

  const handleSelectPlan = async (tierId: "student" | "researcher") => {
    setLoadingTier(tierId);
    setSetupMessage(null);
    try {
      await requestCheckoutSession(tierId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Billing provider is not configured.";
      setSetupMessage(msg);
      notify(msg, "info");
    } finally {
      setLoadingTier(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-slate-200">
        <h1 className="text-2xl font-bold text-[#0B132B] tracking-tight">Subscription</h1>
        <p className="mt-1 text-sm text-slate-600">
          Review your current plan and manage Stripe billing integration.
        </p>
      </div>

      {/* Current plan status */}
      <div className="rounded-xl bg-white border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">Current Active Tier</p>
          <p className="mt-1 text-2xl font-bold text-[#0B132B] capitalize">{currentTier}</p>
          <p className="mt-1 text-xs text-slate-600">
            Account: {profile?.email || "Signed-in user"}
          </p>
        </div>

        <div className="flex items-start gap-2.5 max-w-md rounded-lg bg-[#F8FAFC] border border-slate-200 p-3.5 text-xs text-slate-600">
          <Info className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-[#0B132B]">
              {status?.stripeConfigured
                ? "Stripe billing credentials detected"
                : "Live payment checkout requires configuration"}
            </p>
            <p className="mt-0.5 leading-relaxed">
              {status?.stripeConfigured
                ? "Finish binding your webhook handler to activate automatic tier upgrades."
                : "All workspaces run on the Free tier until you configure Stripe server environment variables."}
            </p>
          </div>
        </div>
      </div>

      {setupMessage && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 flex items-start gap-3 text-sm text-amber-900">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Billing integration required</p>
            <p className="mt-1 text-xs leading-relaxed">{setupMessage}</p>
            <p className="mt-2 font-mono text-xs text-amber-800">
              {(status?.requiredEnvVars || []).join(" · ")}
            </p>
          </div>
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-5 items-stretch">
        {tiers.map((tier) => {
          const isCurrent = currentTier === tier.id;
          return (
            <div
              key={tier.id}
              className={`rounded-xl p-6 flex flex-col justify-between border ${
                isCurrent
                  ? "border-[#2563EB] bg-white"
                  : "border-slate-200 bg-white"
              }`}
            >
              <div>
                <p className="text-xs text-slate-500">{tier.audience}</p>
                <h2 className="mt-1.5 text-xl font-bold text-[#0B132B]">{tier.name}</h2>
                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="text-3xl font-bold text-[#0B132B] tabular-nums">
                    {tier.price}
                  </span>
                  <span className="text-xs text-slate-500">{tier.cadence}</span>
                </div>
                <ul className="mt-6 space-y-2.5">
                  {tier.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2 text-sm text-slate-600">
                      <Check className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {isCurrent ? (
                <button
                  type="button"
                  disabled
                  className="mt-6 w-full py-2.5 text-sm font-semibold text-slate-500 bg-slate-100 rounded-lg cursor-default"
                >
                  Current Plan
                </button>
              ) : (
                <button
                  type="button"
                  disabled={loadingTier === tier.id}
                  onClick={() => handleSelectPlan(tier.id as "student" | "researcher")}
                  className="mt-6 w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg transition-colors disabled:opacity-60"
                >
                  {loadingTier === tier.id && <Loader2 className="w-4 h-4 animate-spin" />}
                  Configure Upgrade
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
