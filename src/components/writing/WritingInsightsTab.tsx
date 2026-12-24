import React, { useState } from "react";
import { AlertTriangle, Check, CheckCircle2, Info, Loader2, Sparkles, X } from "lucide-react";
import {
  ConsistencyIssue,
  ReadabilityMetrics,
  TerminologySuggestion,
  WritingDocumentType,
} from "../../types/writing";
import { suggestTerminology } from "../../lib/writingApi";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  activeText: string;
  documentType: WritingDocumentType;
  readability: ReadabilityMetrics;
  issues: ConsistencyIssue[];
  onApplyTerm: (original: string, suggested: string) => void;
}

export const WritingInsightsTab: React.FC<Props> = ({
  activeText,
  documentType,
  readability,
  issues,
  onApplyTerm,
}) => {
  const { notify } = useNotification();
  const [discipline, setDiscipline] = useState("General Academic");
  const [loadingTerms, setLoadingTerms] = useState(false);
  const [terms, setTerms] = useState<TerminologySuggestion[]>([]);

  const handleAnalyzeTerms = async () => {
    if (activeText.trim().length < 10) {
      notify("Enter at least 10 characters in your draft to analyze terminology.", "info");
      return;
    }
    setLoadingTerms(true);
    try {
      const res = await suggestTerminology({
        text: activeText,
        documentType,
        discipline,
      });
      setTerms(res.terms);
      notify(`Found ${res.terms.length} terminology improvement suggestion(s).`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not analyze terminology.", "error");
    } finally {
      setLoadingTerms(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Readability KPIs */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#0B132B]">Readability Analysis</h2>
            <p className="text-xs text-slate-500">
              Calculated locally from your active revised draft — estimated level:{" "}
              <strong className="text-[#0B132B]">{readability.readingLevelLabel}</strong>
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {readability.wordCount} words · {readability.sentenceCount} sentences · ~{readability.readingTimeMinutes} min read
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "Flesch Reading Ease", value: readability.fleschReadingEase.toFixed(1), sub: "0 (hard) – 100 (easy)", color: "text-[#2563EB]" },
            { label: "Flesch-Kincaid Grade", value: readability.fleschKincaidGrade.toFixed(1), sub: "U.S. grade equivalent", color: "text-[#0B132B]" },
            { label: "Gunning Fog Index", value: readability.gunningFog.toFixed(1), sub: "Years of education", color: "text-[#6D28D9]" },
            { label: "Automated Readability", value: readability.automatedReadabilityIndex.toFixed(1), sub: "Character-based index", color: "text-[#0B132B]" },
            { label: "Avg Words / Sentence", value: readability.avgWordsPerSentence.toFixed(1), sub: "Ideal academic: 16–24", color: readability.avgWordsPerSentence > 28 ? "text-amber-700" : "text-emerald-700" },
            { label: "Passive Voice Est.", value: `${readability.passivePercent.toFixed(1)}%`, sub: `${readability.passiveSentenceCount} sentence(s)`, color: readability.passivePercent > 30 ? "text-amber-700" : "text-[#0B132B]" },
            { label: "Long Sentences (>30w)", value: String(readability.longSentenceCount), sub: "Consider splitting", color: readability.longSentenceCount > 0 ? "text-amber-700" : "text-emerald-700" },
            { label: "Lexical Diversity", value: `${readability.lexicalDiversityPercent.toFixed(1)}%`, sub: "Unique / total words", color: "text-[#2563EB]" },
          ].map((m) => (
            <div key={m.label} className="bg-[#F8FAFC] border border-slate-200/80 rounded-lg p-3.5">
              <p className="text-[11px] text-slate-500">{m.label}</p>
              <p className={`mt-1 text-xl font-bold font-mono tabular-nums ${m.color}`}>{m.value}</p>
              <p className="text-[10px] text-slate-400 mt-0.5">{m.sub}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Consistency Checks */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0B132B]">
            Consistency &amp; Style Checks{" "}
            <span className="text-slate-400 font-normal tabular-nums">({issues.length})</span>
          </h3>
          {issues.length === 0 ? (
            <div className="py-8 text-center space-y-1.5 text-emerald-700">
              <CheckCircle2 className="w-6 h-6 mx-auto" />
              <p className="text-xs font-semibold">No consistency issues detected</p>
              <p className="text-[11px] text-slate-500">
                Spelling variants, contractions, spacing, and citation styles appear uniform.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {issues.map((issue) => (
                <div
                  key={issue.id}
                  className={`rounded-lg border p-3 space-y-1 text-xs ${
                    issue.severity === "warning"
                      ? "bg-amber-50 border-amber-200 text-amber-900"
                      : "bg-blue-50/50 border-blue-200 text-[#0B132B]"
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold">
                    {issue.severity === "warning" ? (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Info className="w-3.5 h-3.5 shrink-0 text-[#2563EB]" />
                    )}
                    {issue.title}
                  </div>
                  <p className="text-[11px] opacity-90">{issue.detail}</p>
                  {issue.examples && issue.examples.length > 0 && (
                    <p className="text-[11px] font-mono opacity-80 pt-0.5">
                      {issue.examples.join(" · ")}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Terminology Suggestions */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#0B132B]">Terminology Suggestions</h3>
              <p className="text-xs text-slate-500">
                Identify discipline-appropriate academic or technical terminology upgrades.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={discipline}
                onChange={(e) => setDiscipline(e.target.value)}
                placeholder="Discipline (e.g., Economics)"
                className="w-40 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
              <button
                type="button"
                disabled={loadingTerms}
                onClick={handleAnalyzeTerms}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#6D28D9] hover:bg-purple-800 rounded-lg disabled:opacity-60"
              >
                {loadingTerms ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Analyze Terms
              </button>
            </div>
          </div>

          {terms.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              Click &ldquo;Analyze Terms&rdquo; to receive discipline-specific vocabulary
              recommendations with precision warnings.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[400px] overflow-y-auto pr-1">
              {terms.map((t, idx) => (
                <div
                  key={`${t.originalTerm}-${idx}`}
                  className="border border-slate-200 rounded-lg p-3 space-y-1.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="line-through text-slate-400 font-mono">{t.originalTerm}</span>
                      <span className="text-slate-400">→</span>
                      <span className="font-semibold text-[#2563EB] font-mono">{t.suggestedTerm}</span>
                      {t.altersPrecision && (
                        <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                          Verify scope
                        </span>
                      )}
                    </div>
                    {t.status === "pending" ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onApplyTerm(t.originalTerm, t.suggestedTerm);
                            setTerms((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, status: "accepted" } : x))
                            );
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded"
                        >
                          <Check className="w-3 h-3" />
                          Apply
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setTerms((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, status: "rejected" } : x))
                            )
                          }
                          className="p-1 text-slate-400 hover:text-slate-700 rounded"
                          aria-label="Dismiss term suggestion"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <span
                        className={`text-[10px] font-semibold capitalize ${
                          t.status === "accepted" ? "text-emerald-700" : "text-slate-400"
                        }`}
                      >
                        {t.status}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600">{t.disciplineNote}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
