export type ResearchCitationStyle =
  | "APA 7"
  | "Harvard"
  | "MLA 9"
  | "Chicago"
  | "IEEE"
  | "Vancouver"
  | "Turabian"
  | "AMA";

export type MethodologyType =
  | "quantitative"
  | "qualitative"
  | "mixed"
  | "experimental"
  | "systematic_review";

export type ResearchStatus = "planning" | "drafting" | "review" | "completed";

export type ChapterSectionType =
  | "abstract"
  | "introduction"
  | "literature_review"
  | "methodology"
  | "results"
  | "conclusion"
  | "appendix"
  | "custom";

export type SourceVerificationStatus = "verified_api" | "user_uploaded" | "manual";

export type SourceProvider =
  | "crossref"
  | "openalex"
  | "semantic_scholar"
  | "upload"
  | "manual";

export interface UniversityFormattingTemplate {
  presetId: string;
  institution: string;
  faculty: string;
  department: string;
  degree: string;
  authorName: string;
  studentId: string;
  supervisorName: string;
  submissionDate: string;
  marginTopInches: number;
  marginBottomInches: number;
  marginLeftInches: number;
  marginRightInches: number;
  lineSpacing: 1.0 | 1.15 | 1.5 | 2.0;
  fontFamily: "Times New Roman" | "Georgia" | "Arial" | "Calibri" | "Garamond";
  fontSizePt: 10 | 11 | 12;
  headingStyle: "numbered" | "apa_bold" | "uppercase";
  includeTitlePage: boolean;
  includeToc: boolean;
  includePageNumbers: boolean;
}

