import { Router } from "express";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import type { DiscoveredPaper } from "../src/types/research";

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
  return { status: 500, message: raw || "Unable to complete AI request." };
}

// ======================================================
// HELPERS: ACADEMIC API NORMALIZATION & DEDUPLICATION
// ======================================================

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

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .slice(0, 140);
}

function reconstructOpenAlexAbstract(index: Record<string, number[]> | null | undefined): string {
  if (!index || typeof index !== "object") return "";
  const pairs: { pos: number; word: string }[] = [];
  for (const [word, positions] of Object.entries(index)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (typeof pos === "number" && pos >= 0 && pos < 5000) {
        pairs.push({ pos, word });
      }
    }
  }
  if (pairs.length === 0) return "";
  pairs.sort((a, b) => a.pos - b.pos);
  return pairs.map((p) => p.word).join(" ").trim().slice(0, 8000);
}

function completenessScore(p: DiscoveredPaper): number {
  let score = 0;
  if (p.abstractText) score += 3;
  if (p.doi) score += 2;
  if (p.journal) score += 1;
  if (p.volume || p.pages) score += 1;
  if (p.citationCount !== null) score += 1;
  if (p.authors.length > 0) score += 1;
  return score;
}

function deduplicatePapers(papers: DiscoveredPaper[]): DiscoveredPaper[] {
  const byDoi = new Map<string, DiscoveredPaper>();
  const byTitle = new Map<string, DiscoveredPaper>();
  const result: DiscoveredPaper[] = [];

  for (const paper of papers) {
    if (!paper.title || paper.title.trim().length < 3) continue;
    const doiKey = normalizeDoi(paper.doi);
    const titleKey = normalizeTitleKey(paper.title);

    const existing = (doiKey ? byDoi.get(doiKey) : undefined) || byTitle.get(titleKey);
    if (!existing) {
      const normalized = { ...paper, doi: doiKey };
      result.push(normalized);
      if (doiKey) byDoi.set(doiKey, normalized);
      if (titleKey) byTitle.set(titleKey, normalized);
    } else if (completenessScore(paper) > completenessScore(existing)) {
      const merged: DiscoveredPaper = {
        ...existing,
        abstractText: existing.abstractText || paper.abstractText,
        journal: existing.journal || paper.journal,
        volume: existing.volume || paper.volume,
        issue: existing.issue || paper.issue,
        pages: existing.pages || paper.pages,
        doi: existing.doi || doiKey,
        url: existing.url || paper.url,
        year: existing.year || paper.year,
        authors: existing.authors.length > 0 ? existing.authors : paper.authors,
        citationCount:
          existing.citationCount !== null ? existing.citationCount : paper.citationCount,
      };
      const idx = result.indexOf(existing);
      if (idx >= 0) result[idx] = merged;
      if (merged.doi) byDoi.set(merged.doi, merged);
      if (titleKey) byTitle.set(titleKey, merged);
    } else {
      // Fill missing abstract/doi even if existing scored higher
      if (!existing.abstractText && paper.abstractText) existing.abstractText = paper.abstractText;
      if (!existing.doi && doiKey) existing.doi = doiKey;
      if (!existing.journal && paper.journal) existing.journal = paper.journal;
      if (existing.citationCount === null && paper.citationCount !== null) {
        existing.citationCount = paper.citationCount;
      }
    }
  }

  return result;
}

async function fetchCrossref(
  query: string,
  yearFrom?: string,
  yearTo?: string
): Promise<DiscoveredPaper[]> {
  const params = new URLSearchParams({
    query,
    rows: "12",
    mailto: "academic-ai@example.edu",
  });
  const filters: string[] = [];
  if (yearFrom && /^\d{4}$/.test(yearFrom)) filters.push(`from-pub-date:${yearFrom}`);
  if (yearTo && /^\d{4}$/.test(yearTo)) filters.push(`until-pub-date:${yearTo}`);
  if (filters.length > 0) params.set("filter", filters.join(","));

  const url = `https://api.crossref.org/works?${params.toString()}`;
  const resp = await fetch(url, {
    headers: { "User-Agent": "AcademicAI/1.0 (mailto:academic-ai@example.edu)" },
    signal: AbortSignal.timeout(15000),
  });
  if (!resp.ok) {
    throw new Error(`Crossref returned HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    message?: {
      items?: Array<{
        DOI?: string;
        URL?: string;
        title?: string[];
        author?: Array<{ given?: string; family?: string; name?: string }>;
        issued?: { "date-parts"?: number[][] };
        published?: { "date-parts"?: number[][] };
        "container-title"?: string[];
        volume?: string;
        issue?: string;
        page?: string;
        abstract?: string;
        "is-referenced-by-count"?: number;
      }>;
    };
  };

  const items = data.message?.items || [];
  return items
    .filter((item) => Array.isArray(item.title) && item.title[0])
    .map((item) => {
      const authors = (item.author || [])
        .map((a) => {
          if (a.name) return a.name.trim();
          return [a.given, a.family].filter(Boolean).join(" ").trim();
        })
        .filter(Boolean);
      const yearPart =
        item.issued?.["date-parts"]?.[0]?.[0] || item.published?.["date-parts"]?.[0]?.[0];
      const doi = normalizeDoi(item.DOI);
      return {
        externalId: doi || item.URL || item.title![0],
        provider: "crossref" as const,
        title: stripMarkup(item.title![0]),
        authors,
        year: yearPart ? String(yearPart) : "",
        journal: stripMarkup(item["container-title"]?.[0] || ""),
        volume: item.volume || "",
        issue: item.issue || "",
        pages: item.page || "",
        doi,
        url: item.URL || (doi ? `https://doi.org/${doi}` : ""),
        abstractText: stripMarkup(item.abstract).slice(0, 8000),
        citationCount:
          typeof item["is-referenced-by-count"] === "number"
            ? item["is-referenced-by-count"]
            : null,
      };
    });
}

