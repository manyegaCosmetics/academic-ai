export type TutorLevel = "beginner" | "intermediate" | "university" | "advanced";

export type TutorMode =
  | "simple"
  | "university"
  | "advanced"
  | "visual"
  | "worked_examples"
  | "exam_prep"
  | "research_based";

export type TutorSourceFileType =
  | "none"
  | "text"
  | "pdf"
  | "docx"
  | "image"
  | "markdown"
  | "latex";

export interface TutorStage {
  id: string;
  title: string;
  depth: "foundational" | "core" | "advanced";
  summary: string;
  explanation: string;
  keyTakeaways: string[];
}

export interface TutorFormula {
  name: string;
  expression: string;
  variables: string;
  assumptions: string;
  derivation: string;
}

export interface TutorTerm {
  term: string;
  definition: string;
}

export interface TutorWorkedExample {
  title: string;
  problem: string;
  steps: string[];
  finalAnswer: string;
}

export interface TutorLessonPayload {
  overview: string;
  prerequisites: string[];
  stages: TutorStage[];
  terminology: TutorTerm[];
  formulas: TutorFormula[];
  workedExamples: TutorWorkedExample[];
  realWorldApplications: string[];
  commonMisconceptions: string[];
  examTips: string[];
  visualCaption: string;
  suggestedFollowUps: string[];
}

export interface TutorChapterOutline {
  id: string;
  label: string;
  title: string;
  pageRef: string;
  excerpt: string;
}

export interface TutorReference {
  id: string;
  kind: "journal_article" | "textbook" | "conference" | "educational_resource";
  provider: "crossref" | "openalex" | "semantic_scholar" | "openlibrary";
  title: string;
  authors: string[];
  year: string;
  venue: string;
  doi: string;
  url: string;
  snippet: string;
}

export interface TutorFlashcard {
  id: string;
  front: string;
  back: string;
  hint: string;
  tag: string;
  mastery: "new" | "review" | "mastered";
}

export interface TutorQuizQuestion {
  id: string;
  type: "mcq" | "short_answer";
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  topicTag: string;
  pageRef?: string;
}

export interface TutorEvaluationItem {
  questionId: string;
  userAnswer: string;
  isCorrect: boolean;
  score: number; // 0..100
  feedback: string;
}

export interface TutorSessionRecord {
  id: string;
  ownerId: string;
  linkedProjectId: string;
  title: string;
  topic: string;
  discipline: string;
  level: TutorLevel;
  mode: TutorMode;
  sourceFileName: string;
  sourceFileType: TutorSourceFileType;
  documentText: string;
  chaptersJson: string;
  lessonJson: string;
  visualSvg: string;
  referencesJson: string;
  flashcardsJson: string;
  quizJson: string;
  stagesCompletedJson: string;
  masteryScore: number;
  quizAttemptsCount: number;
  studyMinutes: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface TutorMessageRecord {
  id: string;
  ownerId: string;
  role: "user" | "assistant";
  content: string;
  citedPages: string;
  model: string;
  createdAt: unknown;
}

export interface TutorQuizAttemptRecord {
  id: string;
  ownerId: string;
  scorePercent: number;
  correctCount: number;
  totalCount: number;
  answersJson: string;
  recommendations: string;
  createdAt: unknown;
}

export const TUTOR_LEVELS: { id: TutorLevel; label: string; description: string }[] = [
  { id: "beginner", label: "Beginner", description: "Intuition-first, minimal jargon, clear analogies." },
  { id: "intermediate", label: "Intermediate", description: "Structured concepts with core equations & examples." },
  { id: "university", label: "University", description: "Undergraduate rigor, derivations, and applications." },
  { id: "advanced", label: "Advanced", description: "Graduate/research depth, edge cases, and theory." },
];

export const TUTOR_MODES: { id: TutorMode; label: string; description: string }[] = [
  { id: "simple", label: "Simple Explanation", description: "Plain-language intuition & everyday analogies." },
  { id: "university", label: "University-Level", description: "Structured lecture-grade breakdown & notation." },
  { id: "advanced", label: "Advanced Technical", description: "Formal proofs, edge cases, and deep rigor." },
  { id: "visual", label: "Visual Learning", description: "Emphasis on diagrams, graphs & conceptual models." },
  { id: "worked_examples", label: "Worked Examples", description: "Step-by-step solved numerical & analytical cases." },
  { id: "exam_prep", label: "Exam Preparation", description: "High-yield checkpoints, traps & active recall." },
  { id: "research_based", label: "Research-Based", description: "Tied to verified scholarly articles & textbooks." },
];

export const TUTOR_DISCIPLINES = [
  "Mathematics & Calculus",
  "Physics & Mechanics",
  "Engineering & Electronics",
  "Computer Science & AI",
  "Statistics & Data Science",
  "Chemistry",
  "Biology & Medicine",
  "Economics & Finance",
  "Business & Management",
  "Psychology & Neuroscience",
  "Environmental Sciences",
  "Education",
  "Social Sciences",
  "Law & Public Policy",
  "Humanities & History",
  "Interdisciplinary",
] as const;

export const TUTOR_LIMITS = {
  titleMax: 200,
  topicMax: 1000,
  disciplineMax: 100,
  sourceFileNameMax: 180,
  documentTextMax: 150000,
  chaptersJsonMax: 30000,
  lessonJsonMax: 90000,
  visualSvgMax: 20000,
  referencesJsonMax: 40000,
  flashcardsJsonMax: 40000,
  quizJsonMax: 45000,
  stagesCompletedJsonMax: 4000,
  messageContentMax: 30000,
  citedPagesMax: 400,
  answersJsonMax: 30000,
  recommendationsMax: 8000,
} as const;

export const EMPTY_LESSON: TutorLessonPayload = {
  overview: "",
  prerequisites: [],
  stages: [],
  terminology: [],
  formulas: [],
  workedExamples: [],
  realWorldApplications: [],
  commonMisconceptions: [],
  examTips: [],
  visualCaption: "",
  suggestedFollowUps: [],
};

export function safeJsonParse<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function computeMasteryScore(
  stagesCompleted: number,
  totalStages: number,
  flashcards: TutorFlashcard[],
  latestQuizPercent: number | null
): number {
  const stageRatio = totalStages > 0 ? Math.min(1, stagesCompleted / totalStages) : 0;
  const cardRatio =
    flashcards.length > 0
      ? flashcards.filter((f) => f.mastery === "mastered").length / flashcards.length
      : 0;
  if (latestQuizPercent !== null) {
    const hasCards = flashcards.length > 0;
    const score = hasCards
      ? stageRatio * 30 + cardRatio * 20 + (latestQuizPercent / 100) * 50
      : stageRatio * 40 + (latestQuizPercent / 100) * 60;
    return Math.round(Math.max(0, Math.min(100, score)));
  }
  const hasCards = flashcards.length > 0;
  const score = hasCards ? stageRatio * 65 + cardRatio * 35 : stageRatio * 100;
  return Math.round(Math.max(0, Math.min(100, score)));
}
