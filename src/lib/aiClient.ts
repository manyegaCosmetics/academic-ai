import { MatlabStyle, ResponseDepth, StudioId } from "../types/academic";

export interface GenerateAIParams {
  studio: StudioId;
  prompt: string;
  history?: { role: "user" | "assistant"; content: string }[];
  contextText?: string;
  citationStyle?: string;
  depth?: ResponseDepth;
  matlabStyle?: MatlabStyle;
  mode?: string;
}

export interface GenerateAIResult {
  text: string;
  model: string;
  studio: StudioId;
}

export async function generateAIResponse(params: GenerateAIParams): Promise<GenerateAIResult> {
  const response = await fetch("/api/ai/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error || `Request failed with status ${response.status}.`);
  }

  return data as GenerateAIResult;
}

export async function fetchBillingStatus(): Promise<{
  stripeConfigured: boolean;
  requiredEnvVars: string[];
}> {
  const res = await fetch("/api/billing/status");
  if (!res.ok) {
    return {
      stripeConfigured: false,
      requiredEnvVars: [
        "STRIPE_SECRET_KEY",
        "STRIPE_WEBHOOK_SECRET",
        "STRIPE_PRICE_STUDENT_MONTHLY",
        "STRIPE_PRICE_RESEARCHER_MONTHLY",
      ],
    };
  }
  return res.json();
}

export async function requestCheckoutSession(tier: "student" | "researcher"): Promise<void> {
  const res = await fetch("/api/billing/create-checkout-session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tier }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || "Billing provider is not configured yet.");
  }
}
