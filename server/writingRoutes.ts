import { Router } from "express";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

const router = Router();

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI writing tools."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function formatError(err: unknown): { status: number; message: string } {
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
      message: "AI quota reached temporarily. Please wait a moment and try again.",
    };
  }
  return { status: 500, message: raw || "Unable to complete writing request." };
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

const TOOL_DIRECTIVES: Record<string, string> = {
  grammar:
    "Correct grammatical errors (subject-verb agreement, tense consistency, modifiers, articles, pronouns, clause structure) while preserving the author's voice and exact meaning.",
  spelling:
    "Fix spelling, capitalization, hyphenation, and typographical errors while preserving technical terminology, proper nouns, and citations.",
  paraphrase:
    "Restate the text in clearer, original phrasing with varied sentence structure for legitimate clarity and synthesis. Keep every factual claim, statistic, equation, and citation intact. Never claim or frame edits as bypassing academic integrity checks.",
  restructure:
    "Reorganize sentences and paragraph flow for stronger topic sentences, cohesion, logical progression, and transitions without dropping factual content.",
  academic_tone:
    "Elevate phrasing to formal scholarly register: remove colloquialisms, tighten hedging where warranted, balance active/passive voice appropriately, and maintain objectivity.",
  proofread:
    "Perform a comprehensive final proofread covering grammar, spelling, punctuation, conciseness, consistency, and citation placement.",
  summarize:
    "Produce a crisp, faithful executive/academic summary capturing core thesis, methods, key findings, and conclusions without inventing any new claims.",
  expand:
    "Expand the text with deeper analytical explanation, transitional context, and logical elaboration anchored strictly in the author's stated claims. Never fabricate statistics, DOIs, or citations.",
  shorten:
    "Condense the text cleanly to eliminate redundancy and wordiness while preserving every essential finding, qualifier, equation, and citation.",
  clarity:
    "Improve readability and precision: untangle overly complex sentences, resolve ambiguous pronouns, replace vague nouns, and sharpen verbs.",
  terminology:
    "Upgrade imprecise or overly casual terms to discipline-appropriate scholarly or technical terminology, flagging any replacement that narrows or shifts technical scope.",
};

const ImproveSchema = z.object({
  tool: z.enum([
    "grammar",
    "spelling",
    "paraphrase",
    "restructure",
    "academic_tone",
    "proofread",
    "summarize",
    "expand",
    "shorten",
    "clarity",
    "terminology",
  ]),
  text: z.string().min(5).max(80000),
  documentType: z.string().max(60).optional(),
  tone: z.string().max(60).optional(),
  discipline: z.string().max(120).optional(),
  citationStyle: z.string().max(40).optional(),
  instructions: z.string().max(1000).optional(),
});

