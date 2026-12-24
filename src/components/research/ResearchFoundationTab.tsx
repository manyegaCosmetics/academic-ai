import React, { useState } from "react";
import { Compass, Loader2, Sparkles, Check, Copy, ArrowDownToLine } from "lucide-react";
import {
  METHODOLOGY_OPTIONS,
  RESEARCH_DISCIPLINES,
  ResearchProjectRecord,
  ResearchSourceRecord,
} from "../../types/research";
import { generateResearchAssist, toSourceSummaryPayload } from "../../lib/researchApi";
import { MarkdownRenderer } from "../MarkdownRenderer";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  project: ResearchProjectRecord;
  sources: ResearchSourceRecord[];
  onChange: (patch: Partial<ResearchProjectRecord>) => void;
  onSave: (patch?: Partial<ResearchProjectRecord>) => Promise<void>;
  saving: boolean;
}

type AssistMode =
  | "discover_topics"
  | "refine_topic"
  | "problem_statement"
  | "background"
  | "objectives_questions_hypotheses"
  | "significance_scope";

export const ResearchFoundationTab: React.FC<Props> = ({
  project,
  sources,
  onChange,
  onSave,
  saving,
}) => {
  const { notify } = useNotification();
  const [notes, setNotes] = useState("");
  const [busyMode, setBusyMode] = useState<AssistMode | null>(null);
  const [suggestion, setSuggestion] = useState<{ mode: AssistMode; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const runAssist = async (mode: AssistMode) => {
    setBusyMode(mode);
    try {
      const res = await generateResearchAssist({
        mode,
        discipline: project.discipline,
        topic: project.topic || project.title,
        notes,
        methodologyType: project.methodologyType,
        problemStatement: project.problemStatement,
        objectives: project.objectives,
        sources: sources.slice(0, 12).map(toSourceSummaryPayload),
      });
      setSuggestion({ mode, text: res.text });
      notify("AI research suggestion ready — verify claims before finalizing.", "info");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not generate suggestion.", "error");
    } finally {
      setBusyMode(null);
    }
  };

  const applySuggestionToField = (target: keyof ResearchProjectRecord) => {
    if (!suggestion) return;
    const current = String(project[target] || "").trim();
    const updated = current ? `${current}\n\n${suggestion.text}` : suggestion.text;
    onChange({ [target]: updated });
    notify(`Added AI draft to ${String(target).replace(/([A-Z])/g, " $1").toLowerCase()}.`, "success");
  };

  const handleCopy = async () => {
    if (!suggestion) return;
    try {
      await navigator.clipboard.writeText(suggestion.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      notify("Clipboard access unavailable.", "error");
    }
  };

  const fieldBlocks: {
    key: keyof ResearchProjectRecord;
    label: string;
    hint: string;
    rows: number;
    assistMode?: AssistMode;
    assistLabel?: string;
  }[] = [
    {
      key: "problemStatement",
      label: "Statement of the Problem",
      hint: "Articulate the gap between the expected state and current reality, its impact, and why this study is needed.",
      rows: 4,
      assistMode: "problem_statement",
      assistLabel: "Draft with AI",
    },
    {
      key: "background",
      label: "Background of the Study",
      hint: "Progress from broad disciplinary context to the specific institutional or empirical setting.",
      rows: 5,
      assistMode: "background",
      assistLabel: "Draft with AI",
    },
    {
      key: "objectives",
      label: "Research Objectives",
      hint: "List one general objective and 3–4 SMART specific objectives.",
      rows: 4,
      assistMode: "objectives_questions_hypotheses",
      assistLabel: "Generate Obj / RQs / Hypotheses",
    },
    {
      key: "researchQuestions",
      label: "Research Questions",
      hint: "Align each question directly with your specific objectives.",
      rows: 3,
    },
    {
      key: "hypotheses",
      label: "Hypotheses / Analytical Propositions",
      hint: "State testable H₀ / H₁ hypotheses for quantitative studies or guiding propositions for qualitative inquiry.",
      rows: 3,
    },
    {
      key: "significance",
      label: "Significance of the Study",
      hint: "Explain theoretical, practical, policy, and scholarly contributions.",
      rows: 3,
      assistMode: "significance_scope",
      assistLabel: "Draft Significance & Scope",
    },
    {
      key: "scope",
      label: "Scope and Delimitations",
      hint: "Define thematic, geographical, temporal, and methodological boundaries.",
      rows: 3,
    },
  ];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left: Foundation editor */}
      <div className="xl:col-span-7 space-y-5">
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-[#0B132B]">Topic & Research Framing</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Foundational fields automatically feed into chapter drafting and methodology design.
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => onSave()}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save Foundation"}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Academic Discipline
              </label>
              <select
                value={project.discipline}
                onChange={(e) => onChange({ discipline: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
              >
                {RESEARCH_DISCIPLINES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Methodology Approach
              </label>
              <select
                value={project.methodologyType}
                onChange={(e) =>
                  onChange({
                    methodologyType: e.target.value as ResearchProjectRecord["methodologyType"],
                  })
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
              >
                {METHODOLOGY_OPTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Working Research Topic
            </label>
            <input
              type="text"
              value={project.topic}
              onChange={(e) => onChange({ topic: e.target.value })}
              placeholder="e.g., Adoption of grid-scale solar microgrids in rural East African hospitals"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Subtitle / Running Head (Optional)
            </label>
            <input
              type="text"
              value={project.subtitle}
              onChange={(e) => onChange({ subtitle: e.target.value })}
              placeholder="e.g., A Mixed-Methods Empirical Investigation"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={busyMode !== null}
              onClick={() => runAssist("discover_topics")}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg disabled:opacity-60"
            >
              {busyMode === "discover_topics" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Compass className="w-3.5 h-3.5" />
              )}
              Discover Topics
            </button>
            <button
              type="button"
              disabled={busyMode !== null || (!project.topic.trim() && !project.title.trim())}
              onClick={() => runAssist("refine_topic")}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#6D28D9] bg-purple-50 hover:bg-purple-100 rounded-lg disabled:opacity-60"
            >
              {busyMode === "refine_topic" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              Refine Active Topic
            </button>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          {fieldBlocks.map((field) => (
            <div key={field.key}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div>
                  <label className="text-sm font-semibold text-[#0B132B]">{field.label}</label>
                  <p className="text-xs text-slate-500">{field.hint}</p>
                </div>
                {field.assistMode && (
                  <button
                    type="button"
                    disabled={busyMode !== null}
                    onClick={() => runAssist(field.assistMode!)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-50 rounded-md disabled:opacity-60 shrink-0"
                  >
                    {busyMode === field.assistMode ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    {field.assistLabel}
                  </button>
                )}
              </div>
              <textarea
                rows={field.rows}
                value={String(project[field.key] || "")}
                onChange={(e) => onChange({ [field.key]: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 resize-y"
                placeholder={`Write or draft ${field.label.toLowerCase()}...`}
              />
            </div>
          ))}
        </section>
      </div>

      {/* Right: AI Research Advisor output */}
      <div className="xl:col-span-5 space-y-4 xl:sticky xl:top-20">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-[#0B132B]">AI Suggestion Scratchpad</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Optional context (population, region, constraints, or supervisor notes) to guide AI
              suggestions. Uses your {sources.length} saved source{sources.length === 1 ? "" : "s"}.
            </p>
          </div>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., Focus on public universities, 2020–2025 timeframe, limited lab budget..."
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
          />

          <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
            <strong>Integrity notice:</strong> AI outputs here are labeled suggestions only. They
            never fabricate DOIs or empirical results — verify all facts against real sources in the{" "}
            <strong>Literature Review</strong> tab.
          </div>

          {busyMode && (
            <div className="py-10 flex flex-col items-center justify-center text-slate-500 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#2563EB]" />
              <p className="text-xs font-medium">Developing scholarly suggestion...</p>
            </div>
          )}

          {!busyMode && !suggestion && (
            <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg px-4">
              Click <strong>Discover Topics</strong>, <strong>Refine Active Topic</strong>, or any{" "}
              <strong>Draft with AI</strong> button to review structured suggestions here before
              inserting them into your project.
            </div>
          )}

          {!busyMode && suggestion && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6D28D9]">
                  AI-Generated Suggestion
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#0B132B]"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <div className="max-h-[420px] overflow-y-auto pr-1 text-sm">
                <MarkdownRenderer content={suggestion.text} />
              </div>
              <div className="pt-2 border-t border-slate-100">
                <p className="text-[11px] font-semibold text-slate-500 mb-2">
                  Insert suggestion into:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["problemStatement", "Problem Statement"],
                      ["background", "Background"],
                      ["objectives", "Objectives"],
                      ["researchQuestions", "Research Questions"],
                      ["hypotheses", "Hypotheses"],
                      ["significance", "Significance"],
                      ["scope", "Scope"],
                    ] as [keyof ResearchProjectRecord, string][]
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => applySuggestionToField(key)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                    >
                      <ArrowDownToLine className="w-3 h-3" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
