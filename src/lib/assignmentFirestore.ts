import {
  collection,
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
import { AcademicLevel, CitationStyle, ResponseDepth } from "../types/academic";
import {
  ASSIGNMENT_LIMITS,
  AssignmentFollowup,
  AssignmentQuestion,
  AssignmentRecord,
  AssignmentSourceType,
  QuestionStatus,
} from "../types/assignment";

function clamp(str: string, max: number): string {
  return (str || "").slice(0, max);
}

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("You must be signed in to manage assignments.");
  return uid;
}

export async function listAssignments(): Promise<AssignmentRecord[]> {
  const uid = requireUid();
  const path = "assignments";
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
      ...(d.data() as Omit<AssignmentRecord, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createAssignmentWithQuestions(input: {
  projectId?: string;
  title: string;
  subject: string;
  academicLevel: AcademicLevel;
  responseDepth: ResponseDepth;
  citationStyle: CitationStyle;
  sourceFileName: string;
  sourceFileType: AssignmentSourceType;
  extractedText: string;
  questions: { label: string; promptText: string; topic: string }[];
}): Promise<{ assignment: AssignmentRecord; questions: AssignmentQuestion[] }> {
  const uid = requireUid();
  const assignmentId = generateDocId("asgn");
  const path = `assignments/${assignmentId}`;

  try {
    const batch = writeBatch(db);
    const assignData = {
      ownerId: uid,
      projectId: clamp(input.projectId || "", 128),
      title: clamp(input.title.trim() || "Untitled Assignment", ASSIGNMENT_LIMITS.titleMax),
      subject: clamp(input.subject.trim() || "General Studies", ASSIGNMENT_LIMITS.subjectMax),
      academicLevel: input.academicLevel,
      responseDepth: input.responseDepth,
      citationStyle: input.citationStyle,
      sourceFileName: clamp(input.sourceFileName || "Direct Input", ASSIGNMENT_LIMITS.sourceFileNameMax),
      sourceFileType: input.sourceFileType,
      extractedText: clamp(input.extractedText, ASSIGNMENT_LIMITS.extractedTextMax),
      documentDraft: "",
      questionCount: input.questions.length,
      solvedCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    batch.set(doc(db, "assignments", assignmentId), assignData);

    const createdQuestions: AssignmentQuestion[] = [];
    input.questions.slice(0, 60).forEach((q, idx) => {
      const qId = generateDocId(`q${idx + 1}`);
      const qData = {
        ownerId: uid,
        orderIndex: idx,
        label: clamp(q.label || `Q${idx + 1}`, ASSIGNMENT_LIMITS.labelMax),
        promptText: clamp(q.promptText.trim(), ASSIGNMENT_LIMITS.promptTextMax),
        topic: clamp(q.topic || "General", ASSIGNMENT_LIMITS.topicMax),
        status: "pending" as QuestionStatus,
        solutionMarkdown: "",
        editedMarkdown: "",
        simplerExplanation: "",
        alternativeMethods: "",
        diagramSvg: "",
        referencesText: "",
        model: "",
        updatedAt: serverTimestamp(),
      };
      batch.set(doc(db, "assignments", assignmentId, "questions", qId), qData);
      createdQuestions.push({ id: qId, ...qData, updatedAt: new Date() });
    });

    await batch.commit();
    return {
      assignment: {
        id: assignmentId,
        ...assignData,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      questions: createdQuestions,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function listAssignmentQuestions(
  assignmentId: string
): Promise<AssignmentQuestion[]> {
  const path = `assignments/${assignmentId}/questions`;
  try {
    const q = query(collection(db, path), orderBy("orderIndex", "asc"), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AssignmentQuestion, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateAssignmentQuestion(
  assignmentId: string,
  questionId: string,
  updates: Partial<{
    label: string;
    promptText: string;
    topic: string;
    status: QuestionStatus;
    solutionMarkdown: string;
    editedMarkdown: string;
    simplerExplanation: string;
    alternativeMethods: string;
    diagramSvg: string;
    referencesText: string;
    model: string;
  }>
): Promise<void> {
  const path = `assignments/${assignmentId}/questions/${questionId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.label !== undefined) payload.label = clamp(updates.label, ASSIGNMENT_LIMITS.labelMax);
    if (updates.promptText !== undefined)
      payload.promptText = clamp(updates.promptText, ASSIGNMENT_LIMITS.promptTextMax);
    if (updates.topic !== undefined) payload.topic = clamp(updates.topic, ASSIGNMENT_LIMITS.topicMax);
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.solutionMarkdown !== undefined)
      payload.solutionMarkdown = clamp(updates.solutionMarkdown, ASSIGNMENT_LIMITS.markdownMax);
    if (updates.editedMarkdown !== undefined)
      payload.editedMarkdown = clamp(updates.editedMarkdown, ASSIGNMENT_LIMITS.markdownMax);
    if (updates.simplerExplanation !== undefined)
      payload.simplerExplanation = clamp(updates.simplerExplanation, ASSIGNMENT_LIMITS.markdownMax);
    if (updates.alternativeMethods !== undefined)
      payload.alternativeMethods = clamp(updates.alternativeMethods, ASSIGNMENT_LIMITS.markdownMax);
    if (updates.diagramSvg !== undefined)
      payload.diagramSvg = clamp(updates.diagramSvg, ASSIGNMENT_LIMITS.diagramSvgMax);
    if (updates.referencesText !== undefined)
      payload.referencesText = clamp(updates.referencesText, ASSIGNMENT_LIMITS.referencesMax);
    if (updates.model !== undefined) payload.model = clamp(updates.model, 80);

    await updateDoc(doc(db, "assignments", assignmentId, "questions", questionId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateAssignmentMeta(
  assignmentId: string,
  updates: Partial<{
    projectId: string;
    title: string;
    subject: string;
    academicLevel: AcademicLevel;
    responseDepth: ResponseDepth;
    citationStyle: CitationStyle;
    documentDraft: string;
    questionCount: number;
    solvedCount: number;
  }>
): Promise<void> {
  const path = `assignments/${assignmentId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.projectId !== undefined) payload.projectId = clamp(updates.projectId, 128);
    if (updates.title !== undefined) payload.title = clamp(updates.title, ASSIGNMENT_LIMITS.titleMax);
    if (updates.subject !== undefined) payload.subject = clamp(updates.subject, ASSIGNMENT_LIMITS.subjectMax);
    if (updates.academicLevel !== undefined) payload.academicLevel = updates.academicLevel;
    if (updates.responseDepth !== undefined) payload.responseDepth = updates.responseDepth;
    if (updates.citationStyle !== undefined) payload.citationStyle = updates.citationStyle;
    if (updates.documentDraft !== undefined)
      payload.documentDraft = clamp(updates.documentDraft, ASSIGNMENT_LIMITS.documentDraftMax);
    if (updates.questionCount !== undefined) payload.questionCount = Math.max(0, updates.questionCount);
    if (updates.solvedCount !== undefined) payload.solvedCount = Math.max(0, updates.solvedCount);

    await updateDoc(doc(db, "assignments", assignmentId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function listAssignmentFollowups(
  assignmentId: string
): Promise<AssignmentFollowup[]> {
  const path = `assignments/${assignmentId}/followups`;
  try {
    const q = query(collection(db, path), orderBy("createdAt", "asc"), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AssignmentFollowup, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addAssignmentFollowup(
  assignmentId: string,
  input: {
    questionId: string;
    role: "user" | "assistant";
    content: string;
    model: string;
  }
): Promise<AssignmentFollowup> {
  const uid = requireUid();
  const id = generateDocId("fu");
  const path = `assignments/${assignmentId}/followups/${id}`;
  try {
    const data = {
      ownerId: uid,
      questionId: clamp(input.questionId, 128),
      role: input.role,
      content: clamp(input.content, ASSIGNMENT_LIMITS.followupMax),
      model: clamp(input.model, 80),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, "assignments", assignmentId, "followups", id), data);
    return { id, ...data, createdAt: new Date() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteAssignment(assignmentId: string): Promise<void> {
  const path = `assignments/${assignmentId}`;
  try {
    const [qSnap, fSnap] = await Promise.all([
      getDocs(query(collection(db, `assignments/${assignmentId}/questions`), limit(100))),
      getDocs(query(collection(db, `assignments/${assignmentId}/followups`), limit(150))),
    ]);
    const batch = writeBatch(db);
    qSnap.docs.forEach((d) => batch.delete(d.ref));
    fSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, "assignments", assignmentId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
