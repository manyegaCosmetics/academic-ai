import express from "express";
import path from "path";
import fs from "fs";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import assignmentRoutes from "./server/assignmentRoutes";
import matlabRoutes from "./server/matlabRoutes";
import researchRoutes from "./server/researchRoutes";
import tutorRoutes from "./server/tutorRoutes";
import dataRoutes from "./server/dataRoutes";
import writingRoutes from "./server/writingRoutes";
import adminRoutes from "./server/adminRoutes";
import {
  getRuntimeConfig,
  recordError,
  telemetryAndRateLimitMiddleware,
} from "./server/telemetry";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

app.use(express.json({ limit: "18mb" }));
app.use(telemetryAndRateLimitMiddleware);

app.use("/api/admin", adminRoutes);
app.use("/api/assignments", assignmentRoutes);
app.use("/api/matlab", matlabRoutes);
app.use("/api/research", researchRoutes);
app.use("/api/tutor", tutorRoutes);
app.use("/api/data", dataRoutes);
app.use("/api/writing", writingRoutes);

// Initialize shared server-side Gemini client with required telemetry header
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI features."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

// Studio-specific scholarly system instructions
const STUDIO_INSTRUCTIONS: Record<string, string> = {
  assignment: `You are Academic AI's Assignment Helper — a rigorous university tutor across STEM, humanities, economics, law, and social sciences.
Always structure responses clearly:
1. Restate the core problem and identify known variables or thesis requirements.
2. Provide a step-by-step derivation, proof, or analytical breakdown showing every intermediate step so the student genuinely understands the method.
3. Conclude with a concise Final Answer or Summary Checklist and note potential pitfalls or common exam errors.
Format mathematics cleanly, use Markdown headings and tables where helpful, and maintain an encouraging scholarly tone.`,

  matlab: `You are Academic AI's MATLAB AI Lab — a senior computational engineering assistant specializing in MATLAB, Simulink concepts, numerical methods, signal processing, control systems, linear algebra, and finite element workflows.
When generating or debugging MATLAB code:
- Always output clean, runnable, well-commented MATLAB (.m) code inside \`\`\`matlab code blocks.
- Explain matrix dimensions, vectorization choices, boundary conditions, and numerical stability.
- Note any required MATLAB toolboxes (e.g., Signal Processing Toolbox, Control System Toolbox, Optimization Toolbox) and mention pure-MATLAB or GNU Octave alternatives when applicable.
- For debugging, pinpoint the exact root cause, show the corrected code, and explain why the fix resolves the error.
- Never fabricate simulation measurements; clearly state expected qualitative behavior or analytic verification checks.`,

  research: `You are Academic AI's Research Studio — an academic research strategist assisting undergraduate, graduate, and doctoral researchers.
Provide rigorous scholarly support for literature review matrices, research question refinement, methodology selection (qualitative, quantitative, mixed-methods), hypothesis framing, sampling design, PRISMA checklists, and proper citation formatting (APA 7, MLA 9, IEEE, Chicago, Harvard, Vancouver).
Important integrity rule: NEVER fabricate DOIs, fake page numbers, or invented peer-reviewed citations. When suggesting citation formats or exemplar sources, clearly label placeholders or recommend exact database search strings (Google Scholar, PubMed, IEEE Xplore, Scopus) the researcher can execute to verify real sources.`,

  ai_studio: `You are Academic AI Studio — a versatile multimodal academic intelligence workspace supporting open-ended inquiry, concept synthesis, code generation (Python, R, C++, SQL, Julia), study guides, exam rubrics, flashcards, and technical explanations.
Respond with precision, structured Markdown formatting, clear reasoning, and practical scholarly examples.`,

  data: `You are Academic AI's Data Analysis Studio — an applied statistician and data scientist helping students and researchers interpret quantitative datasets.
When given dataset summaries, column headers, sample rows, or statistical questions:
- Recommend appropriate statistical tests (t-test, ANOVA, Chi-square, Mann-Whitney U, Pearson/Spearman correlation, OLS/logistic regression) with explicit assumptions (normality, homoscedasticity, independence).
- Highlight missing values, outliers, skewness, and potential confounding variables.
- Provide reproducible Python (pandas/scipy/statsmodels), R, or MATLAB code snippets when helpful.
- Stick strictly to numbers provided by the user or computed from the attached dataset summary—never invent fabricated p-values or dataset figures.`,

  writing: `You are Academic AI's Writing Studio — a senior academic editor specializing in essays, journal manuscripts, theses, abstracts, statements of purpose, literature reviews, and grant proposals.
Preserve the author's scholarly voice and factual claims while improving:
- Clarity, logical flow, topic sentences, and paragraph cohesion.
- Academic register, precision, conciseness, and active voice balance.
- Structural adherence (IMRaD, argumentative essay, thesis chapters) and requested citation style.
When editing user drafts, clearly separate the Revised Version from a concise bulleted Editorial Notes section explaining the key improvements made.`,
};

const ChatTurnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(60000),
});

const GenerateRequestSchema = z.object({
  studio: z.enum(["assignment", "matlab", "research", "ai_studio", "data", "writing"]),
  prompt: z.string().min(1).max(50000),
  history: z.array(ChatTurnSchema).max(24).optional(),
  contextText: z.string().max(120000).optional(),
  citationStyle: z.string().max(40).optional(),
  depth: z.enum(["concise", "balanced", "comprehensive"]).optional(),
  matlabStyle: z.enum(["commented", "vectorized", "educational", "compact"]).optional(),
  mode: z.string().max(60).optional(),
});

// Helper to map upstream Gemini errors into clean actionable messages
function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("GEMINI_API_KEY is not configured")) {
    return { status: 503, message: raw };
  }
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      status: 403,
      message: "Gemini API key was rejected. Please verify your API key in Settings > Secrets.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      message: "AI request quota reached temporarily. Please wait a moment and try again.",
    };
  }
  return { status: 500, message: raw || "Unable to complete AI request." };
}

// Health & integration status endpoint
app.get("/api/health", (_req, res) => {
  const hasGemini = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY"
  );
  const hasStripe = Boolean(
    process.env.STRIPE_SECRET_KEY &&
      process.env.STRIPE_PRICE_STUDENT_MONTHLY &&
      process.env.STRIPE_PRICE_RESEARCHER_MONTHLY
  );
  res.json({
    ok: true,
    integrations: {
      geminiConfigured: hasGemini,
      stripeConfigured: hasStripe,
    },
  });
});

// Safe public platform status (no secrets or PII)
app.get("/api/platform/status", (_req, res) => {
  const cfg = getRuntimeConfig();
  res.json({
    maintenanceMode: cfg.maintenanceMode,
    maintenanceMessage: cfg.maintenanceMessage,
    enabledTools: cfg.enabledTools,
    activeModel: cfg.activeModel,
    maxPromptChars: cfg.maxPromptChars,
  });
});

// Honest billing status endpoint (never fakes payment capture)
app.get("/api/billing/status", (_req, res) => {
  const configured = Boolean(
    process.env.STRIPE_SECRET_KEY &&
      process.env.STRIPE_PRICE_STUDENT_MONTHLY &&
      process.env.STRIPE_PRICE_RESEARCHER_MONTHLY
  );
  res.json({
    stripeConfigured: configured,
    requiredEnvVars: [
      "STRIPE_SECRET_KEY",
      "STRIPE_WEBHOOK_SECRET",
      "STRIPE_PRICE_STUDENT_MONTHLY",
      "STRIPE_PRICE_RESEARCHER_MONTHLY",
    ],
  });
});

