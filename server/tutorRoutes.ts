import { Router } from "express";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { sanitizeDiagramSvg } from "./assignmentRoutes";
import type { TutorReference } from "../src/types/tutor";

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
  return { status: 500, message: raw || "Unable to complete tutor request." };
}

function stripMarkup(text: string | undefined | null): string {
  if (!text) return "";
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeDoi(raw: string | undefined | null): string {
  if (!raw) return "";
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .trim();
}

function reconstructOpenAlexAbstract(index: Record<string, number[]> | null | undefined): string {
  if (!index || typeof index !== "object") return "";
  const pairs: { pos: number; word: string }[] = [];
  for (const [word, positions] of Object.entries(index)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (typeof pos === "number" && pos >= 0 && pos < 3000) {
        pairs.push({ pos, word });
      }
    }
  }
  if (pairs.length === 0) return "";
  pairs.sort((a, b) => a.pos - b.pos);
  return pairs.map((p) => p.word).join(" ").trim().slice(0, 600);
}

const MODE_DIRECTIVES: Record<string, string> = {
  simple:
    "Teach with crystal-clear everyday analogies, intuition before symbols, short sentences, and approachable mental models.",
  university:
    "Teach at rigorous university lecture standard with accurate notation, formal definitions, structured stages, and realistic applications.",
  advanced:
    "Teach at graduate/specialist technical depth covering assumptions, edge cases, formal derivations, limitations, and theoretical connections.",
  visual:
    "Prioritize spatial intuition, geometric interpretations, visual flow descriptions, and a rich, well-labeled SVG conceptual diagram/graph.",
  worked_examples:
    "Center instruction on fully worked numerical, symbolic, or analytical examples showing every intermediate transformation and sanity check.",
  exam_prep:
    "Emphasize high-yield exam checkpoints, common grading traps, active-recall triggers, formula sheets, and quick verification techniques.",
  research_based:
    "Anchor explanations in established academic theory, open research questions, methodological debates, and verified textbook/literature cues without inventing citations.",
};

const LEVEL_DIRECTIVES: Record<string, string> = {
  beginner: "Audience: Beginner learner encountering this topic for the first time.",
  intermediate: "Audience: Intermediate student with basic foundational background.",
  university: "Audience: Undergraduate university student taking a core course.",
  advanced: "Audience: Graduate student, doctoral scholar, or advanced practitioner.",
};

const VISUAL_STYLE_RULE = `Create a crisp, clean, publication-grade educational SVG illustration:
- Use viewBox="0 0 680 320" width="100%" height="auto" with a clean white (#FFFFFF) or soft slate (#F8FAFC) background.
- Use Academic AI's palette: deep navy #0B132B (primary strokes/text), academic blue #2563EB (primary curves/flows), royal purple #6D28D9 (secondary highlights), emerald #059669 (annotations), slate #64748B (axes/grids).
- Use clear, legible sans-serif typography (font-family="system-ui, sans-serif", sizes 11–14px), crisp vector arrows, labeled axes, gridlines, or clean boxes with generous padding so text NEVER overlaps.
- NEVER include <script>, <foreignObject>, <image>, event handlers, or external URLs.`;

// ======================================================
// 1. GENERATE STRUCTURED PROGRESSIVE LESSON + SVG VISUAL
// ======================================================
const LessonSchema = z.object({
  topic: z.string().min(2).max(1200),
  discipline: z.string().max(120).default("Interdisciplinary"),
  level: z.enum(["beginner", "intermediate", "university", "advanced"]).default("university"),
  mode: z
    .enum([
      "simple",
      "university",
      "advanced",
      "visual",
      "worked_examples",
      "exam_prep",
      "research_based",
    ])
    .default("university"),
  documentContext: z.string().max(40000).optional(),
  chapterLabel: z.string().max(220).optional(),
  references: z
    .array(
      z.object({
        title: z.string().max(400),
        authors: z.array(z.string().max(160)).max(10).default([]),
        year: z.string().max(20).default(""),
        doi: z.string().max(180).default(""),
      })
    )
    .max(12)
    .default([]),
});

