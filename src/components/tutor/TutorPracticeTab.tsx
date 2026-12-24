import React, { useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Loader2,
  RotateCw,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  TutorEvaluationItem,
  TutorFlashcard,
  TutorLevel,
  TutorQuizAttemptRecord,
  TutorQuizQuestion,
  safeJsonParse,
} from "../../types/tutor";
import { evaluateTutorQuiz } from "../../lib/tutorApi";
import { MarkdownRenderer } from "../MarkdownRenderer";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  topic: string;
  discipline: string;
  level: TutorLevel;
  flashcards: TutorFlashcard[];
  quiz: TutorQuizQuestion[];
  attempts: TutorQuizAttemptRecord[];
  generating: boolean;
  onGenerate: (kind: "flashcards" | "quiz" | "both", count: number) => Promise<void>;
  onUpdateFlashcards: (next: TutorFlashcard[]) => Promise<void>;
  onRecordAttempt: (attempt: {
    scorePercent: number;
    correctCount: number;
    totalCount: number;
    answersJson: string;
    recommendations: string;
  }) => Promise<void>;
}

export const TutorPracticeTab: React.FC<Props> = ({
  topic,
  discipline,
  level,
  flashcards,
  quiz,
  attempts,
  generating,
  onGenerate,
  onUpdateFlashcards,
  onRecordAttempt,
}) => {
  const { notify } = useNotification();

  // Flashcard deck state
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);

  // Quiz state
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [evaluating, setEvaluating] = useState(false);
  const [latestEval, setLatestEval] = useState<{
    scorePercent: number;
    correctCount: number;
    totalCount: number;
    evaluations: TutorEvaluationItem[];
    recommendations: string;
  } | null>(null);
  const [questionCount, setQuestionCount] = useState(6);

  const safeCardIdx = flashcards.length > 0 ? Math.min(cardIdx, flashcards.length - 1) : 0;
  const currentCard = flashcards[safeCardIdx];
  const masteredCount = flashcards.filter((f) => f.mastery === "mastered").length;

  const setCardMastery = async (mastery: "review" | "mastered") => {
    if (!currentCard) return;
    const next = flashcards.map((f) => (f.id === currentCard.id ? { ...f, mastery } : f));
    await onUpdateFlashcards(next);
    setFlipped(false);
    setShowHint(false);
    if (safeCardIdx < flashcards.length - 1) setCardIdx(safeCardIdx + 1);
  };

  const handleEvaluateQuiz = async () => {
    if (quiz.length === 0) return;
    const items = quiz.map((q) => ({
      id: q.id,
      type: q.type,
      question: q.question,
      correctAnswer: q.correctAnswer,
      topicTag: q.topicTag,
      userAnswer: (answers[q.id] || "").trim(),
    }));
    if (items.every((i) => !i.userAnswer)) {
      notify("Answer at least one question before submitting for evaluation.", "info");
      return;
    }
    setEvaluating(true);
    try {
      const res = await evaluateTutorQuiz({
        topic,
        discipline,
        level,
        items,
      });
      setLatestEval(res);
      await onRecordAttempt({
        scorePercent: res.scorePercent,
        correctCount: res.correctCount,
        totalCount: res.totalCount,
        answersJson: JSON.stringify(res.evaluations),
        recommendations: res.recommendations,
      });
      notify(`Quiz evaluated — score ${res.scorePercent}%.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not evaluate quiz.", "error");
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Generator Toolbar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0B132B]">
            Interactive Practice, Flashcards & Evaluation
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Generate active-recall flashcards and quizzes grounded in your lesson or uploaded notes,
            then submit answers for honest AI grading and personalized recommendations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={questionCount}
            onChange={(e) => setQuestionCount(Number(e.target.value))}
            className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg tabular-nums"
          >
            <option value={4}>4 items</option>
            <option value={6}>6 items</option>
            <option value={8}>8 items</option>
            <option value={10}>10 items</option>
          </select>
          <button
            type="button"
            disabled={generating}
            onClick={() => onGenerate("flashcards", questionCount)}
            className="px-3 py-2 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-60"
          >
            Generate Flashcards
          </button>
          <button
            type="button"
            disabled={generating}
            onClick={() => {
              setAnswers({});
              setLatestEval(null);
              onGenerate("quiz", questionCount);
            }}
            className="px-3 py-2 text-xs font-semibold text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg disabled:opacity-60"
          >
            Generate Quiz
          </button>
          <button
            type="button"
            disabled={generating}
            onClick={() => {
              setAnswers({});
              setLatestEval(null);
              onGenerate("both", questionCount);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg disabled:opacity-60"
          >
            {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Generate Both
          </button>
        </div>
      </section>

      {/* Flashcards Section */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <h3 className="text-sm font-bold text-[#0B132B]">
            Active-Recall Flashcards{" "}
            <span className="text-slate-400 font-normal tabular-nums">
              ({masteredCount}/{flashcards.length} mastered)
            </span>
          </h3>
          {flashcards.length > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                disabled={safeCardIdx === 0}
                onClick={() => {
                  setCardIdx((i) => Math.max(0, i - 1));
                  setFlipped(false);
                  setShowHint(false);
                }}
                className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 disabled:opacity-30"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="tabular-nums text-slate-600">
                {safeCardIdx + 1} / {flashcards.length}
              </span>
              <button
                type="button"
                disabled={safeCardIdx >= flashcards.length - 1}
                onClick={() => {
                  setCardIdx((i) => Math.min(flashcards.length - 1, i + 1));
                  setFlipped(false);
                  setShowHint(false);
                }}
                className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 disabled:opacity-30"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {!currentCard ? (
          <p className="text-xs text-slate-400 py-8 text-center">
            Click <strong>Generate Flashcards</strong> or <strong>Generate Both</strong> to build
            your interactive deck.
          </p>
        ) : (
          <div className="max-w-2xl mx-auto space-y-3">
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className={`w-full min-h-[190px] rounded-xl border p-6 text-center flex flex-col items-center justify-center gap-3 transition-colors ${
                flipped
                  ? "bg-[#0B132B] text-white border-[#0B132B]"
                  : "bg-[#F8FAFC] text-[#0B132B] border-slate-200 hover:border-[#2563EB]"
              }`}
            >
              <span
                className={`text-[10px] font-semibold uppercase tracking-wider ${
                  flipped ? "text-slate-300" : "text-[#2563EB]"
                }`}
              >
                {flipped ? "Answer" : `Prompt • ${currentCard.tag}`}
              </span>
              <p className="text-sm sm:text-base font-medium leading-relaxed whitespace-pre-wrap">
                {flipped ? currentCard.back : currentCard.front}
              </p>
              <span className={`inline-flex items-center gap-1 text-[11px] ${flipped ? "text-slate-300" : "text-slate-400"}`}>
                <RotateCw className="w-3 h-3" /> Click card to flip
              </span>
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2">
              {currentCard.hint ? (
                <button
                  type="button"
                  onClick={() => setShowHint((h) => !h)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#2563EB]"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  {showHint ? `Hint: ${currentCard.hint}` : "Show Hint"}
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCardMastery("review")}
                  className="px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg"
                >
                  Need Review
                </button>
                <button
                  type="button"
                  onClick={() => setCardMastery("mastered")}
                  className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg"
                >
                  Mark Mastered
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Practice Quiz & Evaluation */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <h3 className="text-sm font-bold text-[#0B132B]">
            Practice Quiz & Answer Evaluation
          </h3>
          {quiz.length > 0 && (
            <button
              type="button"
              disabled={evaluating}
              onClick={handleEvaluateQuiz}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-60"
            >
              {evaluating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Submit & Evaluate Answers
            </button>
          )}
        </div>

        {quiz.length === 0 ? (
          <p className="text-xs text-slate-400 py-8 text-center">
            Generate a quiz above to test recall, derivations, and conceptual application.
          </p>
        ) : (
          <div className="space-y-5">
            {quiz.map((q, idx) => {
              const ev = latestEval?.evaluations.find((e) => e.questionId === q.id);
              return (
                <div
                  key={q.id}
                  className={`rounded-lg border p-4 space-y-3 ${
                    ev
                      ? ev.isCorrect
                        ? "border-emerald-200 bg-emerald-50/30"
                        : "border-red-200 bg-red-50/30"
                      : "border-slate-200"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span className="font-semibold text-[#0B132B]">Q{idx + 1}</span>
                        <span>• {q.topicTag}</span>
                        {q.pageRef && <span className="font-mono">• {q.pageRef}</span>}
                        <span className="uppercase">{q.type === "mcq" ? "MCQ" : "Short Answer"}</span>
                      </div>
                      <p className="text-sm font-medium text-[#0B132B]">{q.question}</p>
                    </div>
                    {ev && (
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold tabular-nums shrink-0 ${
                          ev.isCorrect ? "text-emerald-700" : "text-red-700"
                        }`}
                      >
                        {ev.isCorrect ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <XCircle className="w-4 h-4" />
                        )}
                        {ev.score}%
                      </span>
                    )}
                  </div>

                  {q.type === "mcq" && q.options.length > 0 ? (
                    <div className="space-y-2">
                      {q.options.map((opt, oi) => {
                        const checked = answers[q.id] === opt;
                        return (
                          <label
                            key={oi}
                            className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer text-xs ${
                              checked
                                ? "bg-blue-50 border-[#2563EB] text-[#0B132B]"
                                : "bg-white border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            <input
                              type="radio"
                              name={`quiz-${q.id}`}
                              checked={checked}
                              onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                              className="mt-0.5 text-[#2563EB]"
                            />
                            <span>{opt}</span>
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <textarea
                      rows={3}
                      value={answers[q.id] || ""}
                      onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                      placeholder="Write your concise explanation or derivation..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                    />
                  )}

                  {ev && (
                    <div className="text-xs space-y-1 pt-2 border-t border-slate-200/70">
                      <p className="font-semibold text-[#0B132B]">Tutor Feedback:</p>
                      <p className="text-slate-700 leading-relaxed">{ev.feedback}</p>
                      {!ev.isCorrect && (
                        <p className="text-slate-600">
                          <strong>Model Answer:</strong> {q.correctAnswer}
                        </p>
                      )}
                      {q.explanation && (
                        <p className="text-slate-500 italic">{q.explanation}</p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Personalized Learning Recommendations */}
        {latestEval?.recommendations && (
          <div className="rounded-xl border border-purple-200 bg-purple-50/40 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#6D28D9]">
                Personalized Learning Recommendations
              </h4>
              <span className="text-xs font-bold text-[#0B132B] tabular-nums">
                Score: {latestEval.scorePercent}% ({latestEval.correctCount}/{latestEval.totalCount})
              </span>
            </div>
            <div className="text-xs leading-relaxed">
              <MarkdownRenderer content={latestEval.recommendations} />
            </div>
          </div>
        )}

        {/* Past Attempts */}
        {attempts.length > 0 && (
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <h4 className="text-xs font-bold text-[#0B132B]">Attempt History</h4>
            <div className="divide-y divide-slate-100">
              {attempts.slice(0, 5).map((att) => {
                const parsedEvals = safeJsonParse<TutorEvaluationItem[]>(att.answersJson, []);
                return (
                  <div key={att.id} className="py-2 flex items-center justify-between text-xs">
                    <span className="text-slate-600 tabular-nums">
                      {att.correctCount}/{att.totalCount} passed • {parsedEvals.length} responses
                    </span>
                    <span
                      className={`font-bold tabular-nums ${
                        att.scorePercent >= 70 ? "text-emerald-700" : "text-amber-700"
                      }`}
                    >
                      {att.scorePercent}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
