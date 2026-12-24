import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  Eye,
  FileCode2,
  FileText,
  Folder,
  FolderPlus,
  History,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Star,
  Tag,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { FileCategory, SavedFile } from "../../types/academic";
import {
  FileMeta,
  FileVersionRecord,
  WorkspaceFolder,
  parseTagsJson,
} from "../../types/workspaceHub";
import { createSavedFile, deleteSavedFile, updateSavedFile } from "../../lib/firestore";
import {
  createFileVersion,
  createWorkspaceFolder,
  deleteWorkspaceFolder,
  listFileVersions,
  logWorkspaceActivity,
  renameWorkspaceFolder,
  upsertFileMeta,
} from "../../lib/workspaceFirestore";
import { parseUploadedDataset } from "../../lib/dataParser";
import { formatReadableFirestoreError } from "../../lib/firebase";
import { useNotification } from "../../contexts/NotificationContext";
import { MarkdownRenderer } from "../MarkdownRenderer";

interface SavedFilesViewProps {
  files: SavedFile[];
  folders: WorkspaceFolder[];
  fileMetaMap: Record<string, FileMeta>;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onRefreshHub: () => Promise<void>;
}

function inferCategory(filename: string): FileCategory {
  const ext = filename.split(".").pop()?.toLowerCase() || "";
  if (ext === "m") return "matlab";
  if (ext === "csv") return "csv";
  if (ext === "py") return "python";
  if (ext === "tex") return "latex";
  if (ext === "md") return "markdown";
  if (ext === "json") return "json";
  return "text";
}

