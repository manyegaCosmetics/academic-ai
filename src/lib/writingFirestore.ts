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
  writeBatch,
} from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "./firebase";
import { generateDocId } from "./firestore";
import {
  DEFAULT_WRITING_FORMATTING,
  WRITING_LIMITS,
  WritingDocumentRecord,
  WritingDocumentType,
  WritingRevisionRecord,
  WritingTone,
} from "../types/writing";
import { ResearchCitationStyle, countWords } from "../types/research";

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("You must be signed in to save writing documents.");
  return uid;
}

function clamp(str: string | undefined | null, max: number): string {
  return (str ?? "").slice(0, max);
}

export async function listWritingDocuments(): Promise<WritingDocumentRecord[]> {
  const uid = requireUid();
  const path = "writingDocuments";
  try {
    const q = query(
      collection(db, path),
      where("ownerId", "==", uid),
      orderBy("updatedAt", "desc"),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<WritingDocumentRecord, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createWritingDocument(input: {
  title: string;
  linkedProjectId?: string;
  documentType: WritingDocumentType;
  tone: WritingTone;
  citationStyle: ResearchCitationStyle;
  originalText: string;
  revisedText: string;
  outlineText?: string;
  suggestionsJson?: string;
  formattingJson?: string;
  citedSourceIdsJson?: string;
}): Promise<WritingDocumentRecord> {
  const uid = requireUid();
  const id = generateDocId("wdoc");
  const path = `writingDocuments/${id}`;
  const revised = clamp(input.revisedText, WRITING_LIMITS.textMax);
  const original = clamp(input.originalText, WRITING_LIMITS.textMax);

  const data = {
    ownerId: uid,
    linkedProjectId: clamp(input.linkedProjectId || "", 128),
    title: clamp(input.title.trim() || "Untitled Draft", WRITING_LIMITS.titleMax),
    documentType: input.documentType,
    tone: input.tone,
    citationStyle: input.citationStyle,
    originalText: original,
    revisedText: revised,
    outlineText: clamp(input.outlineText || "", WRITING_LIMITS.outlineMax),
    suggestionsJson: clamp(input.suggestionsJson || "[]", WRITING_LIMITS.suggestionsJsonMax),
    formattingJson: clamp(
      input.formattingJson || JSON.stringify(DEFAULT_WRITING_FORMATTING),
      WRITING_LIMITS.formattingJsonMax
    ),
    citedSourceIdsJson: clamp(input.citedSourceIdsJson || "[]", WRITING_LIMITS.citedIdsJsonMax),
    wordCount: countWords(revised || original),
    revisionCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "writingDocuments", id), data);
    return { id, ...data } as WritingDocumentRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateWritingDocument(
  docId: string,
  patch: Partial<{
    linkedProjectId: string;
    title: string;
    documentType: WritingDocumentType;
    tone: WritingTone;
    citationStyle: ResearchCitationStyle;
    originalText: string;
    revisedText: string;
    outlineText: string;
    suggestionsJson: string;
    formattingJson: string;
    citedSourceIdsJson: string;
    wordCount: number;
    revisionCount: number;
  }>
): Promise<void> {
  const path = `writingDocuments/${docId}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.linkedProjectId !== undefined) clean.linkedProjectId = clamp(patch.linkedProjectId, 128);
  if (patch.title !== undefined) clean.title = clamp(patch.title.trim() || "Untitled Draft", WRITING_LIMITS.titleMax);
  if (patch.documentType !== undefined) clean.documentType = patch.documentType;
  if (patch.tone !== undefined) clean.tone = patch.tone;
  if (patch.citationStyle !== undefined) clean.citationStyle = patch.citationStyle;
  if (patch.originalText !== undefined) clean.originalText = clamp(patch.originalText, WRITING_LIMITS.textMax);
  if (patch.revisedText !== undefined) {
    const rev = clamp(patch.revisedText, WRITING_LIMITS.textMax);
    clean.revisedText = rev;
    clean.wordCount = countWords(rev);
  }
  if (patch.outlineText !== undefined) clean.outlineText = clamp(patch.outlineText, WRITING_LIMITS.outlineMax);
  if (patch.suggestionsJson !== undefined) clean.suggestionsJson = clamp(patch.suggestionsJson, WRITING_LIMITS.suggestionsJsonMax);
  if (patch.formattingJson !== undefined) clean.formattingJson = clamp(patch.formattingJson, WRITING_LIMITS.formattingJsonMax);
  if (patch.citedSourceIdsJson !== undefined) clean.citedSourceIdsJson = clamp(patch.citedSourceIdsJson, WRITING_LIMITS.citedIdsJsonMax);
  if (patch.wordCount !== undefined && patch.revisedText === undefined) {
    clean.wordCount = Math.max(0, Math.min(500000, Math.round(patch.wordCount)));
  }
  if (patch.revisionCount !== undefined) {
    clean.revisionCount = Math.max(0, Math.min(5000, Math.round(patch.revisionCount)));
  }

  try {
    await updateDoc(doc(db, "writingDocuments", docId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteWritingDocument(docId: string): Promise<void> {
  const path = `writingDocuments/${docId}`;
  try {
    const revSnap = await getDocs(collection(db, "writingDocuments", docId, "revisions"));
    if (!revSnap.empty) {
      const batch = writeBatch(db);
      revSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, "writingDocuments", docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listWritingRevisions(docId: string): Promise<WritingRevisionRecord[]> {
  const path = `writingDocuments/${docId}/revisions`;
  try {
    const q = query(collection(db, path), orderBy("createdAt", "desc"), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<WritingRevisionRecord, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addWritingRevision(
  docId: string,
  input: {
    label: string;
    toolUsed: string;
    contentSnapshot: string;
  }
): Promise<WritingRevisionRecord> {
  const uid = requireUid();
  const revId = generateDocId("wrev");
  const path = `writingDocuments/${docId}/revisions/${revId}`;
  const snapshot = clamp(input.contentSnapshot, WRITING_LIMITS.textMax);

  const data = {
    ownerId: uid,
    label: clamp(input.label.trim() || "Saved Snapshot", WRITING_LIMITS.revisionLabelMax),
    toolUsed: clamp(input.toolUsed || "manual", WRITING_LIMITS.toolUsedMax),
    contentSnapshot: snapshot,
    wordCount: countWords(snapshot),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "writingDocuments", docId, "revisions", revId), data);
    return { id: revId, ...data } as WritingRevisionRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
