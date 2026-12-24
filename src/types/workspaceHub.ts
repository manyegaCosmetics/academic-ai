import { AppSection, StudioId } from "./academic";

export interface WorkspaceFolder {
  id: string;
  ownerId: string;
  name: string;
  color: "navy" | "blue" | "purple" | "emerald" | "amber" | "slate";
  createdAt: unknown;
  updatedAt: unknown;
}

export interface FileMeta {
  ownerId: string;
  folderId: string;
  tagsJson: string; // JSON string array
  isFavorite: boolean;
  updatedAt: unknown;
}

export interface FileVersionRecord {
  id: string;
  ownerId: string;
  label: string;
  contentText: string;
  sizeBytes: number;
  source: "manual" | "autosave" | "restore";
  createdAt: unknown;
}

export type ActivityEntityType =
  | "project"
  | "file"
  | "folder"
  | "assignment"
  | "matlab"
  | "research"
  | "tutor"
  | "data"
  | "writing"
  | "conversation";

export interface ActivityLogRecord {
  id: string;
  ownerId: string;
  action: string;
  entityType: ActivityEntityType;
  entityId: string;
  title: string;
  studio: StudioId | "general";
  createdAt: unknown;
}

export interface GlobalSearchHit {
  id: string;
  title: string;
  subtitle: string;
  category:
    | "project"
    | "document"
    | "conversation"
    | "assignment"
    | "matlab"
    | "research"
    | "reference"
    | "lesson"
    | "data"
    | "writing";
  targetSection: AppSection;
  updatedLabel?: string;
}

export const WORKSPACE_LIMITS = {
  folderNameMax: 80,
  tagsJsonMax: 1000,
  versionLabelMax: 120,
  contentMax: 500000,
  activityActionMax: 80,
  activityTitleMax: 180,
} as const;

export function parseTagsJson(json?: string): string[] {
  try {
    const arr = JSON.parse(json || "[]");
    return Array.isArray(arr)
      ? arr.map((x) => String(x).trim()).filter(Boolean).slice(0, 12)
      : [];
  } catch {
    return [];
  }
}