router.post("/lesson", async (req, res) => {
  const parsed = LessonSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide a valid topic, concept, or question (min 2 characters)." });
    return;
  }

  const { topic, discipline, level, mode, documentContext, chapterLabel, references } = parsed.data;

  try {
    const ai = getGeminiClient();

    const responseSchema = {
      type: "object",
      properties: {
        suggestedTitle: { type: "string" },
        overview: { type: "string" },
        prerequisites: { type: "array", items: { type: "string" } },
        stages: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              title: { type: "string" },
              depth: { type: "string", enum: ["foundational", "core", "advanced"] },
              summary: { type: "string" },
              explanation: { type: "string" },
              keyTakeaways: { type: "array", items: { type: "string" } },
            },
            required: ["id", "title", "depth", "summary", "explanation", "keyTakeaways"],
          },
        },
        terminology: {
          type: "array",
          items: {
            type: "object",
            properties: {
              term: { type: "string" },
              definition: { type: "string" },
            },
            required: ["term", "definition"],
          },
        },
        formulas: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              expression: { type: "string" },
              variables: { type: "string" },
              assumptions: { type: "string" },
              derivation: { type: "string" },
            },
            required: ["name", "expression", "variables", "assumptions", "derivation"],
          },
        },
        workedExamples: {
          type: "array",
          items: {
            type: "object",
            properties: {
              title: { type: "string" },
              problem: { type: "string" },
              steps: { type: "array", items: { type: "string" } },
              finalAnswer: { type: "string" },
            },
            required: ["title", "problem", "steps", "finalAnswer"],
          },
        },
        realWorldApplications: { type: "array", items: { type: "string" } },
        commonMisconceptions: { type: "array", items: { type: "string" } },
        examTips: { type: "array", items: { type: "string" } },
        visualSvg: { type: "string" },
        visualCaption: { type: "string" },
        suggestedFollowUps: { type: "array", items: { type: "string" } },
      },
      required: [
        "suggestedTitle",
        "overview",
        "prerequisites",
        "stages",
        "terminology",
        "formulas",
        "workedExamples",
        "realWorldApplications",
        "commonMisconceptions",
        "examTips",
        "visualSvg",
        "visualCaption",
        "suggestedFollowUps",
      ],
    };

    const refBlock =
      references.length > 0
        ? `VERIFIED RETRIEVED SOURCES (reference ONLY these if citing literature):\n${references
            .map(
              (r, i) =>
                `[${i + 1}] ${r.authors.slice(0, 3).join(", ") || "Unknown"} (${r.year || "n.d."}). ${r.title}${r.doi ? ` DOI:${r.doi}` : ""}`
            )
            .join("\n")}`
        : "No external references attached yet. Do NOT invent DOIs, authors, or fake citations.";

    const prompt = [
      `Discipline: ${discipline}`,
      LEVEL_DIRECTIVES[level],
      `Teaching Mode: ${mode} — ${MODE_DIRECTIVES[mode]}`,
      chapterLabel ? `Active Document Chapter Focus: ${chapterLabel}` : "",
      `Topic / Concept / Equation / Question:\n${topic}`,
      documentContext?.trim()
        ? `\nUPLOADED STUDY MATERIAL (ground explanations in this material and cite explicit [Page X] or section labels where relevant):\n---\n${documentContext.trim().slice(0, 32000)}\n---`
        : "",
      refBlock,
      `\nBuild a comprehensive, progressive lesson:
- 3 to 5 ordered learning stages moving from foundational intuition -> core theory -> advanced insight.
- Key technical terminology with crisp definitions.
- Relevant mathematical formulas/models/frameworks (if non-quantitative discipline, capture core analytical models/rules clearly), explaining variables, assumptions, and derivation/rationale.
- 2 complete worked examples (3 if mode is worked_examples) with step-by-step intermediate steps.
- Real-world applications, common misconceptions, exam tips, and 4 smart follow-up questions.
- A clean, accurate educational SVG diagram/graph/flowchart/model in visualSvg (${VISUAL_STYLE_RULE}).`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: prompt,
      system_instruction: `You are Academic AI's Master Personal Tutor across all academic disciplines (STEM, medicine, engineering, economics, law, humanities, social sciences).
Teach for genuine deep comprehension — break complexity into clear progressive stages.
Academic Integrity Rule: NEVER invent fake DOIs, authors, journal names, or empirical measurements.`,
      generation_config: {
        thinking_level: mode === "advanced" || level === "advanced" ? "high" : "medium",
      },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: responseSchema,
      },
      store: false,
    });

    const parsedJson = JSON.parse(interaction.output_text?.trim() || "{}");
    const safeSvg = sanitizeDiagramSvg(parsedJson.visualSvg);

    res.json({
      suggestedTitle: String(parsedJson.suggestedTitle || topic.slice(0, 90)).slice(0, 200),
      lesson: {
        overview: String(parsedJson.overview || ""),
        prerequisites: Array.isArray(parsedJson.prerequisites)
          ? parsedJson.prerequisites.map(String)
          : [],
        stages: Array.isArray(parsedJson.stages) ? parsedJson.stages.slice(0, 6) : [],
        terminology: Array.isArray(parsedJson.terminology)
          ? parsedJson.terminology.slice(0, 16)
          : [],
        formulas: Array.isArray(parsedJson.formulas) ? parsedJson.formulas.slice(0, 10) : [],
        workedExamples: Array.isArray(parsedJson.workedExamples)
          ? parsedJson.workedExamples.slice(0, 6)
          : [],
        realWorldApplications: Array.isArray(parsedJson.realWorldApplications)
          ? parsedJson.realWorldApplications.map(String).slice(0, 8)
          : [],
        commonMisconceptions: Array.isArray(parsedJson.commonMisconceptions)
          ? parsedJson.commonMisconceptions.map(String).slice(0, 8)
          : [],
        examTips: Array.isArray(parsedJson.examTips)
          ? parsedJson.examTips.map(String).slice(0, 8)
          : [],
        visualCaption: String(parsedJson.visualCaption || ""),
        suggestedFollowUps: Array.isArray(parsedJson.suggestedFollowUps)
          ? parsedJson.suggestedFollowUps.map(String).slice(0, 6)
          : [],
      },
      visualSvg: safeSvg,
      model: "gemini-helium",
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error("[Tutor /lesson]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ======================================================
// 2. VISUAL LEARNING DIAGRAM GENERATOR
// ======================================================
const VisualSchema = z.object({
  topic: z.string().min(2).max(1000),
  discipline: z.string().max(120).default("Interdisciplinary"),
  visualType: z
    .enum([
      "math_graph",
      "scientific_diagram",
      "engineering_illustration",
      "flowchart",
      "conceptual_model",
    ])
    .default("conceptual_model"),
  customPrompt: z.string().max(600).optional(),
});

router.post("/visual", async (req, res) => {
  const parsed = VisualSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid visual request payload." });
    return;
  }
  const { topic, discipline, visualType, customPrompt } = parsed.data;

  try {
    const ai = getGeminiClient();
    const typeLabel: Record<typeof visualType, string> = {
      math_graph: "accurate labeled mathematical graph / plot with axes, gridlines, key intercepts/curves, and legend",
      scientific_diagram: "annotated scientific mechanism / cross-section / cycle diagram",
      engineering_illustration: "clean engineering block diagram, free-body diagram, circuit schematic, or system architecture",
      flowchart: "step-by-step directional process/decision flowchart with clear connectors",
      conceptual_model: "hierarchical concept map showing core constructs and labeled relationships",
    };

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `Discipline: ${discipline}\nTopic: ${topic}\nVisual Style: ${typeLabel[visualType]}${customPrompt ? `\nSpecific Focus: ${customPrompt}` : ""}\n\n${VISUAL_STYLE_RULE}`,
      system_instruction:
        "You generate accurate, clean, strictly safe inline SVG educational visuals with zero overlapping text.",
      generation_config: { thinking_level: "low" },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            svg: { type: "string" },
            caption: { type: "string" },
          },
          required: ["svg", "caption"],
        },
      },
      store: false,
    });

    const data = JSON.parse(interaction.output_text?.trim() || "{}");
    const safeSvg = sanitizeDiagramSvg(data.svg);
    if (!safeSvg) {
      res.status(502).json({ error: "Could not render a valid SVG visual. Try rephrasing." });
      return;
    }
    res.json({ visualSvg: safeSvg, visualCaption: String(data.caption || "") });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error("[Tutor /visual]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ======================================================
// 3. EXTRACT UPLOADED STUDY DOCUMENT + CHAPTERS + PAGES
// ======================================================
const ExtractDocSchema = z.object({
  fileName: z.string().max(200),
  text: z.string().max(150000).optional(),
  fileData: z.string().max(16_000_000).optional(),
  mimeType: z.string().max(100).optional(),
});

router.post("/extract-document", async (req, res) => {
  const parsed = ExtractDocSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid study document payload." });
    return;
  }

  const { fileName, text, fileData, mimeType } = parsed.data;
  if (!text?.trim() && !fileData) {
    res.status(400).json({ error: "Upload a PDF, DOCX, image, or text study file." });
    return;
  }

  try {
    const ai = getGeminiClient();

    const responseSchema = {
      type: "object",
      properties: {
        suggestedTitle: { type: "string" },
        suggestedDiscipline: { type: "string" },
        extractedText: { type: "string" },
        chapters: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              label: { type: "string" },
              title: { type: "string" },
              pageRef: { type: "string" },
              excerpt: { type: "string" },
            },
            required: ["id", "label", "title", "pageRef", "excerpt"],
          },
        },
      },
      required: ["suggestedTitle", "suggestedDiscipline", "extractedText", "chapters"],
    };

    const promptText = `Filename: ${fileName}
Extract the study material text preserving explicit page numbers (format as [Page 1], [Page 2], ... when PDF/slides have pages, or [Section 1] for unpaginated notes) and equations cleanly.
Then break the document into individual study chapters, lectures, or major sections (up to 15) with exact pageRef (e.g., "pp. 1–4" or "Section 2.1") and a helpful excerpt (up to 1400 chars) so the student can study each chapter individually.`;

    let input: unknown;
    if (fileData && mimeType) {
      const isPdf = mimeType === "application/pdf";
      const isImage = mimeType.startsWith("image/");
      if (!isPdf && !isImage) {
        res.status(400).json({ error: `Unsupported binary type: ${mimeType}` });
        return;
      }
      input = [
        { type: isPdf ? "document" : "image", mime_type: mimeType, data: fileData },
        { type: "text", text: promptText },
      ];
    } else {
      input = `${promptText}\n\n---\n${text?.trim().slice(0, 80000) || ""}\n---`;
    }

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: input as Parameters<typeof ai.interactions.create>[0]["input"],
      system_instruction:
        "You accurately extract uploaded textbooks, lecture notes, slides, and worksheets into page-tagged text and chapter outlines. Never invent pages or sections not present in the document.",
      generation_config: { thinking_level: "low" },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: responseSchema,
      },
      store: false,
    });

    const data = JSON.parse(interaction.output_text?.trim() || "{}");
    const chapters = Array.isArray(data.chapters)
      ? data.chapters.slice(0, 20).map((ch: Record<string, unknown>, idx: number) => ({
          id: String(ch.id || `ch-${idx + 1}`),
          label: String(ch.label || `Section ${idx + 1}`).slice(0, 40),
          title: String(ch.title || `Chapter ${idx + 1}`).slice(0, 140),
          pageRef: String(ch.pageRef || `Section ${idx + 1}`).slice(0, 50),
          excerpt: String(ch.excerpt || "").slice(0, 1800),
        }))
      : [];

    res.json({
      suggestedTitle: String(data.suggestedTitle || fileName.replace(/\.[^.]+$/, "")).slice(0, 180),
      suggestedDiscipline: String(data.suggestedDiscipline || "Interdisciplinary").slice(0, 100),
      extractedText: String(data.extractedText || text || "").slice(0, 140000),
      chapters,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error("[Tutor /extract-document]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ======================================================
// 4. CREDIBLE ACADEMIC REFERENCE & TEXTBOOK RETRIEVAL
// ======================================================
async function fetchCrossrefRefs(q: string): Promise<TutorReference[]> {
  const params = new URLSearchParams({
    query: q,
    rows: "8",
    mailto: "academic-ai@example.edu",
  });
  const resp = await fetch(`https://api.crossref.org/works?${params.toString()}`, {
    headers: { "User-Agent": "AcademicAI/1.0 (mailto:academic-ai@example.edu)" },
    signal: AbortSignal.timeout(14000),
  });
  if (!resp.ok) throw new Error(`Crossref HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    message?: {
      items?: Array<{
        DOI?: string;
        URL?: string;
        type?: string;
        title?: string[];
        author?: Array<{ given?: string; family?: string; name?: string }>;
        issued?: { "date-parts"?: number[][] };
        "container-title"?: string[];
        abstract?: string;
      }>;
    };
  };
  return (data.message?.items || [])
    .filter((i) => i.title?.[0])
    .map((i, idx) => {
      const doi = normalizeDoi(i.DOI);
      const yr = i.issued?.["date-parts"]?.[0]?.[0];
      const kind: TutorReference["kind"] =
        i.type === "book" || i.type === "monograph"
          ? "textbook"
          : i.type === "proceedings-article"
          ? "conference"
          : "journal_article";
      return {
        id: doi || `cr-${idx}-${i.title![0].slice(0, 16)}`,
        kind,
        provider: "crossref" as const,
        title: stripMarkup(i.title![0]),
        authors: (i.author || [])
          .map((a) => a.name || [a.given, a.family].filter(Boolean).join(" ").trim())
          .filter(Boolean),
        year: yr ? String(yr) : "",
        venue: stripMarkup(i["container-title"]?.[0] || ""),
        doi,
        url: i.URL || (doi ? `https://doi.org/${doi}` : ""),
        snippet: stripMarkup(i.abstract).slice(0, 350),
      };
    });
}

async function fetchOpenAlexRefs(q: string): Promise<TutorReference[]> {
  const params = new URLSearchParams({
    search: q,
    "per-page": "8",
    mailto: "academic-ai@example.edu",
  });
  const resp = await fetch(`https://api.openalex.org/works?${params.toString()}`, {
    headers: { "User-Agent": "AcademicAI/1.0 (mailto:academic-ai@example.edu)" },
    signal: AbortSignal.timeout(12000),
  });
  if (resp.status === 429) throw new Error("OpenAlex rate-limited (429).");
  if (!resp.ok) throw new Error(`OpenAlex HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    results?: Array<{
      id?: string;
      doi?: string;
      title?: string;
      type?: string;
      publication_year?: number;
      authorships?: Array<{ author?: { display_name?: string } }>;
      primary_location?: { landing_page_url?: string; source?: { display_name?: string } };
      abstract_inverted_index?: Record<string, number[]> | null;
    }>;
  };
  return (data.results || [])
    .filter((w) => w.title)
    .map((w, idx) => {
      const doi = normalizeDoi(w.doi);
      const kind: TutorReference["kind"] =
        w.type === "book" ? "textbook" : "journal_article";
      return {
        id: doi || w.id || `oa-${idx}`,
        kind,
        provider: "openalex" as const,
        title: stripMarkup(w.title),
        authors: (w.authorships || [])
          .map((a) => a.author?.display_name?.trim() || "")
          .filter(Boolean),
        year: w.publication_year ? String(w.publication_year) : "",
        venue: stripMarkup(w.primary_location?.source?.display_name || ""),
        doi,
        url: doi ? `https://doi.org/${doi}` : w.primary_location?.landing_page_url || w.id || "",
        snippet: reconstructOpenAlexAbstract(w.abstract_inverted_index),
      };
    });
}