function downloadFile(file: SavedFile) {
  const blob = new Blob([file.contentText], { type: file.mimeType || "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  URL.revokeObjectURL(url);
}

function formatTs(ts: unknown): string {
  if (!ts) return "Just now";
  if (typeof ts === "object" && ts !== null && "toDate" in ts && typeof (ts as { toDate: () => Date }).toDate === "function") {
    return (ts as { toDate: () => Date }).toDate().toLocaleString();
  }
  if (ts instanceof Date) return ts.toLocaleString();
  return "Saved";
}

const FOLDER_DOT: Record<WorkspaceFolder["color"], string> = {
  navy: "bg-[#0B132B]",
  blue: "bg-[#2563EB]",
  purple: "bg-[#6D28D9]",
  emerald: "bg-emerald-600",
  amber: "bg-amber-500",
  slate: "bg-slate-400",
};

export const SavedFilesView: React.FC<SavedFilesViewProps> = ({
  files,
  folders,
  fileMetaMap,
  loading,
  onRefresh,
  onRefreshHub,
}) => {
  const { notify, confirm } = useNotification();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState("");
  const [selectedFolderFilter, setSelectedFolderFilter] = useState<"all" | "favorites" | "unfiled" | string>("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [newFolderName, setNewFolderName] = useState("");
  const [newFolderOpen, setNewFolderOpen] = useState(false);

  const [selected, setSelected] = useState<SavedFile | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [editorMode, setEditorMode] = useState<"edit" | "preview" | "versions">("edit");
  const [saving, setSaving] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [tagInput, setTagInput] = useState("");
  const [versions, setVersions] = useState<FileVersionRecord[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);

  const lastSavedRef = useRef<{ id: string; name: string; content: string } | null>(null);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    Object.values(fileMetaMap).forEach((m) => parseTagsJson(m.tagsJson).forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }, [fileMetaMap]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return files.filter((f) => {
      const meta = fileMetaMap[f.id];
      const tags = parseTagsJson(meta?.tagsJson);
      if (selectedFolderFilter === "favorites" && !meta?.isFavorite) return false;
      if (selectedFolderFilter === "unfiled" && meta?.folderId) return false;
      if (
        selectedFolderFilter !== "all" &&
        selectedFolderFilter !== "favorites" &&
        selectedFolderFilter !== "unfiled" &&
        meta?.folderId !== selectedFolderFilter
      ) {
        return false;
      }
      if (tagFilter !== "all" && !tags.includes(tagFilter)) return false;
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.fileType.toLowerCase().includes(q) ||
        tags.some((t) => t.toLowerCase().includes(q)) ||
        f.contentText.toLowerCase().includes(q)
      );
    });
  }, [files, fileMetaMap, selectedFolderFilter, tagFilter, search]);

  const openFile = async (f: SavedFile) => {
    setSelected(f);
    setDraftName(f.name);
    setDraftContent(f.contentText);
    setEditorMode("edit");
    setAutoSaveStatus("idle");
    lastSavedRef.current = { id: f.id, name: f.name, content: f.contentText };
    setLoadingVersions(true);
    try {
      const vs = await listFileVersions(f.id);
      setVersions(vs);
    } catch {
      setVersions([]);
    } finally {
      setLoadingVersions(false);
    }
  };

  // Automatic saving (debounced 4 seconds after edits)
  useEffect(() => {
    if (!selected) return;
    if (
      lastSavedRef.current &&
      lastSavedRef.current.id === selected.id &&
      lastSavedRef.current.name === draftName &&
      lastSavedRef.current.content === draftContent
    ) {
      return;
    }

    const timer = window.setTimeout(async () => {
      setAutoSaveStatus("saving");
      try {
        await updateSavedFile(selected.id, {
          name: draftName.trim() || selected.name,
          contentText: draftContent,
        });
        lastSavedRef.current = { id: selected.id, name: draftName, content: draftContent };
        setAutoSaveStatus("saved");
        await onRefresh();
      } catch {
        setAutoSaveStatus("idle");
      }
    }, 4000);

    return () => window.clearTimeout(timer);
  }, [selected, draftName, draftContent, onRefresh]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    try {
      let content = "";
      let fileType = inferCategory(file.name);
      if (ext === "docx") {
        const parsed = await parseUploadedDataset(file);
        content = parsed.qualitativeText || "";
        fileType = "markdown";
      } else {
        if (file.size > 480_000) {
          notify("Cloud storage supports text, code, and CSV files up to 480 KB.", "error");
          return;
        }
        content = await file.text();
      }

      const saved = await createSavedFile({
        name: file.name,
        fileType,
        mimeType: ext === "docx" ? "text/markdown" : file.type || "text/plain",
        contentText: content,
        studio: "general",
      });
      if (
        selectedFolderFilter !== "all" &&
        selectedFolderFilter !== "favorites" &&
        selectedFolderFilter !== "unfiled"
      ) {
        await upsertFileMeta(saved.id, { folderId: selectedFolderFilter });
      }
      await createFileVersion(saved.id, {
        label: "Initial upload",
        contentText: content,
        source: "manual",
      });
      await logWorkspaceActivity({
        action: "Uploaded document",
        entityType: "file",
        entityId: saved.id,
        title: saved.name,
        studio: "general",
      });
      notify(`Uploaded "${saved.name}" to your Universal Document Library.`, "success");
      await Promise.all([onRefresh(), onRefreshHub()]);
      openFile(saved);
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  const handleCreateBlank = async () => {
    try {
      const saved = await createSavedFile({
        name: `notes_${new Date().toISOString().slice(0, 10)}.md`,
        fileType: "markdown",
        mimeType: "text/markdown",
        contentText: "# Research Notes\n\nWrite your notes, equations, or draft outline here.\n",
        studio: "general",
      });
      await createFileVersion(saved.id, {
        label: "Initial draft",
        contentText: saved.contentText,
        source: "manual",
      });
      await logWorkspaceActivity({
        action: "Created note",
        entityType: "file",
        entityId: saved.id,
        title: saved.name,
        studio: "general",
      });
      await Promise.all([onRefresh(), onRefreshHub()]);
      openFile(saved);
      notify("Created new note with version history enabled.", "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  const handleSaveChanges = async (snapshot = true) => {
    if (!selected) return;
    setSaving(true);
    try {
      await updateSavedFile(selected.id, {
        name: draftName.trim() || selected.name,
        contentText: draftContent,
      });
      lastSavedRef.current = { id: selected.id, name: draftName, content: draftContent };
      if (snapshot) {
        const ver = await createFileVersion(selected.id, {
          label: `Version ${versions.length + 1}`,
          contentText: draftContent,
          source: "manual",
        });
        setVersions((prev) => [ver, ...prev]);
      }
      await logWorkspaceActivity({
        action: snapshot ? "Saved version" : "Updated document",
        entityType: "file",
        entityId: selected.id,
        title: draftName || selected.name,
        studio: "general",
      });
      setAutoSaveStatus("saved");
      notify(snapshot ? "Saved file & archived version snapshot." : "File saved.", "success");
      await Promise.all([onRefresh(), onRefreshHub()]);
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreVersion = async (v: FileVersionRecord) => {
    if (!selected) return;
    setDraftContent(v.contentText);
    await updateSavedFile(selected.id, { contentText: v.contentText });
    const restored = await createFileVersion(selected.id, {
      label: `Restored from "${v.label}"`,
      contentText: v.contentText,
      source: "restore",
    });
    setVersions((prev) => [restored, ...prev]);
    lastSavedRef.current = { id: selected.id, name: draftName, content: v.contentText };
    setEditorMode("edit");
    notify(`Restored "${v.label}".`, "success");
    await onRefresh();
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return;
    try {
      const f = await createWorkspaceFolder({ name: newFolderName.trim(), color: "blue" });
      await logWorkspaceActivity({
        action: "Created folder",
        entityType: "folder",
        entityId: f.id,
        title: f.name,
        studio: "general",
      });
      setNewFolderName("");
      setNewFolderOpen(false);
      await onRefreshHub();
      notify(`Created folder "${f.name}".`, "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  const handleRenameFolder = async (folder: WorkspaceFolder) => {
    const next = window.prompt("Rename folder:", folder.name);
    if (!next || !next.trim() || next.trim() === folder.name) return;
    try {
      await renameWorkspaceFolder(folder.id, next.trim());
      await onRefreshHub();
      notify("Folder renamed.", "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  const handleDeleteFolder = async (folder: WorkspaceFolder) => {
    const ok = await confirm({
      title: `Delete folder "${folder.name}"?`,
      description: "Files inside this folder will remain safe in All Files (uncategorized).",
      confirmLabel: "Delete Folder",
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteWorkspaceFolder(folder.id);
      if (selectedFolderFilter === folder.id) setSelectedFolderFilter("all");
      await onRefreshHub();
      notify("Folder deleted.", "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  const handleToggleFavorite = async (f: SavedFile) => {
    const cur = fileMetaMap[f.id];
    try {
      await upsertFileMeta(f.id, { isFavorite: !cur?.isFavorite }, cur);
      await onRefreshHub();
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  const handleMoveFolder = async (f: SavedFile, folderId: string) => {
    const cur = fileMetaMap[f.id];
    try {
      await upsertFileMeta(f.id, { folderId }, cur);
      await onRefreshHub();
      notify("Moved document.", "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  const handleAddTag = async (f: SavedFile) => {
    const clean = tagInput.trim().toLowerCase();
    if (!clean) return;
    const cur = fileMetaMap[f.id];
    const tags = parseTagsJson(cur?.tagsJson);
    if (tags.includes(clean)) {
      setTagInput("");
      return;
    }
    try {
      await upsertFileMeta(f.id, { tags: [...tags, clean] }, cur);
      setTagInput("");
      await onRefreshHub();
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  const handleRemoveTag = async (f: SavedFile, tag: string) => {
    const cur = fileMetaMap[f.id];
    const tags = parseTagsJson(cur?.tagsJson).filter((t) => t !== tag);
    try {
      await upsertFileMeta(f.id, { tags }, cur);
      await onRefreshHub();
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  const handleDelete = async (f: SavedFile) => {
    const ok = await confirm({
      title: "Delete file?",
      description: `Permanently delete "${f.name}" from your Universal Document Library?`,
      confirmLabel: "Delete File",
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteSavedFile(f.id);
      if (selected?.id === f.id) setSelected(null);
      notify("File deleted.", "success");
      await Promise.all([onRefresh(), onRefreshHub()]);
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    }
  };

  const selectedMeta = selected ? fileMetaMap[selected.id] : undefined;
  const selectedTags = parseTagsJson(selectedMeta?.tagsJson);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-[#0B132B] tracking-tight">
            Universal Document Library
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Organize uploaded and AI-generated files in folders with tags, favorites, live
            previews, automatic saving, and version recovery.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,.m,.py,.csv,.json,.tex,.docx"
            className="hidden"
            onChange={handleUpload}
          />
          <button
            type="button"
            onClick={handleCreateBlank}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B132B] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            New Note
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Document
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Column 1: Folders */}
        <aside className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between px-1">
            <span className="font-bold text-[#0B132B]">Folders</span>
            <button
              type="button"
              onClick={() => setNewFolderOpen((v) => !v)}
              className="p-1 text-slate-500 hover:text-[#2563EB]"
              title="New Folder"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </div>

          {newFolderOpen && (
            <div className="flex items-center gap-1 pb-1">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleCreateFolder()}
                placeholder="Folder name..."
                className="flex-1 min-w-0 px-2 py-1 border border-slate-200 rounded text-xs"
              />
              <button
                type="button"
                onClick={handleCreateFolder}
                className="px-2 py-1 bg-[#2563EB] text-white rounded text-[11px] font-semibold"
              >
                Add
              </button>
            </div>
          )}

          <div className="space-y-0.5">
            {(
              [
                ["all", "All Files", files.length],
                ["favorites", "Favorites", files.filter((f) => fileMetaMap[f.id]?.isFavorite).length],
                ["unfiled", "Unfiled", files.filter((f) => !fileMetaMap[f.id]?.folderId).length],
              ] as const
            ).map(([id, label, count]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSelectedFolderFilter(id)}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg font-medium ${
                  selectedFolderFilter === id
                    ? "bg-blue-50 text-[#2563EB]"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                <span className="truncate flex items-center gap-1.5">
                  {id === "favorites" && <Star className="w-3 h-3 fill-amber-400 text-amber-400" />}
                  {label}
                </span>
                <span className="text-[10px] font-mono tabular-nums text-slate-400">{count}</span>
              </button>
            ))}

            {folders.length > 0 && <div className="my-1.5 border-t border-slate-100" />}

            {folders.map((folder) => {
              const count = files.filter((f) => fileMetaMap[f.id]?.folderId === folder.id).length;
              return (
                <div
                  key={folder.id}
                  className={`group flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg ${
                    selectedFolderFilter === folder.id
                      ? "bg-blue-50 text-[#2563EB]"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedFolderFilter(folder.id)}
                    className="flex items-center gap-1.5 min-w-0 flex-1 text-left font-medium"
                  >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${FOLDER_DOT[folder.color]}`} />
                    <span className="truncate">{folder.name}</span>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <span className="text-[10px] font-mono text-slate-400 group-hover:hidden">{count}</span>
                    <button
                      type="button"
                      onClick={() => handleRenameFolder(folder)}
                      className="hidden group-hover:block p-0.5 text-slate-400 hover:text-[#0B132B]"
                      aria-label={`Rename ${folder.name}`}
                    >
                      <Pencil className="w-2.5 h-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteFolder(folder)}
                      className="hidden group-hover:block p-0.5 text-slate-400 hover:text-rose-600"
                      aria-label={`Delete ${folder.name}`}
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Column 2: File List */}
        <section className="xl:col-span-4 rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="p-3 border-b border-slate-100 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search filenames, tags, or content..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
              />
            </div>
            {allTags.length > 0 && (
              <select
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
                className="w-full px-2.5 py-1 text-[11px] bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">All Tags</option>
                {allTags.map((t) => (
                  <option key={t} value={t}>
                    #{t}
                  </option>
                ))}
              </select>
            )}
          </div>

          {loading ? (
            <div className="p-4 space-y-2.5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center">
              <Folder className="w-7 h-7 text-slate-300 mx-auto mb-2" />
              <p className="text-xs text-slate-500">No documents match this filter.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[580px] overflow-y-auto">
              {filtered.map((f) => {
                const isCode = f.fileType === "matlab" || f.fileType === "python" || f.fileType === "json";
                const meta = fileMetaMap[f.id];
                const tags = parseTagsJson(meta?.tagsJson);
                const active = selected?.id === f.id;
                return (
                  <div
                    key={f.id}
                    className={`flex items-start justify-between gap-2 px-3.5 py-3 transition-colors ${
                      active ? "bg-blue-50/70" : "hover:bg-slate-50"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => openFile(f)}
                      className="flex items-start gap-2.5 min-w-0 flex-1 text-left"
                    >
                      {isCode ? (
                        <FileCode2 className="w-4 h-4 text-[#6D28D9] shrink-0 mt-0.5" />
                      ) : (
                        <FileText className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#0B132B] truncate">{f.name}</p>
                        <p className="text-[10px] text-slate-500 tabular-nums">
                          {f.fileType.toUpperCase()} · {(f.sizeBytes / 1024).toFixed(1)} KB
                        </p>
                        {tags.length > 0 && (
                          <p className="text-[10px] text-[#6D28D9] truncate mt-0.5">
                            {tags.map((t) => `#${t}`).join(" ")}
                          </p>
                        )}
                      </div>
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleFavorite(f)}
                        className="p-1 text-slate-400 hover:text-amber-500"
                        aria-label="Toggle favorite"
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            meta?.isFavorite ? "fill-amber-400 text-amber-400" : ""
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadFile(f)}
                        className="p-1 text-slate-400 hover:text-[#0B132B]"
                        aria-label={`Download ${f.name}`}
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(f)}
                        className="p-1 text-slate-400 hover:text-rose-600"
                        aria-label={`Delete ${f.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Column 3: Editor, Preview & Version History */}
        <section className="xl:col-span-6 rounded-xl bg-white border border-slate-200 overflow-hidden">
          {!selected ? (
            <div className="p-14 text-center text-xs text-slate-500">
              Select a document on the left to edit, preview, organize into folders, add tags, or
              recover previous versions.
            </div>
          ) : (
            <div className="flex flex-col">
              {/* Top File Bar */}
              <div className="px-4 py-3 border-b border-slate-200 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="text-xs font-semibold text-[#0B132B] bg-white border border-slate-200 rounded-md px-2.5 py-1.5 flex-1 min-w-[160px]"
                />
                <div className="flex items-center gap-2 shrink-0 text-[11px]">
                  {autoSaveStatus === "saving" && (
                    <span className="text-slate-500 flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Saving...
                    </span>
                  )}
                  {autoSaveStatus === "saved" && (
                    <span className="text-emerald-700 flex items-center gap-1 font-medium">
                      <CheckCircle2 className="w-3 h-3" />
                      Auto-saved
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveChanges(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-md disabled:opacity-60"
                  >
                    {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                    Save Version
                  </button>
                </div>
              </div>

              {/* Organization Row: Folder + Tags + View Toggle */}
              <div className="px-4 py-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedMeta?.folderId || ""}
                    onChange={(e) => handleMoveFolder(selected, e.target.value)}
                    className="px-2 py-1 text-[11px] bg-white border border-slate-200 rounded"
                  >
                    <option value="">Unfiled</option>
                    {folders.map((fld) => (
                      <option key={fld.id} value={fld.id}>
                        Folder: {fld.name}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1">
                    <Tag className="w-3 h-3 text-slate-400" />
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleAddTag(selected)}
                      placeholder="Add tag..."
                      className="w-24 px-1.5 py-0.5 text-[11px] border border-slate-200 rounded"
                    />
                  </div>
                  {selectedTags.map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#6D28D9] bg-purple-50 px-1.5 py-0.5 rounded"
                    >
                      #{t}
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(selected, t)}
                        aria-label={`Remove tag ${t}`}
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  ))}
                </div>

                <div className="inline-flex bg-slate-100 p-0.5 rounded-md text-[11px]">
                  {(
                    [
                      ["edit", "Edit", FileText],
                      ["preview", "Preview", Eye],
                      ["versions", `Versions (${versions.length})`, History],
                    ] as const
                  ).map(([id, label, Icon]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setEditorMode(id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded font-semibold ${
                        editorMode === id ? "bg-white text-[#0B132B] shadow-sm" : "text-slate-600"
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {editorMode === "edit" && (
                <textarea
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  rows={18}
                  className="w-full p-4 font-mono text-xs leading-relaxed text-[#0B132B] focus:outline-none resize-y"
                />
              )}

              {editorMode === "preview" && (
                <div className="p-5 max-h-[480px] overflow-y-auto text-sm leading-relaxed">
                  {selected.fileType === "markdown" || selected.fileType === "text" ? (
                    <MarkdownRenderer content={draftContent || "*Empty document*"} />
                  ) : (
                    <pre className="text-xs font-mono bg-[#F8FAFC] border border-slate-200 rounded-lg p-4 overflow-x-auto">
                      {draftContent}
                    </pre>
                  )}
                </div>
              )}

              {editorMode === "versions" && (
                <div className="p-4 space-y-2.5 max-h-[480px] overflow-y-auto">
                  {loadingVersions ? (
                    <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Loading version history...
                    </div>
                  ) : versions.length === 0 ? (
                    <p className="py-10 text-center text-xs text-slate-400">
                      No saved versions yet. Click &ldquo;Save Version&rdquo; above to archive a
                      checkpoint.
                    </p>
                  ) : (
                    versions.map((v) => (
                      <div
                        key={v.id}
                        className="border border-slate-200 rounded-lg p-3 flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-[#0B132B]">{v.label}</p>
                          <p className="text-[11px] text-slate-500 tabular-nums capitalize">
                            {v.source} · {(v.sizeBytes / 1024).toFixed(1)} KB · {formatTs(v.createdAt)}
                          </p>
                          <p className="text-[11px] text-slate-600 line-clamp-2 mt-1 font-mono">
                            {v.contentText}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRestoreVersion(v)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-md shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Restore
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