async function fetchOpenAlex(
  query: string,
  yearFrom?: string,
  yearTo?: string
): Promise<DiscoveredPaper[]> {
  const params = new URLSearchParams({
    search: query,
    "per-page": "12",
    mailto: "academic-ai@example.edu",
  });
  if (yearFrom || yearTo) {
    const from = yearFrom && /^\d{4}$/.test(yearFrom) ? yearFrom : "1900";
    const to = yearTo && /^\d{4}$/.test(yearTo) ? yearTo : String(new Date().getFullYear() + 1);
    params.set("filter", `publication_year:${from}-${to}`);
  }

  const url = `https://api.openalex.org/works?${params.toString()}`;
  const resp = await fetch(url, {
    headers: { "User-Agent": "AcademicAI/1.0 (mailto:academic-ai@example.edu)" },
    signal: AbortSignal.timeout(12000),
  });
  if (resp.status === 429) {
    throw new Error("OpenAlex rate-limited (429). Try retrying shortly or filter to Crossref.");
  }
  if (!resp.ok) {
    throw new Error(`OpenAlex returned HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    results?: Array<{
      id?: string;
      doi?: string;
      title?: string;
      display_name?: string;
      publication_year?: number;
      cited_by_count?: number;
      authorships?: Array<{ author?: { display_name?: string } }>;
      primary_location?: {
        landing_page_url?: string;
        source?: { display_name?: string };
      };
      biblio?: {
        volume?: string;
        issue?: string;
        first_page?: string;
        last_page?: string;
      };
      abstract_inverted_index?: Record<string, number[]> | null;
    }>;
  };

  const results = data.results || [];
  return results
    .filter((w) => w.title || w.display_name)
    .map((w) => {
      const doi = normalizeDoi(w.doi);
      const firstPage = w.biblio?.first_page || "";
      const lastPage = w.biblio?.last_page || "";
      const pages =
        firstPage && lastPage && firstPage !== lastPage
          ? `${firstPage}-${lastPage}`
          : firstPage || lastPage;
      const landingUrl = w.primary_location?.landing_page_url || "";
      return {
        externalId: w.id || doi || w.title || w.display_name || "",
        provider: "openalex" as const,
        title: stripMarkup(w.title || w.display_name || ""),
        authors: (w.authorships || [])
          .map((a) => a.author?.display_name?.trim() || "")
          .filter(Boolean),
        year: w.publication_year ? String(w.publication_year) : "",
        journal: stripMarkup(w.primary_location?.source?.display_name || ""),
        volume: w.biblio?.volume || "",
        issue: w.biblio?.issue || "",
        pages,
        doi,
        url: doi ? `https://doi.org/${doi}` : landingUrl || w.id || "",
        abstractText: reconstructOpenAlexAbstract(w.abstract_inverted_index),
        citationCount: typeof w.cited_by_count === "number" ? w.cited_by_count : null,
      };
    });
}

