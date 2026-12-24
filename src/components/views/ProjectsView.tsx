import React, { useMemo, useState } from "react";
import { Edit3, FolderKanban, Loader2, Plus, Search, Trash2, X } from "lucide-react";
import {
  AcademicProject,
  ProjectStatus,
  STUDIO_META,
  StudioId,
} from "../../types/academic";
import { createProject, deleteProject, updateProject } from "../../lib/firestore";
import { formatReadableFirestoreError } from "../../lib/firebase";
import { useNotification } from "../../contexts/NotificationContext";

interface ProjectsViewProps {
  projects: AcademicProject[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onOpenStudio: (studio: StudioId) => void;
  showCreateInitially?: boolean;
  onCloseCreateInitially?: () => void;
}

const STATUS_OPTIONS: { value: ProjectStatus; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "in_review", label: "In Review" },
  { value: "completed", label: "Completed" },
  { value: "archived", label: "Archived" },
];

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  loading,
  onRefresh,
  onOpenStudio,
  showCreateInitially = false,
  onCloseCreateInitially,
}) => {
  const { notify, confirm } = useNotification();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | "all">("all");
  const [modalOpen, setModalOpen] = useState(showCreateInitially);
  const [editing, setEditing] = useState<AcademicProject | null>(null);

  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [studio, setStudio] = useState<StudioId>("assignment");
  const [status, setStatus] = useState<ProjectStatus>("active");
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (showCreateInitially) {
      openCreate();
      onCloseCreateInitially?.();
    }
  }, [showCreateInitially]);

  const openCreate = () => {
    setEditing(null);
    setTitle("");
    setSubject("");
    setDescription("");
    setStudio("assignment");
    setStatus("active");
    setModalOpen(true);
  };

  const openEdit = (p: AcademicProject) => {
    setEditing(p);
    setTitle(p.title);
    setSubject(p.subject);
    setDescription(p.description);
    setStudio(p.studio);
    setStatus(p.status);
    setModalOpen(true);
  };

  const filtered = useMemo(() => {
    return projects.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          p.title.toLowerCase().includes(q) ||
          p.subject.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [projects, search, statusFilter]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      notify("Project title is required.", "error");
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updateProject(editing.id, {
          title,
          subject,
          description,
          status,
        });
        notify("Project updated.", "success");
      } else {
        await createProject({ title, subject, description, studio });
        notify("Project created.", "success");
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: AcademicProject) => {
    const ok = await confirm({
      title: "Delete project?",
      description: `Are you sure you want to permanently delete "${p.title}"? Saved files linked to it will remain in your Saved Files library.`,
      confirmLabel: "Delete Project",
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteProject(p.id);
      notify("Project deleted.", "success");
      await onRefresh();
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-[#0B132B] tracking-tight">My Projects</h1>
          <p className="mt-1 text-sm text-slate-600">
            Organize coursework, lab assignments, and research manuscripts into persistent folders.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          New Project
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects by title or subject..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
          />
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg overflow-x-auto">
          {(["all", "active", "in_review", "completed", "archived"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                statusFilter === s
                  ? "bg-white text-[#0B132B] shadow-sm"
                  : "text-slate-600 hover:text-[#0B132B]"
              }`}
            >
              {s.replace("_", " ")}
            </button>
          ))}
        </div>
      </div>

      {/* Project Grid */}
      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 rounded-xl bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] py-16 px-6 text-center">
          <FolderKanban className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-[#0B132B]">
            {projects.length === 0 ? "No projects yet" : "No matching projects"}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {projects.length === 0
              ? "Create your first academic project to keep assignments and research organized."
              : "Try adjusting your search query or status filter."}
          </p>
          {projects.length === 0 && (
            <button
              type="button"
              onClick={openCreate}
              className="mt-4 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg"
            >
              Create First Project
            </button>
          )}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((proj) => (
            <div
              key={proj.id}
              className="rounded-xl bg-white border border-slate-200 p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs text-slate-500">
                    {proj.subject} · {STUDIO_META[proj.studio]?.shortLabel || proj.studio}
                  </p>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(proj)}
                      className="p-1 text-slate-400 hover:text-[#0B132B]"
                      aria-label={`Edit ${proj.title}`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(proj)}
                      className="p-1 text-slate-400 hover:text-rose-600"
                      aria-label={`Delete ${proj.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <h3 className="mt-2 text-base font-bold text-[#0B132B] tracking-tight">
                  {proj.title}
                </h3>
                <p className="mt-1.5 text-sm text-slate-600 line-clamp-3 leading-relaxed">
                  {proj.description || "No description added yet."}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="font-medium text-slate-600 capitalize">
                  Status: {proj.status.replace("_", " ")}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenStudio(proj.studio)}
                  className="font-semibold text-[#2563EB] hover:text-[#1D4ED8]"
                >
                  Open Studio
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#060B19]/60 p-4"
        >
          <div className="w-full max-w-lg rounded-xl bg-white border border-slate-200 shadow-2xl p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-[#0B132B]">
                {editing ? "Edit Project" : "New Academic Project"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-[#0B132B]"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Project Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., ME 402 PID Control Lab Report"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Subject / Course
                  </label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g., Control Systems"
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
                  />
                </div>

                {!editing ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Primary Studio
                    </label>
                    <select
                      value={studio}
                      onChange={(e) => setStudio(e.target.value as StudioId)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {(Object.keys(STUDIO_META) as StudioId[]).map((s) => (
                        <option key={s} value={s}>
                          {STUDIO_META[s].label}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Status
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {STATUS_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Description &amp; Goals
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Outline scope, deliverables, or rubric requirements..."
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg disabled:opacity-60"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  {editing ? "Save Changes" : "Create Project"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
