import React from "react";
import {
  Activity,
  ArrowRight,
  BookOpen,
  Code2,
  Database,
  FileText,
  FolderKanban,
  MessageSquare,
  PenTool,
  Plus,
  Search,
  Sparkles,
  Star,
  Upload,
} from "lucide-react";
import {
  AcademicProject,
  AppSection,
  Conversation,
  SavedFile,
  STUDIO_META,
  StudioId,
  UserProfile,
} from "../types/academic";
import { AssignmentRecord } from "../types/assignment";
import { MatlabProjectRecord } from "../types/matlab";
import { ResearchProjectRecord } from "../types/research";
import { TutorSessionRecord } from "../types/tutor";
import { DataProjectRecord } from "../types/dataAnalysis";
import { WritingDocumentRecord } from "../types/writing";
import { ActivityLogRecord, FileMeta } from "../types/workspaceHub";

interface DashboardHomeProps {
  profile: UserProfile | null;
  projects: AcademicProject[];
  files: SavedFile[];
  fileMetaMap: Record<string, FileMeta>;
  conversations: Conversation[];
  assignments: AssignmentRecord[];
  matlabProjects: MatlabProjectRecord[];
  researchProjects: ResearchProjectRecord[];
  tutorSessions: TutorSessionRecord[];
  dataProjects: DataProjectRecord[];
  writingDocs: WritingDocumentRecord[];
  activityLogs: ActivityLogRecord[];
  openStudios: Set<StudioId>;
  loading: boolean;
  onNavigate: (section: AppSection) => void;
  onOpenConversation: (conv: Conversation) => void;
  onCreateProject: () => void;
  onOpenSearch: () => void;
}

const STUDIO_ICONS: Record<StudioId, React.ReactNode> = {
  assignment: <BookOpen className="w-4 h-4" />,
  matlab: <Code2 className="w-4 h-4" />,
  research: <FileText className="w-4 h-4" />,
  ai_studio: <Sparkles className="w-4 h-4" />,
  data: <Database className="w-4 h-4" />,
  writing: <PenTool className="w-4 h-4" />,
};

function formatDate(val: unknown): string {
  if (!val) return "Just now";
  if (typeof val === "object" && val !== null && "toDate" in val) {
    const d = (val as { toDate: () => Date }).toDate();
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }
  if (val instanceof Date) {
    return val.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }
  return "Recent";
}

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good morning";
  if (hr < 18) return "Good afternoon";
  return "Good evening";
}

