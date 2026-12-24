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
      message: "AI request quota reached temporarily. Please wait a moment and try again.",
    };
  }
  return { status: 500, message: raw || "Unable to complete assignment request." };
}

// Strict server-side SVG sanitizer (strips scripts, event handlers, embedded HTML/JS)
export function sanitizeDiagramSvg(svg: string | undefined | null): string {
  if (!svg || typeof svg !== "string") return "";
  const trimmed = svg.trim();
  if (!trimmed.toLowerCase().includes("<svg") || !trimmed.toLowerCase().includes("</svg>")) {
    return "";
  }
  const start = trimmed.search(/<svg\b/i);
  const end = trimmed.toLowerCase().lastIndexOf("</svg>");
  if (start === -1 || end === -1 || end <= start) return "";
  let clean = trimmed.slice(start, end + 6);
  clean = clean
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object[\s\S]*?<\/object>/gi, "")
    .replace(/<embed[^>]*>/gi, "")
    .replace(/<image[^>]*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(?:href|xlink:href)\s*=\s*["']\s*javascript:[^"']*["']/gi, "");
  return clean.slice(0, 19500);
}

// ======================================================
// 1. EXTRACT TEXT & DETECT INDIVIDUAL QUESTIONS
// ======================================================
const ExtractSchema = z.object({
  fileName: z.string().max(180).optional(),
  text: z.string().max(150000).optional(),
  fileData: z.string().max(16_000_000).optional(), // base64 PDF or image
  mimeType: z.string().max(100).optional(),
});

