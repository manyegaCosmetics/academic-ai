import { AcademicLevel, CitationStyle, ResponseDepth } from "../types/academic";
import {
  ExtractedAssignmentPayload,
  StructuredSolutionResponse,
} from "../types/assignment";

export async function extractAssignmentQuestions(payload: {
  fileName: string;
  text?: string;
  fileData?: string;
  mimeType?: string;
}): Promise<ExtractedAssignmentPayload> {
  const res = await fetch("/api/assignments/extract", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Extraction failed (${res.status}).`);
  }
  return data as ExtractedAssignmentPayload;
}

export async function solveAssignmentQuestion(payload: {
  label: string;
  promptText: string;
  subject: string;
  academicLevel: AcademicLevel;
  responseDepth: ResponseDepth;
  citationStyle: CitationStyle;
  contextText?: string;
  mode: "solve" | "simplify" | "alternatives" | "regenerate";
}): Promise<
  | ({ mode: "solve" | "regenerate" } & StructuredSolutionResponse)
  | { mode: "simplify" | "alternatives"; markdown: string; model: string }
> {
  const res = await fetch("/api/assignments/solve", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Solving failed (${res.status}).`);
  }
  return data;
}

export async function sendAssignmentFollowup(payload: {
  questionLabel: string;
  questionText: string;
  solutionText?: string;
  subject: string;
  academicLevel: AcademicLevel;
  responseDepth: ResponseDepth;
  history: { role: "user" | "assistant"; content: string }[];
  prompt: string;
}): Promise<{ text: string; model: string }> {
  const res = await fetch("/api/assignments/followup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Follow-up request failed (${res.status}).`);
  }
  return data as { text: string; model: string };
}
