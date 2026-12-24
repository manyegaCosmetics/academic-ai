import { jsPDF } from "jspdf";
import {
  AlignmentType,
  Document,
  Footer,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  TextRun,
} from "docx";
import { saveAs } from "file-saver";
import { WritingFormattingConfig } from "../types/writing";

export interface WritingExportBundle {
  title: string;
  bodyText: string;
  references: string[];
  citationStyle: string;
  formatting: WritingFormattingConfig;
}

function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "academic-document"
  );
}

function mapPdfFont(family: WritingFormattingConfig["fontFamily"]): "times" | "helvetica" {
  if (family === "Arial" || family === "Calibri") return "helvetica";
  return "times";
}

export function exportWritingPdf(bundle: WritingExportBundle): void {
  const { formatting } = bundle;
  const doc = new jsPDF({ unit: "in", format: "letter" });
  const margin = formatting.marginInches;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const usable = pageW - margin * 2;
  const fontName = mapPdfFont(formatting.fontFamily);
  const lineHeightIn = (formatting.fontSizePt / 72) * formatting.lineSpacing * 1.18;
  let y = margin;

  const ensureSpace = (h: number) => {
    if (y + h > pageH - margin) {
      doc.addPage();
      y = margin;
    }
  };

  if (formatting.includeTitleHeader) {
    doc.setFont(fontName, "bold");
    doc.setFontSize(formatting.fontSizePt + 5);
    const titleLines = doc.splitTextToSize(bundle.title || "Untitled Document", usable);
    doc.text(titleLines, margin, y);
    y += titleLines.length * ((formatting.fontSizePt + 5) / 72) * 1.25;

    const meta = [formatting.authorName, formatting.institution, new Date().toLocaleDateString()]
      .filter(Boolean)
      .join("  |  ");
    if (meta) {
      doc.setFont(fontName, "italic");
      doc.setFontSize(formatting.fontSizePt - 1);
      doc.text(meta, margin, y);
      y += 0.25;
    }
    doc.setDrawColor(200, 208, 220);
    doc.line(margin, y, pageW - margin, y);
    y += 0.28;
  }

  doc.setFont(fontName, "normal");
  doc.setFontSize(formatting.fontSizePt);

  const paragraphs = (bundle.bodyText || "").split(/\r?\n/);
  for (const raw of paragraphs) {
    const line = raw.trim();
    if (!line) {
      y += lineHeightIn * 0.55;
      ensureSpace(lineHeightIn);
      continue;
    }

    if (line.startsWith("#")) {
      const headingText = line.replace(/^#+\s*/, "");
      ensureSpace(lineHeightIn * 2);
      doc.setFont(fontName, "bold");
      doc.setFontSize(formatting.fontSizePt + (line.startsWith("# ") ? 2 : 1));
      const wrapped = doc.splitTextToSize(headingText, usable);
      doc.text(wrapped, margin, y);
      y += wrapped.length * lineHeightIn * 1.15 + 0.08;
      doc.setFont(fontName, "normal");
      doc.setFontSize(formatting.fontSizePt);
      continue;
    }

    const wrapped = doc.splitTextToSize(line.replace(/\*\*/g, ""), usable);
    for (const wl of wrapped) {
      ensureSpace(lineHeightIn);
      doc.text(wl, margin, y);
      y += lineHeightIn;
    }
    y += lineHeightIn * 0.25;
  }

  if (formatting.includeReferences && bundle.references.length > 0) {
    ensureSpace(0.8);
    y += 0.25;
    doc.setFont(fontName, "bold");
    doc.setFontSize(formatting.fontSizePt + 2);
    doc.text(`References (${bundle.citationStyle})`, margin, y);
    y += 0.28;

    doc.setFont(fontName, "normal");
    doc.setFontSize(Math.max(9, formatting.fontSizePt - 1));
    bundle.references.forEach((ref) => {
      const wrapped = doc.splitTextToSize(ref, usable - 0.35);
      ensureSpace(wrapped.length * lineHeightIn + 0.1);
      wrapped.forEach((wl: string, idx: number) => {
        doc.text(wl, idx === 0 ? margin : margin + 0.35, y);
        y += lineHeightIn * 0.9;
      });
      y += 0.09;
    });
  }

  if (formatting.includePageNumbers) {
    const pages = doc.getNumberOfPages();
    doc.setFont(fontName, "normal");
    doc.setFontSize(9);
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.text(`${i} / ${pages}`, pageW - margin, pageH - margin / 2, { align: "right" });
    }
  }

  doc.save(`${slug(bundle.title)}.pdf`);
}

