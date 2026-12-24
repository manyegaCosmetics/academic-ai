import {
  TutorChapterOutline,
  TutorEvaluationItem,
  TutorFlashcard,
  TutorLessonPayload,
  TutorLevel,
  TutorMode,
  TutorQuizQuestion,
  TutorReference,
} from "../types/tutor";

export async function generateTutorLesson(payload: {
  topic: string;
  discipline: string;
  level: TutorLevel;
  mode: TutorMode;
  documentContext?: string;
  chapterLabel?: string;
  references?: { title: string; authors: string[]; year: string; doi: string }[];
}): Promise<{
  suggestedTitle: string;
  lesson: TutorLessonPayload;
  visualSvg: string;
  model: string;
}> {
  const resp = await fetch("/api/tutor/lesson", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || "Could not generate lesson.");
  return data;
}

export async function generateTutorVisual(payload: {
  topic: string;
  discipline: string;
  visualType:
    | "math_graph"
    | "scientific_diagram"
    | "engineering_illustration"
    | "flowchart"
    | "conceptual_model";
  customPrompt?: string;
}): Promise<{ visualSvg: string; visualCaption: string }> {
  const resp = await fetch("/api/tutor/visual", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || "Could not generate visual diagram.");
  return data;
}

export async function extractStudyDocument(payload: {
  fileName: string;
  text?: string;
  fileData?: string;
  mimeType?: string;
}): Promise<{
  suggestedTitle: string;
  suggestedDiscipline: string;
  extractedText: string;
  chapters: TutorChapterOutline[];
}> {
  const resp = await fetch("/api/tutor/extract-document", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || "Could not extract uploaded study material.");
  return data;
}

export async function fetchTutorReferences(
  query: string,
  kind: "all" | "articles" | "textbooks" = "all"
): Promise<{
  query: string;
  references: TutorReference[];
  providerStatus: Record<string, { ok: boolean; count: number; error?: string }>;
}> {
  const qs = new URLSearchParams({ q: query.trim(), kind });
  const resp = await fetch(`/api/tutor/references?${qs.toString()}`);
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || "Could not retrieve academic references.");
  return data;
}

export async function askTutorFollowUp(payload: {
  topic: string;
  discipline: string;
  level: TutorLevel;
  mode: TutorMode;
  lessonOverview: string;
  documentText?: string;
  activeChapterLabel?: string;
  history: { role: "user" | "assistant"; content: string }[];
  question: string;
}): Promise<{ answer: string; citedPages: string; model: string }> {
  const resp = await fetch("/api/tutor/followup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || "Could not answer follow-up question.");
  return data;
}

export async function generateStudyMaterials(payload: {
  kind: "flashcards" | "quiz" | "both";
  topic: string;
  discipline: string;
  level: TutorLevel;
  lessonContext?: string;
  documentText?: string;
  chapterLabel?: string;
  count?: number;
}): Promise<{ flashcards: TutorFlashcard[]; quiz: TutorQuizQuestion[] }> {
  const resp = await fetch("/api/tutor/study-materials", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || "Could not generate study materials.");
  return data;
}

export async function evaluateTutorQuiz(payload: {
  topic: string;
  discipline: string;
  level: TutorLevel;
  items: {
    id: string;
    type: "mcq" | "short_answer";
    question: string;
    correctAnswer: string;
    topicTag: string;
    userAnswer: string;
  }[];
}): Promise<{
  scorePercent: number;
  correctCount: number;
  totalCount: number;
  evaluations: TutorEvaluationItem[];
  recommendations: string;
}> {
  const resp = await fetch("/api/tutor/evaluate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || "Could not evaluate quiz answers.");
  return data;
}
