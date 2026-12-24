import { jsPDF } from "jspdf";
import {
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { saveAs } from "file-saver";
import JSZip from "jszip";
import {
  MatlabDatasetAsset,
  MatlabPlotFigure,
  MatlabWorkspaceVariable,
} from "../types/matlab";
import { sanitizeScriptName } from "./matlabFirestore";

export interface MatlabExportContext {
  title: string;
  category: string;
  description: string;
  scriptName: string;
  code: string;
  mathDerivation: string;
  explanation: string;
  improvements: string;
  stdout: string;
  stderr: string;
  engineLabel: string;
  variables: MatlabWorkspaceVariable[];
  figures: MatlabPlotFigure[];
  datasets: MatlabDatasetAsset[];
}

function baseFileSlug(name: string): string {
  return (name || "matlab_project")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 60) || "matlab_project";
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function figureToPngBase64(fig: MatlabPlotFigure): Promise<string | null> {
  if (!fig.dataBase64) return null;
  if (fig.mimeType === "image/png") return fig.dataBase64;
  if (fig.mimeType !== "image/svg+xml") return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        const w = img.naturalWidth || 680;
        const h = img.naturalHeight || 400;
        canvas.width = w * 2;
        canvas.height = h * 2;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(2, 2);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/png");
        resolve(dataUrl.split(",")[1] || null);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = `data:image/svg+xml;base64,${fig.dataBase64}`;
  });
}

function buildValidMFileContent(ctx: MatlabExportContext): string {
  const scriptFile = sanitizeScriptName(ctx.scriptName);
  const headerLines = [
    `%% ${ctx.title || scriptFile}`,
    `% File:     ${scriptFile}`,
    `% Category: ${ctx.category || "General Scientific Computing"}`,
    `% Exported: ${new Date().toISOString()}`,
    `% Platform: Academic AI MATLAB Lab (MATLAB / GNU Octave compatible)`,
  ];
  if (ctx.description.trim()) {
    headerLines.push("%");
    ctx.description
      .trim()
      .split(/\r?\n/)
      .slice(0, 8)
      .forEach((line) => headerLines.push(`% ${line.trim()}`));
  }
  headerLines.push("");

  const cleanCode = (ctx.code || "").replace(/\r\n/g, "\n").trim();
  return `${headerLines.join("\n")}\n${cleanCode}\n`;
}

export function exportMatlabMFile(ctx: MatlabExportContext): string {
  const fileName = sanitizeScriptName(ctx.scriptName);
  const content = buildValidMFileContent(ctx);
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  saveAs(blob, fileName);
  return fileName;
}

function buildMarkdownReport(ctx: MatlabExportContext): string {
  const sections: string[] = [
    `# ${ctx.title || "MATLAB Lab Report"}`,
    "",
    `- **Script:** \`${sanitizeScriptName(ctx.scriptName)}\``,
    `- **Category:** ${ctx.category || "General Scientific Computing"}`,
    `- **Execution Engine:** ${ctx.engineLabel || "Not executed"}`,
    `- **Exported:** ${new Date().toLocaleString()}`,
    "",
  ];

  if (ctx.description.trim()) {
    sections.push("## Problem Statement", "", ctx.description.trim(), "");
  }
  if (ctx.mathDerivation.trim()) {
    sections.push("## Mathematical Approach & Derivation", "", ctx.mathDerivation.trim(), "");
  }

  sections.push(
    "## MATLAB / Octave Source Code",
    "",
    "```matlab",
    (ctx.code || "").trim(),
    "```",
    ""
  );

  if (ctx.explanation.trim()) {
    sections.push("## Code Section Explanation", "", ctx.explanation.trim(), "");
  }
  if (ctx.improvements.trim()) {
    sections.push("## Optimization & Compatibility Notes", "", ctx.improvements.trim(), "");
  }

  if (ctx.stdout.trim() || ctx.stderr.trim()) {
    sections.push("## Real Execution Output", "");
    if (ctx.stdout.trim()) {
      sections.push("### Console Output (stdout)", "", "```text", ctx.stdout.trim(), "```", "");
    }
    if (ctx.stderr.trim()) {
      sections.push("### Errors / Warnings (stderr)", "", "```text", ctx.stderr.trim(), "```", "");
    }
  } else {
    sections.push(
      "## Execution Output",
      "",
      "_No real execution output recorded yet. Run the script on a connected GNU Octave or licensed MATLAB backend to populate numerical results and figures._",
      ""
    );
  }

  if (ctx.variables.length > 0) {
    sections.push(
      "## Workspace Variables",
      "",
      "| Name | Class | Size | Bytes | Preview |",
      "| --- | --- | --- | ---: | --- |"
    );
    ctx.variables.forEach((v) => {
      sections.push(
        `| \`${v.name}\` | ${v.className} | ${v.size} | ${v.bytes} | ${v.preview.replace(/\|/g, "\\|")} |`
      );
    });
    sections.push("");
  }

  if (ctx.figures.length > 0) {
    sections.push("## Generated Figures", "");
    ctx.figures.forEach((f, idx) => {
      sections.push(`- \`figures/figure_${String(idx + 1).padStart(2, "0")}.png\` — ${f.title}`);
    });
    sections.push("");
  }

  return sections.join("\n");
}

