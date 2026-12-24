import { jsPDF } from "jspdf";
import {
  AlignmentType,
  Document,
  HeadingLevel,
  PageBreak,
  PageNumber,
  Packer,
  Paragraph,
  TextRun,
  Footer,
} from "docx";
import { saveAs } from "file-saver";
import {
  ResearchChapterRecord,
  ResearchProjectRecord,
  ResearchSourceRecord,
  UniversityFormattingTemplate,
} from "../types/research";
import {
  exportSourcesBibtex,
  exportSourcesRis,
  formatBibliography,
} from "./researchCitations";

function safeFileSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "research-manuscript"
  );
}

function stripInlineMarkdown(line: string): string {
  return line
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)");
}

function formatHeadingText(
  title: string,
  index: number,
  style: UniversityFormattingTemplate["headingStyle"]
): string {
  if (style === "uppercase") return title.toUpperCase();
  if (style === "numbered") {
    if (/^(abstract|chapter\s+|appendix)/i.test(title)) return title;
    return `${index + 1}. ${title}`;
  }
  return title;
}

function latexEscape(str: string): string {
  return str
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([&%$#_{}])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}");
}

function markdownToLatexBody(md: string): string {
  const lines = md.split(/\r?\n/);
  const out: string[] = [];
  let inList = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (inList) {
        out.push("\\end{itemize}");
        inList = false;
      }
      out.push("");
      continue;
    }

    if (line.startsWith("### ")) {
      if (inList) {
        out.push("\\end{itemize}");
        inList = false;
      }
      out.push(`\\subsubsection{${latexEscape(stripInlineMarkdown(line.slice(4)))}}`);
    } else if (line.startsWith("## ")) {
      if (inList) {
        out.push("\\end{itemize}");
        inList = false;
      }
      out.push(`\\subsection{${latexEscape(stripInlineMarkdown(line.slice(3)))}}`);
    } else if (line.startsWith("# ")) {
      if (inList) {
        out.push("\\end{itemize}");
        inList = false;
      }
      out.push(`\\section{${latexEscape(stripInlineMarkdown(line.slice(2)))}}`);
    } else if (/^[-*]\s+/.test(line)) {
      if (!inList) {
        out.push("\\begin{itemize}");
        inList = true;
      }
      out.push(`  \\item ${latexEscape(stripInlineMarkdown(line.replace(/^[-*]\s+/, "")))}`);
    } else {
      if (inList) {
        out.push("\\end{itemize}");
        inList = false;
      }
      out.push(latexEscape(stripInlineMarkdown(line)));
    }
  }
  if (inList) out.push("\\end{itemize}");
  return out.join("\n");
}