export const DashboardHome: React.FC<DashboardHomeProps> = ({
  profile,
  projects,
  files,
  fileMetaMap,
  conversations,
  assignments,
  matlabProjects,
  researchProjects,
  tutorSessions,
  dataProjects,
  writingDocs,
  activityLogs,
  openStudios,
  loading,
  onNavigate,
  onOpenConversation,
  onCreateProject,
  onOpenSearch,
}) => {
  const firstName = profile?.displayName?.split(" ")[0] || "Scholar";
  const studios = Object.keys(STUDIO_META) as StudioId[];

  const activeProjectsCount = projects.filter((p) => p.status !== "archived").length;
  const favoriteFilesCount = files.filter((f) => fileMetaMap[f.id]?.isFavorite).length;
  const totalFileKB = Math.round(files.reduce((sum, f) => sum + (f.sizeBytes || 0), 0) / 1024);

  return (
    <div className="space-y-7">
      {/* Personalized Greeting Header */}
      <div className="bg-[#0B132B] text-white rounded-2xl p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-blue-300">
            {profile?.institution
              ? `${profile.academicLevel} · ${profile.institution}`
              : `${profile?.academicLevel || "Student"} · Academic AI Workspace`}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {getGreeting()}, {firstName}
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            Switch freely between assignments, MATLAB labs, research chapters, lessons, datasets,
            and writing drafts — your open studio work stays preserved as you navigate.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg transition-colors"
          >
            <Search className="w-3.5 h-3.5" />
            Search Workspace
          </button>
          <button
            type="button"
            onClick={() => onNavigate("files")}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload File
          </button>
          <button
            type="button"
            onClick={onCreateProject}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B132B] bg-white hover:bg-slate-100 rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            New Project
          </button>
        </div>
      </div>

      {/* Real Cross-Platform Usage KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        {[
          { label: "Active Projects", value: activeProjectsCount, sub: `${projects.length} total`, target: "projects" as AppSection, accent: "text-[#0B132B]" },
          { label: "Assignments", value: assignments.length, sub: "Assignment Helper", target: "assignment" as AppSection, accent: "text-[#2563EB]" },
          { label: "Research Projects", value: researchProjects.length, sub: `${researchProjects.reduce((s, r) => s + (r.sourceCount || 0), 0)} verified sources`, target: "research" as AppSection, accent: "text-emerald-700" },
          { label: "MATLAB Projects", value: matlabProjects.length, sub: "Scripts & plots", target: "matlab" as AppSection, accent: "text-[#0B132B]" },
          { label: "AI Studio Lessons", value: tutorSessions.length, sub: "Personal Tutor", target: "ai_studio" as AppSection, accent: "text-[#6D28D9]" },
          { label: "Documents Library", value: files.length, sub: `${totalFileKB} KB · ${favoriteFilesCount} starred`, target: "files" as AppSection, accent: "text-[#2563EB]" },
          { label: "Writing & Data", value: writingDocs.length + dataProjects.length, sub: `${writingDocs.length} drafts · ${dataProjects.length} datasets`, target: "writing" as AppSection, accent: "text-[#0B132B]" },
          { label: "Conversations", value: conversations.length, sub: "Synced history", target: "history" as AppSection, accent: "text-[#6D28D9]" },
        ].map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => onNavigate(kpi.target)}
            className="text-left p-4 rounded-xl bg-white border border-slate-200 hover:border-[#2563EB]/40 transition-colors"
          >
            <p className="text-[11px] font-medium text-slate-500">{kpi.label}</p>
            <p className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${kpi.accent}`}>
              {loading ? "—" : kpi.value}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400 truncate">
              {loading ? "Loading..." : kpi.sub}
            </p>
          </button>
        ))}
      </div>

      {/* Quick Launch Studios Strip */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-[#0B132B] tracking-tight">Academic Studios</h2>
          <p className="text-xs text-slate-500">Green dot indicates an active session kept open</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {studios.map((id) => {
            const meta = STUDIO_META[id];
            const isOpen = openStudios.has(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className="group text-left p-4 rounded-xl bg-white border border-slate-200 hover:border-[#2563EB]/50 transition-colors flex items-start gap-3.5"
              >
                <div className="p-2.5 rounded-lg bg-[#F1F5F9] text-[#0B132B] group-hover:bg-[#2563EB] group-hover:text-white transition-colors shrink-0">
                  {STUDIO_ICONS[id]}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#0B132B] truncate flex items-center gap-1.5">
                      {meta.label}
                      {isOpen && (
                        <span
                          className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                          title="Session kept open in workspace"
                        />
                      )}
                    </h3>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#2563EB] shrink-0" />
                  </div>
                  <p className="mt-1 text-xs text-slate-500 line-clamp-2">{meta.description}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Centralized Activity Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5">
        {/* Recent Assignments */}
        <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-xs font-bold text-[#0B132B] uppercase tracking-wider">Recent Assignments</h2>
            <button
              type="button"
              onClick={() => onNavigate("assignment")}
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              Open
            </button>
          </div>
          {assignments.length === 0 ? (
            <p className="p-6 text-xs text-slate-400 text-center">No assignments yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {assignments.slice(0, 4).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onNavigate("assignment")}
                  className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0B132B] truncate">{a.title}</p>
                    <p className="text-[11px] text-slate-500 truncate tabular-nums">
                      {a.subject} · {a.solvedCount}/{a.questionCount} solved
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">{formatDate(a.updatedAt)}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Active Research Projects */}
        <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-xs font-bold text-[#0B132B] uppercase tracking-wider">Active Research</h2>
            <button
              type="button"
              onClick={() => onNavigate("research")}
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              Open
            </button>
          </div>
          {researchProjects.length === 0 ? (
            <p className="p-6 text-xs text-slate-400 text-center">No research projects yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {researchProjects.slice(0, 4).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onNavigate("research")}
                  className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0B132B] truncate">{r.title}</p>
                    <p className="text-[11px] text-slate-500 truncate tabular-nums">
                      {r.discipline} · {r.wordCount} words · {r.sourceCount} source(s)
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">{formatDate(r.updatedAt)}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Recent MATLAB Projects */}
        <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-xs font-bold text-[#0B132B] uppercase tracking-wider">MATLAB Projects</h2>
            <button
              type="button"
              onClick={() => onNavigate("matlab")}
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              Open
            </button>
          </div>
          {matlabProjects.length === 0 ? (
            <p className="p-6 text-xs text-slate-400 text-center">No MATLAB projects yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {matlabProjects.slice(0, 4).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onNavigate("matlab")}
                  className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0B132B] truncate">{m.title}</p>
                    <p className="text-[11px] font-mono text-slate-500 truncate">{m.scriptName}</p>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">{formatDate(m.updatedAt)}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Saved AI Studio Lessons */}
        <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-xs font-bold text-[#0B132B] uppercase tracking-wider">AI Studio Lessons</h2>
            <button
              type="button"
              onClick={() => onNavigate("ai_studio")}
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              Open
            </button>
          </div>
          {tutorSessions.length === 0 ? (
            <p className="p-6 text-xs text-slate-400 text-center">No saved tutor lessons yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {tutorSessions.slice(0, 4).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onNavigate("ai_studio")}
                  className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0B132B] truncate">{t.title}</p>
                    <p className="text-[11px] text-slate-500 truncate tabular-nums">
                      {t.level} · mastery {t.masteryScore}%
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">{formatDate(t.updatedAt)}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Recently Uploaded / Saved Documents */}
        <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-xs font-bold text-[#0B132B] uppercase tracking-wider">Recent Documents</h2>
            <button
              type="button"
              onClick={() => onNavigate("files")}
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              Library
            </button>
          </div>
          {files.length === 0 ? (
            <p className="p-6 text-xs text-slate-400 text-center">No documents saved yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {files.slice(0, 4).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onNavigate("files")}
                  className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    {fileMetaMap[f.id]?.isFavorite && (
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0B132B] truncate">{f.name}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {f.fileType.toUpperCase()} · {(f.sizeBytes / 1024).toFixed(1)} KB
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">{formatDate(f.updatedAt)}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Recent Conversations */}
        <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-xs font-bold text-[#0B132B] uppercase tracking-wider">Recent Conversations</h2>
            <button
              type="button"
              onClick={() => onNavigate("history")}
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              View all
            </button>
          </div>
          {conversations.length === 0 ? (
            <div className="p-6 text-center">
              <MessageSquare className="w-5 h-5 text-slate-300 mx-auto mb-1" />
              <p className="text-xs text-slate-400">No conversations yet.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {conversations.slice(0, 4).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onOpenConversation(c)}
                  className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0B132B] truncate">{c.title}</p>
                    <p className="text-[11px] text-slate-500 truncate tabular-nums">
                      {STUDIO_META[c.studio]?.shortLabel || c.studio} · {c.messageCount} msgs
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">{formatDate(c.updatedAt)}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Row: Recent Projects & Activity Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B132B] flex items-center gap-2">
              <FolderKanban className="w-4 h-4 text-[#2563EB]" />
              Recent Projects
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("projects")}
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              Manage projects
            </button>
          </div>
          {projects.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-xs text-slate-500">No projects saved yet.</p>
              <button
                type="button"
                onClick={onCreateProject}
                className="mt-2 text-xs font-semibold text-[#2563EB]"
              >
                Create your first project
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {projects.slice(0, 5).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onNavigate("projects")}
                  className="w-full px-5 py-3 text-left hover:bg-slate-50 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0B132B] truncate">{p.title}</p>
                    <p className="text-[11px] text-slate-500 truncate capitalize">
                      {p.subject} · {STUDIO_META[p.studio]?.shortLabel || p.studio} · {p.status.replace("_", " ")}
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">{formatDate(p.updatedAt)}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B132B] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#6D28D9]" />
              Project Activity History
            </h2>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {activityLogs.length} event(s)
            </span>
          </div>
          {activityLogs.length === 0 ? (
            <p className="p-8 text-xs text-slate-400 text-center">
              Actions such as uploading documents, creating folders, auto-saving drafts, and
              restoring versions will appear here.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {activityLogs.slice(0, 10).map((log) => (
                <div key={log.id} className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="text-[#0B132B] truncate">
                      <span className="font-semibold">{log.action}</span>{" "}
                      <span className="text-slate-600">{log.title}</span>
                    </p>
                    <p className="text-[10px] text-slate-400 capitalize">
                      {log.entityType} · {log.studio.replace("_", " ")}
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                    {formatDate(log.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
