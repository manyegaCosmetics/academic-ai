import React, { useState } from "react";
import { ArrowDownToLine, Loader2, Sparkles } from "lucide-react";
import {
  DOCUMENT_TYPE_LABELS,
  WritingDocumentType,
  WritingFormattingConfig,
} from "../../types/writing";
import { ResearchCitationStyle } from "../../types/research";
import { generateWritingOutline } from "../../lib/writingApi";
import { MarkdownRenderer } from "../MarkdownRenderer";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  documentType: WritingDocumentType;
  citationStyle: ResearchCitationStyle;
  outlineText: string;
  onChangeOutline: (val: string) => void;
  onInsertOutlineIntoDraft: (outline: string) => void;
  formatting: WritingFormattingConfig;
  onChangeFormatting: (next: WritingFormattingConfig) => void;
}

export const WritingOutlineFormatTab: React.FC<Props> = ({
  documentType,
  citationStyle,
  outlineText,
  onChangeOutline,
  onInsertOutlineIntoDraft,
  formatting,
  onChangeFormatting,
}) => {
  const { notify } = useNotification();
  const [topic, setTopic] = useState("");
  const [thesis, setThesis] = useState("");
  const [targetWords, setTargetWords] = useState(2000);
  const [busy, setBusy] = useState(false);

  const handleGenerate = async () => {
    if (topic.trim().length < 3) {
      notify("Enter a topic or working title first.", "info");
      return;
    }
    setBusy(true);
    try {
      const res = await generateWritingOutline({
        topic: topic.trim(),
        documentType,
        thesisOrGoal: thesis.trim(),
        targetWordCount: targetWords,
        citationStyle,
      });
      onChangeOutline(res.outline);
      notify("Structured outline generated.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not generate outline.", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Outline Generator */}
      <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-[#0B132B]">Outline Generator</h2>
          <p className="text-xs text-slate-500">
            Generate a structured {DOCUMENT_TYPE_LABELS[documentType].toLowerCase()} outline with
            suggested word allocations and verified-reference prompts.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Topic / Title</label>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g., Adoption of Renewable Microgrids in Rural Universities"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Target Words</label>
            <input
              type="number"
              min={100}
              max={100000}
              step={100}
              value={targetWords}
              onChange={(e) => setTargetWords(Number(e.target.value) || 2000)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Thesis Statement / Objective (optional)
          </label>
          <textarea
            rows={2}
            value={thesis}
            onChange={(e) => setThesis(e.target.value)}
            placeholder="Core argument, hypothesis, or executive purpose..."
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleGenerate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-60"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {busy ? "Generating..." : "Generate Outline"}
          </button>
          {outlineText && (
            <button
              type="button"
              onClick={() => onInsertOutlineIntoDraft(outlineText)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
              Insert Outline into Draft
            </button>
          )}
        </div>

        {outlineText && (
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="text-xs leading-relaxed bg-[#F8FAFC] border border-slate-200 rounded-lg p-4 max-h-[380px] overflow-y-auto">
              <MarkdownRenderer content={outlineText} />
            </div>
          </div>
        )}
      </section>

      {/* Document Formatting Settings */}
      <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-[#0B132B]">Document Formatting</h2>
          <p className="text-xs text-slate-500">
            Applied automatically when exporting your document to PDF or Word (.docx).
          </p>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Author Name</label>
            <input
              type="text"
              value={formatting.authorName}
              onChange={(e) => onChangeFormatting({ ...formatting, authorName: e.target.value })}
              placeholder="Optional"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Institution / Organization</label>
            <input
              type="text"
              value={formatting.institution}
              onChange={(e) => onChangeFormatting({ ...formatting, institution: e.target.value })}
              placeholder="Optional"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Font Family</label>
              <select
                value={formatting.fontFamily}
                onChange={(e) =>
                  onChangeFormatting({
                    ...formatting,
                    fontFamily: e.target.value as WritingFormattingConfig["fontFamily"],
                  })
                }
                className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg"
              >
                <option value="Times New Roman">Times New Roman</option>
                <option value="Georgia">Georgia</option>
                <option value="Garamond">Garamond</option>
                <option value="Calibri">Calibri</option>
                <option value="Arial">Arial</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Font Size</label>
              <select
                value={formatting.fontSizePt}
                onChange={(e) =>
                  onChangeFormatting({
                    ...formatting,
                    fontSizePt: Number(e.target.value) as WritingFormattingConfig["fontSizePt"],
                  })
                }
                className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg tabular-nums"
              >
                <option value={10}>10 pt</option>
                <option value={11}>11 pt</option>
                <option value={12}>12 pt</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Line Spacing</label>
              <select
                value={formatting.lineSpacing}
                onChange={(e) =>
                  onChangeFormatting({
                    ...formatting,
                    lineSpacing: Number(e.target.value) as WritingFormattingConfig["lineSpacing"],
                  })
                }
                className="w-full px-2 py-2 bg-white border border-slate-200 rounded-lg tabular-nums"
              >
                <option value={1.0}>Single (1.0)</option>
                <option value={1.15}>1.15</option>
                <option value={1.5}>1.5</option>
                <option value={2.0}>Double (2.0)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Margins</label>
              <select
                value={formatting.marginInches}
                onChange={(e) =>
                  onChangeFormatting({
                    ...formatting,
                    marginInches: Number(e.target.value) as WritingFormattingConfig["marginInches"],
                  })
                }
                className="w-full px-2 py-2 bg-white border border-slate-200 rounded-lg tabular-nums"
              >
                <option value={0.75}>0.75&quot;</option>
                <option value={1.0}>1.0&quot;</option>
                <option value={1.25}>1.25&quot;</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Alignment</label>
              <select
                value={formatting.alignment}
                onChange={(e) =>
                  onChangeFormatting({
                    ...formatting,
                    alignment: e.target.value as WritingFormattingConfig["alignment"],
                  })
                }
                className="w-full px-2 py-2 bg-white border border-slate-200 rounded-lg"
              >
                <option value="justify">Justified</option>
                <option value="left">Left</option>
              </select>
            </div>
          </div>

          <div className="pt-2 space-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formatting.includeTitleHeader}
                onChange={(e) =>
                  onChangeFormatting({ ...formatting, includeTitleHeader: e.target.checked })
                }
              />
              <span>Include title header &amp; metadata</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formatting.includeReferences}
                onChange={(e) =>
                  onChangeFormatting({ ...formatting, includeReferences: e.target.checked })
                }
              />
              <span>Append formatted References section</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formatting.includePageNumbers}
                onChange={(e) =>
                  onChangeFormatting({ ...formatting, includePageNumbers: e.target.checked })
                }
              />
              <span>Include page numbers</span>
            </label>
          </div>
        </div>
      </section>
    </div>
  );
};