// ======================================================
// 1. PDF EXPORT (jsPDF honoring margins, font, spacing)
// ======================================================
export function exportResearchPdf(
  project: ResearchProjectRecord,
  chapters: ResearchChapterRecord[],
  sources: ResearchSourceRecord[],
  template: UniversityFormattingTemplate
): void {
  const doc = new jsPDF({ unit: "in", format: "letter" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const mTop = template.marginTopInches || 1;
  const mBottom = template.marginBottomInches || 1;
  const mLeft = template.marginLeftInches || 1.25;
  const mRight = template.marginRightInches || 1;
  const usableW = Math.max(3, pageW - mLeft - mRight);

  const pdfFont =
    template.fontFamily === "Arial" || template.fontFamily === "Calibri"
      ? "helvetica"
      : "times";
  const baseSize = template.fontSizePt || 12;
  const lineH = (baseSize / 72) * (template.lineSpacing || 1.5);

  let y = mTop;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - mBottom) {
      doc.addPage();
      y = mTop;
    }
  };

  // Title Page
  if (template.includeTitlePage) {
    doc.setFont(pdfFont, "bold");
    if (template.institution) {
      doc.setFontSize(14);
      const instLines = doc.splitTextToSize(template.institution.toUpperCase(), usableW);
      doc.text(instLines, pageW / 2, mTop + 0.8, { align: "center" });
    }
    doc.setFont(pdfFont, "normal");
    doc.setFontSize(11);
    const metaTop = [template.faculty, template.department].filter(Boolean).join(" • ");
    if (metaTop) doc.text(metaTop, pageW / 2, mTop + 1.35, { align: "center" });

    doc.setFont(pdfFont, "bold");
    doc.setFontSize(18);
    const titleLines = doc.splitTextToSize(project.title, usableW);
    doc.text(titleLines, pageW / 2, pageH * 0.4, { align: "center" });

    if (project.subtitle) {
      doc.setFont(pdfFont, "italic");
      doc.setFontSize(12);
      const subLines = doc.splitTextToSize(project.subtitle, usableW);
      doc.text(subLines, pageW / 2, pageH * 0.4 + titleLines.length * 0.32 + 0.15, {
        align: "center",
      });
    }

    doc.setFont(pdfFont, "normal");
    doc.setFontSize(11);
    const details = [
      template.degree ? `Degree: ${template.degree}` : "",
      template.authorName ? `Author: ${template.authorName}` : "",
      template.studentId ? `Student ID: ${template.studentId}` : "",
      template.supervisorName ? `Supervisor: ${template.supervisorName}` : "",
      `Discipline: ${project.discipline}`,
      `Citation Style: ${project.citationStyle}`,
      template.submissionDate ? `Date: ${template.submissionDate}` : "",
    ].filter(Boolean);

    let dy = pageH - mBottom - details.length * 0.25 - 0.3;
    details.forEach((line) => {
      doc.text(line, pageW / 2, dy, { align: "center" });
      dy += 0.25;
    });

    doc.addPage();
    y = mTop;
  }

  // Table of Contents
  if (template.includeToc) {
    doc.setFont(pdfFont, "bold");
    doc.setFontSize(baseSize + 4);
    doc.text("TABLE OF CONTENTS", mLeft, y);
    y += 0.45;
    doc.setFont(pdfFont, "normal");
    doc.setFontSize(baseSize);
    chapters.forEach((ch, idx) => {
      ensureSpace(lineH);
      doc.text(formatHeadingText(ch.title, idx, template.headingStyle), mLeft, y);
      y += Math.max(0.24, lineH);
    });
    if (sources.length > 0) {
      ensureSpace(lineH);
      doc.text(`References (${project.citationStyle})`, mLeft, y);
    }
    doc.addPage();
    y = mTop;
  }

  // Chapters
  chapters.forEach((ch, idx) => {
    if (idx > 0 && ch.sectionType !== "abstract") {
      doc.addPage();
      y = mTop;
    }
    doc.setFont(pdfFont, "bold");
    doc.setFontSize(baseSize + 3);
    const heading = formatHeadingText(ch.title, idx, template.headingStyle);
    const hLines = doc.splitTextToSize(heading, usableW);
    ensureSpace(hLines.length * 0.28 + 0.2);
    doc.text(hLines, mLeft, y);
    y += hLines.length * 0.26 + 0.2;

    doc.setFont(pdfFont, "normal");
    doc.setFontSize(baseSize);
    const body = ch.content?.trim() || "(Section not yet drafted.)";
    const lines = body.split(/\r?\n/);

    lines.forEach((raw) => {
      const trimmed = raw.trim();
      if (!trimmed) {
        y += lineH * 0.5;
        return;
      }
      if (/^#{1,3}\s+/.test(trimmed)) {
        doc.setFont(pdfFont, "bold");
        const clean = stripInlineMarkdown(trimmed.replace(/^#{1,3}\s+/, ""));
        const wrapped = doc.splitTextToSize(clean, usableW);
        ensureSpace(wrapped.length * lineH + 0.12);
        doc.text(wrapped, mLeft, y);
        y += wrapped.length * lineH + 0.06;
        doc.setFont(pdfFont, "normal");
      } else {
        const clean = stripInlineMarkdown(trimmed.replace(/^[-*]\s+/, "• "));
        const wrapped = doc.splitTextToSize(clean, usableW);
        wrapped.forEach((wl: string) => {
          ensureSpace(lineH);
          doc.text(wl, mLeft, y);
          y += lineH;
        });
      }
    });
  });

  // References
  if (sources.length > 0) {
    doc.addPage();
    y = mTop;
    doc.setFont(pdfFont, "bold");
    doc.setFontSize(baseSize + 3);
    doc.text("REFERENCES", mLeft, y);
    y += 0.38;

    doc.setFont(pdfFont, "normal");
    doc.setFontSize(Math.max(10, baseSize - 1));
    const bib = formatBibliography(sources, project.citationStyle);
    bib.forEach((entry) => {
      const wrapped = doc.splitTextToSize(entry, usableW - 0.35);
      wrapped.forEach((wl: string, wIdx: number) => {
        ensureSpace(lineH);
        doc.text(wl, mLeft + (wIdx === 0 ? 0 : 0.35), y);
        y += lineH * 0.9;
      });
      y += 0.08;
    });
  }

  // Page numbering
  if (template.includePageNumbers) {
    const total = doc.getNumberOfPages();
    for (let i = 1; i <= total; i++) {
      doc.setPage(i);
      if (template.includeTitlePage && i === 1) continue;
      doc.setFont(pdfFont, "normal");
      doc.setFontSize(9);
      doc.text(`${i}`, pageW / 2, pageH - 0.45, { align: "center" });
    }
  }

  doc.save(`${safeFileSlug(project.title)}.pdf`);
}

// ======================================================
// 2. DOCX EXPORT (docx + file-saver)
// ======================================================
export async function exportResearchDocx(
  project: ResearchProjectRecord,
  chapters: ResearchChapterRecord[],
  sources: ResearchSourceRecord[],
  template: UniversityFormattingTemplate
): Promise<void> {
  const font = template.fontFamily || "Times New Roman";
  const sizeHalfPt = (template.fontSizePt || 12) * 2;
  const lineTwips = Math.round((template.lineSpacing || 1.5) * 240);
  const children: Paragraph[] = [];

  if (template.includeTitlePage) {
    if (template.institution) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 1200, after: 160 },
          children: [new TextRun({ text: template.institution.toUpperCase(), bold: true, font, size: 28 })],
        })
      );
    }
    const facultyDept = [template.faculty, template.department].filter(Boolean).join(" — ");
    if (facultyDept) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 1600 },
          children: [new TextRun({ text: facultyDept, font, size: 22 })],
        })
      );
    }
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 240 },
        children: [new TextRun({ text: project.title, bold: true, font, size: 36 })],
      })
    );
    if (project.subtitle) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 1800 },
          children: [new TextRun({ text: project.subtitle, italics: true, font, size: 24 })],
        })
      );
    }
    const meta = [
      template.degree ? `Degree: ${template.degree}` : "",
      template.authorName ? `Author: ${template.authorName}` : "",
      template.studentId ? `Student ID: ${template.studentId}` : "",
      template.supervisorName ? `Supervisor: ${template.supervisorName}` : "",
      `Discipline: ${project.discipline}`,
      `Citation Style: ${project.citationStyle}`,
      template.submissionDate ? `Date: ${template.submissionDate}` : "",
    ].filter(Boolean);
    meta.forEach((line) => {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 100 },
          children: [new TextRun({ text: line, font, size: 22 })],
        })
      );
    });
    children.push(new Paragraph({ children: [new PageBreak()] }));
  }

  if (template.includeToc) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { after: 240 },
        children: [new TextRun({ text: "TABLE OF CONTENTS", bold: true, font, size: sizeHalfPt + 4 })],
      })
    );
    chapters.forEach((ch, idx) => {
      children.push(
        new Paragraph({
          spacing: { after: 100, line: lineTwips },
          children: [
            new TextRun({
              text: formatHeadingText(ch.title, idx, template.headingStyle),
              font,
              size: sizeHalfPt,
            }),
          ],
        })
      );
    });
    if (sources.length > 0) {
      children.push(
        new Paragraph({
          spacing: { after: 100, line: lineTwips },
          children: [
            new TextRun({ text: `References (${project.citationStyle})`, font, size: sizeHalfPt }),
          ],
        })
      );
    }
    children.push(new Paragraph({ children: [new PageBreak()] }));
  }

  chapters.forEach((ch, idx) => {
    if (idx > 0 && ch.sectionType !== "abstract") {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 120, after: 220 },
        children: [
          new TextRun({
            text: formatHeadingText(ch.title, idx, template.headingStyle),
            bold: true,
            font,
            size: sizeHalfPt + 6,
          }),
        ],
      })
    );

    const lines = (ch.content || "(Section not yet drafted.)").split(/\r?\n/);
    lines.forEach((raw) => {
      const trimmed = raw.trim();
      if (!trimmed) return;
      if (/^#{1,3}\s+/.test(trimmed)) {
        const clean = stripInlineMarkdown(trimmed.replace(/^#{1,3}\s+/, ""));
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 200, after: 100 },
            children: [new TextRun({ text: clean, bold: true, font, size: sizeHalfPt + 2 })],
          })
        );
      } else {
        const clean = stripInlineMarkdown(trimmed.replace(/^[-*]\s+/, "• "));
        children.push(
          new Paragraph({
            spacing: { after: 120, line: lineTwips },
            children: [new TextRun({ text: clean, font, size: sizeHalfPt })],
          })
        );
      }
    });
  });

  if (sources.length > 0) {
    children.push(new Paragraph({ children: [new PageBreak()] }));
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { after: 240 },
        children: [new TextRun({ text: "REFERENCES", bold: true, font, size: sizeHalfPt + 6 })],
      })
    );
    formatBibliography(sources, project.citationStyle).forEach((entry) => {
      children.push(
        new Paragraph({
          indent: { left: 720, hanging: 720 },
          spacing: { after: 140, line: lineTwips },
          children: [new TextRun({ text: entry, font, size: Math.max(20, sizeHalfPt - 2) })],
        })
      );
    });
  }

  const docx = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: Math.round((template.marginTopInches || 1) * 1440),
              bottom: Math.round((template.marginBottomInches || 1) * 1440),
              left: Math.round((template.marginLeftInches || 1.25) * 1440),
              right: Math.round((template.marginRightInches || 1) * 1440),
            },
          },
        },
        footers: template.includePageNumbers
          ? {
              default: new Footer({
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [new TextRun({ children: [PageNumber.CURRENT], font, size: 18 })],
                  }),
                ],
              }),
            }
          : undefined,
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(docx);
  saveAs(blob, `${safeFileSlug(project.title)}.docx`);
}

