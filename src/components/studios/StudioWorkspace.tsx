import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Download,
  Loader2,
  Paperclip,
  Plus,
  Save,
  Send,
  X,
} from "lucide-react";
import {
  AcademicProject,
  CITATION_STYLES,
  CitationStyle,
  Conversation,
  ConversationMessage,
  MatlabStyle,
  ResponseDepth,
  SavedFile,
  STUDIO_META,
  StudioId,
  UserSettings,
} from "../../types/academic";
import { generateAIResponse } from "../../lib/aiClient";
import {
  appendMessageAtomic,
  createConversation,
  createSavedFile,
  listConversationMessages,
} from "../../lib/firestore";
import { formatReadableFirestoreError } from "../../lib/firebase";
import { useNotification } from "../../contexts/NotificationContext";
import { MarkdownRenderer } from "../MarkdownRenderer";

interface StudioWorkspaceProps {
  studio: Exclude<StudioId, "data">;
  projects: AcademicProject[];
  savedFiles: SavedFile[];
  settings: UserSettings | null;
  activeConversation: Conversation | null;
  onConversationCreated: (conv: Conversation) => void;
  onConversationUpdated: () => void;
  onFileSaved: (file: SavedFile) => void;
  onClearActiveConversation: () => void;
}

const STUDIO_MODES: Record<Exclude<StudioId, "data">, string[]> = {
  assignment: ["Step-by-Step Solution", "Proof & Derivation", "Exam Prep Guide", "Concept Breakdown"],
  matlab: ["Script Generator", "Debug & Fix Error", "Vectorize & Optimize", "Explain Code"],
  research: ["Literature Matrix", "Research Questions", "Methodology Design", "Citation Formatter"],
  ai_studio: ["General Scholar", "Code & Algorithms", "Study Flashcards", "Rubric & Outline"],
  writing: ["Academic Rewrite", "Structure & Flow", "Abstract & Summary", "Clarity & Grammar"],
};

const STARTER_PROMPTS: Record<Exclude<StudioId, "data">, string[]> = {
  assignment: [
    "Solve the ODE dy/dx + 2y = e^(-x) with y(0) = 1 using an integrating factor.",
    "Explain the difference between fiscal and monetary policy multipliers with an example.",
    "Compare Euclidean, Manhattan, and cosine distance metrics for k-NN classification.",
  ],
  matlab: [
    "Write a MATLAB script to design and plot the step response of a PID controller for G(s) = 1/(s^2 + 3s + 2).",
    "Convert a nested for-loop computing pairwise Euclidean distances into vectorized MATLAB code.",
    "Generate a script that performs FFT spectral analysis on a noisy 50 Hz + 120 Hz sinusoidal signal.",
  ],
  research: [
    "Draft a literature review comparison matrix template for renewable microgrid optimization papers.",
    "Suggest three focused research questions evaluating remote lab effectiveness in engineering courses.",
    "Outline a mixed-methods methodology chapter for studying university student retention.",
  ],
  ai_studio: [
    "Create a 10-card study guide covering eigenvalues, eigenvectors, and diagonalization.",
    "Write a clean Python function implementing binary search with edge-case unit tests.",
    "Summarize the core assumptions of Ordinary Least Squares regression in a reference table.",
  ],
  writing: [
    "Revise the following draft paragraph for academic tone, conciseness, and logical flow.",
    "Help me write a structured 200-word IMRaD abstract for a machine learning thesis.",
    "Draft a concise conclusion tying together empirical findings, limitations, and future work.",
  ],
};