export interface ResearchProjectRecord {
  id: string;
  ownerId: string;
  linkedProjectId: string;
  title: string;
  subtitle: string;
  discipline: string;
  topic: string;
  problemStatement: string;
  background: string;
  objectives: string;
  researchQuestions: string;
  hypotheses: string;
  significance: string;
  scope: string;
  methodologyType: MethodologyType;
  citationStyle: ResearchCitationStyle;
  status: ResearchStatus;
  templateJson: string;
  chapterCount: number;
  sourceCount: number;
  wordCount: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ResearchChapterRecord {
  id: string;
  ownerId: string;
  orderIndex: number;
  title: string;
  sectionType: ChapterSectionType;
  content: string;
  notes: string;
  aiOrigin: "user" | "ai_draft" | "mixed";
  wordCount: number;
  updatedAt: unknown;
}

export interface ResearchSourceRecord {
  id: string;
  ownerId: string;
  verificationStatus: SourceVerificationStatus;
  discoveryProvider: SourceProvider;
  title: string;
  authorsJson: string; // JSON string array of author names
  year: string;
  journal: string;
  volume: string;
  issue: string;
  pages: string;
  doi: string;
  url: string;
  abstractText: string;
  aiSummary: string;
  tagsJson: string; // JSON string array
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ResearchRevisionRecord {
  id: string;
  ownerId: string;
  label: string;
  chapterId: string;
  chapterTitle: string;
  contentSnapshot: string;
  wordCount: number;
  createdAt: unknown;
}

export interface DiscoveredPaper {
  externalId: string;
  provider: "crossref" | "openalex" | "semantic_scholar";
  title: string;
  authors: string[];
  year: string;
  journal: string;
  volume: string;
  issue: string;
  pages: string;
  doi: string;
  url: string;
  abstractText: string;
  citationCount: number | null;
}

export const RESEARCH_CITATION_STYLES: ResearchCitationStyle[] = [
  "APA 7",
  "Harvard",
  "MLA 9",
  "Chicago",
  "IEEE",
  "Vancouver",
  "Turabian",
  "AMA",
];

export const RESEARCH_DISCIPLINES = [
  "Engineering & Technology",
  "Medicine & Health Sciences",
  "Computer Science & AI",
  "Business & Management",
  "Economics & Finance",
  "Education",
  "Social Sciences",
  "Humanities & Arts",
  "Environmental Sciences",
  "Natural Sciences",
  "Law & Public Policy",
  "Agriculture & Food Science",
  "Interdisciplinary",
] as const;

export const METHODOLOGY_OPTIONS: {
  id: MethodologyType;
  label: string;
  description: string;
}[] = [
  {
    id: "quantitative",
    label: "Quantitative",
    description: "Numerical data, surveys, statistical testing, and regression modeling.",
  },
  {
    id: "qualitative",
    label: "Qualitative",
    description: "Interviews, focus groups, thematic coding, and case study inquiry.",
  },
  {
    id: "mixed",
    label: "Mixed-Methods",
    description: "Integrates quantitative statistical trends with qualitative context.",
  },
  {
    id: "experimental",
    label: "Experimental",
    description: "Controlled trials, A/B or lab interventions, and causal inference.",
  },
  {
    id: "systematic_review",
    label: "Systematic Review",
    description: "Structured PRISMA literature synthesis and meta-analysis protocol.",
  },
];

export const DEFAULT_RESEARCH_CHAPTERS: {
  title: string;
  sectionType: ChapterSectionType;
  placeholder: string;
}[] = [
  {
    title: "Abstract",
    sectionType: "abstract",
    placeholder: "Summarize the research problem, objectives, methodology, key results, and principal conclusions (150–300 words).",
  },
  {
    title: "Chapter One: Introduction",
    sectionType: "introduction",
    placeholder: "Present the background of the study, statement of the problem, objectives, research questions, hypotheses, significance, and scope.",
  },
  {
    title: "Chapter Two: Literature Review",
    sectionType: "literature_review",
    placeholder: "Synthesize verified scholarly studies, theoretical frameworks, empirical debates, and the specific research gap addressed by this work.",
  },
  {
    title: "Chapter Three: Research Methodology",
    sectionType: "methodology",
    placeholder: "Detail research design, population, sampling strategy, data collection instruments, validity/reliability, ethical considerations, and analysis methods.",
  },
  {
    title: "Chapter Four: Results and Discussion",
    sectionType: "results",
    placeholder: "Report verified findings, descriptive/inferential tables or thematic insights, and interpret results against the literature review.",
  },
  {
    title: "Chapter Five: Conclusions and Recommendations",
    sectionType: "conclusion",
    placeholder: "Summarize major conclusions tied to each objective, state practical/policy recommendations, note limitations, and suggest future research.",
  },
];

export const UNIVERSITY_TEMPLATES: {
  id: string;
  label: string;
  description: string;
  overrides: Partial<UniversityFormattingTemplate>;
}[] = [
  {
    id: "standard_thesis",
    label: "Standard University Thesis (1.5x)",
    description: "Times New Roman 12pt, 1.5 spacing, 1.25\" left binding margin, numbered headings.",
    overrides: {
      marginTopInches: 1,
      marginBottomInches: 1,
      marginLeftInches: 1.25,
      marginRightInches: 1,
      lineSpacing: 1.5,
      fontFamily: "Times New Roman",
      fontSizePt: 12,
      headingStyle: "numbered",
      includeTitlePage: true,
      includeToc: true,
      includePageNumbers: true,
    },
  },
  {
    id: "apa_manuscript",
    label: "APA 7 Manuscript (Double Spaced)",
    description: "Times New Roman 12pt, double spacing, 1\" all margins, APA bold headings.",
    overrides: {
      marginTopInches: 1,
      marginBottomInches: 1,
      marginLeftInches: 1,
      marginRightInches: 1,
      lineSpacing: 2.0,
      fontFamily: "Times New Roman",
      fontSizePt: 12,
      headingStyle: "apa_bold",
      includeTitlePage: true,
      includeToc: false,
      includePageNumbers: true,
    },
  },
  {
    id: "ieee_journal",
    label: "IEEE Engineering Paper",
    description: "Times New Roman 10pt, 1.15 spacing, 0.75\" margins, uppercase headings.",
    overrides: {
      marginTopInches: 0.75,
      marginBottomInches: 0.75,
      marginLeftInches: 0.75,
      marginRightInches: 0.75,
      lineSpacing: 1.15,
      fontFamily: "Times New Roman",
      fontSizePt: 10,
      headingStyle: "uppercase",
      includeTitlePage: false,
      includeToc: false,
      includePageNumbers: true,
    },
  },
  {
    id: "uk_commonwealth",
    label: "Commonwealth / Harvard Dissertation",
    description: "Arial 11pt, 1.5 spacing, 1.25\" left binding margin, TOC + title page.",
    overrides: {
      marginTopInches: 1,
      marginBottomInches: 1,
      marginLeftInches: 1.25,
      marginRightInches: 1,
      lineSpacing: 1.5,
      fontFamily: "Arial",
      fontSizePt: 11,
      headingStyle: "numbered",
      includeTitlePage: true,
      includeToc: true,
      includePageNumbers: true,
    },
  },
];

export const DEFAULT_FORMATTING_TEMPLATE: UniversityFormattingTemplate = {
  presetId: "standard_thesis",
  institution: "",
  faculty: "",
  department: "",
  degree: "Master of Science / Bachelor's Thesis",
  authorName: "",
  studentId: "",
  supervisorName: "",
  submissionDate: new Date().getFullYear().toString(),
  marginTopInches: 1,
  marginBottomInches: 1,
  marginLeftInches: 1.25,
  marginRightInches: 1,
  lineSpacing: 1.5,
  fontFamily: "Times New Roman",
  fontSizePt: 12,
  headingStyle: "numbered",
  includeTitlePage: true,
  includeToc: true,
  includePageNumbers: true,
};

export const RESEARCH_LIMITS = {
  titleMax: 220,
  subtitleMax: 240,
  disciplineMax: 100,
  topicMax: 400,
  foundationFieldMax: 15000,
  templateJsonMax: 6000,
  chapterTitleMax: 180,
  chapterContentMax: 120000,
  chapterNotesMax: 8000,
  sourceTitleMax: 400,
  authorsJsonMax: 4000,
  yearMax: 20,
  journalMax: 240,
  volIssuePagesMax: 60,
  doiMax: 180,
  urlMax: 600,
  abstractMax: 15000,
  summaryMax: 12000,
  tagsJsonMax: 1000,
  revisionLabelMax: 120,
} as const;

export function parseTemplateJson(json: string): UniversityFormattingTemplate {
  try {
    const parsed = JSON.parse(json || "{}");
    return { ...DEFAULT_FORMATTING_TEMPLATE, ...parsed };
  } catch {
    return { ...DEFAULT_FORMATTING_TEMPLATE };
  }
}

export function parseJsonStringArray(json: string): string[] {
  try {
    const parsed = JSON.parse(json || "[]");
    return Array.isArray(parsed) ? parsed.map((x) => String(x)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function countWords(text: string): number {
  const cleaned = (text || "").trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}