router.post("/improve", async (req, res) => {
  const parsed = ImproveSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide at least 5 characters of text and a valid writing tool." });
    return;
  }

  const {
    tool,
    text,
    documentType = "essay",
    tone = "academic",
    discipline = "General Academic",
    citationStyle = "APA 7",
    instructions = "",
  } = parsed.data;

  try {
    const ai = getGeminiClient();
    const directive = TOOL_DIRECTIVES[tool];

    const systemInstruction = `You are Academic AI's senior scholarly editor.
ETHICS & INTEGRITY MANDATE:
- Support genuine writing quality, clarity, structure, and scholarly accuracy.
- NEVER claim, imply, or optimize for evading AI-detection tools or bypassing academic integrity policies.
- Preserve the author's original meaning, factual claims, quantitative values, statistical terms, equations, and in-text citations (e.g., (Smith, 2023) or [1]) EXACTLY.
- Whenever a proposed edit might subtly shift technical, causal, statistical, legal, or scholarly meaning (for example changing "correlated with" to "caused by", altering scope/hedging, or modifying a domain-specific term), set "altersMeaning": true and explain clearly in "meaningRiskNote".

OUTPUT FORMAT:
Return ONLY valid JSON matching this exact shape (no markdown fences outside the JSON):
{
  "revisedText": "The full revised version of the input text",
  "summaryNotes": "2-4 concise sentences explaining the overall editorial strategy and any meaning-preservation cautions.",
  "suggestions": [
    {
      "id": "s1",
      "category": "Grammar | Spelling | Tone | Clarity | Structure | Conciseness | Terminology | Meaning Caution",
      "original": "exact short phrase or sentence verbatim from the input text",
      "suggested": "replacement phrase or sentence",
      "reason": "brief explanation of why this improves the writing",
      "altersMeaning": false,
      "meaningRiskNote": ""
    }
  ]
}
Include up to 14 high-value individual suggestions whose "original" strings appear verbatim in the input text so users can accept or reject each change individually.`;

    const prompt = [
      `Tool: ${tool}`,
      `Directive: ${directive}`,
      `Document type: ${documentType}`,
      `Target tone: ${tone}`,
      `Discipline: ${discipline}`,
      `Citation style: ${citationStyle}`,
      instructions.trim() ? `Author instructions: ${instructions.trim()}` : "",
      "",
      "Original text:",
      text,
    ]
      .filter(Boolean)
      .join("\n");

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: prompt,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: "medium" },
      store: false,
    });

    const raw = interaction.output_text?.trim() || "";
    const json = extractJsonObject(raw);
    if (!json || typeof json.revisedText !== "string") {
      res.json({
        revisedText: raw || text,
        summaryNotes: "Revision completed. Review changes carefully before accepting.",
        suggestions: [],
      });
      return;
    }

    const rawSuggestions = Array.isArray(json.suggestions) ? json.suggestions : [];
    const suggestions = rawSuggestions
      .slice(0, 18)
      .map((s, idx) => {
        const obj = (s || {}) as Record<string, unknown>;
        return {
          id: typeof obj.id === "string" && obj.id ? obj.id : `sug_${Date.now()}_${idx}`,
          category: typeof obj.category === "string" ? obj.category : tool,
          original: typeof obj.original === "string" ? obj.original : "",
          suggested: typeof obj.suggested === "string" ? obj.suggested : "",
          reason: typeof obj.reason === "string" ? obj.reason : "",
          altersMeaning: Boolean(obj.altersMeaning),
          meaningRiskNote: typeof obj.meaningRiskNote === "string" ? obj.meaningRiskNote : "",
          status: "pending" as const,
        };
      })
      .filter((s) => s.original.trim().length > 0 && s.suggested !== s.original);

    res.json({
      revisedText: json.revisedText,
      summaryNotes: typeof json.summaryNotes === "string" ? json.summaryNotes : "",
      suggestions,
    });
  } catch (err) {
    const formatted = formatError(err);
    console.error("[POST /api/writing/improve]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

const OutlineSchema = z.object({
  topic: z.string().min(3).max(500),
  documentType: z.string().max(60),
  thesisOrGoal: z.string().max(1500).optional(),
  targetWordCount: z.number().int().min(100).max(100000).optional(),
  citationStyle: z.string().max(40).optional(),
});

router.post("/outline", async (req, res) => {
  const parsed = OutlineSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a topic or prompt (at least 3 characters) to generate an outline." });
    return;
  }

  const { topic, documentType, thesisOrGoal = "", targetWordCount = 2000, citationStyle = "APA 7" } = parsed.data;
  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: [
        `Create a structured, publication-ready Markdown outline for a ${documentType}.`,
        `Topic: ${topic}`,
        thesisOrGoal.trim() ? `Thesis / Objective: ${thesisOrGoal.trim()}` : "",
        `Approximate target length: ${targetWordCount} words (allocate suggested word counts per section).`,
        `Citation style convention: ${citationStyle}.`,
        "Include clear hierarchical headings (##, ###), key arguments/evidence prompts, transition cues, and a short quality checklist.",
        "Do not invent citations or DOIs; indicate where verified references from the user's library should be inserted.",
      ]
        .filter(Boolean)
        .join("\n"),
      system_instruction:
        "You are an academic writing strategist. Produce clear, practical, discipline-appropriate document outlines in Markdown.",
      generation_config: { thinking_level: "medium" },
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({ error: "Empty outline returned. Please try again." });
      return;
    }
    res.json({ outline: text });
  } catch (err) {
    const formatted = formatError(err);
    console.error("[POST /api/writing/outline]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

const TerminologySchema = z.object({
  text: z.string().min(10).max(60000),
  documentType: z.string().max(60).optional(),
  discipline: z.string().max(120).optional(),
});

router.post("/terminology", async (req, res) => {
  const parsed = TerminologySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide at least 10 characters of text for terminology analysis." });
    return;
  }

  const { text, documentType = "essay", discipline = "General Academic" } = parsed.data;
  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `Document type: ${documentType}\nDiscipline: ${discipline}\n\nText:\n${text}`,
      system_instruction: `You are an academic terminologist. Identify imprecise, repetitive, or overly informal terms in the user's text and suggest stronger scholarly or technical equivalents appropriate for the discipline.
Return ONLY valid JSON:
{
  "terms": [
    {
      "originalTerm": "exact term or short phrase from the text",
      "suggestedTerm": "more precise scholarly/technical alternative",
      "disciplineNote": "why this term fits better in context",
      "altersPrecision": false
    }
  ]
}
Set "altersPrecision": true if the suggested term narrows, broadens, or changes technical scope so the author must verify accuracy.`,
      generation_config: { thinking_level: "low" },
      store: false,
    });

    const json = extractJsonObject(interaction.output_text || "");
    const rawTerms = Array.isArray(json?.terms) ? json.terms : [];
    const terms = rawTerms
      .slice(0, 15)
      .map((t) => {
        const obj = (t || {}) as Record<string, unknown>;
        return {
          originalTerm: typeof obj.originalTerm === "string" ? obj.originalTerm : "",
          suggestedTerm: typeof obj.suggestedTerm === "string" ? obj.suggestedTerm : "",
          disciplineNote: typeof obj.disciplineNote === "string" ? obj.disciplineNote : "",
          altersPrecision: Boolean(obj.altersPrecision),
          status: "pending" as const,
        };
      })
      .filter((t) => t.originalTerm.trim() && t.suggestedTerm.trim());

    res.json({ terms });
  } catch (err) {
    const formatted = formatError(err);
    console.error("[POST /api/writing/terminology]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

export default router;
