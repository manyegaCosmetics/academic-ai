import { jsPDF } from "jspdf";
import { Document, HeadingLevel, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType } from "docx";
import { saveAs } from "file-saver";
import * as XLSX from "xlsx";
import {
  CorrelationMatrixResult,
  DatasetInspection,
  DescriptiveStats,
  HypothesisTestResult,
  QualitativeCode,
  RegressionResult,
} from "../types/dataAnalysis";
import { formatPValue } from "./statEngine";

export interface ReportBundle {
  datasetName: string;
  rows: Record<string, unknown>[];
  inspection: DatasetInspection | null;
  descriptives: DescriptiveStats[];
  correlation: CorrelationMatrixResult | null;
  regression: RegressionResult | null;
  hypothesis: HypothesisTestResult | null;
  qualitativeCodes: QualitativeCode[];
  aiSummary: string;
}

function slug(name: string): string {
  return (
    name
      .replace(/\.[^.]+$/, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "statistical-report"
  );
}

// ======================================================
// 1. MULTI-SHEET EXCEL REPORT (.xlsx)
// ======================================================
export function exportReportExcel(bundle: ReportBundle): void {
  const wb = XLSX.utils.book_new();

  // Original dataset (unchanged)
  if (bundle.rows.length > 0) {
    const wsRaw = XLSX.utils.json_to_sheet(bundle.rows);
    XLSX.utils.book_append_sheet(wb, wsRaw, "Original_Data");
  }

  // Inspection profile
  if (bundle.inspection) {
    const inspRows = bundle.inspection.variables.map((v) => ({
      Variable: v.name,
      Type: v.type,
      NonMissing: v.nonNullCount,
      Missing: v.missingCount,
      "Missing %": Number(v.missingPercent.toFixed(2)),
      Unique: v.uniqueCount,
      Inconsistencies: v.inconsistencies.join("; ") || "None",
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(inspRows), "Inspection");
  }

  // Descriptive stats
  if (bundle.descriptives.length > 0) {
    const descRows = bundle.descriptives.map((s) => ({
      Variable: s.column,
      N: s.n,
      Missing: s.missing,
      Mean: Number(s.mean.toFixed(4)),
      SD: Number(s.stdDev.toFixed(4)),
      Median: Number(s.median.toFixed(4)),
      Mode: s.mode,
      Min: s.min,
      Q1: Number(s.q1.toFixed(4)),
      Q3: Number(s.q3.toFixed(4)),
      IQR: Number(s.iqr.toFixed(4)),
      Max: s.max,
      Skewness: Number(s.skewness.toFixed(4)),
      Kurtosis: Number(s.kurtosis.toFixed(4)),
      "CI 95% Low": Number(s.ci95Low.toFixed(4)),
      "CI 95% High": Number(s.ci95High.toFixed(4)),
      Outliers: s.outlierCount,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(descRows), "Descriptives");
  }

  // Correlation matrix
  if (bundle.correlation && bundle.correlation.columns.length > 0) {
    const corrRows = bundle.correlation.columns.map((col, i) => {
      const obj: Record<string, string | number> = { Variable: col };
      bundle.correlation!.columns.forEach((col2, j) => {
        obj[col2] = Number(bundle.correlation!.matrix[i][j].toFixed(4));
      });
      return obj;
    });
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(corrRows),
      bundle.correlation.method === "spearman" ? "Spearman_Matrix" : "Pearson_Matrix"
    );
  }

  // Regression coefficients
  if (bundle.regression) {
    const regRows = bundle.regression.coefficients.map((c) => ({
      Term: c.term,
      Estimate: Number(c.estimate.toFixed(5)),
      "Std Error": Number(c.stdError.toFixed(5)),
      "t Stat": Number(c.tStat.toFixed(4)),
      "p Value": formatPValue(c.pValue),
      "CI 95% Low": Number(c.ci95Low.toFixed(5)),
      "CI 95% High": Number(c.ci95High.toFixed(5)),
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(regRows), "Regression");
  }

  // Hypothesis test
  if (bundle.hypothesis) {
    const hRows = [
      { Metric: "Test", Value: bundle.hypothesis.title },
      { Metric: "Statistic", Value: `${bundle.hypothesis.statisticLabel} = ${bundle.hypothesis.statistic.toFixed(4)}` },
      { Metric: "Degrees of Freedom", Value: bundle.hypothesis.dfLabel },
      { Metric: "p-value", Value: formatPValue(bundle.hypothesis.pValue) },
      { Metric: "Alpha", Value: String(bundle.hypothesis.alpha) },
      { Metric: "Significant", Value: bundle.hypothesis.significant ? "Yes" : "No" },
      { Metric: bundle.hypothesis.effectSizeLabel, Value: bundle.hypothesis.effectSize.toFixed(4) },
      { Metric: "Summary", Value: bundle.hypothesis.summaryText },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hRows), "Hypothesis_Test");
  }

  // Qualitative themes
  if (bundle.qualitativeCodes.length > 0) {
    const qRows = bundle.qualitativeCodes.map((c) => ({
      Theme: c.theme,
      Code: c.code,
      Description: c.description,
      Frequency: c.frequency,
      Quotes: c.quotes.map((q) => `[${q.ref}] "${q.text}"`).join(" | "),
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(qRows), "Qualitative_Themes");
  }

  // AI Summary
  if (bundle.aiSummary.trim()) {
    const summaryRows = bundle.aiSummary
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((line) => ({ Interpretation: line }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), "AI_Summary");
  }

  XLSX.writeFile(wb, `${slug(bundle.datasetName)}-report.xlsx`);
}

// ======================================================
// 2. PDF STATISTICAL REPORT (.pdf)
// ======================================================
export function exportReportPdf(bundle: ReportBundle): void {
  const doc = new jsPDF({ unit: "in", format: "letter" });
  const margin = 0.7;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const usable = pageW - margin * 2;
  let y = margin;

  const need = (h: number) => {
    if (y + h > pageH - margin) {
      doc.addPage();
      y = margin;
    }
  };

  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text("Academic AI — Statistical Analysis Report", margin, y);
  y += 0.3;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(
    `Dataset: ${bundle.datasetName}  |  Generated: ${new Date().toLocaleDateString()}`,
    margin,
    y
  );
  y += 0.3;

  if (bundle.inspection) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("1. Dataset Inspection Summary", margin, y);
    y += 0.22;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.text(
      `Rows: ${bundle.inspection.rowCount}  |  Columns: ${bundle.inspection.columnCount}  |  Duplicates: ${bundle.inspection.duplicateRowCount}  |  Missing Cells: ${bundle.inspection.totalMissingCells} (${bundle.inspection.missingCellPercent.toFixed(1)}%)`,
      margin,
      y
    );
    y += 0.28;
  }

  if (bundle.descriptives.length > 0) {
    need(0.6);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("2. Descriptive Statistics", margin, y);
    y += 0.22;
    doc.setFont("courier", "normal");
    doc.setFontSize(7.8);
    doc.text(
      "Variable           N    Mean      SD       Median    Min       Max       IQR",
      margin,
      y
    );
    y += 0.16;
    bundle.descriptives.forEach((s) => {
      need(0.18);
      const line = `${s.column.slice(0, 16).padEnd(18)} ${String(s.n).padEnd(4)} ${s.mean.toFixed(2).padEnd(9)} ${s.stdDev.toFixed(2).padEnd(8)} ${s.median.toFixed(2).padEnd(9)} ${s.min.toFixed(2).padEnd(9)} ${s.max.toFixed(2).padEnd(9)} ${s.iqr.toFixed(2)}`;
      doc.text(line, margin, y);
      y += 0.16;
    });
    y += 0.18;
  }

  if (bundle.regression) {
    need(0.8);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(`3. Regression Analysis (${bundle.regression.kind})`, margin, y);
    y += 0.22;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    const eqLines = doc.splitTextToSize(`Model: ${bundle.regression.equationText}`, usable);
    doc.text(eqLines, margin, y);
    y += eqLines.length * 0.17;
    doc.text(
      `n = ${bundle.regression.n}  |  R² = ${bundle.regression.rSquared.toFixed(4)}  |  Adj R² = ${bundle.regression.adjRSquared.toFixed(4)}  |  F(${bundle.regression.fDf1}, ${bundle.regression.fDf2}) = ${bundle.regression.fStat.toFixed(3)}, p = ${formatPValue(bundle.regression.fPValue)}`,
      margin,
      y
    );
    y += 0.22;
    doc.setFont("courier", "normal");
    doc.setFontSize(8);
    bundle.regression.coefficients.forEach((c) => {
      need(0.17);
      doc.text(
        `${c.term.slice(0, 16).padEnd(18)} B=${c.estimate.toFixed(4).padEnd(10)} SE=${c.stdError.toFixed(4).padEnd(9)} t=${c.tStat.toFixed(3).padEnd(8)} p=${formatPValue(c.pValue)}`,
        margin,
        y
      );
      y += 0.16;
    });
    y += 0.18;
  }

  if (bundle.hypothesis) {
    need(0.8);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("4. Hypothesis Test Result", margin, y);
    y += 0.22;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.text(bundle.hypothesis.title, margin, y);
    y += 0.18;
    doc.text(
      `${bundle.hypothesis.statisticLabel} = ${bundle.hypothesis.statistic.toFixed(4)}, df = ${bundle.hypothesis.dfLabel}, p = ${formatPValue(bundle.hypothesis.pValue)}, ${bundle.hypothesis.effectSizeLabel} = ${bundle.hypothesis.effectSize.toFixed(4)}`,
      margin,
      y
    );
    y += 0.18;
    const sumLines = doc.splitTextToSize(bundle.hypothesis.summaryText, usable);
    doc.text(sumLines, margin, y);
    y += sumLines.length * 0.17 + 0.15;
  }

  if (bundle.qualitativeCodes.length > 0) {
    need(0.6);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("5. Qualitative Thematic Summary", margin, y);
    y += 0.22;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    bundle.qualitativeCodes.forEach((c) => {
      need(0.4);
      const header = doc.splitTextToSize(`[${c.theme}] ${c.code} (n=${c.frequency}): ${c.description}`, usable);
      doc.text(header, margin, y);
      y += header.length * 0.15 + 0.06;
    });
  }

  if (bundle.aiSummary.trim()) {
    doc.addPage();
    y = margin;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("AI Statistical Interpretation", margin, y);
    y += 0.25;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    const wrapped = doc.splitTextToSize(
      bundle.aiSummary.replace(/\*\*/g, "").replace(/#/g, ""),
      usable
    );
    wrapped.forEach((line: string) => {
      need(0.17);
      doc.text(line, margin, y);
      y += 0.16;
    });
  }

  doc.save(`${slug(bundle.datasetName)}-report.pdf`);
}

// ======================================================
// 3. WORD REPORT (.docx)
// ======================================================
export async function exportReportDocx(bundle: ReportBundle): Promise<void> {
  const children: (Paragraph | Table)[] = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      children: [new TextRun({ text: "Statistical Analysis Report", bold: true })],
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Dataset: ${bundle.datasetName}  |  Generated: ${new Date().toLocaleDateString()}`,
          italics: true,
        }),
      ],
      spacing: { after: 240 },
    }),
  ];

  if (bundle.inspection) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        children: [new TextRun("Dataset Inspection")],
      }),
      new Paragraph({
        spacing: { after: 200 },
        children: [
          new TextRun(
            `Rows: ${bundle.inspection.rowCount} | Columns: ${bundle.inspection.columnCount} | Duplicate Records: ${bundle.inspection.duplicateRowCount} | Missing Cells: ${bundle.inspection.totalMissingCells} (${bundle.inspection.missingCellPercent.toFixed(1)}%)`
          ),
        ],
      })
    );
  }

  if (bundle.descriptives.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        children: [new TextRun("Descriptive Statistics")],
      })
    );
    const headerRow = new TableRow({
      children: ["Variable", "N", "Mean", "SD", "Median", "Min", "Max", "IQR"].map(
        (h) =>
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 18 })] })],
          })
      ),
    });
    const dataRows = bundle.descriptives.map(
      (s) =>
        new TableRow({
          children: [
            s.column,
            String(s.n),
            s.mean.toFixed(3),
            s.stdDev.toFixed(3),
            s.median.toFixed(3),
            s.min.toFixed(2),
            s.max.toFixed(2),
            s.iqr.toFixed(3),
          ].map(
            (v) =>
              new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: v, size: 18 })] })],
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

  if (bundle.regression) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 240 },
        children: [new TextRun(`Regression Analysis (${bundle.regression.kind})`)],
      }),
      new Paragraph({
        children: [new TextRun({ text: bundle.regression.equationText, bold: true })],
      }),
      new Paragraph({
        spacing: { after: 160 },
        children: [
          new TextRun(
            `n = ${bundle.regression.n} | R² = ${bundle.regression.rSquared.toFixed(4)} | Adj R² = ${bundle.regression.adjRSquared.toFixed(4)} | F(${bundle.regression.fDf1}, ${bundle.regression.fDf2}) = ${bundle.regression.fStat.toFixed(3)}, p = ${formatPValue(bundle.regression.fPValue)}`
          ),
        ],
      })
    );
  }

  if (bundle.hypothesis) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 240 },
        children: [new TextRun("Hypothesis Testing")],
      }),
      new Paragraph({
        children: [new TextRun({ text: bundle.hypothesis.title, bold: true })],
      }),
      new Paragraph({
        children: [
          new TextRun(
            `${bundle.hypothesis.statisticLabel} = ${bundle.hypothesis.statistic.toFixed(4)}, df = ${bundle.hypothesis.dfLabel}, p = ${formatPValue(bundle.hypothesis.pValue)}, ${bundle.hypothesis.effectSizeLabel} = ${bundle.hypothesis.effectSize.toFixed(4)}`
          ),
        ],
      }),
      new Paragraph({
        spacing: { after: 160 },
        children: [new TextRun(bundle.hypothesis.summaryText)],
      })
    );
  }

  if (bundle.qualitativeCodes.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 240 },
        children: [new TextRun("Qualitative Thematic Analysis")],
      })
    );
    bundle.qualitativeCodes.forEach((c) => {
      children.push(
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({ text: `${c.theme} — ${c.code} (n=${c.frequency}): `, bold: true }),
            new TextRun(c.description),
          ],
        })
      );
    });
  }

  if (bundle.aiSummary.trim()) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 240 },
        children: [new TextRun("AI Interpretation")],
      })
    );
    bundle.aiSummary.split(/\r?\n/).forEach((line) => {
      if (!line.trim()) return;
      children.push(new Paragraph({ spacing: { after: 80 }, children: [new TextRun(line)] }));
    });
  }

  const docx = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(docx);
  saveAs(blob, `${slug(bundle.datasetName)}-report.docx`);
}
