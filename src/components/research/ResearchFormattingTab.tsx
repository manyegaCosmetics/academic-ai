import React from "react";
import { Download, FileCode, FileText, Loader2 } from "lucide-react";
import {
  ResearchChapterRecord,
  ResearchProjectRecord,
  ResearchSourceRecord,
  UNIVERSITY_TEMPLATES,
  UniversityFormattingTemplate,
} from "../../types/research";
import {
  exportResearchBibtex,
  exportResearchDocx,
  exportResearchLatex,
  exportResearchPdf,
  exportResearchRis,
} from "../../lib/researchExport";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  project: ResearchProjectRecord;
  chapters: ResearchChapterRecord[];
  sources: ResearchSourceRecord[];
  template: UniversityFormattingTemplate;
  onTemplateChange: (next: UniversityFormattingTemplate) => void;
  onSaveTemplate: () => Promise<void>;
  saving: boolean;
}

export const ResearchFormattingTab: React.FC<Props> = ({
  project,
  chapters,
  sources,
  template,
  onTemplateChange,
  onSaveTemplate,
  saving,
}) => {
  const { notify } = useNotification();
  const [exportingDocx, setExportingDocx] = React.useState(false);

  const updateField = <K extends keyof UniversityFormattingTemplate>(
    key: K,
    value: UniversityFormattingTemplate[K]
  ) => {
    onTemplateChange({ ...template, [key]: value });
  };

  const handleDocx = async () => {
    setExportingDocx(true);
    try {
      await exportResearchDocx(project, chapters, sources, template);
      notify("DOCX manuscript exported.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "DOCX export failed.", "error");
    } finally {
      setExportingDocx(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left: Template Presets & Form */}
      <div className="xl:col-span-7 space-y-5">
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-[#0B132B]">
                University Formatting Templates
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Start with a standard preset and customize margins, spacing, fonts, and cover page.
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={onSaveTemplate}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save Template"}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {UNIVERSITY_TEMPLATES.map((preset) => {
              const active = template.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onTemplateChange({
                      ...template,
                      ...preset.overrides,
                      presetId: preset.id,
                    })
                  }
                  className={`text-left p-3.5 rounded-lg border transition-colors ${
                    active
                      ? "bg-[#0B132B] text-white border-[#0B132B]"
                      : "bg-white text-[#0B132B] border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <p className="text-xs font-bold">{preset.label}</p>
                  <p className={`text-[11px] mt-1 ${active ? "text-slate-300" : "text-slate-500"}`}>
                    {preset.description}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#0B132B]">Title Page & Metadata</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                University / Institution
              </label>
              <input
                type="text"
                value={template.institution}
                onChange={(e) => updateField("institution", e.target.value)}
                placeholder="e.g., University of Nairobi"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Faculty / School
              </label>
              <input
                type="text"
                value={template.faculty}
                onChange={(e) => updateField("faculty", e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
              <input
                type="text"
                value={template.department}
                onChange={(e) => updateField("department", e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Degree / Award
              </label>
              <input
                type="text"
                value={template.degree}
                onChange={(e) => updateField("degree", e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Author Name
              </label>
              <input
                type="text"
                value={template.authorName}
                onChange={(e) => updateField("authorName", e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Student / Registration ID
              </label>
              <input
                type="text"
                value={template.studentId}
                onChange={(e) => updateField("studentId", e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Supervisor Name
              </label>
              <input
                type="text"
                value={template.supervisorName}
                onChange={(e) => updateField("supervisorName", e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Submission Date
              </label>
              <input
                type="text"
                value={template.submissionDate}
                onChange={(e) => updateField("submissionDate", e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <h3 className="text-sm font-bold text-[#0B132B] pt-3 border-t border-slate-100">
            Layout & Typography
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Top (in)</label>
              <input
                type="number"
                step={0.1}
                min={0.5}
                max={2}
                value={template.marginTopInches}
                onChange={(e) => updateField("marginTopInches", Number(e.target.value) || 1)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bottom (in)</label>
              <input
                type="number"
                step={0.1}
                min={0.5}
                max={2}
                value={template.marginBottomInches}
                onChange={(e) => updateField("marginBottomInches", Number(e.target.value) || 1)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Left (in)</label>
              <input
                type="number"
                step={0.05}
                min={0.5}
                max={2}
                value={template.marginLeftInches}
                onChange={(e) => updateField("marginLeftInches", Number(e.target.value) || 1.25)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Right (in)</label>
              <input
                type="number"
                step={0.1}
                min={0.5}
                max={2}
                value={template.marginRightInches}
                onChange={(e) => updateField("marginRightInches", Number(e.target.value) || 1)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Font</label>
              <select
                value={template.fontFamily}
                onChange={(e) =>
                  updateField(
                    "fontFamily",
                    e.target.value as UniversityFormattingTemplate["fontFamily"]
                  )
                }
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="Times New Roman">Times New Roman</option>
                <option value="Georgia">Georgia</option>
                <option value="Garamond">Garamond</option>
                <option value="Arial">Arial</option>
                <option value="Calibri">Calibri</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Size (pt)</label>
              <select
                value={template.fontSizePt}
                onChange={(e) =>
                  updateField("fontSizePt", Number(e.target.value) as 10 | 11 | 12)
                }
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg tabular-nums"
              >
                <option value={10}>10 pt</option>
                <option value={11}>11 pt</option>
                <option value={12}>12 pt</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Spacing</label>
              <select
                value={template.lineSpacing}
                onChange={(e) =>
                  updateField(
                    "lineSpacing",
                    Number(e.target.value) as 1.0 | 1.15 | 1.5 | 2.0
                  )
                }
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg tabular-nums"
              >
                <option value={1.0}>Single (1.0)</option>
                <option value={1.15}>1.15</option>
                <option value={1.5}>1.5x</option>
                <option value={2.0}>Double (2.0)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Headings</label>
              <select
                value={template.headingStyle}
                onChange={(e) =>
                  updateField(
                    "headingStyle",
                    e.target.value as UniversityFormattingTemplate["headingStyle"]
                  )
                }
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="numbered">Numbered</option>
                <option value="apa_bold">APA Bold</option>
                <option value="uppercase">Uppercase</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-5 pt-2 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={template.includeTitlePage}
                onChange={(e) => updateField("includeTitlePage", e.target.checked)}
                className="rounded border-slate-300"
              />
              Include Title Page
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={template.includeToc}
                onChange={(e) => updateField("includeToc", e.target.checked)}
                className="rounded border-slate-300"
              />
              Include Table of Contents
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={template.includePageNumbers}
                onChange={(e) => updateField("includePageNumbers", e.target.checked)}
                className="rounded border-slate-300"
              />
              Page Numbers
            </label>
          </div>
        </section>
      </div>

      {/* Right: Live Cover Preview & Exports */}
      <div className="xl:col-span-5 space-y-5">
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0B132B]">Export Manuscript & Bibliography</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                exportResearchPdf(project, chapters, sources, template);
                notify("PDF manuscript downloaded.", "success");
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg"
            >
              <FileText className="w-4 h-4" />
              Export PDF
            </button>
            <button
              type="button"
              disabled={exportingDocx}
              onClick={handleDocx}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-60"
            >
              {exportingDocx ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
              Export DOCX
            </button>
            <button
              type="button"
              onClick={() => {
                exportResearchLatex(project, chapters, sources, template);
                notify("LaTeX (.tex) source downloaded.", "success");
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <FileCode className="w-4 h-4" />
              Export LaTeX (.tex)
            </button>
            <button
              type="button"
              disabled={sources.length === 0}
              onClick={() => {
                exportResearchBibtex(project, sources);
                notify("BibTeX (.bib) exported.", "success");
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              BibTeX (.bib)
            </button>
            <button
              type="button"
              disabled={sources.length === 0}
              onClick={() => {
                exportResearchRis(project, sources);
                notify("RIS (.ris) exported.", "success");
              }}
              className="sm:col-span-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#0B132B] border border-slate-200 hover:bg-slate-50 rounded-lg disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              Export Reference Library (RIS)
            </button>
          </div>
        </section>

        {/* Cover Page Preview Card */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-5 shadow-xs aspect-[8.5/10] flex flex-col justify-between">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-[#0B132B]">
              {template.institution || "University Name"}
            </p>
            <p className="text-[11px] text-slate-500">
              {[template.faculty, template.department].filter(Boolean).join(" • ") ||
                "Faculty / Department"}
            </p>
          </div>

          <div className="space-y-2 px-4">
            <p className="text-base font-bold text-[#0B132B] leading-snug">{project.title}</p>
            {project.subtitle && (
              <p className="text-xs italic text-slate-600">{project.subtitle}</p>
            )}
          </div>

          <div className="space-y-1 text-[11px] text-slate-600">
            <p>{template.degree || "Degree Program"}</p>
            {template.authorName && <p className="font-semibold">{template.authorName}</p>}
            {template.studentId && <p>ID: {template.studentId}</p>}
            {template.supervisorName && <p>Supervisor: {template.supervisorName}</p>}
            <p className="text-slate-400 pt-2">
              {project.discipline} • {project.citationStyle} • {template.submissionDate}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};
