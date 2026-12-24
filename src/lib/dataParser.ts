import Papa from "papaparse";
import * as XLSX from "xlsx";
import mammoth from "mammoth";

export interface ParsedDatasetResult {
  fileName: string;
  format: "csv" | "xlsx" | "json" | "tsv" | "text" | "docx";
  sheetNames?: string[];
  activeSheet?: string;
  rows: Record<string, unknown>[];
  columns: string[];
  qualitativeText?: string;
}

const MAX_ROWS = 2000;
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

function normalizeSheetRows(rawRows: Record<string, unknown>[]): {
  rows: Record<string, unknown>[];
  columns: string[];
} {
  const sliced = rawRows.slice(0, MAX_ROWS);
  const colSet = new Set<string>();
  sliced.forEach((r) => Object.keys(r).forEach((k) => colSet.add(k)));
  const columns = Array.from(colSet).filter(Boolean);
  return { rows: sliced, columns };
}

export async function parseUploadedDataset(
  file: File,
  sheetName?: string
): Promise<ParsedDatasetResult> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("Dataset exceeds the 12 MB upload limit.");
  }

  const name = file.name || "dataset";
  const ext = name.split(".").pop()?.toLowerCase() || "";

  // Excel (.xlsx, .xls, .ods)
  if (["xlsx", "xls", "ods"].includes(ext)) {
    const buf = await file.arrayBuffer();
    const workbook = XLSX.read(buf, { type: "array" });
    const sheetNames = workbook.SheetNames;
    if (!sheetNames.length) throw new Error("Workbook contains no sheets.");
    const activeSheet = sheetName && sheetNames.includes(sheetName) ? sheetName : sheetNames[0];
    const ws = workbook.Sheets[activeSheet];
    const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "" });
    const { rows, columns } = normalizeSheetRows(raw);
    if (!rows.length) throw new Error("Selected sheet is empty.");
    return {
      fileName: name,
      format: "xlsx",
      sheetNames,
      activeSheet,
      rows,
      columns,
    };
  }

  // CSV / TSV
  if (ext === "csv" || ext === "tsv" || file.type === "text/csv") {
    const text = await file.text();
    const parsed = Papa.parse<Record<string, unknown>>(text.trim(), {
      header: true,
      dynamicTyping: true,
      skipEmptyLines: true,
      delimiter: ext === "tsv" ? "\t" : undefined,
    });
    if (!parsed.data || parsed.data.length === 0) {
      throw new Error("File appears empty or could not be parsed.");
    }
    const { rows, columns } = normalizeSheetRows(parsed.data);
    return {
      fileName: name,
      format: ext === "tsv" ? "tsv" : "csv",
      rows,
      columns,
    };
  }

  // JSON array
  if (ext === "json" || file.type === "application/json") {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const arr = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.data)
      ? parsed.data
      : null;
    if (!arr || !arr.length) {
      throw new Error("JSON must be a non-empty array of row objects.");
    }
    const { rows, columns } = normalizeSheetRows(arr as Record<string, unknown>[]);
    return { fileName: name, format: "json", rows, columns };
  }

  // DOCX qualitative transcript
  if (
    ext === "docx" ||
    file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    const buf = await file.arrayBuffer();
    const res = await mammoth.extractRawText({ arrayBuffer: buf });
    const text = res.value.trim();
    if (!text) throw new Error("DOCX contains no extractable text.");
    return {
      fileName: name,
      format: "docx",
      rows: [],
      columns: [],
      qualitativeText: text.slice(0, 145000),
    };
  }

  // Plain text / Markdown qualitative transcript
  if (["txt", "md"].includes(ext) || file.type.startsWith("text/")) {
    const text = (await file.text()).trim();
    if (!text) throw new Error("Text file is empty.");
    return {
      fileName: name,
      format: "text",
      rows: [],
      columns: [],
      qualitativeText: text.slice(0, 145000),
    };
  }

  throw new Error(
    "Unsupported file format. Upload .xlsx, .xls, .csv, .tsv, .json, .docx, .txt, or .md."
  );
}