async function fetchOpenLibraryTextbooks(q: string): Promise<TutorReference[]> {
  const params = new URLSearchParams({
    q,
    limit: "8",
    fields: "key,title,author_name,first_publish_year,publisher,subject",
  });
  const resp = await fetch(`https://openlibrary.org/search.json?${params.toString()}`, {
    headers: { "User-Agent": "AcademicAI/1.0" },
    signal: AbortSignal.timeout(12000),
  });
  if (!resp.ok) throw new Error(`Open Library HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    docs?: Array<{
      key?: string;
      title?: string;
      author_name?: string[];
      first_publish_year?: number;
      publisher?: string[];
      subject?: string[];
    }>;
  };
  return (data.docs || [])
    .filter((b) => b.title)
    .map((b, idx) => ({
      id: b.key || `ol-${idx}`,
      kind: "textbook" as const,
      provider: "openlibrary" as const,
      title: String(b.title).trim(),
      authors: Array.isArray(b.author_name) ? b.author_name.slice(0, 6) : [],
      year: b.first_publish_year ? String(b.first_publish_year) : "",
      venue: b.publisher?.[0] ? String(b.publisher[0]) : "Open Library Textbook Record",
      doi: "",
      url: b.key ? `https://openlibrary.org${b.key}` : "",
      snippet: Array.isArray(b.subject) && b.subject.length
        ? `Subjects: ${b.subject.slice(0, 5).join(", ")}`
        : "",
    }));
}

