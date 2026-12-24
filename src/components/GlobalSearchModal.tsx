import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  Code2,
  Database,
  FileText,
  FolderKanban,
  MessageSquare,
  PenTool,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { AppSection, Conversation, SavedFile, AcademicProject } from "../types/academic";
import { AssignmentRecord } from "../types/assignment";
import { MatlabProjectRecord } from "../types/matlab";
import { ResearchProjectRecord, ResearchSourceRecord } from "../types/research";
import { TutorSessionRecord } from "../types/tutor";
import { DataProjectRecord } from "../types/dataAnalysis";
import { WritingDocumentRecord } from "../types/writing";
import { GlobalSearchHit } from "../types/workspaceHub";

interface Props {
  open: boolean;
  onClose: () => void;
  projects: AcademicProject[];
  files: SavedFile[];
  conversations: Conversation[];
  assignments: AssignmentRecord[];
  matlabProjects: MatlabProjectRecord[];
  researchProjects: ResearchProjectRecord[];
  references: ResearchSourceRecord[];
  tutorSessions: TutorSessionRecord[];
  dataProjects: DataProjectRecord[];
  writingDocs: WritingDocumentRecord[];
  onNavigate: (section: AppSection) => void;
  onOpenConversation: (conv: Conversation) => void;
}

const CATEGORY_META: Record<
  GlobalSearchHit["category"],
  { label: string; icon: React.ReactNode; color: string }
> = {
  project: { label: "Project", icon: <FolderKanban className="w-3.5 h-3.5" />, color: "text-[#0B132B]" },
  document: { label: "Document", icon: <FileText className="w-3.5 h-3.5" />, color: "text-[#2563EB]" },
  conversation: { label: "Conversation", icon: <MessageSquare className="w-3.5 h-3.5" />, color: "text-[#6D28D9]" },
  assignment: { label: "Assignment", icon: <BookOpen className="w-3.5 h-3.5" />, color: "text-[#2563EB]" },
  matlab: { label: "MATLAB Lab", icon: <Code2 className="w-3.5 h-3.5" />, color: "text-[#0B132B]" },
  research: { label: "Research", icon: <FileText className="w-3.5 h-3.5" />, color: "text-emerald-700" },
  reference: { label: "Reference", icon: <BookMarked className="w-3.5 h-3.5" />, color: "text-emerald-700" },
  lesson: { label: "AI Lesson", icon: <Sparkles className="w-3.5 h-3.5" />, color: "text-[#6D28D9]" },
  data: { label: "Data Analysis", icon: <Database className="w-3.5 h-3.5" />, color: "text-[#2563EB]" },
  writing: { label: "Writing Draft", icon: <PenTool className="w-3.5 h-3.5" />, color: "text-[#0B132B]" },
};