async function fetchSemanticScholar(
  query: string,
  yearFrom?: string,
  yearTo?: string
): Promise<DiscoveredPaper[]> {
  const params = new URLSearchParams({
    query,
    limit: "12",
    fields: "title,authors,year,venue,externalIds,url,abstract,citationCount",
  });
  if (yearFrom || yearTo) {
    const from = yearFrom && /^\d{4}$/.test(yearFrom) ? yearFrom : "";
    const to = yearTo && /^\d{4}$/.test(yearTo) ? yearTo : "";
    params.set("year", `${from}-${to}`);
  }

  const headers: Record<string, string> = {
    "User-Agent": "AcademicAI/1.0",
  };
  const apiKey = process.env.SEMANTIC_SCHOLAR_API_KEY;
  if (apiKey) {
    headers["x-api-key"] = apiKey;
  }

  const url = `https://api.semanticscholar.org/graph/v1/paper/search?${params.toString()}`;
  const resp = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(10000),
  });
  if (resp.status === 429) {
    throw new Error(
      "Semantic Scholar rate-limited (429). Optional: add SEMANTIC_SCHOLAR_API_KEY for higher limits."
    );
  }
  if (!resp.ok) {
    throw new Error(`Semantic Scholar returned HTTP ${resp.status}`);
  }

  const data = (await resp.json()) as {
    data?: Array<{
      paperId?: string;
      title?: string;
      authors?: Array<{ name?: string }>;
      year?: number;
      venue?: string;
      externalIds?: { DOI?: string; ArXiv?: string };
      url?: string;
      abstract?: string;
      citationCount?: number;
    }>;
  };

  return (data.data || [])
    .filter((p) => p.title)
    .map((p) => {
      const doi = normalizeDoi(p.externalIds?.DOI);
      return {
        externalId: p.paperId || doi || p.title!,
        provider: "semantic_scholar" as const,
        title: stripMarkup(p.title!),
        authors: (p.authors || []).map((a) => a.name?.trim() || "").filter(Boolean),
        year: p.year ? String(p.year) : "",
        journal: stripMarkup(p.venue || ""),
        volume: "",
        issue: "",
        pages: "",
        doi,
        url: doi ? `https://doi.org/${doi}` : p.url || "",
        abstractText: stripMarkup(p.abstract).slice(0, 8000),
        citationCount: typeof p.citationCount === "number" ? p.citationCount : null,
      };
    });
}

// ======================================================
// 1. LIVE SCHOLARLY SEARCH (CROSSREF, OPENALEX, S2)
// ======================================================
router.get("/search", async (req, res) => {
  const q = String(req.query.q || "").trim();
  const provider = String(req.query.provider || "all").toLowerCase();
  const yearFrom = String(req.query.yearFrom || "").trim();
  const yearTo = String(req.query.yearTo || "").trim();

  if (q.length < 2) {
    res.status(400).json({ error: "Enter at least 2 characters to search academic literature." });
    return;
  }

  const targets: Array<"crossref" | "openalex" | "semantic_scholar"> =
    provider === "crossref"
      ? ["crossref"]
      : provider === "openalex"
      ? ["openalex"]
      : provider === "semantic_scholar"
      ? ["semantic_scholar"]
      : ["crossref", "openalex", "semantic_scholar"];

  const tasks = targets.map((target) => {
    if (target === "crossref") return fetchCrossref(q, yearFrom, yearTo);
    if (target === "openalex") return fetchOpenAlex(q, yearFrom, yearTo);
    return fetchSemanticScholar(q, yearFrom, yearTo);
  });

  const settled = await Promise.allSettled(tasks);
  const providerStatus: Record<string, { ok: boolean; count: number; error?: string }> = {};
  const combined: DiscoveredPaper[] = [];

  settled.forEach((outcome, idx) => {
    const key = targets[idx];
    if (outcome.status === "fulfilled") {
      providerStatus[key] = { ok: true, count: outcome.value.length };
      combined.push(...outcome.value);
    } else {
      providerStatus[key] = {
        ok: false,
        count: 0,
        error: outcome.reason instanceof Error ? outcome.reason.message : "Request failed",
      };
    }
  });

  const papers = deduplicatePapers(combined).sort(
    (a, b) => (b.citationCount || 0) - (a.citationCount || 0)
  );

  res.json({
    query: q,
    papers,
    providerStatus,
  });
});

// ======================================================
// SHARED ANTI-FABRICATION SCHEMAS & HELPERS
// ======================================================

const SourceSummarySchema = z.object({
  id: z.string().max(120).optional(),
  title: z.string().max(500),
  authors: z.array(z.string().max(200)).max(30).default([]),
  year: z.string().max(20).default(""),
  journal: z.string().max(300).default(""),
  doi: z.string().max(200).default(""),
  url: z.string().max(600).default(""),
  abstractText: z.string().max(12000).default(""),
  verificationStatus: z.enum(["verified_api", "user_uploaded", "manual"]).default("manual"),
});

