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
  DATA_LIMITS,
  DataAnalysisRunRecord,
  DataProjectRecord,
} from "../types/dataAnalysis";

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("You must be signed in to save datasets and analysis runs.");
  return uid;
}

function clamp(str: string | undefined | null, max: number): string {
  return (str ?? "").slice(0, max);
}

export async function listDataProjects(): Promise<DataProjectRecord[]> {
  const uid = requireUid();
  const path = "dataProjects";
  try {
    const q = query(
      collection(db, path),
      where("ownerId", "==", uid),
      orderBy("updatedAt", "desc"),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<DataProjectRecord, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createDataProject(input: {
  title: string;
  datasetName: string;
  sourceFormat: DataProjectRecord["sourceFormat"];
  rowCount: number;
  columnCount: number;
  originalDataJson: string;
  columnsJson: string;
  inspectionJson: string;
  qualitativeText?: string;
  linkedProjectId?: string;
}): Promise<DataProjectRecord> {
  const uid = requireUid();
  const id = generateDocId("dproj");
  const path = `dataProjects/${id}`;

  const data = {
    ownerId: uid,
    linkedProjectId: clamp(input.linkedProjectId || "", 128),
    title: clamp(input.title.trim() || "Untitled Dataset", DATA_LIMITS.titleMax),
    datasetName: clamp(input.datasetName || "dataset", DATA_LIMITS.datasetNameMax),
    sourceFormat: input.sourceFormat,
    rowCount: Math.max(0, Math.min(50000, Math.round(input.rowCount))),
    columnCount: Math.max(0, Math.min(500, Math.round(input.columnCount))),
    originalDataJson: clamp(input.originalDataJson, DATA_LIMITS.originalDataJsonMax),
    columnsJson: clamp(input.columnsJson, DATA_LIMITS.columnsJsonMax),
    inspectionJson: clamp(input.inspectionJson, DATA_LIMITS.inspectionJsonMax),
    qualitativeText: clamp(input.qualitativeText || "", DATA_LIMITS.qualitativeTextMax),
    themesJson: "[]",
    notes: "",
    analysisCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "dataProjects", id), data);
    return { id, ...data } as DataProjectRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateDataProject(
  projectId: string,
  patch: Partial<{
    linkedProjectId: string;
    title: string;
    qualitativeText: string;
    themesJson: string;
    notes: string;
    analysisCount: number;
  }>
): Promise<void> {
  const path = `dataProjects/${projectId}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.linkedProjectId !== undefined) clean.linkedProjectId = clamp(patch.linkedProjectId, 128);
  if (patch.title !== undefined) clean.title = clamp(patch.title.trim() || "Untitled Dataset", DATA_LIMITS.titleMax);
  if (patch.qualitativeText !== undefined) clean.qualitativeText = clamp(patch.qualitativeText, DATA_LIMITS.qualitativeTextMax);
  if (patch.themesJson !== undefined) clean.themesJson = clamp(patch.themesJson, DATA_LIMITS.themesJsonMax);
  if (patch.notes !== undefined) clean.notes = clamp(patch.notes, DATA_LIMITS.notesMax);
  if (patch.analysisCount !== undefined) clean.analysisCount = Math.max(0, Math.min(5000, Math.round(patch.analysisCount)));

  try {
    await updateDoc(doc(db, "dataProjects", projectId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteDataProject(projectId: string): Promise<void> {
  const path = `dataProjects/${projectId}`;
  try {
    const runsSnap = await getDocs(collection(db, "dataProjects", projectId, "runs"));
    if (!runsSnap.empty) {
      const batch = writeBatch(db);
      runsSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, "dataProjects", projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listDataRuns(projectId: string): Promise<DataAnalysisRunRecord[]> {
  const path = `dataProjects/${projectId}/runs`;
  try {
    const q = query(collection(db, path), orderBy("createdAt", "desc"), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<DataAnalysisRunRecord, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addDataRun(
  projectId: string,
  input: {
    label: string;
    kind: DataAnalysisRunRecord["kind"];
    configJson: string;
    resultJson: string;
    aiInterpretation: string;
  }
): Promise<DataAnalysisRunRecord> {
  const uid = requireUid();
  const id = generateDocId("drun");
  const path = `dataProjects/${projectId}/runs/${id}`;
  const data = {
    ownerId: uid,
    label: clamp(input.label.trim() || "Analysis Run", DATA_LIMITS.runLabelMax),
    kind: input.kind,
    configJson: clamp(input.configJson, DATA_LIMITS.configJsonMax),
    resultJson: clamp(input.resultJson, DATA_LIMITS.resultJsonMax),
    aiInterpretation: clamp(input.aiInterpretation, DATA_LIMITS.interpretationMax),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, "dataProjects", projectId, "runs", id), data);
    return { id, ...data } as DataAnalysisRunRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