function downloadText(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function extractMatlabCode(markdown: string): string {
  const match = markdown.match(/```(?:matlab|octave)?\s*\n([\s\S]*?)```/i);
  return match ? match[1].trim() : markdown;
}

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = ({
  studio,
  projects,
  savedFiles,
  settings,
  activeConversation,
  onConversationCreated,
  onConversationUpdated,
  onFileSaved,
  onClearActiveConversation,
}) => {
  const { notify } = useNotification();
  const meta = STUDIO_META[studio];
  const modes = STUDIO_MODES[studio];

  const [mode, setMode] = useState<string>(modes[0]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [citationStyle, setCitationStyle] = useState<CitationStyle>(
    settings?.defaultCitation || "APA 7"
  );
  const [matlabStyle, setMatlabStyle] = useState<MatlabStyle>(
    settings?.matlabStyle || "commented"
  );
  const [depth, setDepth] = useState<ResponseDepth>(settings?.responseDepth || "balanced");

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [prompt, setPrompt] = useState("");
  const [contextName, setContextName] = useState<string>("");
  const [contextText, setContextText] = useState<string>("");
  const [showAttachMenu, setShowAttachMenu] = useState(false);

  const [sending, setSending] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync defaults when switching studios
  useEffect(() => {
    setMode(STUDIO_MODES[studio][0]);
    setError(null);
    if (activeConversation && activeConversation.studio === studio) {
      setConversationId(activeConversation.id);
      setSelectedProjectId(activeConversation.projectId || "");
      setLoadingMessages(true);
      listConversationMessages(activeConversation.id)
        .then((msgs) => setMessages(msgs))
        .catch((err) => setError(formatReadableFirestoreError(err)))
        .finally(() => setLoadingMessages(false));
    } else {
      setConversationId(null);
      setMessages([]);
    }
  }, [studio, activeConversation]);

  useEffect(() => {
    if (settings) {
      setCitationStyle(settings.defaultCitation);
      setMatlabStyle(settings.matlabStyle);
      setDepth(settings.responseDepth);
    }
  }, [settings]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending]);

  const handleNewSession = () => {
    onClearActiveConversation();
    setConversationId(null);
    setMessages([]);
    setPrompt("");
    setError(null);
  };

  const handleLocalFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 400_000) {
      notify("Please attach text files under 400 KB.", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setContextName(file.name);
      setContextText(String(reader.result || ""));
      setShowAttachMenu(false);
      notify(`Attached ${file.name} as context.`, "success");
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleSend = async (customPrompt?: string) => {
    const textToSend = (customPrompt ?? prompt).trim();
    if (!textToSend || sending) return;

    setError(null);
    setSending(true);
    setPrompt("");

    try {
      let currentConvId = conversationId;
      if (!currentConvId) {
        const title = textToSend.slice(0, 64) + (textToSend.length > 64 ? "…" : "");
        const conv = await createConversation({
          title,
          studio,
          projectId: selectedProjectId,
        });
        currentConvId = conv.id;
        setConversationId(conv.id);
        onConversationCreated(conv);
      }

      const historyPayload = messages.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      // Optimistically show user message while saving to Firestore
      const savedUserMsg = await appendMessageAtomic({
        conversationId: currentConvId,
        role: "user",
        content: textToSend,
        model: "user",
      });
      setMessages((prev) => [...prev, savedUserMsg]);

      const aiRes = await generateAIResponse({
        studio,
        prompt: textToSend,
        history: historyPayload,
        contextText: contextText || undefined,
        citationStyle,
        depth,
        matlabStyle: studio === "matlab" ? matlabStyle : undefined,
        mode,
      });

      const savedAssistantMsg = await appendMessageAtomic({
        conversationId: currentConvId,
        role: "assistant",
        content: aiRes.text,
        model: aiRes.model,
      });
      setMessages((prev) => [...prev, savedAssistantMsg]);
      onConversationUpdated();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message.startsWith("{")
            ? formatReadableFirestoreError(err)
            : err.message
          : "Unable to complete request.";
      setError(msg);
      notify(msg, "error");
    } finally {
      setSending(false);
    }
  };

  const handleSaveToFiles = async (msg: ConversationMessage) => {
    setSavingId(msg.id);
    try {
      const content = studio === "matlab" ? extractMatlabCode(msg.content) : msg.content;
      const slug = (meta.shortLabel || studio).toLowerCase().replace(/\s+/g, "_");
      const filename = `${slug}_${new Date().toISOString().slice(0, 10)}.${meta.defaultFileExt}`;
      const saved = await createSavedFile({
        name: filename,
        fileType: meta.fileType,
        mimeType: studio === "matlab" ? "text/plain" : "text/markdown",
        contentText: content,
        studio,
        projectId: selectedProjectId,
      });
      onFileSaved(saved);
      notify(`Saved "${saved.name}" to Saved Files.`, "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] min-h-[560px] bg-white rounded-xl border border-slate-200 overflow-hidden">
      {/* Studio Toolbar */}
      <div className="px-5 py-3.5 border-b border-slate-200 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-[#0B132B] tracking-tight truncate">
            {meta.label}
          </h1>
          <p className="text-xs text-slate-500 truncate">{meta.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            aria-label="Link to project"
            className="text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
          >
            <option value="">No project linked</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>

          <select
            value={depth}
            onChange={(e) => setDepth(e.target.value as ResponseDepth)}
            aria-label="Response depth"
            className="text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
          >
            <option value="concise">Concise</option>
            <option value="balanced">Balanced</option>
            <option value="comprehensive">Comprehensive</option>
          </select>

          {studio === "matlab" && (
            <select
              value={matlabStyle}
              onChange={(e) => setMatlabStyle(e.target.value as MatlabStyle)}
              aria-label="MATLAB code style"
              className="text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
            >
              <option value="commented">Commented</option>
              <option value="vectorized">Vectorized</option>
              <option value="educational">Educational</option>
              <option value="compact">Compact</option>
            </select>
          )}

          {(studio === "research" || studio === "writing") && (
            <select
              value={citationStyle}
              onChange={(e) => setCitationStyle(e.target.value as CitationStyle)}
              aria-label="Citation style"
              className="text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
            >
              {CITATION_STYLES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleNewSession}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B132B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Thread
          </button>
        </div>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="px-5 py-2 border-b border-slate-100 bg-white flex items-center gap-1.5 overflow-x-auto">
        {modes.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === m
                ? "bg-[#0B132B] text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-[#0B132B]"
            }`}
          >
            {m}
          </button>
        ))}
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto px-5 py-6 space-y-6">
        {loadingMessages ? (
          <div className="flex items-center justify-center py-16 text-slate-500 text-sm gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading conversation history...</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="max-w-2xl mx-auto py-8">
            <h2 className="text-xl font-bold text-[#0B132B] tracking-tight">
              Start a {mode.toLowerCase()} session
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              All prompts and responses are automatically persisted to your Conversation History.
              Attach a saved file or upload a document for context-aware assistance.
            </p>
            <div className="mt-6 grid gap-2.5">
              {STARTER_PROMPTS[studio].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => handleSend(sample)}
                  className="text-left px-4 py-3 text-sm text-slate-700 bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-4xl mx-auto space-y-6">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={
                  msg.role === "user"
                    ? "flex justify-end"
                    : "flex flex-col items-start"
                }
              >
                {msg.role === "user" ? (
                  <div className="max-w-[85%] rounded-xl bg-[#0B132B] text-white px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap">
                    {msg.content}
                  </div>
                ) : (
                  <div className="w-full rounded-xl bg-[#F8FAFC] border border-slate-200 px-5 py-4">
                    <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200">
                      <span className="text-xs font-semibold text-[#0B132B]">
                        Academic AI · {meta.label}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={savingId === msg.id}
                          onClick={() => handleSaveToFiles(msg)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#2563EB] transition-colors disabled:opacity-50"
                        >
                          {savingId === msg.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          <span>Save to Files</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadText(
                              `${studio}_output.${meta.defaultFileExt}`,
                              studio === "matlab" ? extractMatlabCode(msg.content) : msg.content
                            )
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#2563EB] transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>.{meta.defaultFileExt}</span>
                        </button>
                      </div>
                    </div>
                    <MarkdownRenderer content={msg.content} />
                  </div>
                )}
              </div>
            ))}

            {sending && (
              <div className="w-full rounded-xl bg-[#F8FAFC] border border-slate-200 px-5 py-4 flex items-center gap-3 text-sm text-slate-600">
                <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
                <span>Generating response in {meta.label}...</span>
              </div>
            )}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Error Alert */}
      {error && (
        <div className="mx-5 mb-2 flex items-start gap-2.5 rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Composer */}
      <div className="p-4 border-t border-slate-200 bg-white">
        <div className="max-w-4xl mx-auto">
          {contextName && (
            <div className="mb-2 flex items-center justify-between gap-2 text-xs text-slate-700 bg-slate-100 px-3 py-1.5 rounded-md">
              <span className="truncate">
                Attached context: <strong className="font-semibold">{contextName}</strong> (
                <span className="tabular-nums">{contextText.length.toLocaleString()} chars</span>)
              </span>
              <button
                type="button"
                onClick={() => {
                  setContextName("");
                  setContextText("");
                }}
                className="text-slate-500 hover:text-[#0B132B]"
                aria-label="Remove attached context"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="relative flex items-end gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowAttachMenu((v) => !v)}
                className="p-2.5 text-slate-500 hover:text-[#0B132B] hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors"
                aria-label="Attach file or saved document"
                title="Attach context file"
              >
                <Paperclip className="w-4 h-4" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.m,.py,.csv,.json,.tex"
                className="hidden"
                onChange={handleLocalFileUpload}
              />

              {showAttachMenu && (
                <div className="absolute bottom-12 left-0 w-72 bg-white border border-slate-200 rounded-xl shadow-xl p-2 z-20">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full text-left px-3 py-2 text-xs font-semibold text-[#0B132B] hover:bg-slate-100 rounded-lg"
                  >
                    Upload local file (.txt, .md, .m, .py, .csv)
                  </button>
                  {savedFiles.length > 0 && (
                    <>
                      <div className="my-1.5 border-t border-slate-100" />
                      <p className="px-3 py-1 text-[11px] font-medium text-slate-400">
                        From Saved Files
                      </p>
                      <div className="max-h-40 overflow-y-auto">
                        {savedFiles.slice(0, 10).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => {
                              setContextName(f.name);
                              setContextText(f.contentText);
                              setShowAttachMenu(false);
                              notify(`Attached ${f.name} from Saved Files.`, "success");
                            }}
                            className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100 rounded-md truncate"
                          >
                            {f.name}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              rows={2}
              placeholder={
                studio === "matlab"
                  ? "Describe your MATLAB script, simulation, or paste an error message..."
                  : studio === "writing"
                  ? "Paste a paragraph or describe the manuscript section you want to draft or polish..."
                  : `Ask ${meta.label}... (Shift+Enter for newline)`
              }
              className="flex-1 resize-none px-3.5 py-2.5 text-sm text-[#0B132B] bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />

            <button
              type="button"
              disabled={!prompt.trim() || sending}
              onClick={() => handleSend()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 h-[44px]"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
          {studio === "writing" && prompt.trim() && (
            <p className="mt-1.5 text-[11px] text-slate-400 text-right tabular-nums">
              {prompt.trim().split(/\s+/).length} words in composer
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