function formatSourcesBlock(sources: Array<z.infer<typeof SourceSummarySchema>>): string {
  if (sources.length === 0) {
    return "NO SAVED SOURCES PROVIDED. Do NOT invent or fabricate any citations, author names, years, journal titles, or DOIs. Instead insert explicit placeholders like `[Citation needed: search for peer-reviewed studies on ...]` wherever scholarly support is required.";
  }
  return sources
    .map((s, idx) => {
      const authors = s.authors.length > 0 ? s.authors.join(", ") : "Unknown author";
      const statusLabel =
        s.verificationStatus === "verified_api"
          ? "VERIFIED API RECORD"
          : s.verificationStatus === "user_uploaded"
          ? "USER UPLOADED DOCUMENT"
          : "MANUAL ENTRY";
      return [
        `[${idx + 1}] (${statusLabel})`,
        `Title: ${s.title}`,
        `Authors: ${authors} (${s.year || "n.d."})`,
        s.journal ? `Venue: ${s.journal}` : "",
        s.doi ? `DOI: ${s.doi}` : "",
        s.abstractText ? `Abstract/Excerpt: ${s.abstractText.slice(0, 2000)}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n---\n\n");
}

const ANTI_FABRICATION_RULE = `STRICT ACADEMIC INTEGRITY RULE:
- NEVER fabricate, guess, or invent academic references, author names, publication years, journal names, volume/page numbers, DOIs, URLs, p-values, sample measurements, or empirical findings.
- ONLY cite sources explicitly supplied in the "SAVED & VERIFIED SOURCES" block.
- When additional scholarly support or empirical evidence is needed beyond the provided sources, write a clear marker such as \`[Citation needed: verify peer-reviewed study on <topic>]\` or \`[Insert verified study result here]\`.
- Clearly frame any AI-suggested topics, hypotheses, research gaps, or draft text as scholarly suggestions to be verified by the researcher.`;

// ======================================================
// 2. FOUNDATION & TOPIC ASSISTANT
// ======================================================
const AssistSchema = z.object({
  mode: z.enum([
    "discover_topics",
    "refine_topic",
    "problem_statement",
    "background",
    "objectives_questions_hypotheses",
    "significance_scope",
  ]),
  discipline: z.string().max(120),
  topic: z.string().max(500).default(""),
  notes: z.string().max(8000).default(""),
  methodologyType: z.string().max(40).default("mixed"),
  problemStatement: z.string().max(10000).default(""),
  objectives: z.string().max(10000).default(""),
  sources: z.array(SourceSummarySchema).max(20).default([]),
});

router.post("/assist", async (req, res) => {
  const parsed = AssistSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid research assistant payload." });
    return;
  }

  const { mode, discipline, topic, notes, methodologyType, problemStatement, objectives, sources } =
    parsed.data;

  try {
    const ai = getGeminiClient();

    const modeInstructions: Record<typeof mode, string> = {
      discover_topics: `Propose 5 original, researchable, university-grade research topics within ${discipline}. For each topic provide:
- Working Title
- Rationale & Relevance
- Suggested Methodology (${methodologyType} or best fit)
- Recommended database search query string (for Crossref/OpenAlex/Semantic Scholar) to find real peer-reviewed literature.
Do NOT cite fake papers or fabricated statistics.`,
      refine_topic: `Refine the candidate research topic into a crisp, focused, publishable academic title and 2 tighter alternative angles. Identify: Core Variables/Constructs, Target Context/Population, Narrowed Scope, and Feasibility Considerations. Include suggested database search keywords.`,
      problem_statement: `Draft a rigorous academic Statement of the Problem explaining the ideal/expected state, the current gap or tension, concrete consequences of leaving it unaddressed, and how the study investigates it. Clearly separate any unverified factual claims with \`[Verify data/citation]\` markers.`,
      background: `Draft a structured Background of the Study moving from broad global/disciplinary context to narrower sectoral context and finally the immediate study focus. Reference ONLY the provided saved sources if any exist; use \`[Citation needed: ...]\` markers elsewhere.`,
      objectives_questions_hypotheses: `Formulate:
1. One General/Main Objective and 3–4 SMART Specific Objectives.
2. Directly aligned Research Questions (one-to-one with objectives).
3. Testable Null (H₀) and Alternative (H₁) Hypotheses (if quantitative/mixed/experimental) OR guiding analytical propositions (if qualitative/systematic review).`,
      significance_scope: `Draft two clearly labeled sections:
- **Significance of the Study** (theoretical contribution, practical/industry impact, policy value, and future researchers).
- **Scope and Delimitations** (content/thematic scope, geographical/institutional boundary, temporal scope, methodological boundary, and explicit delimitations).`,
    };

    const prompt = [
      `Discipline: ${discipline}`,
      `Proposed/Active Topic: ${topic || "(Not yet set — propose options)"}`,
      `Methodology Preference: ${methodologyType}`,
      problemStatement ? `Existing Problem Statement:\n${problemStatement.slice(0, 3000)}` : "",
      objectives ? `Existing Objectives:\n${objectives.slice(0, 3000)}` : "",
      notes ? `Researcher Notes / Context:\n${notes}` : "",
      `\nSAVED & VERIFIED SOURCES:\n${formatSourcesBlock(sources)}`,
      `\nTask:\n${modeInstructions[mode]}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: prompt,
      system_instruction: `You are Academic AI's Research Foundation Advisor supporting graduate and undergraduate scholars across all disciplines.\n\n${ANTI_FABRICATION_RULE}`,
      generation_config: { thinking_level: "medium" },
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({ error: "AI returned an empty suggestion. Please retry." });
      return;
    }

    res.json({
      text,
      mode,
      isAiSuggestion: true,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error("[Research /assist]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ======================================================
// 3. CHAPTER DRAFTING, IMPROVEMENT & CONSISTENCY CHECK
// ======================================================
const ChapterRequestSchema = z.object({
  action: z.enum(["draft", "improve", "expand", "tighten", "consistency_check"]),
  discipline: z.string().max(120),
  projectTitle: z.string().max(300),
  topic: z.string().max(500).default(""),
  citationStyle: z.string().max(40).default("APA 7"),
  methodologyType: z.string().max(40).default("mixed"),
  foundation: z
    .object({
      problemStatement: z.string().max(12000).default(""),
      background: z.string().max(12000).default(""),
      objectives: z.string().max(10000).default(""),
      researchQuestions: z.string().max(10000).default(""),
      hypotheses: z.string().max(10000).default(""),
      significance: z.string().max(10000).default(""),
      scope: z.string().max(10000).default(""),
    })
    .default({
      problemStatement: "",
      background: "",
      objectives: "",
      researchQuestions: "",
      hypotheses: "",
      significance: "",
      scope: "",
    }),
  chapterTitle: z.string().max(220),
  sectionType: z.string().max(60),
  currentContent: z.string().max(100000).default(""),
  instructions: z.string().max(5000).default(""),
  otherChaptersOutline: z
    .array(
      z.object({
        title: z.string().max(220),
        sectionType: z.string().max(60),
        summarySnippet: z.string().max(600),
      })
    )
    .max(20)
    .default([]),
  sources: z.array(SourceSummarySchema).max(30).default([]),
  guidelineText: z.string().max(20000).optional(),
  guidelineFileData: z.string().max(16_000_000).optional(),
  guidelineMimeType: z.string().max(100).optional(),
});

router.post("/chapter", async (req, res) => {
  const parsed = ChapterRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid chapter generation payload." });
    return;
  }

  const data = parsed.data;
  try {
    const ai = getGeminiClient();

    const actionPrompts: Record<typeof data.action, string> = {
      draft: `Write a well-structured, publication-grade academic draft for "${data.chapterTitle}" (${data.sectionType}) aligned tightly with the project's objectives, questions, methodology, and chapter outline. Use clear subheadings (Markdown ## / ###). Cite ONLY verified sources from the list in ${data.citationStyle} format; use \`[Citation needed: ...]\` wherever further empirical evidence is required.`,
      improve: `Revise and elevate the existing draft of "${data.chapterTitle}" for scholarly tone, logical cohesion, argument clarity, precision, and ${data.citationStyle} citation consistency. Preserve all real factual claims and verified citations; flag any unsupported claims instead of inventing facts.`,
      expand: `Substantially deepen and expand "${data.chapterTitle}" with richer theoretical nuance, structured subsections, analytical transitions, and clearer linkage to the study's research questions and methodology. Do NOT invent fake statistics or references.`,
      tighten: `Edit "${data.chapterTitle}" for concise, high-impact academic prose, removing redundancy and passive wordiness while preserving every substantive argument and verified citation.`,
      consistency_check: `Audit "${data.chapterTitle}" against the project foundation and other chapter summaries. Return a structured review covering:
1. Alignment with Problem Statement, Objectives & Research Questions
2. Terminological & Methodological Consistency across chapters
3. Citation Integrity check (flag any unsupported claims or missing citations)
4. Specific actionable revisions prioritized by impact.`,
    };

    const outlineBlock = data.otherChaptersOutline.length
      ? data.otherChaptersOutline
          .map((c) => `- ${c.title} (${c.sectionType}): ${c.summarySnippet || "(empty)"}`)
          .join("\n")
      : "(No other chapters drafted yet)";

    const promptText = [
      `Project Title: ${data.projectTitle}`,
      `Discipline: ${data.discipline} | Methodology: ${data.methodologyType} | Citation Style: ${data.citationStyle}`,
      data.topic ? `Topic Focus: ${data.topic}` : "",
      `--- PROJECT FOUNDATION ---`,
      data.foundation.problemStatement ? `Problem Statement:\n${data.foundation.problemStatement}` : "",
      data.foundation.objectives ? `Objectives:\n${data.foundation.objectives}` : "",
      data.foundation.researchQuestions ? `Research Questions:\n${data.foundation.researchQuestions}` : "",
      data.foundation.hypotheses ? `Hypotheses:\n${data.foundation.hypotheses}` : "",
      data.foundation.scope ? `Scope:\n${data.foundation.scope}` : "",
      `--- OTHER CHAPTERS OUTLINE ---\n${outlineBlock}`,
      `--- SAVED & VERIFIED SOURCES (${data.sources.length}) ---\n${formatSourcesBlock(data.sources)}`,
      data.guidelineText ? `--- INSTITUTIONAL FORMATTING GUIDELINES ---\n${data.guidelineText}` : "",
      data.currentContent
        ? `--- CURRENT CHAPTER CONTENT ---\n${data.currentContent.slice(0, 40000)}`
        : "",
      data.instructions ? `--- AUTHOR INSTRUCTIONS ---\n${data.instructions}` : "",
      `--- TASK ---\n${actionPrompts[data.action]}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    let input: unknown = promptText;
    if (data.guidelineFileData && data.guidelineMimeType) {
      const isPdf = data.guidelineMimeType === "application/pdf";
      const isImage = data.guidelineMimeType.startsWith("image/");
      if (isPdf || isImage) {
        input = [
          {
            type: isPdf ? "document" : "image",
            mime_type: data.guidelineMimeType,
            data: data.guidelineFileData,
          },
          { type: "text", text: promptText },
        ];
      }
    }

    const systemInstruction = `You are Academic AI's Research Writing Editor — a senior academic thesis supervisor and peer reviewer.
Maintain absolute structural alignment across chapters of the research project.
Write in formal academic register without meta-commentary about being an AI.

${ANTI_FABRICATION_RULE}`;

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: input as Parameters<typeof ai.interactions.create>[0]["input"],
      system_instruction: systemInstruction,
      generation_config: {
        thinking_level: data.action === "tighten" ? "low" : "medium",
      },
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({ error: "AI returned empty chapter content. Please try again." });
      return;
    }

    res.json({
      text,
      action: data.action,
      isAiSuggestion: true,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error("[Research /chapter]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ======================================================
// 4. LITERATURE ANALYSIS (SUMMARIZE, COMPARE, GAPS)
// ======================================================
const LiteratureAnalyzeSchema = z.object({
  mode: z.enum(["summarize", "compare_matrix", "identify_gaps"]),
  topic: z.string().max(500).default(""),
  discipline: z.string().max(120).default("Interdisciplinary"),
  citationStyle: z.string().max(40).default("APA 7"),
  sources: z.array(SourceSummarySchema).max(25).default([]),
  uploadedText: z.string().max(60000).optional(),
  fileData: z.string().max(16_000_000).optional(),
  mimeType: z.string().max(100).optional(),
  fileName: z.string().max(200).optional(),
});

router.post("/literature-analyze", async (req, res) => {
  const parsed = LiteratureAnalyzeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid literature analysis request." });
    return;
  }

  const { mode, topic, discipline, citationStyle, sources, uploadedText, fileData, mimeType, fileName } =
    parsed.data;

  if (sources.length === 0 && !uploadedText?.trim() && !fileData) {
    res.status(400).json({
      error: "Select at least one saved source or upload a paper to analyze.",
    });
    return;
  }

  try {
    const ai = getGeminiClient();

    const modeInstructions: Record<typeof mode, string> = {
      summarize: `Produce a structured scholarly summary for each supplied paper/document covering:
- **Bibliographic Reference** (only fields actually supplied)
- **Research Objective & Core Argument**
- **Methodology / Study Design** (explicitly write "Not stated in provided abstract/excerpt" if missing)
- **Key Findings** (strictly from supplied text)
- **Limitations & Relevance** to the user's topic.`,
      compare_matrix: `Build a rigorous Markdown Literature Comparison Matrix comparing the provided studies across columns:
| Study (Author, Year) | Focus / Objective | Methodology | Key Findings (from source) | Limitations / Unresolved Question |
Follow the table with a concise **Thematic Synthesis** highlighting agreements, contradictions, and methodological patterns across the supplied papers ONLY. Never fill missing details with guesses — mark them "Not reported in abstract".`,
      identify_gaps: `Analyze the supplied scholarly sources strictly to identify **defensible research gaps** across:
1. Empirical / Evidentiary Gaps
2. Methodological Gaps
3. Contextual / Population / Geographical Gaps
4. Theoretical / Conceptual Gaps
For each gap, explain which supplied studies point to it, suggest how the researcher's project could address it, and list recommended search queries for Crossref/OpenAlex/Semantic Scholar to confirm the gap hasn't already been closed.`,
    };

    const promptText = [
      `Discipline: ${discipline} | Citation Style: ${citationStyle}`,
      topic ? `Research Topic: ${topic}` : "",
      sources.length > 0 ? `SAVED & VERIFIED SOURCES:\n${formatSourcesBlock(sources)}` : "",
      uploadedText?.trim()
        ? `UPLOADED PAPER TEXT (${fileName || "document"}):\n${uploadedText.trim().slice(0, 40000)}`
        : "",
      `\nTASK:\n${modeInstructions[mode]}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    let input: unknown = promptText;
    if (fileData && mimeType) {
      const isPdf = mimeType === "application/pdf";
      const isImage = mimeType.startsWith("image/");
      if (isPdf || isImage) {
        input = [
          {
            type: isPdf ? "document" : "image",
            mime_type: mimeType,
            data: fileData,
          },
          { type: "text", text: promptText },
        ];
      }
    }

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: input as Parameters<typeof ai.interactions.create>[0]["input"],
      system_instruction: `You are Academic AI's Systematic Literature Review Analyst.
Analyze ONLY the exact bibliographic records, abstracts, and uploaded document text provided. If a paper's abstract is missing or omits methodology/sample size, explicitly state "Not stated in provided record".

${ANTI_FABRICATION_RULE}`,
      generation_config: { thinking_level: "medium" },
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({ error: "AI returned an empty literature analysis." });
      return;
    }

    res.json({
      text,
      mode,
      isAiSuggestion: true,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error("[Research /literature-analyze]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ======================================================
// 5. METHODOLOGY LAB
// ======================================================
const MethodologySchema = z.object({
  mode: z.enum([
    "design_plan",
    "sampling",
    "questionnaire",
    "interview_guide",
    "statistical_plan",
  ]),
  methodologyType: z.enum([
    "quantitative",
    "qualitative",
    "mixed",
    "experimental",
    "systematic_review",
  ]),
  discipline: z.string().max(120),
  topic: z.string().max(500).default(""),
  objectives: z.string().max(10000).default(""),
  researchQuestions: z.string().max(10000).default(""),
  notes: z.string().max(15000).default(""),
  guidelineText: z.string().max(20000).optional(),
});

router.post("/methodology", async (req, res) => {
  const parsed = MethodologySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid methodology request payload." });
    return;
  }

  const { mode, methodologyType, discipline, topic, objectives, researchQuestions, notes, guidelineText } =
    parsed.data;

  try {
    const ai = getGeminiClient();

    const taskPrompts: Record<typeof mode, string> = {
      design_plan: `Design a comprehensive **Chapter Three: Research Methodology** blueprint tailored to a **${methodologyType}** study. Cover: Research Philosophy/Paradigm, Research Design & Justification, Target Population, Unit of Analysis, Data Collection Procedures, Validity & Reliability (or Trustworthiness for qualitative), Ethical Considerations (consent, anonymity, IRB), and Methodological Limitations.`,
      sampling: `Develop a rigorous **Sampling Strategy** appropriate for a **${methodologyType}** study. Cover: Sampling Frame, Probability vs Non-Probability Technique Justification, Sample Size Determination formula/logic (e.g., Cochran, Yamane, G*Power parameters, or saturation criteria — clearly explain formulas without inventing final numbers unless parameters are provided), Inclusion/Exclusion Criteria, and Bias Mitigation.`,
      questionnaire: `Draft a structured, validated-style **Survey Questionnaire** mapped directly to each research objective/construct. Include: Demographic section (brief, respectful), Construct-grouped Likert/closed-ended items with explicit scale anchors (e.g., 1 = Strongly Disagree to 5 = Strongly Agree), 2–3 optional open-ended items, Pilot-testing & Cronbach's alpha plan. Clearly note items should be reviewed/validated with a supervisor before deployment.`,
      interview_guide: `Draft a semi-structured **Interview / Focus Group Protocol** aligned with the research questions. Include: Opening script & informed consent prompt, Warm-up question, 8–10 Core open-ended questions with follow-up probes, Closing question, and Reflexive field-note checklist.`,
      statistical_plan: `Produce a complete **Data Analysis & Statistical Plan** for a **${methodologyType}** study. Map each Research Question / Hypothesis to: Data Cleaning & Screening checks, Descriptive Statistics, Assumption Tests (normality, homoscedasticity, multicollinearity, etc.), Primary Inferential Test or Qualitative Coding Approach (e.g., thematic/IPA), Effect Size & Significance Thresholds (e.g., α = 0.05), and Software Workflow notes (SPSS/R/Python/MATLAB/NVivo).`,
    };

    const prompt = [
      `Discipline: ${discipline} | Methodology Type: ${methodologyType}`,
      topic ? `Topic: ${topic}` : "",
      objectives ? `Research Objectives:\n${objectives}` : "",
      researchQuestions ? `Research Questions:\n${researchQuestions}` : "",
      notes ? `Specific Context / Dataset Summary / Population Notes:\n${notes}` : "",
      guidelineText ? `Institutional Guidelines:\n${guidelineText}` : "",
      `\nTASK:\n${taskPrompts[mode]}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: prompt,
      system_instruction: `You are Academic AI's Research Methodologist specializing in quantitative, qualitative, mixed-methods, experimental, and PRISMA systematic review designs.\n\n${ANTI_FABRICATION_RULE}`,
      generation_config: { thinking_level: "medium" },
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({ error: "AI returned empty methodology guidance." });
      return;
    }

    res.json({
      text,
      mode,
      isAiSuggestion: true,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error("[Research /methodology]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ======================================================
// 6. EXTRACT UPLOADED PAPER / GUIDELINE METADATA
// ======================================================
const ExtractPaperSchema = z.object({
  fileName: z.string().max(200),
  text: z.string().max(150000).optional(),
  fileData: z.string().max(16_000_000).optional(),
  mimeType: z.string().max(100).optional(),
});

router.post("/extract-paper", async (req, res) => {
  const parsed = ExtractPaperSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid document extraction payload." });
    return;
  }

  const { fileName, text, fileData, mimeType } = parsed.data;
  if (!text?.trim() && !fileData) {
    res.status(400).json({ error: "Provide document text or a supported PDF/image file." });
    return;
  }

  try {
    const ai = getGeminiClient();

    const responseSchema = {
      type: "object",
      properties: {
        title: { type: "string" },
        authors: { type: "array", items: { type: "string" } },
        year: { type: "string" },
        journal: { type: "string" },
        volume: { type: "string" },
        issue: { type: "string" },
        pages: { type: "string" },
        doi: { type: "string" },
        abstractText: { type: "string" },
        extractedExcerpt: { type: "string" },
      },
      required: ["title", "authors", "year", "journal", "doi", "abstractText", "extractedExcerpt"],
    };

    const userPrompt = `Filename: ${fileName}\nExtract bibliographic metadata ONLY if explicitly visible inside this uploaded document (leave missing fields empty string ""; NEVER invent DOIs, authors, or years). Also extract the abstract or key opening text excerpt (up to 6000 chars).`;

    let input: unknown;
    if (fileData && mimeType) {
      const isPdf = mimeType === "application/pdf";
      const isImage = mimeType.startsWith("image/");
      if (!isPdf && !isImage) {
        res.status(400).json({ error: `Unsupported binary MIME type: ${mimeType}` });
        return;
      }
      input = [
        { type: isPdf ? "document" : "image", mime_type: mimeType, data: fileData },
        { type: "text", text: userPrompt },
      ];
    } else {
      input = `${userPrompt}\n\n---\n${text?.trim().slice(0, 60000) || ""}\n---`;
    }

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: input as Parameters<typeof ai.interactions.create>[0]["input"],
      system_instruction:
        "You extract exact bibliographic metadata and text excerpts from user-uploaded academic papers. Return empty strings for any field not explicitly present in the document. Never fabricate metadata.",
      generation_config: { thinking_level: "low" },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: responseSchema,
      },
      store: false,
    });

    const meta = JSON.parse(interaction.output_text?.trim() || "{}");
    res.json({
      title: String(meta.title || fileName.replace(/\.[^.]+$/, "")).slice(0, 400),
      authors: Array.isArray(meta.authors)
        ? meta.authors.map((a: unknown) => String(a).trim()).filter(Boolean).slice(0, 25)
        : [],
      year: String(meta.year || "").slice(0, 20),
      journal: String(meta.journal || "").slice(0, 240),
      volume: String(meta.volume || "").slice(0, 40),
      issue: String(meta.issue || "").slice(0, 40),
      pages: String(meta.pages || "").slice(0, 60),
      doi: normalizeDoi(meta.doi || "").slice(0, 180),
      abstractText: String(meta.abstractText || "").slice(0, 12000),
      extractedExcerpt: String(meta.extractedExcerpt || text?.slice(0, 6000) || "").slice(0, 12000),
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error("[Research /extract-paper]", err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

export default router;
