import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Bell,
  BookOpen,
  CheckCircle2,
  Code2,
  CreditCard,
  Database,
  FileText,
  FolderKanban,
  History,
  Info,
  LayoutDashboard,
  Loader2,
  LogOut,
  MailCheck,
  Megaphone,
  Menu,
  PenTool,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useNotification } from "../contexts/NotificationContext";
import {
  AcademicProject,
  AppSection,
  Conversation,
  SavedFile,
  StudioId,
} from "../types/academic";
import { AssignmentRecord } from "../types/assignment";
import { MatlabProjectRecord } from "../types/matlab";
import { ResearchProjectRecord, ResearchSourceRecord } from "../types/research";
import { TutorSessionRecord } from "../types/tutor";
import { DataProjectRecord } from "../types/dataAnalysis";
import { WritingDocumentRecord } from "../types/writing";
import { ActivityLogRecord, FileMeta, WorkspaceFolder } from "../types/workspaceHub";
import { listConversations, listFiles, listProjects } from "../lib/firestore";
import { listAssignments } from "../lib/assignmentFirestore";
import { listMatlabProjects } from "../lib/matlabFirestore";
import { listResearchProjects, listResearchSources } from "../lib/researchFirestore";
import { listTutorSessions } from "../lib/tutorFirestore";
import { listDataProjects } from "../lib/dataFirestore";
import { listWritingDocuments } from "../lib/writingFirestore";
import {
  listActivityLogs,
  listAllFileMeta,
  listWorkspaceFolders,
} from "../lib/workspaceFirestore";
import { formatReadableFirestoreError } from "../lib/firebase";
import { DashboardHome } from "./DashboardHome";
import { GlobalSearchModal } from "./GlobalSearchModal";
import { DataStudioModule } from "./data/DataStudioModule";
import { AssignmentHelperModule } from "./assignment/AssignmentHelperModule";
import { MatlabLabModule } from "./matlab/MatlabLabModule";
import { ResearchStudioModule } from "./research/ResearchStudioModule";
import { AiTutorStudioModule } from "./tutor/AiTutorStudioModule";
import { WritingStudioModule } from "./writing/WritingStudioModule";
import { ProjectsView } from "./views/ProjectsView";
import { SavedFilesView } from "./views/SavedFilesView";
import { HistoryView } from "./views/HistoryView";
import { SubscriptionView } from "./views/SubscriptionView";
import { SettingsView } from "./views/SettingsView";
import { AdminDashboardModule } from "./admin/AdminDashboardModule";
import { PlatformAnnouncement } from "../types/admin";
import { fetchPublicPlatformStatus, PublicPlatformStatus } from "../lib/adminApi";
import { listActiveAnnouncements } from "../lib/adminFirestore";

interface WorkspaceShellProps {
  onBackToLanding: () => void;
}

const STUDIO_NAV: { id: StudioId; label: string; icon: React.ReactNode }[] = [
  { id: "assignment", label: "Assignment Helper", icon: <BookOpen className="w-4 h-4" /> },
  { id: "matlab", label: "MATLAB AI Lab", icon: <Code2 className="w-4 h-4" /> },
  { id: "research", label: "Research Studio", icon: <FileText className="w-4 h-4" /> },
  { id: "ai_studio", label: "AI Studio", icon: <Sparkles className="w-4 h-4" /> },
  { id: "data", label: "Data Analysis Studio", icon: <Database className="w-4 h-4" /> },
  { id: "writing", label: "Writing Studio", icon: <PenTool className="w-4 h-4" /> },
];

const WORKSPACE_NAV: { id: AppSection; label: string; icon: React.ReactNode }[] = [
  { id: "projects", label: "My Projects", icon: <FolderKanban className="w-4 h-4" /> },
  { id: "files", label: "Saved Files", icon: <FileText className="w-4 h-4" /> },
  { id: "history", label: "Conversation History", icon: <History className="w-4 h-4" /> },
  { id: "subscription", label: "Subscription", icon: <CreditCard className="w-4 h-4" /> },
  { id: "settings", label: "Settings", icon: <Settings className="w-4 h-4" /> },
];

const SECTION_TITLES: Record<AppSection, string> = {
  dashboard: "Dashboard",
  assignment: "Assignment Helper",
  matlab: "MATLAB AI Lab",
  research: "Research Studio",
  ai_studio: "AI Studio",
  data: "Data Analysis Studio",
  writing: "Writing Studio",
  projects: "My Projects",
  files: "Saved Files",
  history: "Conversation History",
  subscription: "Subscription",
  settings: "Settings",
  admin: "Admin Console",
};