export const GlobalSearchModal: React.FC<Props> = ({
  open,
  onClose,
  projects,
  files,
  conversations,
  assignments,
  matlabProjects,
  researchProjects,
  references,
  tutorSessions,
  dataProjects,
  writingDocs,
  onNavigate,
  onOpenConversation,
}) => {
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | GlobalSearchHit["category"]>("all");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setQuery("");
      setCategoryFilter("all");
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const allHits = useMemo<GlobalSearchHit[]>(() => {
    const items: GlobalSearchHit[] = [];
    projects.forEach((p) =>
      items.push({
        id: `proj:${p.id}`,
        title: p.title,
        subtitle: `${p.subject} · ${p.status.replace("_", " ")}`,
        category: "project",
        targetSection: "projects",
      })
    );
    files.forEach((f) =>
      items.push({
        id: `file:${f.id}`,
        title: f.name,
        subtitle: `${f.fileType.toUpperCase()} · ${(f.sizeBytes / 1024).toFixed(1)} KB`,
        category: "document",
        targetSection: "files",
      })
    );
    conversations.forEach((c) =>
      items.push({
        id: `conv:${c.id}`,
        title: c.title,
        subtitle: c.lastMessagePreview || `${c.messageCount} messages`,
        category: "conversation",
        targetSection: c.studio,
      })
    );
    assignments.forEach((a) =>
      items.push({
        id: `asg:${a.id}`,
        title: a.title,
        subtitle: `${a.subject} · ${a.solvedCount}/${a.questionCount} solved`,
        category: "assignment",
        targetSection: "assignment",
      })
    );
    matlabProjects.forEach((m) =>
      items.push({
        id: `mat:${m.id}`,
        title: m.title,
        subtitle: `${m.scriptName} · ${m.category}`,
        category: "matlab",
        targetSection: "matlab",
      })
    );
    researchProjects.forEach((r) =>
      items.push({
        id: `res:${r.id}`,
        title: r.title,
        subtitle: `${r.discipline} · ${r.wordCount} words · ${r.sourceCount} source(s)`,
        category: "research",
        targetSection: "research",
      })
    );
    references.forEach((ref) =>
      items.push({
        id: `ref:${ref.id}`,
        title: ref.title,
        subtitle: `${ref.year || "n.d."} ${ref.journal ? `· ${ref.journal}` : ""} ${ref.doi ? `· doi:${ref.doi}` : ""}`.trim(),
        category: "reference",
        targetSection: "research",
      })
    );
    tutorSessions.forEach((t) =>
      items.push({
        id: `tut:${t.id}`,
        title: t.title,
        subtitle: `${t.discipline} · ${t.level} · mastery ${t.masteryScore}%`,
        category: "lesson",
        targetSection: "ai_studio",
      })
    );
    dataProjects.forEach((d) =>
      items.push({
        id: `dat:${d.id}`,
        title: d.title,
        subtitle: `${d.datasetName} · ${d.rowCount} rows × ${d.columnCount} cols`,
        category: "data",
        targetSection: "data",
      })
    );
    writingDocs.forEach((w) =>
      items.push({
        id: `wrt:${w.id}`,
        title: w.title,
        subtitle: `${w.documentType} · ${w.wordCount} words · ${w.citationStyle}`,
        category: "writing",
        targetSection: "writing",
      })
    );
    return items;
  }, [
    projects,
    files,
    conversations,
    assignments,
    matlabProjects,
    researchProjects,
    references,
    tutorSessions,
    dataProjects,
    writingDocs,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allHits
      .filter((h) => {
        if (categoryFilter !== "all" && h.category !== categoryFilter) return false;
        if (!q) return true;
        return h.title.toLowerCase().includes(q) || h.subtitle.toLowerCase().includes(q);
      })
      .slice(0, 40);
  }, [allHits, query, categoryFilter]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-start justify-center pt-16 sm:pt-24 px-4 bg-[#060B19]/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200">
          <Search className="w-4 h-4 text-[#2563EB] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects, documents, conversations, references, lessons, scripts..."
            className="flex-1 text-sm text-[#0B132B] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-[#0B132B] rounded"
            aria-label="Close global search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="px-4 py-2 bg-[#F8FAFC] border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto text-[11px]">
          {(
            [
              ["all", "All"],
              ["project", "Projects"],
              ["document", "Documents"],
              ["assignment", "Assignments"],
              ["research", "Research"],
              ["reference", "References"],
              ["matlab", "MATLAB"],
              ["lesson", "Lessons"],
              ["writing", "Writing"],
              ["data", "Data"],
              ["conversation", "Chats"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setCategoryFilter(id)}
              className={`px-2.5 py-1 rounded-md font-semibold whitespace-nowrap transition-colors ${
                categoryFilter === id
                  ? "bg-[#0B132B] text-white"
                  : "text-slate-600 hover:bg-slate-200/70"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Results */}
        <div className="max-h-[400px] overflow-y-auto divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No matching records found across your workspace.
            </div>
          ) : (
            filtered.map((hit) => {
              const meta = CATEGORY_META[hit.category];
              return (
                <button
                  key={hit.id}
                  type="button"
                  onClick={() => {
                    if (hit.category === "conversation") {
                      const rawId = hit.id.replace("conv:", "");
                      const found = conversations.find((c) => c.id === rawId);
                      if (found) onOpenConversation(found);
                      else onNavigate(hit.targetSection);
                    } else {
                      onNavigate(hit.targetSection);
                    }
                    onClose();
                  }}
                  className="w-full px-4 py-3 text-left hover:bg-blue-50/50 transition-colors flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`p-2 rounded-lg bg-slate-100 shrink-0 ${meta.color}`}>
                      {meta.icon}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0B132B] truncate">{hit.title}</p>
                      <p className="text-[11px] text-slate-500 truncate">{hit.subtitle}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] font-semibold text-slate-400">{meta.label}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 bg-[#F8FAFC] border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
          <span>{allHits.length} indexed workspace items</span>
          <span>Press Esc to close</span>
        </div>
      </div>
    </div>
  );
};