router.get("/references", async (req, res) => {
  const q = String(req.query.q || "").trim();
  const kind = String(req.query.kind || "all").toLowerCase();
  if (q.length < 2) {
    res.status(400).json({ error: "Enter at least 2 characters to search credible references." });
    return;
  }

  const jobs: Array<{ key: string; promise: Promise<TutorReference[]> }> = [];
  if (kind === "all" || kind === "articles") {
    jobs.push({ key: "crossref", promise: fetchCrossrefRefs(q) });
    jobs.push({ key: "openalex", promise: fetchOpenAlexRefs(q) });
  }
  if (kind === "all" || kind === "textbooks") {
    jobs.push({ key: "openlibrary", promise: fetchOpenLibraryTextbooks(q) });
  }

  const settled = await Promise.allSettled(jobs.map((j) => j.promise));
  const providerStatus: Record<string, { ok: boolean; count: number; error?: string }> = {};
  const seen = new Set<string>();
  const references: TutorReference[] = [];

  settled.forEach((out, idx) => {
    const key = jobs[idx].key;
    if (out.status === "fulfilled") {
      providerStatus[key] = { ok: true, count: out.value.length };
      for (const ref of out.value) {
        const dedupeKey = ref.doi || ref.title.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 80);
        if (!dedupeKey || seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        references.push(ref);
      }
    } else {
      providerStatus[key] = {
        ok: false,
        count: 0,
        error: out.reason instanceof Error ? out.reason.message : "Unavailable",
      };
    }
  });

  res.json({ query: q, references: references.slice(0, 24), providerStatus });
});

