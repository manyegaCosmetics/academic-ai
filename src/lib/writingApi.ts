import {
  TerminologySuggestion,
  WritingDocumentType,
  WritingSuggestion,
  WritingTone,
  WritingToolId,
} from "../types/writing";

export async function improveWritingText(payload: {
  tool: WritingToolId;
  text: string;
  documentType: WritingDocumentType;
  tone: WritingTone;
  discipline?: string;
  citationStyle?: string;
  instructions?: string;
}): Promise<{
  revisedText: string;
  summaryNotes: string;
  suggestions: WritingSuggestion[];
}> {
  const resp = await fetch("/api/writing/improve", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || "Could not process writing request.");
  return data;
}

export async function generateWritingOutline(payload: {
  topic: string;
  documentType: WritingDocumentType;
  thesisOrGoal?: string;
  targetWordCount?: number;
  citationStyle?: string;
}): Promise<{ outline: string }> {
  const resp = await fetch("/api/writing/outline", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || "Could not generate outline.");
  return data;
}

export async function suggestTerminology(payload: {
  text: string;
  documentType: WritingDocumentType;
  discipline?: string;
}): Promise<{ terms: TerminologySuggestion[] }> {
  const resp = await fetch("/api/writing/terminology", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || "Could not analyze terminology.");
  return data;
}
