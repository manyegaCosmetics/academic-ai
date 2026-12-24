import React, { useEffect, useState } from "react";
import { Loader2, Megaphone, Plus, Save, SlidersHorizontal, Trash2 } from "lucide-react";
import { STUDIO_META, StudioId } from "../../types/academic";
import {
  AnnouncementKind,
  PlatformAnnouncement,
  PlatformConfigDoc,
} from "../../types/admin";
import { patchRuntimeConfigApi } from "../../lib/adminApi";
import {
  createAnnouncement,
  deleteAnnouncement,
  savePlatformConfigDoc,
  toggleAnnouncementActive,
} from "../../lib/adminFirestore";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  config: Omit<PlatformConfigDoc, "updatedBy" | "updatedAt">;
  announcements: PlatformAnnouncement[];
  onConfigUpdated: (cfg: Omit<PlatformConfigDoc, "updatedBy" | "updatedAt">) => void;
  onRefresh: () => Promise<void>;
}

export const AdminControlsTab: React.FC<Props> = ({
  config,
  announcements,
  onConfigUpdated,
  onRefresh,
}) => {
  const { notify, confirm } = useNotification();
  const [draft, setDraft] = useState(config);
  const [savingCfg, setSavingCfg] = useState(false);

  const [annTitle, setAnnTitle] = useState("");
  const [annMessage, setAnnMessage] = useState("");
  const [annKind, setAnnKind] = useState<AnnouncementKind>("info");
  const [creatingAnn, setCreatingAnn] = useState(false);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  const handleSaveControls = async () => {
    setSavingCfg(true);
    try {
      const updated = await patchRuntimeConfigApi({
        requestsPerMinute: draft.requestsPerMinute,
        aiRequestsPerMinute: draft.aiRequestsPerMinute,
        maintenanceMode: draft.maintenanceMode,
        maintenanceMessage: draft.maintenanceMessage,
        enabledTools: draft.enabledTools,
      });
      await savePlatformConfigDoc(updated);
      onConfigUpdated(updated);
      notify("Saved feature availability, rate limits, and maintenance settings.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save platform controls.", "error");
    } finally {
      setSavingCfg(false);
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annMessage.trim()) {
      notify("Enter both announcement title and message.", "error");
      return;
    }
    setCreatingAnn(true);
    try {
      await createAnnouncement({
        title: annTitle.trim(),
        message: annMessage.trim(),
        kind: annKind,
        active: true,
      });
      setAnnTitle("");
      setAnnMessage("");
      notify("Announcement published to workspace.", "success");
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not publish announcement.", "error");
    } finally {
      setCreatingAnn(false);
    }
  };

  const handleDeleteAnnouncement = async (a: PlatformAnnouncement) => {
    const ok = await confirm({
      title: `Delete "${a.title}"?`,
      description: "This removes the announcement banner from all user workspaces.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteAnnouncement(a.id, a.title);
      notify("Announcement deleted.", "success");
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not delete announcement.", "error");
    }
  };

  const studioKeys = Object.keys(STUDIO_META) as StudioId[];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      {/* Feature Availability, Maintenance & Rate Limits */}
      <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-5 text-xs">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold text-[#0B132B]">Academic Tools & Rate Limits</h3>
        </div>

        <div className="space-y-2.5">
          <p className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
            Feature Availability
          </p>
          {studioKeys.map((id) => (
            <label
              key={id}
              className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-slate-100 hover:bg-slate-50 cursor-pointer"
            >
              <div>
                <p className="font-semibold text-[#0B132B]">{STUDIO_META[id].label}</p>
                <p className="text-[11px] text-slate-500">{STUDIO_META[id].shortLabel} module access</p>
              </div>
              <input
                type="checkbox"
                checked={draft.enabledTools[id]}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    enabledTools: { ...draft.enabledTools, [id]: e.target.checked },
                  })
                }
                className="w-4 h-4 accent-[#2563EB]"
              />
            </label>
          ))}
        </div>

        <div className="pt-4 border-t border-slate-100 grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-[11px] font-medium text-slate-600">Global Req / Min</span>
            <input
              type="number"
              min={10}
              max={5000}
              value={draft.requestsPerMinute}
              onChange={(e) =>
                setDraft({ ...draft, requestsPerMinute: Number(e.target.value) || 120 })
              }
              className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-slate-600">AI Req / Min</span>
            <input
              type="number"
              min={1}
              max={1000}
              value={draft.aiRequestsPerMinute}
              onChange={(e) =>
                setDraft({ ...draft, aiRequestsPerMinute: Number(e.target.value) || 30 })
              }
              className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
            />
          </label>
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-2.5">
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <p className="font-semibold text-[#0B132B]">Maintenance Mode</p>
              <p className="text-[11px] text-slate-500">
                Pauses student AI requests (admins retain full console access)
              </p>
            </div>
            <input
              type="checkbox"
              checked={draft.maintenanceMode}
              onChange={(e) => setDraft({ ...draft, maintenanceMode: e.target.checked })}
              className="w-4 h-4 accent-amber-600"
            />
          </label>
          <input
            type="text"
            value={draft.maintenanceMessage}
            onChange={(e) => setDraft({ ...draft, maintenanceMessage: e.target.value })}
            placeholder="Optional maintenance banner message..."
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>

        <button
          type="button"
          disabled={savingCfg}
          onClick={handleSaveControls}
          className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg disabled:opacity-60"
        >
          {savingCfg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          Save & Enforce Settings
        </button>
      </section>

      {/* Platform Announcements Manager */}
      <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-4 text-xs">
        <div className="flex items-center gap-2">
          <Megaphone className="w-4 h-4 text-[#6D28D9]" />
          <h3 className="text-sm font-bold text-[#0B132B]">Platform Announcements</h3>
        </div>

        <form onSubmit={handleCreateAnnouncement} className="space-y-2.5 pb-4 border-b border-slate-100">
          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Announcement title"
              className="col-span-2 px-3 py-2 border border-slate-200 rounded-lg"
            />
            <select
              value={annKind}
              onChange={(e) => setAnnKind(e.target.value as AnnouncementKind)}
              className="px-2.5 py-2 bg-white border border-slate-200 rounded-lg"
            >
              <option value="info">Info</option>
              <option value="feature">Feature</option>
              <option value="warning">Warning</option>
              <option value="maintenance">Maintenance</option>
            </select>
          </div>
          <textarea
            rows={3}
            value={annMessage}
            onChange={(e) => setAnnMessage(e.target.value)}
            placeholder="Write a clear message displayed to signed-in scholars..."
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
          <button
            type="submit"
            disabled={creatingAnn}
            className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg disabled:opacity-60"
          >
            {creatingAnn ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            Publish Announcement
          </button>
        </form>

        <div className="space-y-2.5 max-h-[380px] overflow-y-auto">
          {announcements.length === 0 ? (
            <p className="py-8 text-center text-slate-400">No announcements created yet.</p>
          ) : (
            announcements.map((a) => (
              <div key={a.id} className="rounded-lg border border-slate-200 p-3.5 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#0B132B]">{a.title}</p>
                    <p className="text-[10px] text-slate-400 uppercase font-semibold">
                      {a.kind} · {a.active ? "Published" : "Paused"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await toggleAnnouncementActive(a.id, !a.active, a.title);
                        await onRefresh();
                      }}
                      className="px-2 py-1 text-[11px] font-medium text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded"
                    >
                      {a.active ? "Pause" : "Publish"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAnnouncement(a)}
                      className="p-1 text-slate-400 hover:text-rose-600 rounded"
                      aria-label={`Delete ${a.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-slate-600 leading-relaxed">{a.message}</p>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
