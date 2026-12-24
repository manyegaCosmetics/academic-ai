import { QualitativeCode } from "../types/dataAnalysis";

export async function recommendStatisticalTest(payload: {
  researchQuestion: string;
  rowCount: number;
  variablesSummary: string;
}): Promise<{ text: string }> {
  const resp = await fetch("/api/data/recommend-test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || "Could not generate statistical recommendation.");
  return data;
}

export async function interpretStatisticalOutput(payload: {
  analysisType: string;
  datasetName: string;
  computedOutputJson: string;
  userQuestion?: string;
}): Promise<{ text: string }> {
  const resp = await fetch("/api/data/interpret", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || "Could not interpret statistical output.");
  return data;
}

export async function runQualitativeAnalysis(payload: {
  textData: string;
  researchQuestion?: string;
  approach?: "inductive" | "deductive" | "framework";
}): Promise<{ codes: QualitativeCode[]; synthesis: string }> {
  const resp = await fetch("/api/data/qualitative", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || "Could not perform thematic analysis.");
  return data;
}
