import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from "docx";
import { saveAs } from "file-saver";
import { jsPDF } from "jspdf";
import { AssignmentQuestion, AssignmentRecord } from "../types/assignment";

// Clean client-side SVG sanitizer matching server guarantees
export function sanitizeSvgForDisplay(svg: string): string {
  if (!svg) return "";
  const trimmed = svg.trim();
  const start = trimmed.search(/<svg\b/i);
  const end = trimmed.toLowerCase().lastIndexOf("</svg>");
  if (start === -1 || end === -1 || end <= start) return "";
  return trimmed
    .slice(start, end + 6)
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object[\s\S]*?<\/object>/gi, "")
    .replace(/<embed[^>]*>/gi, "")
    .replace(/<image[^>]*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(?:href|xlink:href)\s*=\s*["']\s*javascript:[^"']*["']/gi, "");
}

function safeSlug(title: string): string {
  return (title || "assignment")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60) || "assignment";
}

function stripInlineMarkdown(line: string): string {
  return line
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1");
}

export function buildUnifiedDraftMarkdown(
  assignment: Pick<
    AssignmentRecord,
    "title" | "subject" | "academicLevel" | "citationStyle" | "sourceFileName"
  >,
  questions: AssignmentQuestion[]
): string {
  const header = [
    `# ${assignment.title}`,
    "",
    `**Subject:** ${assignment.subject}  `,
    `**Academic Level:** ${assignment.academicLevel}  `,
    `**Citation Style:** ${assignment.citationStyle}  `,
    `**Source:** ${assignment.sourceFileName}  `,
    `**Generated:** ${new Date().toLocaleDateString()}`,
    "",
    "---",
    "",
  ].join("\n");

  const body = questions
    .map((q) => {
      const answer = (q.editedMarkdown || q.solutionMarkdown || "").trim();
      const blocks = [
        `# ${q.label}${q.topic ? ` — ${q.topic}` : ""}`,
        "",
        `> **Question:** ${q.promptText}`,
        "",
        answer || "_Solution pending. Solve this question in the Question Workbench._",
      ];
      return blocks.join("\n");
    })
    .join("\n\n---\n\n");

  return `${header}${body}\n`;
}

// Export as professionally formatted Word (.docx)
export async function exportAssignmentToDocx(
  assignment: AssignmentRecord,
  markdownContent: string
): Promise<void> {
  const children: Paragraph[] = [
    new Paragraph({
      text: assignment.title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 120 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `${assignment.subject}  ·  ${assignment.academicLevel}  ·  ${assignment.citationStyle}  ·  ${new Date().toLocaleDateString()}`,
          color: "475569",
          size: 20,
        }),
      ],
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 6, color: "CBD5E1" },
      },
      spacing: { after: 280 },
    }),
  ];

  const lines = markdownContent.split(/\r?\n/);
  let inCode = false;

  for (const raw of lines) {
    const line = raw.trimEnd();

    if (line.startsWith("```")) {
      inCode = !inCode;
      continue;
    }

    if (inCode) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: line || " ",
              font: "Courier New",
              size: 18,
              color: "0B132B",
            }),
          ],
          shading: { fill: "F1F5F9" },
          spacing: { after: 40 },
        })
      );
      continue;
    }

    if (!line.trim()) {
      children.push(new Paragraph({ text: "", spacing: { after: 80 } }));
      continue;
    }

    if (/^---+$/.test(line.trim())) {
      children.push(
        new Paragraph({
          border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "E2E8F0" } },
          spacing: { before: 120, after: 180 },
        })
      );
      continue;
    }

    if (line.startsWith("### ")) {
      children.push(
        new Paragraph({
          text: stripInlineMarkdown(line.slice(4)),
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 180, after: 80 },
        })
      );
    } else if (line.startsWith("## ")) {
      children.push(
        new Paragraph({
          text: stripInlineMarkdown(line.slice(3)),
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 220, after: 100 },
        })
      );
    } else if (line.startsWith("# ")) {
      children.push(
        new Paragraph({
          text: stripInlineMarkdown(line.slice(2)),
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 280, after: 120 },
        })
      );
    } else if (line.startsWith("> ")) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: stripInlineMarkdown(line.slice(2)),
              italics: true,
              color: "1E293B",
              size: 21,
            }),
          ],
          shading: { fill: "F8FAFC" },
          indent: { left: 260, right: 180 },
          spacing: { before: 80, after: 120 },
        })
      );
    } else if (/^[-*]\s+/.test(line.trim())) {
      children.push(
        new Paragraph({
          text: stripInlineMarkdown(line.trim().replace(/^[-*]\s+/, "")),
          bullet: { level: 0 },
          spacing: { after: 60 },
        })
      );
    } else {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: stripInlineMarkdown(line),
              size: 22,
              color: "1E293B",
            }),
          ],
          spacing: { after: 100 },
        })
      );
    }
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          text: "Prepared with Academic AI — Always verify derivations and citations before submission.",
          size: 16,
          color: "64748B",
          italics: true,
        }),
      ],
      spacing: { before: 360 },
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, `${safeSlug(assignment.title)}.docx`);
}

