import { ResearchCitationStyle } from "./research";

export type WritingToolId =
  | "grammar"
  | "spelling"
  | "paraphrase"
  | "restructure"
  | "academic_tone"
  | "proofread"
  | "summarize"
  | "expand"
  | "shorten"
  | "clarity"
  | "terminology";

export type WritingDocumentType =
  | "essay"
  | "report"
  | "dissertation"
  | "proposal"
  | "literature_review"
  | "technical"
  | "professional"
  | "general";

export type WritingTone =
  | "academic"
  | "formal"
  | "technical"
  | "concise"
  | "persuasive"
  | "clear_general";

export interface WritingSuggestion {
  id: string;
  category: string;
  original: string;
  suggested: string;
  reason: string;
  altersMeaning: boolean;
  meaningRiskNote?: string;
  status: "pending" | "accepted" | "rejected";
}

export interface TerminologySuggestion {
  originalTerm: string;
  suggestedTerm: string;
  disciplineNote: string;
  altersPrecision: boolean;
  status: "pending" | "accepted" | "rejected";
}

export interface ReadabilityMetrics {
  wordCount: number;
  characterCount: number;
  sentenceCount: number;
  paragraphCount: number;
  syllableCount: number;
  avgWordsPerSentence: number;
  avgSyllablesPerWord: number;
  fleschReadingEase: number;
  fleschKincaidGrade: number;
  gunningFog: number;
  automatedReadabilityIndex: number;
  readingTimeMinutes: number;
  passiveSentenceCount: number;
  passivePercent: number;
  longSentenceCount: number;
  lexicalDiversityPercent: number;
  readingLevelLabel: string;
}

export interface ConsistencyIssue {
  id: string;
  kind: "spelling_variant" | "contraction" | "citation_mix" | "spacing" | "repetition" | "informal";
  severity: "info" | "warning";
  title: string;
  detail: string;
  examples?: string[];
}

export interface WritingFormattingConfig {
  authorName: string;
  institution: string;
  fontFamily: "Times New Roman" | "Georgia" | "Calibri" | "Arial" | "Garamond";
  fontSizePt: 10 | 11 | 12;
  lineSpacing: 1.0 | 1.15 | 1.5 | 2.0;
  marginInches: 0.75 | 1.0 | 1.25;
  alignment: "left" | "justify";
  includeTitleHeader: boolean;
  includeReferences: boolean;
  includePageNumbers: boolean;
}

export interface WritingDocumentRecord {
  id: string;
  ownerId: string;
  linkedProjectId: string;
  title: string;
  documentType: WritingDocumentType;
  tone: WritingTone;
  citationStyle: ResearchCitationStyle;
  originalText: string;
  revisedText: string;
  outlineText: string;
  suggestionsJson: string;
  formattingJson: string;
  citedSourceIdsJson: string;
  wordCount: number;
  revisionCount: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface WritingRevisionRecord {
  id: string;
  ownerId: string;
  label: string;
  toolUsed: string;
  contentSnapshot: string;
  wordCount: number;
  createdAt: unknown;
}

export const WRITING_LIMITS = {
  titleMax: 200,
  textMax: 120000,
  outlineMax: 40000,
  suggestionsJsonMax: 60000,
  formattingJsonMax: 4000,
  citedIdsJsonMax: 10000,
  revisionLabelMax: 160,
  toolUsedMax: 60,
} as const;

export const DEFAULT_WRITING_FORMATTING: WritingFormattingConfig = {
  authorName: "",
  institution: "",
  fontFamily: "Times New Roman",
  fontSizePt: 12,
  lineSpacing: 1.5,
  marginInches: 1.0,
  alignment: "justify",
  includeTitleHeader: true,
  includeReferences: true,
  includePageNumbers: true,
};

export const DOCUMENT_TYPE_LABELS: Record<WritingDocumentType, string> = {
  essay: "Academic Essay",
  report: "Research / Lab Report",
  dissertation: "Dissertation / Thesis",
  proposal: "Research / Grant Proposal",
  literature_review: "Literature Review",
  technical: "Technical Document",
  professional: "Professional Writing",
  general: "General Writing",
};

export const TONE_LABELS: Record<WritingTone, string> = {
  academic: "Academic & Scholarly",
  formal: "Formal Institutional",
  technical: "Technical & Precise",
  concise: "Concise & Direct",
  persuasive: "Analytical & Persuasive",
  clear_general: "Clear & Accessible",
};

export function parseFormattingJson(json: string): WritingFormattingConfig {
  try {
    return { ...DEFAULT_WRITING_FORMATTING, ...(JSON.parse(json || "{}") as Partial<WritingFormattingConfig>) };
  } catch {
    return { ...DEFAULT_WRITING_FORMATTING };
  }
}

export function parseSuggestionsJson(json: string): WritingSuggestion[] {
  try {
    const arr = JSON.parse(json || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}
