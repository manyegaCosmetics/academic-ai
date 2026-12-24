import { AcademicLevel, CitationStyle, ResponseDepth } from "./academic";

export type QuestionStatus = "pending" | "solved" | "error";

export type AssignmentSourceType =
  | "text"
  | "pdf"
  | "docx"
  | "image"
  | "markdown"
  | "latex";

export interface AssignmentRecord {
  id: string;
  ownerId: string;
  projectId: string;
  title: string;
  subject: string;
  academicLevel: AcademicLevel;
  responseDepth: ResponseDepth;
  citationStyle: CitationStyle;
  sourceFileName: string;
  sourceFileType: AssignmentSourceType;
  extractedText: string;
  documentDraft: string;
  questionCount: number;
  solvedCount: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface AssignmentQuestion {
  id: string;
  ownerId: string;
  orderIndex: number;
  label: string;
  promptText: string;
  topic: string;
  status: QuestionStatus;
  solutionMarkdown: string;
  editedMarkdown: string;
  simplerExplanation: string;
  alternativeMethods: string;
  diagramSvg: string;
  referencesText: string;
  model: string;
  updatedAt: unknown;
}

export interface AssignmentFollowup {
  id: string;
  ownerId: string;
  questionId: string;
  role: "user" | "assistant";
  content: string;
  model: string;
  createdAt: unknown;
}

export interface StructuredSolutionResponse {
  conceptOverview: string;
  formulasAndDefinitions: string[];
  stepByStepSolution: string;
  workedExample: string;
  commonPitfalls: string[];
  supportingReferences: string[];
  finalSummary: string;
  diagramTitle?: string;
  diagramSvg?: string;
  fullMarkdown: string;
  referencesText: string;
  model: string;
}

export interface ExtractedAssignmentPayload {
  suggestedTitle: string;
  suggestedSubject: string;
  extractedText: string;
  questions: {
    label: string;
    promptText: string;
    topic: string;
  }[];
}

export const ASSIGNMENT_LIMITS = {
  titleMax: 180,
  subjectMax: 100,
  sourceFileNameMax: 180,
  extractedTextMax: 150000,
  documentDraftMax: 250000,
  labelMax: 40,
  promptTextMax: 12000,
  topicMax: 120,
  markdownMax: 60000,
  diagramSvgMax: 20000,
  referencesMax: 8000,
  followupMax: 30000,
} as const;

export const ASSIGNMENT_SUBJECTS = [
  "Mathematics & Calculus",
  "Physics",
  "Chemistry",
  "Engineering",
  "Computer Science",
  "Statistics & Data Science",
  "Economics & Finance",
  "Biology & Life Sciences",
  "Business & Management",
  "Psychology & Social Sciences",
  "History & Humanities",
  "Law & Policy",
  "Literature & Writing",
  "General Studies",
] as const;
