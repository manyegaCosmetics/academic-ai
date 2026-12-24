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
  ChapterSectionType,
  DEFAULT_FORMATTING_TEMPLATE,
  DEFAULT_RESEARCH_CHAPTERS,
  MethodologyType,
  RESEARCH_LIMITS,
  ResearchChapterRecord,
  ResearchCitationStyle,
  ResearchProjectRecord,
  ResearchRevisionRecord,
  ResearchSourceRecord,
  ResearchStatus,
  SourceProvider,
  SourceVerificationStatus,
  countWords,
} from "../types/research";

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("You must be signed in to save research projects.");
  return uid;
}

function clamp(str: string | undefined | null, max: number): string {
  return (str ?? "").slice(0, max);
}

// ======================================================
// RESEARCH PROJECTS
// ======================================================

export async function listResearchProjects(): Promise<ResearchProjectRecord[]> {
  const uid = requireUid();
  const path = "researchProjects";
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
      ...(d.data() as Omit<ResearchProjectRecord, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createResearchProject(input: {
  title: string;
  subtitle?: string;
  discipline: string;
  topic?: string;
  methodologyType?: MethodologyType;
  citationStyle?: ResearchCitationStyle;
  linkedProjectId?: string;
}): Promise<{ project: ResearchProjectRecord; chapters: ResearchChapterRecord[] }> {
  const uid = requireUid();
  const projectId = generateDocId("rproj");
  const ref = doc(db, "researchProjects", projectId);

  const projectData = {
    ownerId: uid,
    linkedProjectId: clamp(input.linkedProjectId, 128),
    title: clamp(input.title.trim() || "Untitled Research Project", RESEARCH_LIMITS.titleMax),
    subtitle: clamp(input.subtitle || "", RESEARCH_LIMITS.subtitleMax),
    discipline: clamp(input.discipline || "Interdisciplinary", RESEARCH_LIMITS.disciplineMax),
    topic: clamp(input.topic || "", RESEARCH_LIMITS.topicMax),
    problemStatement: "",
    background: "",
    objectives: "",
    researchQuestions: "",
    hypotheses: "",
    significance: "",
    scope: "",
    methodologyType: (input.methodologyType || "mixed") as MethodologyType,
    citationStyle: (input.citationStyle || "APA 7") as ResearchCitationStyle,
    status: "planning" as ResearchStatus,
    templateJson: JSON.stringify(DEFAULT_FORMATTING_TEMPLATE).slice(
      0,
      RESEARCH_LIMITS.templateJsonMax
    ),
    chapterCount: DEFAULT_RESEARCH_CHAPTERS.length,
    sourceCount: 0,
    wordCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, projectData);
    const seeded = await seedDefaultChapters(projectId);
    return {
      project: { id: projectId, ...projectData } as ResearchProjectRecord,
      chapters: seeded,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `researchProjects/${projectId}`);
  }
}

async function seedDefaultChapters(projectId: string): Promise<ResearchChapterRecord[]> {
  const uid = requireUid();
  const batch = writeBatch(db);
  const created: ResearchChapterRecord[] = [];

  DEFAULT_RESEARCH_CHAPTERS.forEach((tpl, idx) => {
    const chId = generateDocId("rch");
    const chRef = doc(db, "researchProjects", projectId, "chapters", chId);
    const chData = {
      ownerId: uid,
      orderIndex: idx,
      title: clamp(tpl.title, RESEARCH_LIMITS.chapterTitleMax),
      sectionType: tpl.sectionType as ChapterSectionType,
      content: "",
      notes: "",
      aiOrigin: "user" as const,
      wordCount: 0,
      updatedAt: serverTimestamp(),
    };
    batch.set(chRef, chData);
    created.push({ id: chId, ...chData } as ResearchChapterRecord);
  });

  await batch.commit();
  return created;
}

export async function updateResearchProject(
  projectId: string,
  patch: Partial<{
    linkedProjectId: string;
    title: string;
    subtitle: string;
    discipline: string;
    topic: string;
    problemStatement: string;
    background: string;
    objectives: string;
    researchQuestions: string;
    hypotheses: string;
    significance: string;
    scope: string;
    methodologyType: MethodologyType;
    citationStyle: ResearchCitationStyle;
    status: ResearchStatus;
    templateJson: string;
    chapterCount: number;
    sourceCount: number;
    wordCount: number;
  }>
): Promise<void> {
  const path = `researchProjects/${projectId}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (patch.linkedProjectId !== undefined) clean.linkedProjectId = clamp(patch.linkedProjectId, 128);
  if (patch.title !== undefined) clean.title = clamp(patch.title.trim() || "Untitled Research Project", RESEARCH_LIMITS.titleMax);
  if (patch.subtitle !== undefined) clean.subtitle = clamp(patch.subtitle, RESEARCH_LIMITS.subtitleMax);
  if (patch.discipline !== undefined) clean.discipline = clamp(patch.discipline, RESEARCH_LIMITS.disciplineMax);
  if (patch.topic !== undefined) clean.topic = clamp(patch.topic, RESEARCH_LIMITS.topicMax);
  if (patch.problemStatement !== undefined) clean.problemStatement = clamp(patch.problemStatement, RESEARCH_LIMITS.foundationFieldMax);
  if (patch.background !== undefined) clean.background = clamp(patch.background, RESEARCH_LIMITS.foundationFieldMax);
  if (patch.objectives !== undefined) clean.objectives = clamp(patch.objectives, RESEARCH_LIMITS.foundationFieldMax);
  if (patch.researchQuestions !== undefined) clean.researchQuestions = clamp(patch.researchQuestions, RESEARCH_LIMITS.foundationFieldMax);
  if (patch.hypotheses !== undefined) clean.hypotheses = clamp(patch.hypotheses, RESEARCH_LIMITS.foundationFieldMax);
  if (patch.significance !== undefined) clean.significance = clamp(patch.significance, RESEARCH_LIMITS.foundationFieldMax);
  if (patch.scope !== undefined) clean.scope = clamp(patch.scope, RESEARCH_LIMITS.foundationFieldMax);
  if (patch.methodologyType !== undefined) clean.methodologyType = patch.methodologyType;
  if (patch.citationStyle !== undefined) clean.citationStyle = patch.citationStyle;
  if (patch.status !== undefined) clean.status = patch.status;
  if (patch.templateJson !== undefined) clean.templateJson = clamp(patch.templateJson, RESEARCH_LIMITS.templateJsonMax);
  if (patch.chapterCount !== undefined) clean.chapterCount = Math.max(0, Math.min(50, Math.round(patch.chapterCount)));
  if (patch.sourceCount !== undefined) clean.sourceCount = Math.max(0, Math.min(500, Math.round(patch.sourceCount)));
  if (patch.wordCount !== undefined) clean.wordCount = Math.max(0, Math.min(500000, Math.round(patch.wordCount)));

  try {
    await updateDoc(doc(db, "researchProjects", projectId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteResearchProject(projectId: string): Promise<void> {
  const path = `researchProjects/${projectId}`;
  try {
    // Clean up subcollections first so no orphaned documents remain
    for (const sub of ["chapters", "sources", "revisions"] as const) {
      const snap = await getDocs(collection(db, "researchProjects", projectId, sub));
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }
    await deleteDoc(doc(db, "researchProjects", projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ======================================================
// CHAPTERS
// ======================================================

export async function listResearchChapters(projectId: string): Promise<ResearchChapterRecord[]> {
  const path = `researchProjects/${projectId}/chapters`;
  try {
    const q = query(collection(db, path), orderBy("orderIndex", "asc"), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ResearchChapterRecord, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createResearchChapter(
  projectId: string,
  input: {
    orderIndex: number;
    title: string;
    sectionType: ChapterSectionType;
    content?: string;
    notes?: string;
    aiOrigin?: "user" | "ai_draft" | "mixed";
  }
): Promise<ResearchChapterRecord> {
  const uid = requireUid();
  const chapterId = generateDocId("rch");
  const path = `researchProjects/${projectId}/chapters/${chapterId}`;
  const content = clamp(input.content || "", RESEARCH_LIMITS.chapterContentMax);

  const data = {
    ownerId: uid,
    orderIndex: Math.max(0, Math.min(100, Math.round(input.orderIndex))),
    title: clamp(input.title.trim() || "New Chapter", RESEARCH_LIMITS.chapterTitleMax),
    sectionType: input.sectionType,
    content,
    notes: clamp(input.notes || "", RESEARCH_LIMITS.chapterNotesMax),
    aiOrigin: input.aiOrigin || "user",
    wordCount: countWords(content),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "researchProjects", projectId, "chapters", chapterId), data);
    return { id: chapterId, ...data } as ResearchChapterRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateResearchChapter(
  projectId: string,
  chapterId: string,
  patch: Partial<{
    orderIndex: number;
    title: string;
    sectionType: ChapterSectionType;
    content: string;
    notes: string;
    aiOrigin: "user" | "ai_draft" | "mixed";
    wordCount: number;
  }>
): Promise<void> {
  const path = `researchProjects/${projectId}/chapters/${chapterId}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (patch.orderIndex !== undefined) clean.orderIndex = Math.max(0, Math.min(100, Math.round(patch.orderIndex)));
  if (patch.title !== undefined) clean.title = clamp(patch.title.trim() || "Untitled Chapter", RESEARCH_LIMITS.chapterTitleMax);
  if (patch.sectionType !== undefined) clean.sectionType = patch.sectionType;
  if (patch.content !== undefined) {
    const content = clamp(patch.content, RESEARCH_LIMITS.chapterContentMax);
    clean.content = content;
    clean.wordCount = countWords(content);
  }
  if (patch.notes !== undefined) clean.notes = clamp(patch.notes, RESEARCH_LIMITS.chapterNotesMax);
  if (patch.aiOrigin !== undefined) clean.aiOrigin = patch.aiOrigin;
  if (patch.wordCount !== undefined && patch.content === undefined) {
    clean.wordCount = Math.max(0, Math.min(200000, Math.round(patch.wordCount)));
  }

  try {
    await updateDoc(doc(db, "researchProjects", projectId, "chapters", chapterId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteResearchChapter(projectId: string, chapterId: string): Promise<void> {
  const path = `researchProjects/${projectId}/chapters/${chapterId}`;
  try {
    await deleteDoc(doc(db, "researchProjects", projectId, "chapters", chapterId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ======================================================
// SOURCES (VERIFIED REFERENCES)
// ======================================================

export async function listResearchSources(projectId: string): Promise<ResearchSourceRecord[]> {
  const path = `researchProjects/${projectId}/sources`;
  try {
    const q = query(collection(db, path), orderBy("createdAt", "desc"), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ResearchSourceRecord, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createResearchSource(
  projectId: string,
  input: {
    verificationStatus: SourceVerificationStatus;
    discoveryProvider: SourceProvider;
    title: string;
    authors: string[];
    year?: string;
    journal?: string;
    volume?: string;
    issue?: string;
    pages?: string;
    doi?: string;
    url?: string;
    abstractText?: string;
    aiSummary?: string;
    tags?: string[];
  }
): Promise<ResearchSourceRecord> {
  const uid = requireUid();
  const sourceId = generateDocId("rsrc");
  const path = `researchProjects/${projectId}/sources/${sourceId}`;

  const data = {
    ownerId: uid,
    verificationStatus: input.verificationStatus,
    discoveryProvider: input.discoveryProvider,
    title: clamp(input.title.trim() || "Untitled Source", RESEARCH_LIMITS.sourceTitleMax),
    authorsJson: clamp(JSON.stringify(input.authors || []), RESEARCH_LIMITS.authorsJsonMax),
    year: clamp(input.year || "", RESEARCH_LIMITS.yearMax),
    journal: clamp(input.journal || "", RESEARCH_LIMITS.journalMax),
    volume: clamp(input.volume || "", RESEARCH_LIMITS.volIssuePagesMax),
    issue: clamp(input.issue || "", RESEARCH_LIMITS.volIssuePagesMax),
    pages: clamp(input.pages || "", RESEARCH_LIMITS.volIssuePagesMax),
    doi: clamp(input.doi || "", RESEARCH_LIMITS.doiMax),
    url: clamp(input.url || "", RESEARCH_LIMITS.urlMax),
    abstractText: clamp(input.abstractText || "", RESEARCH_LIMITS.abstractMax),
    aiSummary: clamp(input.aiSummary || "", RESEARCH_LIMITS.summaryMax),
    tagsJson: clamp(JSON.stringify(input.tags || []), RESEARCH_LIMITS.tagsJsonMax),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "researchProjects", projectId, "sources", sourceId), data);
    return { id: sourceId, ...data } as ResearchSourceRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateResearchSource(
  projectId: string,
  sourceId: string,
  patch: Partial<{
    title: string;
    authors: string[];
    year: string;
    journal: string;
    volume: string;
    issue: string;
    pages: string;
    doi: string;
    url: string;
    abstractText: string;
    aiSummary: string;
    tags: string[];
  }>
): Promise<void> {
  const path = `researchProjects/${projectId}/sources/${sourceId}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (patch.title !== undefined) clean.title = clamp(patch.title.trim() || "Untitled Source", RESEARCH_LIMITS.sourceTitleMax);
  if (patch.authors !== undefined) clean.authorsJson = clamp(JSON.stringify(patch.authors), RESEARCH_LIMITS.authorsJsonMax);
  if (patch.year !== undefined) clean.year = clamp(patch.year, RESEARCH_LIMITS.yearMax);
  if (patch.journal !== undefined) clean.journal = clamp(patch.journal, RESEARCH_LIMITS.journalMax);
  if (patch.volume !== undefined) clean.volume = clamp(patch.volume, RESEARCH_LIMITS.volIssuePagesMax);
  if (patch.issue !== undefined) clean.issue = clamp(patch.issue, RESEARCH_LIMITS.volIssuePagesMax);
  if (patch.pages !== undefined) clean.pages = clamp(patch.pages, RESEARCH_LIMITS.volIssuePagesMax);
  if (patch.doi !== undefined) clean.doi = clamp(patch.doi, RESEARCH_LIMITS.doiMax);
  if (patch.url !== undefined) clean.url = clamp(patch.url, RESEARCH_LIMITS.urlMax);
  if (patch.abstractText !== undefined) clean.abstractText = clamp(patch.abstractText, RESEARCH_LIMITS.abstractMax);
  if (patch.aiSummary !== undefined) clean.aiSummary = clamp(patch.aiSummary, RESEARCH_LIMITS.summaryMax);
  if (patch.tags !== undefined) clean.tagsJson = clamp(JSON.stringify(patch.tags), RESEARCH_LIMITS.tagsJsonMax);

  try {
    await updateDoc(doc(db, "researchProjects", projectId, "sources", sourceId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteResearchSource(projectId: string, sourceId: string): Promise<void> {
  const path = `researchProjects/${projectId}/sources/${sourceId}`;
  try {
    await deleteDoc(doc(db, "researchProjects", projectId, "sources", sourceId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ======================================================
// REVISIONS (IMMUTABLE SNAPSHOTS)
// ======================================================

export async function listResearchRevisions(projectId: string): Promise<ResearchRevisionRecord[]> {
  const path = `researchProjects/${projectId}/revisions`;
  try {
    const q = query(collection(db, path), orderBy("createdAt", "desc"), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ResearchRevisionRecord, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createResearchRevision(
  projectId: string,
  input: {
    label: string;
    chapterId: string;
    chapterTitle: string;
    contentSnapshot: string;
  }
): Promise<ResearchRevisionRecord> {
  const uid = requireUid();
  const revId = generateDocId("rrev");
  const path = `researchProjects/${projectId}/revisions/${revId}`;
  const snapshot = clamp(input.contentSnapshot, RESEARCH_LIMITS.chapterContentMax);

  const data = {
    ownerId: uid,
    label: clamp(input.label.trim() || "Saved Snapshot", RESEARCH_LIMITS.revisionLabelMax),
    chapterId: clamp(input.chapterId, 128),
    chapterTitle: clamp(input.chapterTitle, RESEARCH_LIMITS.chapterTitleMax),
    contentSnapshot: snapshot,
    wordCount: countWords(snapshot),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "researchProjects", projectId, "revisions", revId), data);
    return { id: revId, ...data } as ResearchRevisionRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
