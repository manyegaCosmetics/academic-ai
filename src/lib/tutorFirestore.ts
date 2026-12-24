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
  EMPTY_LESSON,
  TUTOR_LIMITS,
  TutorLevel,
  TutorMessageRecord,
  TutorMode,
  TutorQuizAttemptRecord,
  TutorSessionRecord,
  TutorSourceFileType,
} from "../types/tutor";

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("You must be signed in to save tutor lessons.");
  return uid;
}

function clamp(str: string | undefined | null, max: number): string {
  return (str ?? "").slice(0, max);
}

export async function listTutorSessions(): Promise<TutorSessionRecord[]> {
  const uid = requireUid();
  const path = "tutorSessions";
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
      ...(d.data() as Omit<TutorSessionRecord, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createTutorSession(input: {
  title: string;
  topic: string;
  discipline: string;
  level: TutorLevel;
  mode: TutorMode;
  linkedProjectId?: string;
  sourceFileName?: string;
  sourceFileType?: TutorSourceFileType;
  documentText?: string;
  chaptersJson?: string;
}): Promise<TutorSessionRecord> {
  const uid = requireUid();
  const sessionId = generateDocId("tses");
  const path = `tutorSessions/${sessionId}`;

  const data = {
    ownerId: uid,
    linkedProjectId: clamp(input.linkedProjectId || "", 128),
    title: clamp(input.title.trim() || "New Study Session", TUTOR_LIMITS.titleMax),
    topic: clamp(input.topic.trim(), TUTOR_LIMITS.topicMax),
    discipline: clamp(input.discipline || "Interdisciplinary", TUTOR_LIMITS.disciplineMax),
    level: input.level,
    mode: input.mode,
    sourceFileName: clamp(input.sourceFileName || "", TUTOR_LIMITS.sourceFileNameMax),
    sourceFileType: (input.sourceFileType || "none") as TutorSourceFileType,
    documentText: clamp(input.documentText || "", TUTOR_LIMITS.documentTextMax),
    chaptersJson: clamp(input.chaptersJson || "[]", TUTOR_LIMITS.chaptersJsonMax),
    lessonJson: JSON.stringify(EMPTY_LESSON),
    visualSvg: "",
    referencesJson: "[]",
    flashcardsJson: "[]",
    quizJson: "[]",
    stagesCompletedJson: "[]",
    masteryScore: 0,
    quizAttemptsCount: 0,
    studyMinutes: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "tutorSessions", sessionId), data);
    return { id: sessionId, ...data } as TutorSessionRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTutorSession(
  sessionId: string,
  patch: Partial<{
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
  }>
): Promise<void> {
  const path = `tutorSessions/${sessionId}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (patch.linkedProjectId !== undefined) clean.linkedProjectId = clamp(patch.linkedProjectId, 128);
  if (patch.title !== undefined) clean.title = clamp(patch.title.trim() || "Study Session", TUTOR_LIMITS.titleMax);
  if (patch.topic !== undefined) clean.topic = clamp(patch.topic, TUTOR_LIMITS.topicMax);
  if (patch.discipline !== undefined) clean.discipline = clamp(patch.discipline, TUTOR_LIMITS.disciplineMax);
  if (patch.level !== undefined) clean.level = patch.level;
  if (patch.mode !== undefined) clean.mode = patch.mode;
  if (patch.sourceFileName !== undefined) clean.sourceFileName = clamp(patch.sourceFileName, TUTOR_LIMITS.sourceFileNameMax);
  if (patch.sourceFileType !== undefined) clean.sourceFileType = patch.sourceFileType;
  if (patch.documentText !== undefined) clean.documentText = clamp(patch.documentText, TUTOR_LIMITS.documentTextMax);
  if (patch.chaptersJson !== undefined) clean.chaptersJson = clamp(patch.chaptersJson, TUTOR_LIMITS.chaptersJsonMax);
  if (patch.lessonJson !== undefined) clean.lessonJson = clamp(patch.lessonJson, TUTOR_LIMITS.lessonJsonMax);
  if (patch.visualSvg !== undefined) clean.visualSvg = clamp(patch.visualSvg, TUTOR_LIMITS.visualSvgMax);
  if (patch.referencesJson !== undefined) clean.referencesJson = clamp(patch.referencesJson, TUTOR_LIMITS.referencesJsonMax);
  if (patch.flashcardsJson !== undefined) clean.flashcardsJson = clamp(patch.flashcardsJson, TUTOR_LIMITS.flashcardsJsonMax);
  if (patch.quizJson !== undefined) clean.quizJson = clamp(patch.quizJson, TUTOR_LIMITS.quizJsonMax);
  if (patch.stagesCompletedJson !== undefined) clean.stagesCompletedJson = clamp(patch.stagesCompletedJson, TUTOR_LIMITS.stagesCompletedJsonMax);
  if (patch.masteryScore !== undefined) clean.masteryScore = Math.max(0, Math.min(100, Math.round(patch.masteryScore)));
  if (patch.quizAttemptsCount !== undefined) clean.quizAttemptsCount = Math.max(0, Math.min(10000, Math.round(patch.quizAttemptsCount)));
  if (patch.studyMinutes !== undefined) clean.studyMinutes = Math.max(0, Math.min(100000, Math.round(patch.studyMinutes)));

  try {
    await updateDoc(doc(db, "tutorSessions", sessionId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTutorSession(sessionId: string): Promise<void> {
  const path = `tutorSessions/${sessionId}`;
  try {
    for (const sub of ["messages", "attempts"] as const) {
      const snap = await getDocs(collection(db, "tutorSessions", sessionId, sub));
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }
    await deleteDoc(doc(db, "tutorSessions", sessionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// MESSAGES
export async function listTutorMessages(sessionId: string): Promise<TutorMessageRecord[]> {
  const path = `tutorSessions/${sessionId}/messages`;
  try {
    const q = query(collection(db, path), orderBy("createdAt", "asc"), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<TutorMessageRecord, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addTutorMessage(
  sessionId: string,
  input: { role: "user" | "assistant"; content: string; citedPages?: string; model?: string }
): Promise<TutorMessageRecord> {
  const uid = requireUid();
  const msgId = generateDocId("tmsg");
  const path = `tutorSessions/${sessionId}/messages/${msgId}`;
  const data = {
    ownerId: uid,
    role: input.role,
    content: clamp(input.content, TUTOR_LIMITS.messageContentMax),
    citedPages: clamp(input.citedPages || "", TUTOR_LIMITS.citedPagesMax),
    model: clamp(input.model || "gemini-helium", 80),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, "tutorSessions", sessionId, "messages", msgId), data);
    return { id: msgId, ...data } as TutorMessageRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// QUIZ ATTEMPTS
export async function listTutorAttempts(sessionId: string): Promise<TutorQuizAttemptRecord[]> {
  const path = `tutorSessions/${sessionId}/attempts`;
  try {
    const q = query(collection(db, path), orderBy("createdAt", "desc"), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<TutorQuizAttemptRecord, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addTutorAttempt(
  sessionId: string,
  input: {
    scorePercent: number;
    correctCount: number;
    totalCount: number;
    answersJson: string;
    recommendations: string;
  }
): Promise<TutorQuizAttemptRecord> {
  const uid = requireUid();
  const attId = generateDocId("tatt");
  const path = `tutorSessions/${sessionId}/attempts/${attId}`;
  const data = {
    ownerId: uid,
    scorePercent: Math.max(0, Math.min(100, Math.round(input.scorePercent))),
    correctCount: Math.max(0, Math.min(100, Math.round(input.correctCount))),
    totalCount: Math.max(0, Math.min(100, Math.round(input.totalCount))),
    answersJson: clamp(input.answersJson, TUTOR_LIMITS.answersJsonMax),
    recommendations: clamp(input.recommendations, TUTOR_LIMITS.recommendationsMax),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, "tutorSessions", sessionId, "attempts", attId), data);
    return { id: attId, ...data } as TutorQuizAttemptRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