function stripMarkdownLight(md: string): string {
  return (md || "")
    .replace(/```[a-zA-Z]*\n?/g, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/`([^`]+)`/g, "$1");
}

export async function exportMatlabPdfReport(ctx: MatlabExportContext): Promise<string> {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }
  };

  // Navy Header Banner
  doc.setFillColor(11, 19, 43);
  doc.rect(0, 0, pageWidth, 88, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(ctx.title || "MATLAB Lab Report", margin, 36, { maxWidth });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Academic AI MATLAB Lab  |  ${sanitizeScriptName(ctx.scriptName)}  |  ${ctx.category}`,
    margin,
    56,
    { maxWidth }
  );
  doc.text(
    `Engine: ${ctx.engineLabel || "Not executed"}  |  Generated ${new Date().toLocaleDateString()}`,
    margin,
    72,
    { maxWidth }
  );

  y = 114;

  const writeSection = (heading: string, body: string, mono = false) => {
    if (!body.trim()) return;
    ensureSpace(44);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(11, 19, 43);
    doc.text(heading, margin, y);
    y += 6;
    doc.setDrawColor(37, 99, 235);
    doc.setLineWidth(1);
    doc.line(margin, y, margin + 48, y);
    y += 14;

    if (mono) {
      doc.setFont("courier", "normal");
      doc.setFontSize(8.2);
      doc.setTextColor(30, 41, 59);
      const lines = doc.splitTextToSize(body.trim(), maxWidth - 16);
      for (const line of lines) {
        ensureSpace(14);
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y - 9, maxWidth, 12.5, "F");
        doc.text(String(line), margin + 8, y);
        y += 11.5;
      }
      y += 10;
    } else {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.8);
      doc.setTextColor(51, 65, 85);
      const cleaned = stripMarkdownLight(body);
      const lines = doc.splitTextToSize(cleaned.trim(), maxWidth);
      for (const line of lines) {
        ensureSpace(14);
        doc.text(String(line), margin, y);
        y += 13;
      }
      y += 10;
    }
  };

  if (ctx.description.trim()) {
    writeSection("Problem Statement", ctx.description);
  }
  if (ctx.mathDerivation.trim()) {
    writeSection("Mathematical Approach & Derivation", ctx.mathDerivation);
  }
  writeSection("MATLAB / Octave Source Code", ctx.code || "% Empty script", true);
  if (ctx.explanation.trim()) {
    writeSection("Code Explanation", ctx.explanation);
  }
  if (ctx.improvements.trim()) {
    writeSection("Optimization & Compatibility Notes", ctx.improvements);
  }

  if (ctx.stdout.trim() || ctx.stderr.trim()) {
    if (ctx.stdout.trim()) writeSection("Console Output (stdout)", ctx.stdout, true);
    if (ctx.stderr.trim()) writeSection("Errors / Warnings (stderr)", ctx.stderr, true);
  } else {
    writeSection(
      "Execution Output",
      "No real execution output has been recorded yet. Connect a GNU Octave or licensed MATLAB execution backend to generate verified console outputs and figures."
    );
  }

  if (ctx.variables.length > 0) {
    ensureSpace(60);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(11, 19, 43);
    doc.text("Workspace Variables", margin, y);
    y += 16;
    doc.setFont("courier", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(30, 41, 59);
    const header = "NAME            CLASS        SIZE       BYTES    PREVIEW";
    doc.text(header, margin, y);
    y += 11;
    ctx.variables.slice(0, 35).forEach((v) => {
      ensureSpace(13);
      const row = `${v.name.padEnd(15).slice(0, 15)} ${v.className.padEnd(12).slice(0, 12)} ${v.size.padEnd(10).slice(0, 10)} ${String(v.bytes).padEnd(8).slice(0, 8)} ${v.preview.slice(0, 36)}`;
      doc.text(row, margin, y);
      y += 11;
    });
    y += 10;
  }

  if (ctx.figures.length > 0) {
    for (let idx = 0; idx < ctx.figures.length; idx++) {
      const fig = ctx.figures[idx];
      const pngBase64 = await figureToPngBase64(fig);
      if (!pngBase64) continue;
      ensureSpace(260);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(11, 19, 43);
      doc.text(`Figure ${idx + 1}: ${fig.title}`, margin, y);
      y += 12;
      try {
        doc.addImage(
          `data:image/png;base64,${pngBase64}`,
          "PNG",
          margin,
          y,
          maxWidth * 0.88,
          220,
          undefined,
          "FAST"
        );
        y += 236;
      } catch {
        y += 16;
      }
    }
  }

  const outName = `${baseFileSlug(ctx.title)}_matlab_report.pdf`;
  doc.save(outName);
  return outName;
}

export async function exportMatlabDocxReport(ctx: MatlabExportContext): Promise<string> {
  const children: (Paragraph | Table)[] = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      children: [
        new TextRun({
          text: ctx.title || "MATLAB Lab Report",
          bold: true,
          color: "0B132B",
          size: 36,
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: `Academic AI MATLAB Lab  |  ${sanitizeScriptName(ctx.scriptName)}  |  ${ctx.category}  |  Engine: ${ctx.engineLabel || "Not executed"}`,
          color: "475569",
          size: 19,
        }),
      ],
    }),
  ];

  const addTextSection = (heading: string, content: string) => {
    if (!content.trim()) return;
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 240, after: 100 },
        children: [new TextRun({ text: heading, bold: true, color: "0B132B", size: 26 })],
      })
    );
    stripMarkdownLight(content)
      .split(/\r?\n/)
      .forEach((line) => {
        children.push(
          new Paragraph({
            spacing: { after: 60 },
            children: [new TextRun({ text: line, size: 21, color: "1E293B" })],
          })
        );
      });
  };

  const addCodeSection = (heading: string, content: string) => {
    if (!content.trim()) return;
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 240, after: 100 },
        children: [new TextRun({ text: heading, bold: true, color: "0B132B", size: 26 })],
      })
    );
    const lines = content.replace(/\r\n/g, "\n").split("\n");
    lines.forEach((line) => {
      children.push(
        new Paragraph({
          shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
          spacing: { after: 0, before: 0 },
          children: [
            new TextRun({
              text: line || " ",
              font: "Courier New",
              size: 17,
              color: "0F172A",
            }),
          ],
        })
      );
    });
  };

  if (ctx.description.trim()) addTextSection("Problem Statement", ctx.description);
  if (ctx.mathDerivation.trim()) addTextSection("Mathematical Approach & Derivation", ctx.mathDerivation);
  addCodeSection("MATLAB / Octave Source Code", ctx.code || "% Empty script");
  if (ctx.explanation.trim()) addTextSection("Code Section Explanation", ctx.explanation);
  if (ctx.improvements.trim()) addTextSection("Optimization & Compatibility Notes", ctx.improvements);

  if (ctx.stdout.trim() || ctx.stderr.trim()) {
    if (ctx.stdout.trim()) addCodeSection("Execution Console Output (stdout)", ctx.stdout);
    if (ctx.stderr.trim()) addCodeSection("Errors / Warnings (stderr)", ctx.stderr);
  } else {
    addTextSection(
      "Execution Output",
      "No real execution output recorded yet. Run the script on a connected GNU Octave or licensed MATLAB backend to populate verified results."
    );
  }

  if (ctx.variables.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 240, after: 100 },
        children: [new TextRun({ text: "Workspace Variables", bold: true, color: "0B132B", size: 26 })],
      })
    );
    const cellBorder = {
      top: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
      bottom: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
      left: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
      right: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
    };
    const headerRow = new TableRow({
      children: ["Name", "Class", "Size", "Bytes", "Preview"].map(
        (h) =>
          new TableCell({
            borders: cellBorder,
            shading: { type: ShadingType.CLEAR, fill: "0B132B" },
            children: [
              new Paragraph({
                children: [new TextRun({ text: h, bold: true, color: "FFFFFF", size: 18 })],
              }),
            ],
          })
      ),
    });
    const dataRows = ctx.variables.slice(0, 40).map(
      (v) =>
        new TableRow({
          children: [v.name, v.className, v.size, String(v.bytes), v.preview].map(
            (val) =>
              new TableCell({
                borders: cellBorder,
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: val, size: 17, color: "1E293B" })],
                  }),
                ],
              })
          ),
        })
    );
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [headerRow, ...dataRows],
      })
    );
  }

  for (let i = 0; i < ctx.figures.length; i++) {
    const fig = ctx.figures[i];
    const pngBase64 = await figureToPngBase64(fig);
    if (!pngBase64) continue;
    try {
      const bytes = base64ToUint8Array(pngBase64);
      children.push(
        new Paragraph({
          spacing: { before: 220, after: 80 },
          children: [new TextRun({ text: `Figure ${i + 1}: ${fig.title}`, bold: true, size: 22 })],
        }),
        new Paragraph({
          children: [
            new ImageRun({
              type: "png",
              data: bytes,
              transformation: { width: 520, height: 310 },
            }),
          ],
        })
      );
    } catch {
      // skip invalid image payload
    }
  }

  const doc = new Document({
    sections: [{ properties: {}, children }],
  });
  const blob = await Packer.toBlob(doc);
  const outName = `${baseFileSlug(ctx.title)}_matlab_report.docx`;
  saveAs(blob, outName);
  return outName;
}

export async function exportMatlabZipPackage(ctx: MatlabExportContext): Promise<string> {
  const zip = new JSZip();
  const scriptFile = sanitizeScriptName(ctx.scriptName);

  zip.file(scriptFile, buildValidMFileContent(ctx));
  zip.file("report.md", buildMarkdownReport(ctx));

  if (ctx.datasets.length > 0) {
    const dataFolder = zip.folder("data");
    ctx.datasets.forEach((ds) => {
      const safeName = ds.name.replace(/[^a-zA-Z0-9_.-]/g, "_");
      dataFolder?.file(safeName, ds.contentText);
    });
  }

  if (ctx.figures.length > 0) {
    const figFolder = zip.folder("figures");
    for (let idx = 0; idx < ctx.figures.length; idx++) {
      const fig = ctx.figures[idx];
      if (!fig.dataBase64) continue;
      const prefix = `figure_${String(idx + 1).padStart(2, "0")}`;
      if (fig.mimeType === "image/svg+xml") {
        figFolder?.file(`${prefix}.svg`, fig.dataBase64, { base64: true });
        const png = await figureToPngBase64(fig);
        if (png) figFolder?.file(`${prefix}.png`, png, { base64: true });
      } else {
        const ext = fig.mimeType === "image/png" ? "png" : "bin";
        figFolder?.file(`${prefix}.${ext}`, fig.dataBase64, { base64: true });
      }
    }
  }

  const readme = [
    `Academic AI — MATLAB Lab Project Package`,
    `=========================================`,
    `Title:    ${ctx.title || scriptFile}`,
    `Script:   ${scriptFile}`,
    `Category: ${ctx.category}`,
    `Engine:   ${ctx.engineLabel || "Not executed"}`,
    `Datasets: ${ctx.datasets.length}`,
    `Figures:  ${ctx.figures.length}`,
    ``,
    `How to run:`,
    `- In MATLAB: open ${scriptFile} in the working directory containing any files in data/ and press Run.`,
    `- In GNU Octave: run \`octave-cli --no-gui ${scriptFile}\` (copy data/* into the same folder if referenced directly).`,
    ``,
    `Contents:`,
    `- ${scriptFile}       Primary MATLAB/Octave-compatible script`,
    `- report.md           Markdown summary with derivation, explanation, and execution log`,
    ctx.datasets.length > 0 ? `- data/               Attached supporting datasets` : "",
    ctx.figures.length > 0 ? `- figures/            Generated plot PNG figures` : "",
  ]
    .filter(Boolean)
    .join("\n");

  zip.file("README.txt", readme);

  const blob = await zip.generateAsync({ type: "blob" });
  const outName = `${baseFileSlug(ctx.title)}_matlab_package.zip`;
  saveAs(blob, outName);
  return outName;
}