router.post("/extract", async (req, res) => {
  const parsed = ExtractSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid extraction payload." });
    return;
  }

  const { fileName = "Pasted Assignment", text, fileData, mimeType } = parsed.data;
  if ((!text || !text.trim()) && !fileData) {
    res.status(400).json({ error: "Provide assignment text or upload a supported file." });
    return;
  }

  try {
    const ai = getGeminiClient();
    const systemInstruction = `You are an academic document analyzer.
Your task is to:
1. Extract the complete, accurate text from the supplied academic assignment (PDF, image, or pasted text). Preserve mathematical equations, numbers, units, tables, and sub-parts cleanly using standard readable notation.
2. Identify every individual assignment question or sub-problem in order (e.g., Q1, Q1a, Q2, Problem 3). If the text contains a single prompt or essay brief with no numbering, return it as Q1.
3. Infer a concise, descriptive assignment title and the closest academic subject from: Mathematics & Calculus, Physics, Chemistry, Engineering, Computer Science, Statistics & Data Science, Economics & Finance, Biology & Life Sciences, Business & Management, Psychology & Social Sciences, History & Humanities, Law & Policy, Literature & Writing, General Studies.
Do not invent or add questions that are not present in the source.`;

    const responseSchema = {
      type: "object",
      properties: {
        suggestedTitle: { type: "string" },
        suggestedSubject: { type: "string" },
        extractedText: { type: "string" },
        questions: {
          type: "array",
          items: {
            type: "object",
            properties: {
              label: { type: "string" },
              promptText: { type: "string" },
              topic: { type: "string" },
            },
            required: ["label", "promptText", "topic"],
          },
        },
      },
      required: ["suggestedTitle", "suggestedSubject", "extractedText", "questions"],
    };

    const userPrompt = `Source filename: ${fileName}\n\nExtract the complete text and split it into individual structured assignment questions.`;

    let input: unknown;
    if (fileData && mimeType) {
      const isImage = mimeType.startsWith("image/");
      const isPdf = mimeType === "application/pdf";
      if (!isImage && !isPdf) {
        res.status(400).json({ error: `Unsupported binary MIME type: ${mimeType}` });
        return;
      }
      input = [
        {
          type: isPdf ? "document" : "image",
          mime_type: mimeType,
          data: fileData,
        },
        {
          type: "text",
          text: userPrompt,
        },
      ];
    } else {
      input = `${userPrompt}\n\n---\n${text?.trim() || ""}\n---`;
    }

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: input as Parameters<typeof ai.interactions.create>[0]["input"],
      system_instruction: systemInstruction,
      generation_config: { thinking_level: "low" },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: responseSchema,
      },
      store: false,
    });

    const rawJson = interaction.output_text?.trim() || "{}";
    const result = JSON.parse(rawJson);

    const questions = Array.isArray(result.questions)
      ? result.questions
          .filter((q: { promptText?: string }) => q?.promptText && q.promptText.trim().length > 0)
          .slice(0, 40)
          .map((q: { label?: string; promptText: string; topic?: string }, idx: number) => ({
            label: (q.label || `Q${idx + 1}`).slice(0, 40),
            promptText: q.promptText.trim().slice(0, 12000),
            topic: (q.topic || "General").slice(0, 120),
          }))
      : [];

    if (questions.length === 0) {
      questions.push({
        label: "Q1",
        promptText: (result.extractedText || text || "").trim().slice(0, 12000),
        topic: result.suggestedSubject || "General Studies",
      });
    }

    res.json({
      suggestedTitle: String(result.suggestedTitle || fileName.replace(/\.[^.]+$/, "") || "Untitled Assignment").slice(0, 180),
      suggestedSubject: String(result.suggestedSubject || "General Studies").slice(0, 100),
      extractedText: String(result.extractedText || text || "").slice(0, 150000),
      questions,
    });
  } catch (err) {
    const formatted = formatError(err);
    console.error("[AI /api/assignments/extract]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ======================================================
// 2. SOLVE / SIMPLIFY / ALTERNATIVES / REGENERATE
// ======================================================
const SolveSchema = z.object({
  label: z.string().max(40),
  promptText: z.string().min(1).max(12000),
  subject: z.string().max(100),
  academicLevel: z.string().max(60),
  responseDepth: z.enum(["concise", "balanced", "comprehensive"]),
  citationStyle: z.string().max(40).optional(),
  contextText: z.string().max(40000).optional(),
  mode: z.enum(["solve", "simplify", "alternatives", "regenerate"]).default("solve"),
});

router.post("/solve", async (req, res) => {
  const parsed = SolveSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid question solve request." });
    return;
  }

  const {
    label,
    promptText,
    subject,
    academicLevel,
    responseDepth,
    citationStyle = "APA 7",
    contextText,
    mode,
  } = parsed.data;

  try {
    const ai = getGeminiClient();
    const thinkingLevel =
      responseDepth === "concise" ? "low" : responseDepth === "comprehensive" ? "high" : "medium";

    if (mode === "simplify") {
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: `Subject: ${subject} (${academicLevel})\nQuestion (${label}): ${promptText}\n\nExplain the underlying concept and solution in plain, intuitive language suitable for a student who is seeing this topic for the first time. Use a relatable analogy, avoid dense jargon, and walk through the core intuition step by step.`,
        system_instruction:
          "You are a patient university tutor helping students build genuine intuition. Keep explanations clear, warm, accurate, and logically structured in Markdown.",
        generation_config: { thinking_level: "low" },
        store: false,
      });
      res.json({
        mode: "simplify",
        markdown: interaction.output_text?.trim() || "",
        model: "gemini-helium",
      });
      return;
    }

    if (mode === "alternatives") {
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: `Subject: ${subject} (${academicLevel})\nQuestion (${label}): ${promptText}\n\nPresent 2 to 3 distinct, valid methods to solve or approach this question. For each method include:\n- Method name & core idea\n- Brief worked outline\n- Strengths / Limitations\n- When to prefer this method in exams or research.\nConclude with a concise comparison table in Markdown.`,
        system_instruction:
          "You are a senior academic mentor teaching problem-solving flexibility across disciplines. Always compare mathematically/analytically sound approaches clearly.",
        generation_config: { thinking_level: thinkingLevel },
        store: false,
      });
      res.json({
        mode: "alternatives",
        markdown: interaction.output_text?.trim() || "",
        model: "gemini-helium",
      });
      return;
    }

    // Structured full solution ("solve" or "regenerate")
    const angleNote =
      mode === "regenerate"
        ? "Provide a FRESH explanation using a different pedagogical angle, clearer analogies, and an alternative verification example from a standard textbook answer."
        : "";

    const systemInstruction = `You are Academic AI's senior university tutor for ${subject} at the ${academicLevel} level.
Your primary mission is helping the student genuinely UNDERSTAND the concept and method — never produce unsupported bare answers.
Citation style preference: ${citationStyle}.
Response depth: ${responseDepth}.
${angleNote}

Strict integrity rules:
- Show every intermediate algebraic, logical, or analytical step clearly.
- Check units, signs, assumptions, and edge cases.
- NEVER fabricate fake DOIs, invented page numbers, or made-up peer-reviewed URLs. In supportingReferences, list standard verified textbook subjects, named theorems, foundational standards, or exact database search queries (e.g., "Stewart, Calculus: Early Transcendentals — Integrating Factors chapter (verify edition)" or "IEEE Xplore search: 'PID tuning step response overshoot'").
- When a clean educational diagram genuinely helps comprehension (e.g., free-body diagram, Cartesian function graph, circuit loop, flowchart, supply/demand curve, biological cycle, tree/structure), generate a crisp, self-contained inline SVG using viewBox="0 0 560 280", clean deep navy (#0B132B), royal blue (#2563EB), purple (#6D28D9), and slate (#64748B) strokes on a white background with readable labels. Otherwise leave diagramSvg as an empty string "".`;

    const responseSchema = {
      type: "object",
      properties: {
        conceptOverview: { type: "string" },
        formulasAndDefinitions: { type: "array", items: { type: "string" } },
        stepByStepSolution: { type: "string" },
        workedExample: { type: "string" },
        commonPitfalls: { type: "array", items: { type: "string" } },
        supportingReferences: { type: "array", items: { type: "string" } },
        finalSummary: { type: "string" },
        diagramTitle: { type: "string" },
        diagramSvg: { type: "string" },
      },
      required: [
        "conceptOverview",
        "formulasAndDefinitions",
        "stepByStepSolution",
        "workedExample",
        "commonPitfalls",
        "supportingReferences",
        "finalSummary",
      ],
    };

    const userInput = [
      contextText?.trim()
        ? `Supporting Assignment Context:\n${contextText.trim().slice(0, 12000)}\n`
        : "",
      `Question (${label}):\n${promptText}`,
      `\nProduce a thorough, academically structured solution with Markdown formatting inside string fields.`,
    ]
      .filter(Boolean)
      .join("\n");

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: userInput,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: thinkingLevel },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: responseSchema,
      },
      store: false,
    });

    const data = JSON.parse(interaction.output_text?.trim() || "{}");
    const formulas: string[] = Array.isArray(data.formulasAndDefinitions)
      ? data.formulasAndDefinitions
      : [];
    const pitfalls: string[] = Array.isArray(data.commonPitfalls) ? data.commonPitfalls : [];
    const refs: string[] = Array.isArray(data.supportingReferences)
      ? data.supportingReferences
      : [];

    const mdSections = [
      `## 1. Concept Overview\n${data.conceptOverview || ""}`,
      formulas.length > 0
        ? `## 2. Key Formulas & Definitions\n${formulas.map((f) => `- ${f}`).join("\n")}`
        : "",
      `## 3. Step-by-Step Solution\n${data.stepByStepSolution || ""}`,
      data.workedExample ? `## 4. Verification & Related Example\n${data.workedExample}` : "",
      pitfalls.length > 0
        ? `## 5. Common Mistakes to Avoid\n${pitfalls.map((p) => `- ${p}`).join("\n")}`
        : "",
      `## 6. Final Answer & Summary\n${data.finalSummary || ""}`,
      refs.length > 0
        ? `## 7. Supporting References & Study Pointers\n${refs.map((r) => `- ${r}`).join("\n")}`
        : "",
    ].filter(Boolean);

    res.json({
      mode,
      conceptOverview: data.conceptOverview || "",
      formulasAndDefinitions: formulas,
      stepByStepSolution: data.stepByStepSolution || "",
      workedExample: data.workedExample || "",
      commonPitfalls: pitfalls,
      supportingReferences: refs,
      finalSummary: data.finalSummary || "",
      diagramTitle: data.diagramTitle || "",
      diagramSvg: sanitizeDiagramSvg(data.diagramSvg),
      fullMarkdown: mdSections.join("\n\n"),
      referencesText: refs.join("\n"),
      model: "gemini-helium",
    });
  } catch (err) {
    const formatted = formatError(err);
    console.error("[AI /api/assignments/solve]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ======================================================
// 3. FOLLOW-UP TUTOR CHAT
// ======================================================
const FollowupSchema = z.object({
  questionLabel: z.string().max(40),
  questionText: z.string().min(1).max(12000),
  solutionText: z.string().max(60000).optional(),
  subject: z.string().max(100),
  academicLevel: z.string().max(60),
  responseDepth: z.enum(["concise", "balanced", "comprehensive"]).default("balanced"),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(30000),
      })
    )
    .max(20)
    .optional(),
  prompt: z.string().min(1).max(12000),
});

