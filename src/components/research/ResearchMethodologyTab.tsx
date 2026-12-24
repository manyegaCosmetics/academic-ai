import React, { useRef, useState } from "react";
import {
  ArrowDownToLine,
  ClipboardList,
  FileUp,
  Loader2,
  MessageSquareText,
  Scale,
  Sigma,
  Sparkles,
} from "lucide-react";
import {
  METHODOLOGY_OPTIONS,
  MethodologyType,
  ResearchProjectRecord,
} from "../../types/research";
import { generateMethodologyGuidance } from "../../lib/researchApi";
import { prepareUploadedDocument } from "../../lib/documentParser";
import { MarkdownRenderer } from "../MarkdownRenderer";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  project: ResearchProjectRecord;
  onMethodologyChange: (type: MethodologyType) => void;
  onAppendToChapterThree: (text: string) => void;
}

type MethodMode =
  | "design_plan"
  | "sampling"
  | "questionnaire"
  | "interview_guide"
  | "statistical_plan";

export const ResearchMethodologyTab: React.FC<Props> = ({
  project,
  onMethodologyChange,
  onAppendToChapterThree,
}) => {
  const { notify } = useNotification();
  const fileRef = useRef<HTMLInputElement>(null);

  const [notes, setNotes] = useState("");
  const [guidelineName, setGuidelineName] = useState("");
  const [guidelineText, setGuidelineText] = useState("");
  const [busyMode, setBusyMode] = useState<MethodMode | null>(null);
  const [output, setOutput] = useState<{ mode: MethodMode; text: string } | null>(null);

  const handleUploadContext = async (file: File) => {
    try {
      const prepared = await prepareUploadedDocument(file);
      if (prepared.text) {
        setGuidelineName(prepared.fileName);
        setGuidelineText(prepared.text.slice(0, 18000));
        notify(`Loaded ${prepared.fileName} into Methodology context.`, "success");
      } else {
        notify("Upload a .docx, .txt, .md, or .csv dataset/guideline summary here.", "info");
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not read file.", "error");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const runTool = async (mode: MethodMode) => {
    setBusyMode(mode);
    try {
      const res = await generateMethodologyGuidance({
        mode,
        methodologyType: project.methodologyType,
        discipline: project.discipline,
        topic: project.topic || project.title,
        objectives: project.objectives,
        researchQuestions: project.researchQuestions,
        notes,
        guidelineText: guidelineText || undefined,
      });
      setOutput({ mode, text: res.text });
      notify("Methodology blueprint generated.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not generate guidance.", "error");
    } finally {
      setBusyMode(null);
    }
  };

  const tools: {
    mode: MethodMode;
    label: string;
    description: string;
    icon: React.ReactNode;
  }[] = [
    {
      mode: "design_plan",
      label: "Research Design Plan",
      description: "Paradigm, design justification, validity, ethics & Chapter Three structure.",
      icon: <Sparkles className="w-4 h-4 text-[#2563EB]" />,
    },
    {
      mode: "sampling",
      label: "Sampling Strategy",
      description: "Probability / non-probability method, sample size formulas & bias control.",
      icon: <Scale className="w-4 h-4 text-[#6D28D9]" />,
    },
    {
      mode: "questionnaire",
      label: "Survey Questionnaire",
      description: "Construct-mapped Likert & closed-ended items with pilot-testing plan.",
      icon: <ClipboardList className="w-4 h-4 text-emerald-600" />,
    },
    {
      mode: "interview_guide",
      label: "Interview Protocol",
      description: "Semi-structured questions, probes, consent script & field-note checklist.",
      icon: <MessageSquareText className="w-4 h-4 text-amber-600" />,
    },
    {
      mode: "statistical_plan",
      label: "Statistical / Coding Plan",
      description: "Map each RQ to assumptions, tests (SPSS/R/Python/MATLAB) or thematic coding.",
      icon: <Sigma className="w-4 h-4 text-[#0B132B]" />,
    },
  ];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-5 space-y-5">
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-[#0B132B]">Methodology Selection</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Align your instruments, sampling, and statistical plan with your active design.
            </p>
          </div>
          <div className="space-y-2">
            {METHODOLOGY_OPTIONS.map((opt) => {
              const active = project.methodologyType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onMethodologyChange(opt.id)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    active
                      ? "bg-[#0B132B] text-white border-[#0B132B]"
                      : "bg-white text-[#0B132B] border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <p className="text-xs font-bold">{opt.label}</p>
                  <p className={`text-[11px] mt-0.5 ${active ? "text-slate-300" : "text-slate-500"}`}>
                    {opt.description}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-[#0B132B]">
              Context & Dataset Summary
            </label>
            <input
              ref={fileRef}
              type="file"
              accept=".docx,.txt,.md,.csv,.tex"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUploadContext(f);
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
            >
              <FileUp className="w-3.5 h-3.5" />
              {guidelineName || "Attach Guideline / CSV"}
            </button>
          </div>
          <textarea
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Describe your target population, sample frame, variables, available instruments, or institutional ethics requirements..."
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
          />
          <div className="space-y-2 pt-1">
            {tools.map((t) => (
              <button
                key={t.mode}
                type="button"
                disabled={busyMode !== null}
                onClick={() => runTool(t.mode)}
                className="w-full flex items-start gap-3 p-3 text-left rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors disabled:opacity-60"
              >
                <span className="mt-0.5 shrink-0">
                  {busyMode === t.mode ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
                  ) : (
                    t.icon
                  )}
                </span>
                <div>
                  <p className="text-xs font-bold text-[#0B132B]">{t.label}</p>
                  <p className="text-[11px] text-slate-500">{t.description}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>

      <div className="xl:col-span-7">
        <section className="bg-white border border-slate-200 rounded-xl p-5 min-h-[480px] flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-[#0B132B]">Methodology Output</h3>
              <p className="text-[11px] text-slate-500">
                Review and adapt to your supervisor&apos;s feedback before fieldwork or IRB review.
              </p>
            </div>
            {output && (
              <button
                type="button"
                onClick={() => onAppendToChapterThree(output.text)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                Append to Chapter Three
              </button>
            )}
          </div>

          {busyMode && (
            <div className="flex-1 flex flex-col items-center justify-center gap-2 text-slate-500 py-16">
              <Loader2 className="w-6 h-6 animate-spin text-[#2563EB]" />
              <p className="text-xs">Building rigorous methodology guidance...</p>
            </div>
          )}

          {!busyMode && !output && (
            <div className="flex-1 flex items-center justify-center text-center text-xs text-slate-400 px-6 py-16">
              Choose a methodology tool on the left to generate a structured research design,
              sampling calculation guide, survey questionnaire, interview protocol, or statistical
              analysis plan.
            </div>
          )}

          {!busyMode && output && (
            <div className="pt-4 text-sm overflow-y-auto max-h-[680px] pr-1">
              <MarkdownRenderer content={output.text} />
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
