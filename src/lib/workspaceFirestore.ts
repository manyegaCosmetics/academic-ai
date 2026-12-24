import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "./firebase";
import { generateDocId } from "./firestore";
import {
  ActivityEntityType,
  ActivityLogRecord,
  FileMeta,
  FileVersionRecord,
  WORKSPACE_LIMITS,
  WorkspaceFolder,
} from "../types/workspaceHub";
import { StudioId } from "../types/academic";

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("You must be signed in to manage your workspace.");
  return uid;
}

function clamp(str: string | undefined | null, max: number): string {
  return (str ?? "").slice(0, max);
}

// ======================================================
// FOLDERS
// ======================================================
export async function listWorkspaceFolders(): Promise<WorkspaceFolder[]> {
  const uid = requireUid();
  const path = "folders";
  try {
    const q = query(
      collection(db, path),
      where("ownerId", "==", uid),
      orderBy("updatedAt", "desc"),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkspaceFolder, "id">) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createWorkspaceFolder(input: {
  name: string;
  color?: WorkspaceFolder["color"];
}): Promise<WorkspaceFolder> {
  const uid = requireUid();
  const id = generateDocId("fld");
  const path = `folders/${id}`;
  const data = {
    ownerId: uid,
    name: clamp(input.name.trim() || "New Folder", WORKSPACE_LIMITS.folderNameMax),
    color: input.color || "blue",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, "folders", id), data);
    return { id, ...data } as WorkspaceFolder;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function renameWorkspaceFolder(
  folderId: string,
  name: string
): Promise<void> {
  const path = `folders/${folderId}`;
  try {
    await updateDoc(doc(db, "folders", folderId), {
      name: clamp(name.trim() || "Folder", WORKSPACE_LIMITS.folderNameMax),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteWorkspaceFolder(folderId: string): Promise<void> {
  const path = `folders/${folderId}`;
  try {
    await deleteDoc(doc(db, "folders", folderId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ======================================================
// FILE ORGANIZATION METADATA (folders, tags, favorites)
// ======================================================
export async function listAllFileMeta(): Promise<Record<string, FileMeta>> {
  const uid = requireUid();
  const path = "fileMeta";
  try {
    const q = query(collection(db, path), where("ownerId", "==", uid), limit(200));
    const snap = await getDocs(q);
    const out: Record<string, FileMeta> = {};
    snap.docs.forEach((d) => {
      out[d.id] = d.data() as FileMeta;
    });
    return out;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function upsertFileMeta(
  fileId: string,
  patch: {
    folderId?: string;
    tags?: string[];
    isFavorite?: boolean;
  },
  current?: FileMeta
): Promise<FileMeta> {
  const uid = requireUid();
  const path = `fileMeta/${fileId}`;
  const data = {
    ownerId: uid,
    folderId: clamp(patch.folderId ?? current?.folderId ?? "", 128),
    tagsJson: clamp(
      patch.tags !== undefined ? JSON.stringify(patch.tags.slice(0, 12)) : current?.tagsJson ?? "[]",
      WORKSPACE_LIMITS.tagsJsonMax
    ),
    isFavorite: patch.isFavorite ?? current?.isFavorite ?? false,
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, "fileMeta", fileId), data);
    return data as FileMeta;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ======================================================
// FILE VERSION HISTORY (immutable snapshots)
// ======================================================
export async function listFileVersions(fileId: string): Promise<FileVersionRecord[]> {
  const path = `files/${fileId}/versions`;
  try {
    const q = query(collection(db, path), orderBy("createdAt", "desc"), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<FileVersionRecord, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createFileVersion(
  fileId: string,
  input: {
    label: string;
    contentText: string;
    source: "manual" | "autosave" | "restore";
  }
): Promise<FileVersionRecord> {
  const uid = requireUid();
  const verId = generateDocId("ver");
  const path = `files/${fileId}/versions/${verId}`;
  const safeContent = clamp(input.contentText, WORKSPACE_LIMITS.contentMax);
  const sizeBytes = new Blob([safeContent]).size;

  const data = {
    ownerId: uid,
    label: clamp(input.label.trim() || "Saved Version", WORKSPACE_LIMITS.versionLabelMax),
    contentText: safeContent,
    sizeBytes,
    source: input.source,
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, "files", fileId, "versions", verId), data);
    return { id: verId, ...data } as FileVersionRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// ======================================================
// PROJECT & WORKSPACE ACTIVITY HISTORY
// ======================================================
export async function listActivityLogs(): Promise<ActivityLogRecord[]> {
  const uid = requireUid();
  const path = "activityLogs";
  try {
    const q = query(
      collection(db, path),
      where("ownerId", "==", uid),
      orderBy("createdAt", "desc"),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ActivityLogRecord, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function logWorkspaceActivity(input: {
  action: string;
  entityType: ActivityEntityType;
  entityId: string;
  title: string;
  studio: StudioId | "general";
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = generateDocId("act");
  try {
    await setDoc(doc(db, "activityLogs", id), {
      ownerId: uid,
      action: clamp(input.action, WORKSPACE_LIMITS.activityActionMax),
      entityType: input.entityType,
      entityId: clamp(input.entityId, 128),
      title: clamp(input.title, WORKSPACE_LIMITS.activityTitleMax),
      studio: input.studio,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking telemetry log — never interrupt user workflow
  }
}