// Export as professionally formatted PDF (jsPDF)
export function exportAssignmentToPdf(
  assignment: AssignmentRecord,
  markdownContent: string
): void {
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 52;
  const maxWidth = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 54) {
      pdf.addPage();
      y = margin;
    }
  };

  // Header Banner
  pdf.setFillColor(11, 19, 43); // Deep navy
  pdf.rect(0, 0, pageWidth, 84, "F");
  pdf.setTextColor(255, 255, 255);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(17);
  const titleLines = pdf.splitTextToSize(assignment.title, maxWidth);
  pdf.text(titleLines[0] || assignment.title, margin, 38);

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9.5);
  pdf.setTextColor(203, 213, 225);
  pdf.text(
    `${assignment.subject}  ·  ${assignment.academicLevel}  ·  ${assignment.citationStyle}  ·  ${new Date().toLocaleDateString()}`,
    margin,
    60
  );

  y = 112;
  pdf.setTextColor(30, 41, 59);

  const lines = markdownContent.split(/\r?\n/);
  let inCode = false;

  for (const raw of lines) {
    const trimmed = raw.trim();

    if (trimmed.startsWith("```")) {
      inCode = !inCode;
      y += 4;
      continue;
    }

    if (!trimmed) {
      y += 7;
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      ensureSpace(18);
      pdf.setDrawColor(226, 232, 240);
      pdf.line(margin, y, pageWidth - margin, y);
      y += 14;
      continue;
    }

    if (inCode) {
      pdf.setFont("courier", "normal");
      pdf.setFontSize(9);
      const wrapped = pdf.splitTextToSize(raw, maxWidth - 16);
      ensureSpace(wrapped.length * 12 + 4);
      pdf.setFillColor(241, 245, 249);
      pdf.rect(margin, y - 9, maxWidth, wrapped.length * 12 + 4, "F");
      pdf.setTextColor(11, 19, 43);
      pdf.text(wrapped, margin + 8, y);
      y += wrapped.length * 12 + 6;
      pdf.setTextColor(30, 41, 59);
      continue;
    }

    if (trimmed.startsWith("# ")) {
      ensureSpace(30);
      y += 8;
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(14);
      pdf.setTextColor(11, 19, 43);
      const wrapped = pdf.splitTextToSize(stripInlineMarkdown(trimmed.slice(2)), maxWidth);
      pdf.text(wrapped, margin, y);
      y += wrapped.length * 18 + 6;
      pdf.setTextColor(30, 41, 59);
    } else if (trimmed.startsWith("## ")) {
      ensureSpace(24);
      y += 6;
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(11.5);
      pdf.setTextColor(37, 99, 235);
      const wrapped = pdf.splitTextToSize(stripInlineMarkdown(trimmed.slice(3)), maxWidth);
      pdf.text(wrapped, margin, y);
      y += wrapped.length * 15 + 5;
      pdf.setTextColor(30, 41, 59);
    } else if (trimmed.startsWith("### ")) {
      ensureSpace(20);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(10.5);
      pdf.setTextColor(11, 19, 43);
      const wrapped = pdf.splitTextToSize(stripInlineMarkdown(trimmed.slice(4)), maxWidth);
      pdf.text(wrapped, margin, y);
      y += wrapped.length * 14 + 4;
      pdf.setTextColor(30, 41, 59);
    } else if (trimmed.startsWith("> ")) {
      pdf.setFont("helvetica", "italic");
      pdf.setFontSize(9.5);
      const wrapped = pdf.splitTextToSize(stripInlineMarkdown(trimmed.slice(2)), maxWidth - 20);
      ensureSpace(wrapped.length * 13 + 12);
      pdf.setFillColor(248, 250, 252);
      pdf.rect(margin, y - 9, maxWidth, wrapped.length * 13 + 10, "F");
      pdf.text(wrapped, margin + 10, y + 1);
      y += wrapped.length * 13 + 12;
    } else if (/^[-*]\s+/.test(trimmed)) {
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(10);
      const wrapped = pdf.splitTextToSize(
        `•  ${stripInlineMarkdown(trimmed.replace(/^[-*]\s+/, ""))}`,
        maxWidth - 12
      );
      ensureSpace(wrapped.length * 13.5 + 3);
      pdf.text(wrapped, margin + 10, y);
      y += wrapped.length * 13.5 + 3;
    } else {
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(10);
      const wrapped = pdf.splitTextToSize(stripInlineMarkdown(trimmed), maxWidth);
      ensureSpace(wrapped.length * 13.5 + 4);
      pdf.text(wrapped, margin, y);
      y += wrapped.length * 13.5 + 4;
    }
  }

  // Page footers
  const pageCount = pdf.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    pdf.setPage(p);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8.5);
    pdf.setTextColor(148, 163, 184);
    pdf.text(`Academic AI · ${assignment.title.slice(0, 60)}`, margin, pageHeight - 26);
    pdf.text(`Page ${p} of ${pageCount}`, pageWidth - margin, pageHeight - 26, {
      align: "right",
    });
  }

  pdf.save(`${safeSlug(assignment.title)}.pdf`);
}

export function exportAssignmentToMarkdown(
  assignment: AssignmentRecord,
  markdownContent: string
): void {
  const blob = new Blob([markdownContent], { type: "text/markdown;charset=utf-8" });
  saveAs(blob, `${safeSlug(assignment.title)}.md`);
}