// ======================================================
// 3. LATEX EXPORT (.tex)
// ======================================================
export function exportResearchLatex(
  project: ResearchProjectRecord,
  chapters: ResearchChapterRecord[],
  sources: ResearchSourceRecord[],
  template: UniversityFormattingTemplate
): void {
  const bib = formatBibliography(sources, project.citationStyle);
  const parts: string[] = [
    `\\documentclass[${template.fontSizePt || 12}pt,letterpaper]{report}`,
    `\\usepackage[top=${template.marginTopInches}in,bottom=${template.marginBottomInches}in,left=${template.marginLeftInches}in,right=${template.marginRightInches}in]{geometry}`,
    `\\usepackage{setspace}`,
    `\\usepackage{hyperref}`,
    `\\usepackage[utf8]{inputenc}`,
    `\\setstretch{${template.lineSpacing || 1.5}}`,
    template.includePageNumbers ? "" : `\\pagestyle{empty}`,
    ``,
    `\\title{${latexEscape(project.title)}${project.subtitle ? ` \\\\ \\large ${latexEscape(project.subtitle)}` : ""}}`,
    `\\author{${latexEscape(template.authorName || "Research Author")}${template.studentId ? ` \\\\ ID: ${latexEscape(template.studentId)}` : ""}${template.supervisorName ? ` \\\\ Supervisor: ${latexEscape(template.supervisorName)}` : ""}}`,
    `\\date{${latexEscape(template.submissionDate || new Date().getFullYear().toString())}}`,
    ``,
    `\\begin{document}`,
  ];

  if (template.includeTitlePage) {
    parts.push(`\\maketitle`);
    if (template.institution || template.degree) {
      parts.push(
        `% Institution: ${latexEscape(template.institution)} | Faculty: ${latexEscape(template.faculty)} | Department: ${latexEscape(template.department)} | Degree: ${latexEscape(template.degree)}`
      );
    }
  }
  if (template.includeToc) {
    parts.push(`\\tableofcontents`);
    parts.push(`\\clearpage`);
  }

  chapters.forEach((ch) => {
    if (ch.sectionType === "abstract") {
      parts.push(`\\begin{abstract}`);
      parts.push(markdownToLatexBody(ch.content || "Abstract pending."));
      parts.push(`\\end{abstract}`);
    } else {
      parts.push(`\\chapter{${latexEscape(ch.title)}}`);
      parts.push(markdownToLatexBody(ch.content || "Section pending."));
    }
    parts.push("");
  });

  if (bib.length > 0) {
    parts.push(`\\begin{thebibliography}{99}`);
    bib.forEach((entry, idx) => {
      parts.push(`\\bibitem{ref${idx + 1}} ${latexEscape(entry)}`);
    });
    parts.push(`\\end{thebibliography}`);
  }

  parts.push(`\\end{document}`);
  const blob = new Blob([parts.join("\n")], { type: "application/x-tex;charset=utf-8" });
  saveAs(blob, `${safeFileSlug(project.title)}.tex`);
}