const STUDIO_ID_SET = new Set<StudioId>([
  "assignment",
  "matlab",
  "research",
  "ai_studio",
  "data",
  "writing",
]);

function isStudioId(section: AppSection): section is StudioId {
  return STUDIO_ID_SET.has(section as StudioId);
}

export const WorkspaceShell: React.FC<WorkspaceShellProps> = ({ onBackToLanding }) => {
  const {
    user,
    profile,
    settings,
    emailVerified,
    isAdmin,
    resendVerificationEmail,
    refreshVerificationStatus,
    logout,
  } = useAuth();
  const { notify, history: notifHistory, unreadCount, markAllRead, clearHistory } =
    useNotification();

  const [activeSection, setActiveSection] = useState<AppSection>("dashboard");
  const [visitedStudios, setVisitedStudios] = useState<Set<StudioId>>(() => new Set());
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [projects, setProjects] = useState<AcademicProject[]>([]);
  const [files, setFiles] = useState<SavedFile[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [matlabProjects, setMatlabProjects] = useState<MatlabProjectRecord[]>([]);
  const [researchProjects, setResearchProjects] = useState<ResearchProjectRecord[]>([]);
  const [references, setReferences] = useState<ResearchSourceRecord[]>([]);
  const [tutorSessions, setTutorSessions] = useState<TutorSessionRecord[]>([]);
  const [dataProjects, setDataProjects] = useState<DataProjectRecord[]>([]);
  const [writingDocs, setWritingDocs] = useState<WritingDocumentRecord[]>([]);
  const [folders, setFolders] = useState<WorkspaceFolder[]>([]);
  const [fileMetaMap, setFileMetaMap] = useState<Record<string, FileMeta>>({});
  const [activityLogs, setActivityLogs] = useState<ActivityLogRecord[]>([]);

  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [openCreateProject, setOpenCreateProject] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const [announcements, setAnnouncements] = useState<PlatformAnnouncement[]>([]);
  const [dismissedAnnIds, setDismissedAnnIds] = useState<Set<string>>(() => new Set());
  const [platformStatus, setPlatformStatus] = useState<PublicPlatformStatus | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    if (!user || !emailVerified) return;
    setDataLoading(true);
    try {
      const [projs, fls, convs] = await Promise.all([
        listProjects(),
        listFiles(),
        listConversations(),
      ]);
      setProjects(projs);
      setFiles(fls);
      setConversations(convs);
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    } finally {
      setDataLoading(false);
    }
  }, [user, emailVerified, notify]);

  const loadHubData = useCallback(async () => {
    if (!user || !emailVerified) return;
    const [asg, mat, res, tut, dat, wrt, flds, meta, logs] = await Promise.all([
      listAssignments().catch(() => [] as AssignmentRecord[]),
      listMatlabProjects().catch(() => [] as MatlabProjectRecord[]),
      listResearchProjects().catch(() => [] as ResearchProjectRecord[]),
      listTutorSessions().catch(() => [] as TutorSessionRecord[]),
      listDataProjects().catch(() => [] as DataProjectRecord[]),
      listWritingDocuments().catch(() => [] as WritingDocumentRecord[]),
      listWorkspaceFolders().catch(() => [] as WorkspaceFolder[]),
      listAllFileMeta().catch(() => ({} as Record<string, FileMeta>)),
      listActivityLogs().catch(() => [] as ActivityLogRecord[]),
    ]);
    setAssignments(asg);
    setMatlabProjects(mat);
    setResearchProjects(res);
    setTutorSessions(tut);
    setDataProjects(dat);
    setWritingDocs(wrt);
    setFolders(flds);
    setFileMetaMap(meta);
    setActivityLogs(logs);

    if (res.length > 0) {
      const sourceLists = await Promise.all(
        res.slice(0, 10).map((r) => listResearchSources(r.id).catch(() => [] as ResearchSourceRecord[]))
      );
      setReferences(sourceLists.flat());
    } else {
      setReferences([]);
    }
  }, [user, emailVerified]);

  useEffect(() => {
    loadWorkspaceData();
    loadHubData();
    fetchPublicPlatformStatus().then(setPlatformStatus).catch(() => {});
    if (user && emailVerified) {
      listActiveAnnouncements().then(setAnnouncements).catch(() => {});
    }
  }, [loadWorkspaceData, loadHubData, user, emailVerified]);

  // Global search keyboard shortcut (Cmd/Ctrl + K)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Dismiss notification center popover on outside click
  useEffect(() => {
    if (!notifOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [notifOpen]);

  // Keep studio tabs mounted once visited so switching modules never loses work
  useEffect(() => {
    if (isStudioId(activeSection)) {
      setVisitedStudios((prev) => {
        if (prev.has(activeSection)) return prev;
        const next = new Set(prev);
        next.add(activeSection);
        return next;
      });
    }
  }, [activeSection]);

  const handleNavigate = (section: AppSection) => {
    if (isStudioId(section)) {
      setVisitedStudios((prev) => {
        if (prev.has(section)) return prev;
        const next = new Set(prev);
        next.add(section);
        return next;
      });
    }
    setActiveSection(section);
    setSidebarOpen(false);
    if (section !== activeConversation?.studio) {
      setActiveConversation(null);
    }
    if (section === "dashboard") {
      loadHubData();
    }
  };

  const handleOpenConversation = (conv: Conversation) => {
    setActiveConversation(conv);
    handleNavigate(conv.studio);
  };

  const handleLogout = async () => {
    setVisitedStudios(new Set());
    setAssignments([]);
    setMatlabProjects([]);
    setResearchProjects([]);
    setReferences([]);
    setTutorSessions([]);
    setDataProjects([]);
    setWritingDocs([]);
    setFolders([]);
    setFileMetaMap({});
    setActivityLogs([]);
    await logout();
    onBackToLanding();
  };

  // Email verification gate (protects Firestore rules requiring email_verified == true)
  if (user && !emailVerified) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center mx-auto mb-4">
            <MailCheck className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[#0B132B]">Verify your email address</h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            We sent a verification link to{" "}
            <strong className="text-[#0B132B]">{user.email}</strong>. Click the link in your
            inbox to unlock cloud saving, projects, and AI studios.
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              disabled={verifying}
              onClick={async () => {
                setVerifying(true);
                try {
                  const ok = await refreshVerificationStatus();
                  if (ok) notify("Email verified. Welcome to Academic AI!", "success");
                  else notify("Still awaiting verification. Please click the email link.", "info");
                } finally {
                  setVerifying(false);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg"
            >
              {verifying && <Loader2 className="w-4 h-4 animate-spin" />}
              I&apos;ve Verified My Email
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await resendVerificationEmail();
                  notify("Verification email resent.", "success");
                } catch (err) {
                  notify(err instanceof Error ? err.message : "Could not resend email.", "error");
                }
              }}
              className="w-full px-4 py-2 text-sm font-medium text-[#2563EB] hover:bg-blue-50 rounded-lg"
            >
              Resend Verification Email
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full px-4 py-2 text-xs font-medium text-slate-500 hover:text-[#0B132B]"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const initials = (profile?.displayName || user?.displayName || user?.email || "A")
    .split(" ")
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#0B132B] text-slate-200">
      {/* Wordmark */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
        <button
          type="button"
          onClick={onBackToLanding}
          className="text-lg font-bold tracking-tight text-white whitespace-nowrap"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Academic AI
        </button>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden text-slate-400 hover:text-white"
          aria-label="Close navigation drawer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div>
          <button
            type="button"
            onClick={() => handleNavigate("dashboard")}
            className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
              activeSection === "dashboard"
                ? "bg-[#2563EB] text-white"
                : "text-slate-300 hover:bg-white/10 hover:text-white"
            }`}
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
            <span className="truncate">Dashboard</span>
          </button>
        </div>

        <div>
          <p className="px-3 mb-2 text-[11px] font-semibold text-slate-400 tracking-wide">
            Academic Studios
          </p>
          <div className="space-y-1">
            {STUDIO_NAV.map((item) => {
              const isOpen = visitedStudios.has(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                    activeSection === item.id
                      ? "bg-[#2563EB] text-white"
                      : "text-slate-300 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  <span className="truncate flex-1 text-left">{item.label}</span>
                  {isOpen && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        activeSection === item.id ? "bg-emerald-300" : "bg-emerald-400"
                      }`}
                      title="Active session preserved"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="px-3 mb-2 text-[11px] font-semibold text-slate-400 tracking-wide">
            Workspace
          </p>
          <div className="space-y-1">
            {WORKSPACE_NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                  activeSection === item.id
                    ? "bg-[#2563EB] text-white"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <span className="shrink-0">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        {isAdmin && (
          <div>
            <p className="px-3 mb-2 text-[11px] font-semibold text-purple-300 tracking-wide">
              Administration
            </p>
            <button
              type="button"
              onClick={() => handleNavigate("admin")}
              className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                activeSection === "admin"
                  ? "bg-[#6D28D9] text-white"
                  : "text-purple-200 hover:bg-white/10 hover:text-white"
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span className="truncate">Admin Console</span>
            </button>
          </div>
        )}
      </nav>

      {/* Account Footer */}
      <div className="p-3 border-t border-white/10 shrink-0">
        <div className="flex items-center gap-3 px-2 py-2">
          <div className="w-8 h-8 rounded-full bg-[#1C2541] border border-white/15 flex items-center justify-center text-xs font-bold text-white shrink-0">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">
              {profile?.displayName || user?.displayName || "Scholar"}
            </p>
            <p className="text-[11px] text-slate-400 truncate capitalize">
              {profile?.subscriptionTier || "free"} plan
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="p-1.5 text-slate-400 hover:text-white transition-colors"
            title="Sign Out"
            aria-label="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0B132B]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#060B19]/60"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] h-full z-10 shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Workspace Top Header */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 text-[#0B132B] hover:bg-slate-100 rounded-lg"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">Workspace</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-[#0B132B] truncate">
                {SECTION_TITLES[activeSection]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-1.5 text-xs text-slate-500 hover:text-[#0B132B] bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
              aria-label="Search workspace"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline whitespace-nowrap">Search workspace...</span>
              <span className="hidden sm:inline text-[10px] font-mono text-slate-400 bg-white border border-slate-200 rounded px-1">
                Ctrl K
              </span>
            </button>

            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next && unreadCount > 0) markAllRead();
                }}
                className="relative p-2 text-slate-600 hover:text-[#0B132B] hover:bg-slate-100 rounded-lg transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[14px] h-[14px] px-1 rounded-full bg-[#2563EB] text-white text-[9px] font-bold leading-[14px] text-center tabular-nums">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden z-50">
                  <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0B132B]">Notifications</span>
                    <div className="flex items-center gap-2 text-[11px]">
                      {notifHistory.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={markAllRead}
                            className="text-[#2563EB] hover:underline font-medium"
                          >
                            Mark read
                          </button>
                          <button
                            type="button"
                            onClick={clearHistory}
                            className="text-slate-400 hover:text-rose-600 font-medium"
                          >
                            Clear
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifHistory.length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-400">
                        No notifications yet. Processing updates, code runs, exports, and upload
                        alerts will appear here.
                      </p>
                    ) : (
                      notifHistory.map((item) => (
                        <div key={item.id} className="px-3.5 py-2.5 flex items-start gap-2.5 text-xs">
                          {item.kind === "success" && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          )}
                          {item.kind === "error" && (
                            <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                          )}
                          {item.kind === "info" && (
                            <Info className="w-3.5 h-3.5 text-[#2563EB] shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-[#0B132B] leading-snug">{item.message}</p>
                            <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                              {item.timestamp.toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleNavigate("settings")}
              className="hidden sm:inline text-xs font-medium text-slate-600 hover:text-[#0B132B] whitespace-nowrap"
            >
              Profile
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              Sign Out
            </button>
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {/* Live Maintenance Mode Notice */}
          {platformStatus?.maintenanceMode && (
            <div className="mb-5 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 flex items-start gap-3 text-xs text-amber-900">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Scheduled Maintenance Active</p>
                <p className="mt-0.5">
                  {platformStatus.maintenanceMessage ||
                    "AI generation is temporarily paused for maintenance. Your saved work remains accessible."}
                </p>
              </div>
            </div>
          )}

          {/* Dismissible Platform Announcements */}
          {announcements
            .filter((a) => !dismissedAnnIds.has(a.id))
            .slice(0, 2)
            .map((a) => (
              <div
                key={a.id}
                className={`mb-4 rounded-xl border px-4 py-3 flex items-start justify-between gap-3 text-xs ${
                  a.kind === "warning" || a.kind === "maintenance"
                    ? "bg-amber-50 border-amber-200 text-amber-900"
                    : "bg-blue-50/70 border-blue-200 text-[#0B132B]"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <Megaphone className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">{a.title}</p>
                    <p className="mt-0.5 leading-relaxed opacity-90">{a.message}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setDismissedAnnIds((prev) => {
                      const next = new Set(prev);
                      next.add(a.id);
                      return next;
                    })
                  }
                  className="p-1 text-slate-400 hover:text-[#0B132B]"
                  aria-label="Dismiss announcement"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}

          {/* Paused Tool Notice for Standard Users */}
          {!isAdmin &&
            isStudioId(activeSection) &&
            platformStatus &&
            platformStatus.enabledTools[activeSection] === false && (
              <div className="mb-5 rounded-xl bg-white border border-amber-200 p-6 text-center text-sm text-slate-600">
                <p className="font-bold text-[#0B132B]">
                  {SECTION_TITLES[activeSection]} is temporarily paused
                </p>
                <p className="mt-1 text-xs">
                  The platform administrator has temporarily disabled this studio for updates. Your
                  saved projects and files remain safe.
                </p>
              </div>
            )}
          {activeSection === "dashboard" && (
            <DashboardHome
              profile={profile}
              projects={projects}
              files={files}
              fileMetaMap={fileMetaMap}
              conversations={conversations}
              assignments={assignments}
              matlabProjects={matlabProjects}
              researchProjects={researchProjects}
              tutorSessions={tutorSessions}
              dataProjects={dataProjects}
              writingDocs={writingDocs}
              activityLogs={activityLogs}
              openStudios={visitedStudios}
              loading={dataLoading}
              onNavigate={handleNavigate}
              onOpenConversation={handleOpenConversation}
              onCreateProject={() => {
                setOpenCreateProject(true);
                setActiveSection("projects");
              }}
              onOpenSearch={() => setSearchOpen(true)}
            />
          )}

          {/* Keep-alive mounted studio tabs so work is never lost when switching modules */}
          {visitedStudios.has("assignment") && (
            <div className={activeSection === "assignment" ? "block" : "hidden"}>
              <AssignmentHelperModule
                projects={projects}
                profile={profile}
                settings={settings}
                onFileSaved={(f) => setFiles((prev) => [f, ...prev])}
              />
            </div>
          )}

          {visitedStudios.has("matlab") && (
            <div className={activeSection === "matlab" ? "block" : "hidden"}>
              <MatlabLabModule
                projects={projects}
                onFileSaved={(f) => setFiles((prev) => [f, ...prev])}
              />
            </div>
          )}

          {visitedStudios.has("research") && (
            <div className={activeSection === "research" ? "block" : "hidden"}>
              <ResearchStudioModule
                projects={projects}
                onFileSaved={(f) => setFiles((prev) => [f, ...prev])}
              />
            </div>
          )}

          {visitedStudios.has("ai_studio") && (
            <div className={activeSection === "ai_studio" ? "block" : "hidden"}>
              <AiTutorStudioModule
                projects={projects}
                onFileSaved={(f) => setFiles((prev) => [f, ...prev])}
              />
            </div>
          )}

          {visitedStudios.has("data") && (
            <div className={activeSection === "data" ? "block" : "hidden"}>
              <DataStudioModule
                projects={projects}
                onFileSaved={(f) => setFiles((prev) => [f, ...prev])}
              />
            </div>
          )}

          {visitedStudios.has("writing") && (
            <div className={activeSection === "writing" ? "block" : "hidden"}>
              <WritingStudioModule
                projects={projects}
                onFileSaved={(f) => setFiles((prev) => [f, ...prev])}
              />
            </div>
          )}

          {activeSection === "projects" && (
            <ProjectsView
              projects={projects}
              loading={dataLoading}
              onRefresh={loadWorkspaceData}
              onOpenStudio={(s) => handleNavigate(s)}
              showCreateInitially={openCreateProject}
              onCloseCreateInitially={() => setOpenCreateProject(false)}
            />
          )}

          {activeSection === "files" && (
            <SavedFilesView
              files={files}
              folders={folders}
              fileMetaMap={fileMetaMap}
              loading={dataLoading}
              onRefresh={loadWorkspaceData}
              onRefreshHub={loadHubData}
            />
          )}

          {activeSection === "history" && (
            <HistoryView
              conversations={conversations}
              loading={dataLoading}
              onRefresh={loadWorkspaceData}
              onResume={handleOpenConversation}
            />
          )}

          {activeSection === "subscription" && <SubscriptionView profile={profile} />}

          {activeSection === "settings" && <SettingsView />}

          {activeSection === "admin" && <AdminDashboardModule />}
        </main>
      </div>

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        projects={projects}
        files={files}
        conversations={conversations}
        assignments={assignments}
        matlabProjects={matlabProjects}
        researchProjects={researchProjects}
        references={references}
        tutorSessions={tutorSessions}
        dataProjects={dataProjects}
        writingDocs={writingDocs}
        onNavigate={handleNavigate}
        onOpenConversation={handleOpenConversation}
      />
    </div>
  );
};
