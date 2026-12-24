import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "./firebase";
import {
  AcademicLevel,
  AcademicProject,
  CitationStyle,
  Conversation,
  ConversationMessage,
  FIELD_LIMITS,
  FileCategory,
  MatlabStyle,
  ProjectStatus,
  ResponseDepth,
  SavedFile,
  StudioId,
  UserProfile,
  UserSettings,
} from "../types/academic";

function clamp(str: string, max: number): string {
  return (str || "").slice(0, max);
}

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error("You must be signed in to access your academic workspace.");
  }
  return uid;
}

export function generateDocId(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now()}_${rand}`;
}

// ==========================================
// USER PROFILES
// ==========================================
export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (!snap.exists()) return null;
    return snap.data() as UserProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function ensureUserProfile(params: {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
}): Promise<UserProfile> {
  const path = `users/${params.uid}`;
  try {
    const existing = await getDoc(doc(db, "users", params.uid));
    if (existing.exists()) {
      return existing.data() as UserProfile;
    }

    const payload = {
      uid: params.uid,
      displayName: clamp(params.displayName.trim() || "Scholar", FIELD_LIMITS.displayNameMax),
      email: clamp(params.email.trim(), FIELD_LIMITS.emailMax),
      institution: "",
      department: "",
      academicLevel: "Undergraduate" as AcademicLevel,
      preferredCitation: "APA 7" as CitationStyle,
      bio: "",
      photoURL: clamp(params.photoURL || "", FIELD_LIMITS.photoURLMax),
      subscriptionTier: "free" as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, "users", params.uid), payload);

    // Also initialize default settings document
    await setDoc(doc(db, "settings", params.uid), {
      ownerId: params.uid,
      defaultStudio: "assignment" as StudioId,
      defaultCitation: "APA 7" as CitationStyle,
      matlabStyle: "commented" as MatlabStyle,
      responseDepth: "balanced" as ResponseDepth,
      autoSaveConversations: true,
      updatedAt: serverTimestamp(),
    });

    const fresh = await getDoc(doc(db, "users", params.uid));
    return fresh.data() as UserProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: {
    displayName: string;
    institution: string;
    department: string;
    academicLevel: AcademicLevel;
    preferredCitation: CitationStyle;
    bio: string;
  }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, "users", uid), {
      displayName: clamp(updates.displayName.trim() || "Scholar", FIELD_LIMITS.displayNameMax),
      institution: clamp(updates.institution.trim(), FIELD_LIMITS.institutionMax),
      department: clamp(updates.department.trim(), FIELD_LIMITS.departmentMax),
      academicLevel: updates.academicLevel,
      preferredCitation: updates.preferredCitation,
      bio: clamp(updates.bio.trim(), FIELD_LIMITS.bioMax),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ==========================================
// SETTINGS
// ==========================================
export async function getUserSettings(uid: string): Promise<UserSettings> {
  const path = `settings/${uid}`;
  try {
    const snap = await getDoc(doc(db, "settings", uid));
    if (snap.exists()) return snap.data() as UserSettings;
    return {
      ownerId: uid,
      defaultStudio: "assignment",
      defaultCitation: "APA 7",
      matlabStyle: "commented",
      responseDepth: "balanced",
      autoSaveConversations: true,
      updatedAt: null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveUserSettings(
  uid: string,
  settings: Omit<UserSettings, "ownerId" | "updatedAt">
): Promise<void> {
  const path = `settings/${uid}`;
  try {
    const existing = await getDoc(doc(db, "settings", uid));
    if (existing.exists()) {
      await updateDoc(doc(db, "settings", uid), {
        ...settings,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, "settings", uid), {
        ownerId: uid,
        ...settings,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ==========================================
// PROJECTS
// ==========================================
export async function listProjects(): Promise<AcademicProject[]> {
  const uid = requireUid();
  const path = "projects";
  try {
    const q = query(
      collection(db, path),
      where("ownerId", "==", uid),
      orderBy("updatedAt", "desc"),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AcademicProject, "id">) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createProject(input: {
  title: string;
  description: string;
  subject: string;
  studio: StudioId;
}): Promise<AcademicProject> {
  const uid = requireUid();
  const id = generateDocId("proj");
  const path = `projects/${id}`;
  try {
    const data = {
      ownerId: uid,
      title: clamp(input.title.trim(), FIELD_LIMITS.projectTitleMax),
      description: clamp(input.description.trim(), FIELD_LIMITS.projectDescriptionMax),
      subject: clamp(input.subject.trim() || "General Studies", FIELD_LIMITS.projectSubjectMax),
      studio: input.studio,
      status: "active" as ProjectStatus,
      wordCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, "projects", id), data);
    return { id, ...data, createdAt: new Date(), updatedAt: new Date() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateProject(
  id: string,
  updates: {
    title?: string;
    description?: string;
    subject?: string;
    status?: ProjectStatus;
    wordCount?: number;
  }
): Promise<void> {
  const path = `projects/${id}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.title !== undefined) {
      payload.title = clamp(updates.title.trim(), FIELD_LIMITS.projectTitleMax);
    }
    if (updates.description !== undefined) {
      payload.description = clamp(updates.description.trim(), FIELD_LIMITS.projectDescriptionMax);
    }
    if (updates.subject !== undefined) {
      payload.subject = clamp(updates.subject.trim(), FIELD_LIMITS.projectSubjectMax);
    }
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.wordCount !== undefined) payload.wordCount = Math.max(0, Math.round(updates.wordCount));

    await updateDoc(doc(db, "projects", id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteProject(id: string): Promise<void> {
  const path = `projects/${id}`;
  try {
    await deleteDoc(doc(db, "projects", id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==========================================
// SAVED FILES
// ==========================================
export async function listFiles(): Promise<SavedFile[]> {
  const uid = requireUid();
  const path = "files";
  try {
    const q = query(
      collection(db, path),
      where("ownerId", "==", uid),
      orderBy("updatedAt", "desc"),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SavedFile, "id">) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createSavedFile(input: {
  name: string;
  fileType: FileCategory;
  mimeType: string;
  contentText: string;
  studio: StudioId | "general";
  projectId?: string;
}): Promise<SavedFile> {
  const uid = requireUid();
  const id = generateDocId("file");
  const path = `files/${id}`;
  try {
    const safeContent = clamp(input.contentText, FIELD_LIMITS.fileContentMax);
    const sizeBytes = new Blob([safeContent]).size;
    const data = {
      ownerId: uid,
      projectId: clamp(input.projectId || "", FIELD_LIMITS.idMax),
      name: clamp(input.name.trim(), FIELD_LIMITS.fileNameMax),
      fileType: input.fileType,
      mimeType: clamp(input.mimeType || "text/plain", 120),
      sizeBytes,
      contentText: safeContent,
      studio: input.studio,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, "files", id), data);
    return { id, ...data, createdAt: new Date(), updatedAt: new Date() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSavedFile(
  id: string,
  updates: { name?: string; contentText?: string; projectId?: string }
): Promise<void> {
  const path = `files/${id}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.name !== undefined) {
      payload.name = clamp(updates.name.trim(), FIELD_LIMITS.fileNameMax);
    }
    if (updates.contentText !== undefined) {
      const safe = clamp(updates.contentText, FIELD_LIMITS.fileContentMax);
      payload.contentText = safe;
      payload.sizeBytes = new Blob([safe]).size;
    }
    if (updates.projectId !== undefined) {
      payload.projectId = clamp(updates.projectId, FIELD_LIMITS.idMax);
    }
    await updateDoc(doc(db, "files", id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSavedFile(id: string): Promise<void> {
  const path = `files/${id}`;
  try {
    await deleteDoc(doc(db, "files", id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==========================================
// CONVERSATIONS & MESSAGES
// ==========================================
export async function listConversations(studioFilter?: StudioId): Promise<Conversation[]> {
  const uid = requireUid();
  const path = "conversations";
  try {
    const constraints = [where("ownerId", "==", uid)];
    if (studioFilter) {
      constraints.push(where("studio", "==", studioFilter));
    }
    const q = query(
      collection(db, path),
      ...constraints,
      orderBy("updatedAt", "desc"),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Conversation, "id">) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createConversation(input: {
  title: string;
  studio: StudioId;
  projectId?: string;
}): Promise<Conversation> {
  const uid = requireUid();
  const id = generateDocId("conv");
  const path = `conversations/${id}`;
  try {
    const data = {
      ownerId: uid,
      projectId: clamp(input.projectId || "", FIELD_LIMITS.idMax),
      title: clamp(input.title.trim() || "New Session", FIELD_LIMITS.conversationTitleMax),
      studio: input.studio,
      messageCount: 0,
      lastMessagePreview: "",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, "conversations", id), data);
    return { id, ...data, createdAt: new Date(), updatedAt: new Date() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function appendMessageAtomic(input: {
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  model: string;
}): Promise<ConversationMessage> {
  const uid = requireUid();
  const msgId = generateDocId("msg");
  const path = `conversations/${input.conversationId}/messages/${msgId}`;
  try {
    const safeContent = clamp(input.content, FIELD_LIMITS.messageContentMax);
    const preview = clamp(
      safeContent.replace(/\s+/g, " ").trim(),
      FIELD_LIMITS.conversationPreviewMax
    );

    const batch = writeBatch(db);
    const msgRef = doc(db, "conversations", input.conversationId, "messages", msgId);
    const convRef = doc(db, "conversations", input.conversationId);

    batch.set(msgRef, {
      ownerId: uid,
      role: input.role,
      content: safeContent,
      model: clamp(input.model, FIELD_LIMITS.modelNameMax),
      createdAt: serverTimestamp(),
    });

    batch.update(convRef, {
      messageCount: increment(1),
      lastMessagePreview: preview,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    return {
      id: msgId,
      ownerId: uid,
      role: input.role,
      content: safeContent,
      model: input.model,
      createdAt: new Date(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function listConversationMessages(
  conversationId: string
): Promise<ConversationMessage[]> {
  const path = `conversations/${conversationId}/messages`;
  try {
    const q = query(collection(db, path), orderBy("createdAt", "asc"), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ConversationMessage, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function renameConversation(id: string, title: string): Promise<void> {
  const path = `conversations/${id}`;
  try {
    await updateDoc(doc(db, "conversations", id), {
      title: clamp(title.trim(), FIELD_LIMITS.conversationTitleMax),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteConversation(id: string): Promise<void> {
  const path = `conversations/${id}`;
  try {
    // Delete up to 100 messages in the subcollection before removing parent
    const msgsSnap = await getDocs(
      query(collection(db, `conversations/${id}/messages`), limit(100))
    );
    const batch = writeBatch(db);
    msgsSnap.docs.forEach((m) => batch.delete(m.ref));
    batch.delete(doc(db, "conversations", id));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
