import mammoth from "mammoth";
import { AssignmentSourceType } from "../types/assignment";

export interface PreparedDocumentPayload {
  fileName: string;
  sourceFileType: AssignmentSourceType;
  mimeType: string;
  text?: string;
  fileData?: string; // base64 without data URL prefix
  sizeBytes: number;
}

const MAX_BINARY_BYTES = 10 * 1024 * 1024; // 10 MB for PDF / images
const MAX_TEXT_BYTES = 2 * 1024 * 1024;

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Could not read file contents."));
    reader.readAsDataURL(file);
  });
}

function fileToArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(new Error("Could not read DOCX file."));
    reader.readAsArrayBuffer(file);
  });
}

function fileToText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read text file."));
    reader.readAsText(file);
  });
}

export async function prepareUploadedDocument(file: File): Promise<PreparedDocumentPayload> {
  const name = file.name || "assignment";
  const ext = name.split(".").pop()?.toLowerCase() || "";
  const mime = file.type || "";

  if (ext === "doc") {
    throw new Error(
      "Legacy .doc binary files are not supported directly. Please save as .docx or .pdf and re-upload."
    );
  }

  // PDF — sent to Gemini multimodal document extractor on server
  if (ext === "pdf" || mime === "application/pdf") {
    if (file.size > MAX_BINARY_BYTES) {
      throw new Error("PDF exceeds the 10 MB upload limit. Please compress or split it.");
    }
    const base64 = await fileToBase64(file);
    return {
      fileName: name,
      sourceFileType: "pdf",
      mimeType: "application/pdf",
      fileData: base64,
      sizeBytes: file.size,
    };
  }

  // Images (scanned worksheets, handwritten math, screenshots)
  if (["png", "jpg", "jpeg", "webp"].includes(ext) || mime.startsWith("image/")) {
    if (file.size > MAX_BINARY_BYTES) {
      throw new Error("Image exceeds the 10 MB upload limit.");
    }
    const safeMime =
      mime === "image/png" || mime === "image/jpeg" || mime === "image/webp"
        ? mime
        : ext === "png"
        ? "image/png"
        : ext === "webp"
        ? "image/webp"
        : "image/jpeg";
    const base64 = await fileToBase64(file);
    return {
      fileName: name,
      sourceFileType: "image",
      mimeType: safeMime,
      fileData: base64,
      sizeBytes: file.size,
    };
  }

  // DOCX — real local extraction via mammoth
  if (
    ext === "docx" ||
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    if (file.size > MAX_BINARY_BYTES) {
      throw new Error("DOCX document exceeds the 10 MB upload limit.");
    }
    const buffer = await fileToArrayBuffer(file);
    const extracted = await mammoth.extractRawText({ arrayBuffer: buffer });
    const text = extracted.value?.trim() || "";
    if (!text) {
      throw new Error("No readable text was found inside this DOCX document.");
    }
    return {
      fileName: name,
      sourceFileType: "docx",
      mimeType: mime || "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      text,
      sizeBytes: file.size,
    };
  }

  // Plain text, Markdown, LaTeX, CSV, Python, MATLAB text assignments
  if (["txt", "md", "tex", "csv", "m", "py", "json", "rtf"].includes(ext) || mime.startsWith("text/")) {
    if (file.size > MAX_TEXT_BYTES) {
      throw new Error("Text file exceeds the 2 MB upload limit.");
    }
    const text = await fileToText(file);
    if (!text.trim()) {
      throw new Error("The uploaded text file is empty.");
    }
    const sourceFileType: AssignmentSourceType =
      ext === "md" ? "markdown" : ext === "tex" ? "latex" : "text";
    return {
      fileName: name,
      sourceFileType,
      mimeType: mime || "text/plain",
      text,
      sizeBytes: file.size,
    };
  }

  throw new Error(
    `Unsupported file format (.${ext || "unknown"}). Upload PDF, DOCX, PNG, JPG, WEBP, TXT, MD, or TEX files.`
  );
}
