import React, { useMemo, useState } from "react";
import { ArrowRight, MessageSquare, Search, Trash2 } from "lucide-react";
import { Conversation, STUDIO_META, StudioId } from "../../types/academic";
import { deleteConversation } from "../../lib/firestore";
import { formatReadableFirestoreError } from "../../lib/firebase";
import { useNotification } from "../../contexts/NotificationContext";

interface HistoryViewProps {
  conversations: Conversation[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onResume: (conv: Conversation) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  conversations,
  loading,
  onRefresh,
  onResume,
}) => {
  const { notify, confirm } = useNotification();
  const [search, setSearch] = useState("");
  const [studioFilter, setStudioFilter] = useState<StudioId | "all">("all");

  const filtered = useMemo(() => {
    return conversations.filter((c) => {
      if (studioFilter !== "all" && c.studio !== studioFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          c.title.toLowerCase().includes(q) ||
          c.lastMessagePreview.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [conversations, search, studioFilter]);

  const handleDelete = async (c: Conversation) => {
    const ok = await confirm({
      title: "Delete conversation?",
      description: `Permanently delete "${c.title}" and all saved messages inside it?`,
      confirmLabel: "Delete Thread",
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteConversation(c.id);
      notify("Conversation deleted.", "success");
      await onRefresh();
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-slate-200">
        <h1 className="text-2xl font-bold text-[#0B132B] tracking-tight">
          Conversation History
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Search, resume, or remove past sessions across all academic studios.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversation titles or previews..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
          />
        </div>

        <select
          value={studioFilter}
          onChange={(e) => setStudioFilter(e.target.value as StudioId | "all")}
          aria-label="Filter by studio"
          className="text-sm bg-white border border-slate-300 rounded-lg px-3 py-2"
        >
          <option value="all">All Studios</option>
          {(Object.keys(STUDIO_META) as StudioId[]).map((s) => (
            <option key={s} value={s}>
              {STUDIO_META[s].label}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-5 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-14 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <MessageSquare className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-[#0B132B]">No matching conversations</p>
            <p className="mt-1 text-xs text-slate-500">
              Start a session inside any studio to save your history automatically.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((conv) => (
              <div
                key={conv.id}
                className="px-5 py-4 hover:bg-slate-50 transition-colors flex items-center justify-between gap-4"
              >
                <button
                  type="button"
                  onClick={() => onResume(conv)}
                  className="flex-1 min-w-0 text-left"
                >
                  <p className="text-sm font-bold text-[#0B132B] truncate">{conv.title}</p>
                  <p className="mt-1 text-xs text-slate-500 truncate">
                    {conv.lastMessagePreview || "Empty session"}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {STUDIO_META[conv.studio]?.label || conv.studio} ·{" "}
                    <span className="tabular-nums">{conv.messageCount} messages</span>
                  </p>
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onResume(conv)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-50 rounded-md"
                  >
                    Resume
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(conv)}
                    className="p-1.5 text-slate-400 hover:text-rose-600"
                    aria-label={`Delete ${conv.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
