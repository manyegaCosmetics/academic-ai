import React, { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useNotification } from "../../contexts/NotificationContext";
import { formatReadableFirestoreError } from "../../lib/firebase";
import {
  ACADEMIC_LEVELS,
  AcademicLevel,
  CITATION_STYLES,
  CitationStyle,
  MatlabStyle,
  ResponseDepth,
  STUDIO_META,
  StudioId,
} from "../../types/academic";

export const SettingsView: React.FC = () => {
  const { profile, settings, saveProfileChanges, saveSettingsChanges, sendPasswordRecovery } =
    useAuth();
  const { notify } = useNotification();

  const [displayName, setDisplayName] = useState("");
  const [institution, setInstitution] = useState("");
  const [department, setDepartment] = useState("");
  const [academicLevel, setAcademicLevel] = useState<AcademicLevel>("Undergraduate");
  const [preferredCitation, setPreferredCitation] = useState<CitationStyle>("APA 7");
  const [bio, setBio] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const [defaultStudio, setDefaultStudio] = useState<StudioId>("assignment");
  const [defaultCitation, setDefaultCitation] = useState<CitationStyle>("APA 7");
  const [matlabStyle, setMatlabStyle] = useState<MatlabStyle>("commented");
  const [responseDepth, setResponseDepth] = useState<ResponseDepth>("balanced");
  const [autoSaveConversations, setAutoSaveConversations] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || "");
      setInstitution(profile.institution || "");
      setDepartment(profile.department || "");
      setAcademicLevel(profile.academicLevel || "Undergraduate");
      setPreferredCitation(profile.preferredCitation || "APA 7");
      setBio(profile.bio || "");
    }
  }, [profile]);

  useEffect(() => {
    if (settings) {
      setDefaultStudio(settings.defaultStudio || "assignment");
      setDefaultCitation(settings.defaultCitation || "APA 7");
      setMatlabStyle(settings.matlabStyle || "commented");
      setResponseDepth(settings.responseDepth || "balanced");
      setAutoSaveConversations(settings.autoSaveConversations ?? true);
    }
  }, [settings]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await saveProfileChanges({
        displayName,
        institution,
        department,
        academicLevel,
        preferredCitation,
        bio,
      });
      notify("Academic profile saved.", "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await saveSettingsChanges({
        defaultStudio,
        defaultCitation,
        matlabStyle,
        responseDepth,
        autoSaveConversations,
      });
      notify("Workspace preferences saved.", "success");
    } catch (err) {
      notify(formatReadableFirestoreError(err), "error");
    } finally {
      setSavingSettings(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!profile?.email) return;
    setSendingReset(true);
    try {
      await sendPasswordRecovery(profile.email);
      notify(`Password recovery email sent to ${profile.email}.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not send recovery email.", "error");
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div className="pb-5 border-b border-slate-200">
        <h1 className="text-2xl font-bold text-[#0B132B] tracking-tight">Settings &amp; Profile</h1>
        <p className="mt-1 text-sm text-slate-600">
          Update your academic profile, default citation formats, and studio preferences.
        </p>
      </div>

      {/* Academic Profile Form */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-xl bg-white border border-slate-200 p-6 space-y-5"
      >
        <div>
          <h2 className="text-base font-bold text-[#0B132B]">Academic Profile</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Synced privately to your account ({profile?.email || "—"}).
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Academic Level
            </label>
            <select
              value={academicLevel}
              onChange={(e) => setAcademicLevel(e.target.value as AcademicLevel)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {ACADEMIC_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Institution</label>
            <input
              type="text"
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              placeholder="e.g., University of Nairobi"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="e.g., Electrical Engineering"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Short Research Bio / Focus
          </label>
          <textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Describe your research focus, coursework, or thesis topic..."
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg disabled:opacity-60"
          >
            {savingProfile ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Profile
          </button>
        </div>
      </form>

      {/* Studio Preferences */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-xl bg-white border border-slate-200 p-6 space-y-5"
      >
        <div>
          <h2 className="text-base font-bold text-[#0B132B]">Studio Preferences</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Applied automatically across Assignment Helper, MATLAB AI Lab, Research, and Writing.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Default Studio on Launch
            </label>
            <select
              value={defaultStudio}
              onChange={(e) => setDefaultStudio(e.target.value as StudioId)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {(Object.keys(STUDIO_META) as StudioId[]).map((s) => (
                <option key={s} value={s}>
                  {STUDIO_META[s].label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Default Citation Style
            </label>
            <select
              value={defaultCitation}
              onChange={(e) => setDefaultCitation(e.target.value as CitationStyle)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {CITATION_STYLES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              MATLAB Coding Style
            </label>
            <select
              value={matlabStyle}
              onChange={(e) => setMatlabStyle(e.target.value as MatlabStyle)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="commented">Heavily Commented</option>
              <option value="vectorized">Vectorized &amp; Fast</option>
              <option value="educational">Educational Step-by-Step</option>
              <option value="compact">Compact Production</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Default Response Depth
            </label>
            <select
              value={responseDepth}
              onChange={(e) => setResponseDepth(e.target.value as ResponseDepth)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="concise">Concise</option>
              <option value="balanced">Balanced</option>
              <option value="comprehensive">Comprehensive</option>
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={autoSaveConversations}
            onChange={(e) => setAutoSaveConversations(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-[#2563EB]"
          />
          <span>Automatically save studio conversations to History</span>
        </label>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg disabled:opacity-60"
          >
            {savingSettings ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Preferences
          </button>
        </div>
      </form>

      {/* Account Security */}
      <div className="rounded-xl bg-white border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0B132B]">Account Security</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Send a password recovery link to your registered email address (for email/password
            accounts).
          </p>
        </div>
        <button
          type="button"
          disabled={sendingReset}
          onClick={handlePasswordReset}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-[#0B132B] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
        >
          {sendingReset && <Loader2 className="w-4 h-4 animate-spin" />}
          Send Password Reset Email
        </button>
      </div>
    </div>
  );
};
