import React, { useRef, useState } from "react";
import { FileUp, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import { QualitativeCode } from "../../types/dataAnalysis";
import { parseUploadedDataset } from "../../lib/dataParser";
import { runQualitativeAnalysis } from "../../lib/dataApi";
import { MarkdownRenderer } from "../MarkdownRenderer";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  columns: string[];
  rows: Record<string, unknown>[];
  qualitativeText: string;
  codes: QualitativeCode[];
  onChangeText: (text: string) => void;
  onChangeCodes: (codes: QualitativeCode[]) => void;
  onSaveRun: (label: string, summary: string, resultObj: unknown) => Promise<void>;
}

export const DataQualitativeTab: React.FC<Props> = ({
  columns,
  rows,
  qualitativeText,
  codes,
  onChangeText,
  onChangeCodes,
  onSaveRun,
}) => {
  const { notify } = useNotification();
  const fileRef = useRef<HTMLInputElement>(null);

  const [researchQuestion, setResearchQuestion] = useState("");
  const [approach, setApproach] = useState<"inductive" | "deductive" | "framework">("inductive");
  const [selectedCol, setSelectedCol] = useState("");
  const [busy, setBusy] = useState(false);
  const [synthesis, setSynthesis] = useState("");

  const [newCode, setNewCode] = useState("");
  const [newTheme, setNewTheme] = useState("");

  const handleUploadText = async (file: File) => {
    try {
      const parsed = await parseUploadedDataset(file);
      if (parsed.qualitativeText) {
        onChangeText(parsed.qualitativeText);
        notify(`Loaded qualitative text from "${parsed.fileName}".`, "success");
      } else {
        notify("Upload a .docx, .txt, or .md transcript here.", "info");
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not read transcript.", "error");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleExtractColumn = () => {
    if (!selectedCol || rows.length === 0) return;
    const lines = rows
      .map((r, i) => {
        const val = String(r[selectedCol] ?? "").trim();
        return val ? `[Row ${i + 1}] ${val}` : "";
      })
      .filter(Boolean);
    onChangeText(lines.join("\n"));
    notify(`Loaded ${lines.length} verbatim responses from "${selectedCol}".`, "success");
  };

  const handleRunCoding = async () => {
    if (qualitativeText.trim().length < 20) {
      notify("Paste or load at least 20 characters of qualitative text first.", "info");
      return;
    }
    setBusy(true);
    try {
      const res = await runQualitativeAnalysis({
        textData: qualitativeText.slice(0, 75000),
        researchQuestion,
        approach,
      });
      onChangeCodes(res.codes);
      setSynthesis(res.synthesis);
      await onSaveRun(
        `Thematic Analysis (${approach})`,
        res.synthesis,
        { approach, codeCount: res.codes.length, codes: res.codes }
      );
      notify(`Identified ${res.codes.length} qualitative codes grounded in verbatim excerpts.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Thematic analysis failed.", "error");
    } finally {
      setBusy(false);
    }
  };

  const addManualCode = () => {
    if (!newCode.trim()) return;
    const created: QualitativeCode = {
      id: `manual-${Date.now()}`,
      code: newCode.trim(),
      theme: newTheme.trim() || "General Theme",
      description: "Manually defined researcher code.",
      quotes: [],
      frequency: 1,
    };
    onChangeCodes([created, ...codes]);
    setNewCode("");
    setNewTheme("");
  };

  const themesGrouped = codes.reduce<Record<string, QualitativeCode[]>>((acc, c) => {
    if (!acc[c.theme]) acc[c.theme] = [];
    acc[c.theme].push(c);
    return acc;
  }, {});

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Left: Input Text */}
      <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#0B132B]">Qualitative Data Input</h2>
            <p className="text-xs text-slate-500">
              Interview transcripts, focus groups, field notes, or open-ended survey columns.
            </p>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".docx,.txt,.md"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUploadText(f);
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            <FileUp className="w-3.5 h-3.5" />
            Upload Transcript
          </button>
        </div>

        {columns.length > 0 && (
          <div className="flex items-center gap-2">
            <select
              value={selectedCol}
              onChange={(e) => setSelectedCol(e.target.value)}
              className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="">Import text column from dataset...</option>
              {columns.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!selectedCol}
              onClick={handleExtractColumn}
              className="px-3 py-1.5 text-xs font-semibold text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg disabled:opacity-50"
            >
              Import
            </button>
          </div>
        )}

        <textarea
          rows={10}
          value={qualitativeText}
          onChange={(e) => onChangeText(e.target.value)}
          placeholder="Paste anonymized transcripts, open-ended responses, or interview excerpts here (e.g., [P1] I prefer flexible lab hours because...)"
          className="w-full px-3 py-2.5 text-xs leading-relaxed border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
        />

        <input
          type="text"
          value={researchQuestion}
          onChange={(e) => setResearchQuestion(e.target.value)}
          placeholder="Optional guiding research question..."
          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
        />

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={approach}
            onChange={(e) => setApproach(e.target.value as typeof approach)}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="inductive">Inductive Coding</option>
            <option value="deductive">Deductive Coding</option>
            <option value="framework">Framework Analysis</option>
          </select>
          <button
            type="button"
            disabled={busy}
            onClick={handleRunCoding}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#6D28D9] hover:bg-purple-800 rounded-lg disabled:opacity-60"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {busy ? "Coding..." : "Run Thematic Analysis"}
          </button>
        </div>
      </section>

      {/* Right: Codebook & Themes */}
      <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <h3 className="text-sm font-bold text-[#0B132B]">
            Codebook &amp; Emerging Themes{" "}
            <span className="text-slate-400 font-normal tabular-nums">({codes.length} codes)</span>
          </h3>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newTheme}
              onChange={(e) => setNewTheme(e.target.value)}
              placeholder="Theme..."
              className="w-28 px-2 py-1 text-xs border border-slate-200 rounded"
            />
            <input
              type="text"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="Add code..."
              className="w-28 px-2 py-1 text-xs border border-slate-200 rounded"
            />
            <button
              type="button"
              onClick={addManualCode}
              className="p-1.5 text-white bg-[#0B132B] rounded hover:bg-[#1C2541]"
              aria-label="Add manual code"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {Object.keys(themesGrouped).length === 0 ? (
          <p className="text-xs text-slate-400 py-10 text-center">
            No codes yet. Run AI-assisted thematic analysis or add manual researcher codes above.
          </p>
        ) : (
          <div className="space-y-4">
            {Object.entries(themesGrouped).map(([theme, list]) => (
              <div key={theme} className="rounded-lg border border-slate-200 p-4 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#6D28D9]">
                  Theme: {theme}
                </h4>
                <div className="space-y-3">
                  {list.map((c) => (
                    <div key={c.id} className="bg-[#F8FAFC] border border-slate-200/70 rounded-lg p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-[#0B132B]">
                          {c.code}{" "}
                          <span className="font-normal text-slate-400 tabular-nums">
                            (n={c.frequency})
                          </span>
                        </p>
                        <button
                          type="button"
                          onClick={() => onChangeCodes(codes.filter((x) => x.id !== c.id))}
                          className="text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-xs text-slate-600">{c.description}</p>
                      {c.quotes.length > 0 && (
                        <div className="pt-1 space-y-1">
                          {c.quotes.map((q, qi) => (
                            <blockquote
                              key={qi}
                              className="text-[11px] italic text-slate-700 bg-white border border-slate-200 rounded px-2.5 py-1.5"
                            >
                              &ldquo;{q.text}&rdquo;{" "}
                              <span className="not-italic font-mono text-[#2563EB]">[{q.ref}]</span>
                            </blockquote>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {synthesis && (
          <div className="pt-4 border-t border-slate-100 space-y-2">
            <h4 className="text-xs font-bold text-[#0B132B]">Thematic Synthesis Narrative</h4>
            <div className="text-xs leading-relaxed">
              <MarkdownRenderer content={synthesis} />
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