router.post("/followup", async (req, res) => {
  const parsed = FollowupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid follow-up request." });
    return;
  }

  const {
    questionLabel,
    questionText,
    solutionText,
    subject,
    academicLevel,
    responseDepth,
    history = [],
    prompt,
  } = parsed.data;

  try {
    const ai = getGeminiClient();
    const systemInstruction = `You are Academic AI's interactive tutor helping a ${academicLevel} student understand ${subject}.
You are currently discussing assignment question ${questionLabel}:
"${questionText}"
${solutionText ? `\nGenerated Solution Reference:\n${solutionText.slice(0, 12000)}` : ""}
Guide the student clearly toward genuine understanding, explain *why* each step holds, and check their reasoning gently.`;

    const inputPayload =
      history.length > 0
        ? [
            ...history.map((turn) => ({
              type: turn.role === "user" ? ("user_input" as const) : ("model_output" as const),
              content: [{ type: "text" as const, text: turn.content }],
            })),
            {
              type: "user_input" as const,
              content: [{ type: "text" as const, text: prompt }],
            },
          ]
        : prompt;

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: inputPayload,
      system_instruction: systemInstruction,
      generation_config: {
        thinking_level: responseDepth === "concise" ? "low" : "medium",
      },
      store: false,
    });

    res.json({
      text: interaction.output_text?.trim() || "",
      model: "gemini-helium",
    });
  } catch (err) {
    const formatted = formatError(err);
    console.error("[AI /api/assignments/followup]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

export default router;
