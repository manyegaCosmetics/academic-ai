export type StudioId =
  | "assignment"
  | "matlab"
  | "research"
  | "ai_studio"
  | "data"
  | "writing";

export type AppSection =
  | "dashboard"
  | StudioId
  | "projects"
  | "files"
  | "history"
  | "subscription"
  | "settings"
  | "admin";

export type AcademicLevel =
  | "Undergraduate"
  | "Graduate"
  | "Doctoral"
  | "Researcher"
  | "Faculty"
  | "Independent Learner";

export type CitationStyle =
  | "APA 7"
  | "MLA 9"
  | "IEEE"
  | "Chicago"
  | "Harvard"
  | "Vancouver";

export type SubscriptionTier = "free" | "student" | "researcher";

export type ProjectStatus = "active" | "in_review" | "completed" | "archived";

export type FileCategory =
  | "markdown"
  | "matlab"
  | "csv"
  | "python"
  | "latex"
  | "text"
  | "json";

export type MatlabStyle = "commented" | "vectorized" | "educational" | "compact";
export type ResponseDepth = "concise" | "balanced" | "comprehensive";

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  institution: string;
  department: string;
  academicLevel: AcademicLevel;
  preferredCitation: CitationStyle;
  bio: string;
  photoURL: string;
  subscriptionTier: SubscriptionTier;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface AcademicProject {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  subject: string;
  studio: StudioId;
  status: ProjectStatus;
  wordCount: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface SavedFile {
  id: string;
  ownerId: string;
  projectId: string;
  name: string;
  fileType: FileCategory;
  mimeType: string;
  sizeBytes: number;
  contentText: string;
  studio: StudioId | "general";
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Conversation {
  id: string;
  ownerId: string;
  projectId: string;
  title: string;
  studio: StudioId;
  messageCount: number;
  lastMessagePreview: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ConversationMessage {
  id: string;
  ownerId: string;
  role: "user" | "assistant";
  content: string;
  model: string;
  createdAt: unknown;
}

export interface UserSettings {
  ownerId: string;
  defaultStudio: StudioId;
  defaultCitation: CitationStyle;
  matlabStyle: MatlabStyle;
  responseDepth: ResponseDepth;
  autoSaveConversations: boolean;
  updatedAt: unknown;
}

// Validation bounds synchronized verbatim with firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  idMax: 128,
  displayNameMax: 120,
  emailMax: 200,
  institutionMax: 160,
  departmentMax: 160,
  bioMax: 600,
  photoURLMax: 500,
  projectTitleMax: 160,
  projectDescriptionMax: 1500,
  projectSubjectMax: 100,
  fileNameMax: 180,
  fileContentMax: 500000,
  conversationTitleMax: 180,
  conversationPreviewMax: 240,
  messageContentMax: 60000,
  modelNameMax: 80,
} as const;

export const STUDIO_META: Record<
  StudioId,
  { label: string; shortLabel: string; description: string; defaultFileExt: string; fileType: FileCategory }
> = {
  assignment: {
    label: "Assignment Helper",
    shortLabel: "Assignments",
    description: "Step-by-step problem solving, derivations, proofs, and exam prep explanations.",
    defaultFileExt: "md",
    fileType: "markdown",
  },
  matlab: {
    label: "MATLAB AI Lab",
    shortLabel: "MATLAB Lab",
    description: "Generate, vectorize, debug, and document MATLAB scripts and numerical models.",
    defaultFileExt: "m",
    fileType: "matlab",
  },
  research: {
    label: "Research Studio",
    shortLabel: "Research",
    description: "Literature review matrices, methodology design, hypotheses, and citation checks.",
    defaultFileExt: "md",
    fileType: "markdown",
  },
  ai_studio: {
    label: "AI Studio",
    shortLabel: "AI Studio",
    description: "Open-ended academic synthesis, coding, study guides, and technical reasoning.",
    defaultFileExt: "md",
    fileType: "markdown",
  },
  data: {
    label: "Data Analysis Studio",
    shortLabel: "Data Lab",
    description: "Upload CSV datasets, compute real descriptive stats, plot charts, and run AI insights.",
    defaultFileExt: "md",
    fileType: "markdown",
  },
  writing: {
    label: "Writing Studio",
    shortLabel: "Writing",
    description: "Draft, refine, restructure, and polish essays, theses, abstracts, and manuscripts.",
    defaultFileExt: "md",
    fileType: "markdown",
  },
};

export const CITATION_STYLES: CitationStyle[] = [
  "APA 7",
  "MLA 9",
  "IEEE",
  "Chicago",
  "Harvard",
  "Vancouver",
];

export const ACADEMIC_LEVELS: AcademicLevel[] = [
  "Undergraduate",
  "Graduate",
  "Doctoral",
  "Researcher",
  "Faculty",
  "Independent Learner",
];