export async function exportWritingDocx(bundle: WritingExportBundle): Promise<void> {
  const { formatting } = bundle;
  const marginTwips = Math.round(formatting.marginInches * 1440);
  const fontSizeHalfPt = formatting.fontSizePt * 2;
  const lineTwips = Math.round(formatting.lineSpacing * 240);
  const align = formatting.alignment === "justify" ? AlignmentType.JUSTIFIED : AlignmentType.LEFT;

  const children: Paragraph[] = [];

  if (formatting.includeTitleHeader) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.TITLE,
        spacing: { after: 120 },
        children: [
          new TextRun({
            text: bundle.title || "Untitled Document",
            bold: true,
            font: formatting.fontFamily,
            size: fontSizeHalfPt + 10,
          }),
        ],
      })
    );
    const meta = [formatting.authorName, formatting.institution, new Date().toLocaleDateString()]
      .filter(Boolean)
      .join("  |  ");
    if (meta) {
      children.push(
        new Paragraph({
          spacing: { after: 280 },
          children: [
            new TextRun({
              text: meta,
              italics: true,
              font: formatting.fontFamily,
              size: Math.max(18, fontSizeHalfPt - 2),
            }),
          ],
        })
      );
    }
  }

  const lines = (bundle.bodyText || "").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    if (line.startsWith("#")) {
      const level = (line.match(/^#+/)?.[0].length || 1) === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2;
      children.push(
        new Paragraph({
          heading: level,
          spacing: { before: 200, after: 100, line: lineTwips },
          children: [
            new TextRun({
              text: line.replace(/^#+\s*/, ""),
              bold: true,
              font: formatting.fontFamily,
              size: fontSizeHalfPt + (level === HeadingLevel.HEADING_1 ? 4 : 2),
            }),
          ],
        })
      );
      continue;
    }

    children.push(
      new Paragraph({
        alignment: align,
        spacing: { after: 120, line: lineTwips },
        children: [
          new TextRun({
            text: line.replace(/\*\*/g, ""),
            font: formatting.fontFamily,
            size: fontSizeHalfPt,
          }),
        ],
      })
    );
  }

  if (formatting.includeReferences && bundle.references.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 320, after: 140 },
        children: [
          new TextRun({
            text: `References (${bundle.citationStyle})`,
            bold: true,
            font: formatting.fontFamily,
            size: fontSizeHalfPt + 4,
          }),
        ],
      })
    );
    bundle.references.forEach((ref) => {
      children.push(
        new Paragraph({
          indent: { left: 720, hanging: 720 },
          spacing: { after: 100, line: lineTwips },
          children: [
            new TextRun({
              text: ref,
              font: formatting.fontFamily,
              size: Math.max(18, fontSizeHalfPt - 2),
            }),
          ],
        })
      );
    });
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: marginTwips,
              bottom: marginTwips,
              left: marginTwips,
              right: marginTwips,
            },
          },
        },
        footers: formatting.includePageNumbers
          ? {
              default: new Footer({
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({
                        children: ["Page ", PageNumber.CURRENT, " of ", PageNumber.TOTAL_PAGES],
                        font: formatting.fontFamily,
                        size: 18,
                      }),
                    ],
                  }),
                ],
              }),
            }
          : undefined,
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, `${slug(bundle.title)}.docx`);
}
