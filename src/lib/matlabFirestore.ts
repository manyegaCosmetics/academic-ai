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
import {
  MATLAB_LIMITS,
  MatlabProjectRecord,
  MatlabRunRecord,
  MatlabWorkspaceVariable,
} from "../types/matlab";

function clamp(str: string, max: number): string {
  return (str || "").slice(0, max);
}

function clampInt(val: number, min: number, max: number): number {
  const n = Number.isFinite(val) ? Math.round(val) : min;
  return Math.max(min, Math.min(max, n));
}

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error("You must be signed in to save MATLAB projects.");
  }
  return uid;
}

export function sanitizeScriptName(name: string): string {
  const cleaned = (name || "main.m")
    .trim()
    .replace(/[^a-zA-Z0-9_.-]/g, "_")
    .replace(/\.m$/i, "");
  return clamp(`${cleaned || "main"}.m`, MATLAB_LIMITS.scriptNameMax);
}

export async function listMatlabProjects(): Promise<MatlabProjectRecord[]> {
  const uid = requireUid();
  const path = "matlabProjects";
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
      ...(d.data() as Omit<MatlabProjectRecord, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createMatlabProject(input: {
  linkedProjectId?: string;
  title: string;
  description?: string;
  category?: string;
  scriptName?: string;
  code?: string;
  mathDerivation?: string;
  explanation?: string;
  improvements?: string;
  lastRunOutput?: string;
  lastRunError?: string;
  lastEngine?: string;
  datasetCount?: number;
}): Promise<MatlabProjectRecord> {
  const uid = requireUid();
  const id = generateDocId("mlab");
  const path = `matlabProjects/${id}`;
  try {
    const data = {
      ownerId: uid,
      linkedProjectId: clamp(input.linkedProjectId || "", 128),
      title: clamp((input.title || "Untitled MATLAB Script").trim(), MATLAB_LIMITS.titleMax),
      description: clamp(input.description || "", MATLAB_LIMITS.descriptionMax),
      category: clamp(input.category || "General Scientific Computing", MATLAB_LIMITS.categoryMax),
      scriptName: sanitizeScriptName(input.scriptName || "main.m"),
      code: clamp(input.code || "", MATLAB_LIMITS.codeMax),
      mathDerivation: clamp(input.mathDerivation || "", MATLAB_LIMITS.derivationMax),
      explanation: clamp(input.explanation || "", MATLAB_LIMITS.explanationMax),
      improvements: clamp(input.improvements || "", MATLAB_LIMITS.improvementsMax),
      lastRunOutput: clamp(input.lastRunOutput || "", MATLAB_LIMITS.outputMax),
      lastRunError: clamp(input.lastRunError || "", MATLAB_LIMITS.errorMax),
      lastEngine: clamp(input.lastEngine || "none", 40),
      datasetCount: clampInt(input.datasetCount ?? 0, 0, 50),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, "matlabProjects", id), data);
    return {
      id,
      ...data,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateMatlabProject(
  id: string,
  updates: Partial<{
    linkedProjectId: string;
    title: string;
    description: string;
    category: string;
    scriptName: string;
    code: string;
    mathDerivation: string;
    explanation: string;
    improvements: string;
    lastRunOutput: string;
    lastRunError: string;
    lastEngine: string;
    datasetCount: number;
  }>
): Promise<void> {
  const path = `matlabProjects/${id}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.linkedProjectId !== undefined) {
      payload.linkedProjectId = clamp(updates.linkedProjectId, 128);
    }
    if (updates.title !== undefined) {
      payload.title = clamp(updates.title.trim() || "Untitled MATLAB Script", MATLAB_LIMITS.titleMax);
    }
    if (updates.description !== undefined) {
      payload.description = clamp(updates.description, MATLAB_LIMITS.descriptionMax);
    }
    if (updates.category !== undefined) {
      payload.category = clamp(updates.category, MATLAB_LIMITS.categoryMax);
    }
    if (updates.scriptName !== undefined) {
      payload.scriptName = sanitizeScriptName(updates.scriptName);
    }
    if (updates.code !== undefined) {
      payload.code = clamp(updates.code, MATLAB_LIMITS.codeMax);
    }
    if (updates.mathDerivation !== undefined) {
      payload.mathDerivation = clamp(updates.mathDerivation, MATLAB_LIMITS.derivationMax);
    }
    if (updates.explanation !== undefined) {
      payload.explanation = clamp(updates.explanation, MATLAB_LIMITS.explanationMax);
    }
    if (updates.improvements !== undefined) {
      payload.improvements = clamp(updates.improvements, MATLAB_LIMITS.improvementsMax);
    }
    if (updates.lastRunOutput !== undefined) {
      payload.lastRunOutput = clamp(updates.lastRunOutput, MATLAB_LIMITS.outputMax);
    }
    if (updates.lastRunError !== undefined) {
      payload.lastRunError = clamp(updates.lastRunError, MATLAB_LIMITS.errorMax);
    }
    if (updates.lastEngine !== undefined) {
      payload.lastEngine = clamp(updates.lastEngine, 40);
    }
    if (updates.datasetCount !== undefined) {
      payload.datasetCount = clampInt(updates.datasetCount, 0, 50);
    }

    await updateDoc(doc(db, "matlabProjects", id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteMatlabProject(id: string): Promise<void> {
  const path = `matlabProjects/${id}`;
  try {
    const runsSnap = await getDocs(
      query(collection(db, `matlabProjects/${id}/runs`), limit(50))
    );
    const batch = writeBatch(db);
    runsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, "matlabProjects", id));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listMatlabRuns(projectId: string): Promise<MatlabRunRecord[]> {
  const path = `matlabProjects/${projectId}/runs`;
  try {
    const q = query(collection(db, path), orderBy("createdAt", "desc"), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<MatlabRunRecord, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function recordMatlabRun(
  projectId: string,
  input: {
    scriptName: string;
    codeSnapshot: string;
    engine: string;
    exitCode: number;
    durationMs: number;
    stdout: string;
    stderr: string;
    figureCount: number;
    variables: MatlabWorkspaceVariable[];
  }
): Promise<MatlabRunRecord> {
  const uid = requireUid();
  const runId = generateDocId("run");
  const path = `matlabProjects/${projectId}/runs/${runId}`;
  try {
    let variablesJson = "[]";
    try {
      const serialized = JSON.stringify(input.variables.slice(0, 60));
      variablesJson = serialized.length <= MATLAB_LIMITS.variablesJsonMax ? serialized : "[]";
    } catch {
      variablesJson = "[]";
    }

    const data = {
      ownerId: uid,
      scriptName: sanitizeScriptName(input.scriptName),
      codeSnapshot: clamp(input.codeSnapshot, MATLAB_LIMITS.codeMax),
      engine: clamp(input.engine || "none", 40),
      exitCode: clampInt(input.exitCode, -255, 255),
      durationMs: clampInt(input.durationMs, 0, 120000),
      stdout: clamp(input.stdout, MATLAB_LIMITS.outputMax),
      stderr: clamp(input.stderr, MATLAB_LIMITS.errorMax),
      figureCount: clampInt(input.figureCount, 0, 20),
      variablesJson,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, "matlabProjects", projectId, "runs", runId), data);
    return {
      id: runId,
      ...data,
      createdAt: new Date(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
