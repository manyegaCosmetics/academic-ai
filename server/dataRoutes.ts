import { Router } from "express";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

const router = Router();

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
  return { status: 500, message: raw || "Unable to complete data analysis AI request." };
}

const INTEGRITY_RULE = `STRICT STATISTICAL INTEGRITY RULE:
- ONLY reference the exact computed numbers, sample sizes, means, SDs, correlations, coefficients, test statistics, degrees of freedom, p-values, and effect sizes explicitly supplied in the prompt.
- NEVER invent, estimate, alter, or fabricate p-values, test results, confidence intervals, quotes, or participant IDs.
- Flag assumption violations, small sample sizes, missingness, or low expected cell counts honestly.
- Write clear, accessible academic language suitable for theses, journal manuscripts, and coursework.`;

// ======================================================
// 1. RECOMMEND STATISTICAL TECHNIQUES
// ======================================================
const RecommendSchema = z.object({
  researchQuestion: z.string().min(3).max(2000),
  rowCount: z.number().int().min(0).max(500000),
  variablesSummary: z.string().max(12000),
});

router.post("/recommend-test", async (req, res) => {
  const parsed = RecommendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a clear research question." });
    return;
  }

  try {
    const ai = getGeminiClient();
    const prompt = `Research Question:\n${parsed.data.researchQuestion}

Dataset Characteristics:
Rows: ${parsed.data.rowCount}
Variables:
${parsed.data.variablesSummary}

Recommend:
1. **Primary Statistical Technique** (exact name + which variables serve as IV/DV/grouping)
2. **Non-Parametric / Robust Alternative** (if normality or variance assumptions fail)
3. **Key Assumptions to Check** (and how to verify them)
4. **Effect Size & Reporting Format** (APA 7 style template using placeholders like [t], [df], [p], never fake numbers)
5. **Reproducible Python (scipy/statsmodels) or R snippet** using the actual column names.`;

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: prompt,
      system_instruction: `You are Academic AI's Applied Statistician helping researchers select exact, valid statistical methods.\n\n${INTEGRITY_RULE}`,
      generation_config: { thinking_level: "medium" },
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({ error: "AI returned empty guidance. Please retry." });
      return;
    }
    res.json({ text });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error("[Data /recommend-test]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ======================================================
// 2. INTERPRET ACTUAL COMPUTED STATISTICAL OUTPUT
// ======================================================
const InterpretSchema = z.object({
  analysisType: z.string().max(80),
  datasetName: z.string().max(200),
  computedOutputJson: z.string().min(2).max(50000),
  userQuestion: z.string().max(2000).optional(),
});

router.post("/interpret", async (req, res) => {
  const parsed = InterpretSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid statistical interpretation payload." });
    return;
  }

  try {
    const ai = getGeminiClient();
    const prompt = `Dataset: ${parsed.data.datasetName}
Analysis Type: ${parsed.data.analysisType}
${parsed.data.userQuestion ? `Specific Question: ${parsed.data.userQuestion}` : ""}

EXACT COMPUTED STATISTICAL OUTPUT (interpret ONLY these numbers — do NOT invent any figure):
\`\`\`json
${parsed.data.computedOutputJson}
\`\`\`

Provide:
1. **Plain-Language Summary** of what the numbers actually show
2. **Academic / APA 7 Reporting Sentence(s)** quoting the exact statistics above
3. **Practical Significance & Effect Size Interpretation**
4. **Assumption Checks, Limitations & Cautions** (e.g., correlation ≠ causation, sample size, outliers, low expected counts)
5. **Recommended Next Analytical Step**.`;

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: prompt,
      system_instruction: `You are Academic AI's Statistical Results Interpreter.\n\n${INTEGRITY_RULE}`,
      generation_config: { thinking_level: "medium" },
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({ error: "AI returned an empty interpretation." });
      return;
    }
    res.json({ text });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error("[Data /interpret]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ======================================================
// 3. QUALITATIVE CODING & THEMATIC ANALYSIS
// ======================================================
const QualitativeSchema = z.object({
  textData: z.string().min(20).max(80000),
  researchQuestion: z.string().max(1500).default(""),
  approach: z.enum(["inductive", "deductive", "framework"]).default("inductive"),
});

router.post("/qualitative", async (req, res) => {
  const parsed = QualitativeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide at least 20 characters of qualitative text data." });
    return;
  }

  try {
    const ai = getGeminiClient();
    const prompt = `Analysis Approach: ${parsed.data.approach} thematic analysis (Braun & Clarke style)
${parsed.data.researchQuestion ? `Research Question:\n${parsed.data.researchQuestion}` : ""}

QUALITATIVE TEXT DATA (ONLY quote exact verbatim phrases present below — NEVER invent participant quotes or IDs):
---
${parsed.data.textData}
---

Identify 4 to 8 meaningful codes grouped into overarching themes. For each code include:
- concise code label
- overarching theme name
- clear analytical description
- 1 to 3 EXACT verbatim quotes from the supplied text with exact reference label (e.g., "Row 4", "Line 12", or speaker tag present in text)
- approximate frequency count of mentions in the supplied text.
Also provide a concise synthesis narrative and notes on analytical rigor / reflexivity.`;

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: prompt,
      system_instruction: `You are Academic AI's Qualitative Research Methodologist specializing in thematic coding. NEVER fabricate quotes, speakers, or frequencies not grounded in the exact supplied text.`,
      generation_config: { thinking_level: "medium" },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            codes: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  code: { type: "string" },
                  theme: { type: "string" },
                  description: { type: "string" },
                  frequency: { type: "integer" },
                  quotes: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        ref: { type: "string" },
                        text: { type: "string" },
                      },
                      required: ["ref", "text"],
                    },
                  },
                },
                required: ["id", "code", "theme", "description", "frequency", "quotes"],
              },
            },
            synthesis: { type: "string" },
          },
          required: ["codes", "synthesis"],
        },
      },
      store: false,
    });

    const data = JSON.parse(interaction.output_text?.trim() || "{}");
    const codes = Array.isArray(data.codes)
      ? data.codes.slice(0, 15).map((c: Record<string, unknown>, idx: number) => ({
          id: String(c.id || `code-${idx + 1}`),
          code: String(c.code || `Code ${idx + 1}`).slice(0, 100),
          theme: String(c.theme || "General Theme").slice(0, 100),
          description: String(c.description || "").slice(0, 800),
          frequency: Math.max(1, Math.min(999, Number(c.frequency) || 1)),
          quotes: Array.isArray(c.quotes)
            ? c.quotes.slice(0, 5).map((q: Record<string, unknown>) => ({
                ref: String(q.ref || "Excerpt").slice(0, 60),
                text: String(q.text || "").slice(0, 600),
              }))
            : [],
        }))
      : [];

    res.json({
      codes,
      synthesis: String(data.synthesis || ""),
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error("[Data /qualitative]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

export default router;