// ======================================================
// 5. CONTEXT-PRESERVING FOLLOW-UP TUTOR CHAT
// ======================================================
const FollowUpSchema = z.object({
  topic: z.string().max(1000),
  discipline: z.string().max(120).default("Interdisciplinary"),
  level: z.enum(["beginner", "intermediate", "university", "advanced"]).default("university"),
  mode: z.string().max(60).default("university"),
  lessonOverview: z.string().max(15000).default(""),
  documentText: z.string().max(50000).optional(),
  activeChapterLabel: z.string().max(200).optional(),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(20000) }))
    .max(24)
    .default([]),
  question: z.string().min(1).max(8000),
});

router.post("/followup", async (req, res) => {
  const parsed = FollowUpSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a follow-up question." });
    return;
  }

  const { topic, discipline, level, mode, lessonOverview, documentText, activeChapterLabel, history, question } =
    parsed.data;

  try {
    const ai = getGeminiClient();

    const systemInstruction = `You are Academic AI's Personal Academic Tutor helping a student deeply master "${topic}" (${discipline}, ${level} level, ${mode} mode).
Preserve full context from the original lesson and conversation history.
${
  documentText?.trim()
    ? `IMPORTANT DOCUMENT GROUNDING: Answer using the uploaded study material whenever applicable. Explicitly cite exact page numbers or section labels (e.g., "[Page 3]" or "[Section 2.1]") in your answer and also list them in the citedPages field. If the uploaded document does not cover a point, clearly say so before explaining from general disciplinary knowledge.`
    : "Explain clearly with step-by-step reasoning, examples, and accurate terminology. Never fabricate DOIs or citations."
}
Format responses cleanly in Markdown.`;

    const contextHeader = [
      lessonOverview ? `Active Lesson Summary:\n${lessonOverview.slice(0, 6000)}` : "",
      activeChapterLabel ? `Focused Document Chapter: ${activeChapterLabel}` : "",
      documentText?.trim()
        ? `Uploaded Study Material Excerpt:\n---\n${documentText.trim().slice(0, 32000)}\n---`
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const currentUserMsg = contextHeader
      ? `${contextHeader}\n\nStudent Question:\n${question}`
      : question;

    const inputPayload =
      history.length > 0
        ? [
            ...history.map((h) => ({
              type: h.role === "user" ? ("user_input" as const) : ("model_output" as const),
              content: [{ type: "text" as const, text: h.content }],
            })),
            {
              type: "user_input" as const,
              content: [{ type: "text" as const, text: currentUserMsg }],
            },
          ]
        : currentUserMsg;

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: inputPayload,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: "medium" },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            answer: { type: "string" },
            citedPages: { type: "string" },
          },
          required: ["answer", "citedPages"],
        },
      },
      store: false,
    });

    const data = JSON.parse(interaction.output_text?.trim() || "{}");
    const answer = String(data.answer || "").trim();
    if (!answer) {
      res.status(502).json({ error: "Tutor returned an empty response. Please retry." });
      return;
    }

    res.json({
      answer,
      citedPages: String(data.citedPages || "").slice(0, 400),
      model: "gemini-helium",
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error("[Tutor /followup]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ======================================================
// 6. GENERATE FLASHCARDS & QUIZZES (LESSON OR DOCUMENT)
// ======================================================
const StudyMaterialsSchema = z.object({
  kind: z.enum(["flashcards", "quiz", "both"]),
  topic: z.string().min(2).max(1000),
  discipline: z.string().max(120).default("Interdisciplinary"),
  level: z.enum(["beginner", "intermediate", "university", "advanced"]).default("university"),
  lessonContext: z.string().max(25000).optional(),
  documentText: z.string().max(40000).optional(),
  chapterLabel: z.string().max(200).optional(),
  count: z.number().int().min(3).max(15).default(6),
});

router.post("/study-materials", async (req, res) => {
  const parsed = StudyMaterialsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid study materials request." });
    return;
  }

  const { kind, topic, discipline, level, lessonContext, documentText, chapterLabel, count } =
    parsed.data;

  try {
    const ai = getGeminiClient();
    const responseSchema = {
      type: "object",
      properties: {
        flashcards: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              front: { type: "string" },
              back: { type: "string" },
              hint: { type: "string" },
              tag: { type: "string" },
            },
            required: ["id", "front", "back", "hint", "tag"],
          },
        },
        quiz: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              type: { type: "string", enum: ["mcq", "short_answer"] },
              question: { type: "string" },
              options: { type: "array", items: { type: "string" } },
              correctAnswer: { type: "string" },
              explanation: { type: "string" },
              topicTag: { type: "string" },
              pageRef: { type: "string" },
            },
            required: [
              "id",
              "type",
              "question",
              "options",
              "correctAnswer",
              "explanation",
              "topicTag",
            ],
          },
        },
      },
      required: ["flashcards", "quiz"],
    };

    const prompt = [
      `Discipline: ${discipline} | Level: ${level} | Topic: ${topic}`,
      chapterLabel ? `Focus Chapter: ${chapterLabel}` : "",
      documentText?.trim()
        ? `SOURCE MATERIAL (anchor questions and pageRef citations strictly in this material):\n---\n${documentText.trim().slice(0, 30000)}\n---`
        : lessonContext
        ? `LESSON CONTEXT:\n---\n${lessonContext.slice(0, 16000)}\n---`
        : "",
      kind === "flashcards"
        ? `Generate ${count} high-yield active-recall flashcards (and return empty array for quiz).`
        : kind === "quiz"
        ? `Generate ${count} rigorous quiz questions mixing multiple-choice (4 distinct options, correctAnswer matching the exact option text) and 1-2 short_answer application questions (empty options array). Return empty array for flashcards.`
        : `Generate ${count} active-recall flashcards AND ${count} quiz questions (mixing MCQ with 4 distinct options matching exact correctAnswer string, plus 2 short_answer conceptual/problem-solving questions).`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: prompt,
      system_instruction:
        "You design university-grade active-recall flashcards and diagnostic assessment quizzes that test understanding, derivations, and application rather than trivia.",
      generation_config: { thinking_level: "medium" },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: responseSchema,
      },
      store: false,
    });

    const data = JSON.parse(interaction.output_text?.trim() || "{}");
    const flashcards = Array.isArray(data.flashcards)
      ? data.flashcards.map((f: Record<string, unknown>, idx: number) => ({
          id: String(f.id || `fc-${Date.now()}-${idx}`),
          front: String(f.front || ""),
          back: String(f.back || ""),
          hint: String(f.hint || ""),
          tag: String(f.tag || discipline).slice(0, 50),
          mastery: "new" as const,
        }))
      : [];
    const quiz = Array.isArray(data.quiz)
      ? data.quiz.map((q: Record<string, unknown>, idx: number) => ({
          id: String(q.id || `qz-${Date.now()}-${idx}`),
          type: q.type === "short_answer" ? ("short_answer" as const) : ("mcq" as const),
          question: String(q.question || ""),
          options: Array.isArray(q.options) ? q.options.map(String) : [],
          correctAnswer: String(q.correctAnswer || ""),
          explanation: String(q.explanation || ""),
          topicTag: String(q.topicTag || "Core Concept").slice(0, 60),
          pageRef: q.pageRef ? String(q.pageRef).slice(0, 40) : undefined,
        }))
      : [];

    res.json({ flashcards, quiz });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error("[Tutor /study-materials]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ======================================================
// 7. EVALUATE ANSWERS & PERSONALIZED RECOMMENDATIONS
// ======================================================
const EvaluateSchema = z.object({
  topic: z.string().max(1000),
  discipline: z.string().max(120).default("Interdisciplinary"),
  level: z.string().max(40).default("university"),
  items: z
    .array(
      z.object({
        id: z.string(),
        type: z.enum(["mcq", "short_answer"]),
        question: z.string().max(4000),
        correctAnswer: z.string().max(4000),
        topicTag: z.string().max(80).default("Core"),
        userAnswer: z.string().max(6000),
      })
    )
    .min(1)
    .max(20),
});

router.post("/evaluate", async (req, res) => {
  const parsed = EvaluateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid evaluation payload." });
    return;
  }

  const { topic, discipline, level, items } = parsed.data;

  try {
    const ai = getGeminiClient();

    const prompt = `Topic: ${topic} (${discipline}, ${level} level)
Grade the student's quiz attempt honestly and constructively:
- For MCQ items, compare userAnswer against correctAnswer strictly (score 100 if correct, 0 if incorrect) and explain any misconception concisely.
- For short_answer items, score 0–100 based on conceptual accuracy, reasoning, and completeness, and give specific rubric feedback.
- Then write personalized learning recommendations identifying which topic tags need review, what specific next exercise or concept to study, and which teaching mode (Simple, Visual, Worked Examples, Exam Prep) would help most.

ITEMS:
${JSON.stringify(items, null, 2)}`;

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: prompt,
      system_instruction:
        "You are a fair, insightful university tutor evaluating student quiz answers and giving actionable personalized study recommendations.",
      generation_config: { thinking_level: "low" },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            evaluations: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  questionId: { type: "string" },
                  isCorrect: { type: "boolean" },
                  score: { type: "number" },
                  feedback: { type: "string" },
                },
                required: ["questionId", "isCorrect", "score", "feedback"],
              },
            },
            recommendations: { type: "string" },
          },
          required: ["evaluations", "recommendations"],
        },
      },
      store: false,
    });

    const data = JSON.parse(interaction.output_text?.trim() || "{}");
    const evals = Array.isArray(data.evaluations)
      ? items.map((item) => {
          const found = data.evaluations.find(
            (e: { questionId?: string }) => e.questionId === item.id
          );
          if (item.type === "mcq") {
            const exact =
              item.userAnswer.trim().toLowerCase() === item.correctAnswer.trim().toLowerCase();
            return {
              questionId: item.id,
              userAnswer: item.userAnswer,
              isCorrect: exact,
              score: exact ? 100 : 0,
              feedback:
                String(found?.feedback || "") ||
                (exact ? "Correct!" : `Correct answer: ${item.correctAnswer}`),
            };
          }
          const score = Math.max(0, Math.min(100, Math.round(Number(found?.score ?? 0))));
          return {
            questionId: item.id,
            userAnswer: item.userAnswer,
            isCorrect: score >= 70,
            score,
            feedback: String(found?.feedback || "Evaluated based on core concept coverage."),
          };
        })
      : [];

    const avg = evals.length
      ? Math.round(evals.reduce((sum, e) => sum + e.score, 0) / evals.length)
      : 0;
    const correctCount = evals.filter((e) => e.isCorrect).length;

    res.json({
      scorePercent: avg,
      correctCount,
      totalCount: evals.length,
      evaluations: evals,
      recommendations: String(data.recommendations || "").slice(0, 7500),
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error("[Tutor /evaluate]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

export default router;