app.post("/api/billing/create-checkout-session", (_req, res) => {
  const configured = Boolean(process.env.STRIPE_SECRET_KEY);
  if (!configured) {
    res.status(503).json({
      error:
        "Stripe billing is not yet connected. Configure STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, and Price IDs in your server environment to accept live payments.",
      stripeConfigured: false,
    });
    return;
  }
  res.status(501).json({
    error:
      "Stripe secret detected. Complete webhook handler and price ID binding before enabling live checkout.",
    stripeConfigured: true,
  });
});

// Primary AI Studio endpoint using Gemini Interactions API
app.post("/api/ai/generate", async (req, res) => {
  const parsed = GenerateRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid request payload.",
      details: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const { studio, prompt, history = [], contextText, citationStyle, depth, matlabStyle, mode } =
    parsed.data;

  const runtimeCfg = getRuntimeConfig();
  if (runtimeCfg.maintenanceMode) {
    res.status(503).json({
      error:
        runtimeCfg.maintenanceMessage ||
        "Academic AI is temporarily in scheduled maintenance. Please check back shortly.",
    });
    return;
  }
  if (!runtimeCfg.enabledTools[studio]) {
    res.status(503).json({
      error: `The ${studio.replace("_", " ")} studio is temporarily paused by the platform administrator.`,
    });
    return;
  }
  if (prompt.length > runtimeCfg.maxPromptChars) {
    res.status(400).json({
      error: `Prompt exceeds the configured limit of ${runtimeCfg.maxPromptChars.toLocaleString()} characters.`,
    });
    return;
  }

  try {
    const ai = getGeminiClient();

    const extraDirectives: string[] = [];
    if (mode) extraDirectives.push(`Active studio mode: ${mode}.`);
    if (citationStyle) extraDirectives.push(`Preferred citation style: ${citationStyle}.`);
    if (depth === "concise") {
      extraDirectives.push("Keep the response focused, structured, and concise.");
    } else if (depth === "comprehensive") {
      extraDirectives.push("Provide thorough, publication-grade detail with worked examples.");
    }
    if (studio === "matlab" && matlabStyle) {
      extraDirectives.push(`MATLAB coding preference: ${matlabStyle}.`);
    }

    const systemInstruction = [
      STUDIO_INSTRUCTIONS[studio] || STUDIO_INSTRUCTIONS.ai_studio,
      ...extraDirectives,
    ].join("\n\n");

    const thinkingLevel =
      depth === "concise"
        ? "low"
        : depth === "comprehensive"
        ? "high"
        : runtimeCfg.defaultThinkingLevel;

    const formattedUserMessage = contextText?.trim()
      ? `Attached Document / Dataset Context:\n---\n${contextText.trim()}\n---\n\nUser Request:\n${prompt}`
      : prompt;

    // Build stateless turn input using Interactions API format
    const inputPayload =
      history.length > 0
        ? [
            ...history.map((turn) => ({
              type: turn.role === "user" ? ("user_input" as const) : ("model_output" as const),
              content: [{ type: "text" as const, text: turn.content }],
            })),
            {
              type: "user_input" as const,
              content: [{ type: "text" as const, text: formattedUserMessage }],
            },
          ]
        : formattedUserMessage;

    const activeModel = runtimeCfg.activeModel;
    const interaction = await ai.interactions.create({
      model: activeModel,
      input: inputPayload,
      system_instruction: systemInstruction,
      generation_config: {
        thinking_level: thinkingLevel,
      },
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({
        error: "The AI model returned an empty response. Please rephrase and try again.",
      });
      return;
    }

    res.json({
      text,
      model: activeModel,
      studio,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    recordError({
      route: "/api/ai/generate",
      method: "POST",
      status: formatted.status,
      category: `ai_${studio}`,
      message: formatted.message,
    });
    console.error(`[AI /api/ai/generate ${studio}]`, err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Mount Vite middleware in development or static dist in production
async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Academic AI server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start Academic AI server:", err);
  process.exit(1);
});