// ======================================================
// 4. BIBTEX & RIS EXPORTS
// ======================================================
export function exportResearchBibtex(
  project: ResearchProjectRecord,
  sources: ResearchSourceRecord[]
): void {
  const content = exportSourcesBibtex(sources);
  const blob = new Blob([content], { type: "application/x-bibtex;charset=utf-8" });
  saveAs(blob, `${safeFileSlug(project.title)}-references.bib`);
}

export function exportResearchRis(
  project: ResearchProjectRecord,
  sources: ResearchSourceRecord[]
): void {
  const content = exportSourcesRis(sources);
  const blob = new Blob([content], { type: "application/x-research-info-systems;charset=utf-8" });
  saveAs(blob, `${safeFileSlug(project.title)}-references.ris`);
}

export function buildPlainTextManuscript(
  project: ResearchProjectRecord,
  chapters: ResearchChapterRecord[],
  sources: ResearchSourceRecord[]
): string {
  const sections: string[] = [
    `# ${project.title}`,
    project.subtitle ? `*${project.subtitle}*` : "",
    `Discipline: ${project.discipline} | Methodology: ${project.methodologyType} | Citation Style: ${project.citationStyle}`,
    "",
  ];
  chapters.forEach((ch) => {
    sections.push(`## ${ch.title}`);
    sections.push(ch.content?.trim() || "(Not yet drafted)");
    sections.push("");
  });
  if (sources.length > 0) {
    sections.push(`## References (${project.citationStyle})`);
    formatBibliography(sources, project.citationStyle).forEach((entry) => {
      sections.push(`- ${entry}`);
    });
  }
  return sections.filter(Boolean).join("\n\n");
}
