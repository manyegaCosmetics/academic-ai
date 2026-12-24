import {
  DiscoveredPaper,
  MethodologyType,
  ResearchCitationStyle,
  ResearchSourceRecord,
  parseJsonStringArray,
} from "../types/research";

export interface SourceSummaryPayload {
  id?: string;
  title: string;
  authors: string[];
  year: string;
  journal: string;
  doi: string;
  url: string;
  abstractText: string;
  verificationStatus: "verified_api" | "user_uploaded" | "manual";
}

export function toSourceSummaryPayload(source: ResearchSourceRecord): SourceSummaryPayload {
  return {
    id: source.id,
    title: source.title,
    authors: parseJsonStringArray(source.authorsJson),
    year: source.year,
    journal: source.journal,
    doi: source.doi,
    url: source.url,
    abstractText: source.abstractText,
    verificationStatus: source.verificationStatus,
  };
}

export interface SearchLiteratureResponse {
  query: string;
  papers: DiscoveredPaper[];
  providerStatus: Record<string, { ok: boolean; count: number; error?: string }>;
}

export async function searchAcademicLiterature(params: {
  query: string;
  provider?: "all" | "crossref" | "openalex" | "semantic_scholar";
  yearFrom?: string;
  yearTo?: string;
}): Promise<SearchLiteratureResponse> {
  const qs = new URLSearchParams({
    q: params.query.trim(),
    provider: params.provider || "all",
  });
  if (params.yearFrom) qs.set("yearFrom", params.yearFrom);
  if (params.yearTo) qs.set("yearTo", params.yearTo);

  const resp = await fetch(`/api/research/search?${qs.toString()}`);
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || "Failed to search academic literature.");
  }
  return data as SearchLiteratureResponse;
}

export async function generateResearchAssist(payload: {
  mode:
    | "discover_topics"
    | "refine_topic"
    | "problem_statement"
    | "background"
    | "objectives_questions_hypotheses"
    | "significance_scope";
  discipline: string;
  topic?: string;
  notes?: string;
  methodologyType?: MethodologyType;
  problemStatement?: string;
  objectives?: string;
  sources?: SourceSummaryPayload[];
}): Promise<{ text: string; mode: string; isAiSuggestion: boolean }> {
  const resp = await fetch("/api/research/assist", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || "Unable to generate research foundation suggestion.");
  }
  return data;
}

export async function generateResearchChapter(payload: {
  action: "draft" | "improve" | "expand" | "tighten" | "consistency_check";
  discipline: string;
  projectTitle: string;
  topic?: string;
  citationStyle: ResearchCitationStyle;
  methodologyType: MethodologyType;
  foundation: {
    problemStatement: string;
    background: string;
    objectives: string;
    researchQuestions: string;
    hypotheses: string;
    significance: string;
    scope: string;
  };
  chapterTitle: string;
  sectionType: string;
  currentContent: string;
  instructions?: string;
  otherChaptersOutline: { title: string; sectionType: string; summarySnippet: string }[];
  sources: SourceSummaryPayload[];
  guidelineText?: string;
  guidelineFileData?: string;
  guidelineMimeType?: string;
}): Promise<{ text: string; action: string; isAiSuggestion: boolean }> {
  const resp = await fetch("/api/research/chapter", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || "Unable to generate or refine chapter.");
  }
  return data;
}

export async function analyzeLiterature(payload: {
  mode: "summarize" | "compare_matrix" | "identify_gaps";
  topic: string;
  discipline: string;
  citationStyle: ResearchCitationStyle;
  sources: SourceSummaryPayload[];
  uploadedText?: string;
  fileData?: string;
  mimeType?: string;
  fileName?: string;
}): Promise<{ text: string; mode: string; isAiSuggestion: boolean }> {
  const resp = await fetch("/api/research/literature-analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || "Unable to analyze selected literature.");
  }
  return data;
}

export async function generateMethodologyGuidance(payload: {
  mode: "design_plan" | "sampling" | "questionnaire" | "interview_guide" | "statistical_plan";
  methodologyType: MethodologyType;
  discipline: string;
  topic: string;
  objectives: string;
  researchQuestions: string;
  notes?: string;
  guidelineText?: string;
}): Promise<{ text: string; mode: string; isAiSuggestion: boolean }> {
  const resp = await fetch("/api/research/methodology", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || "Unable to generate methodology guidance.");
  }
  return data;
}

export interface ExtractedPaperMetadata {
  title: string;
  authors: string[];
  year: string;
  journal: string;
  volume: string;
  issue: string;
  pages: string;
  doi: string;
  abstractText: string;
  extractedExcerpt: string;
}

export async function extractUploadedPaper(payload: {
  fileName: string;
  text?: string;
  fileData?: string;
  mimeType?: string;
}): Promise<ExtractedPaperMetadata> {
  const resp = await fetch("/api/research/extract-paper", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || "Could not extract metadata from uploaded paper.");
  }
  return data as ExtractedPaperMetadata;
}
