import React from "react";
import { HardDrive, Lock } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PlatformStorageStats } from "../../types/admin";

interface Props {
  storage: PlatformStorageStats | null;
}

export const AdminStorageTab: React.FC<Props> = ({ storage }) => {
  if (!storage) {
    return (
      <div className="rounded-xl bg-white border border-slate-200 p-10 text-center text-xs text-slate-500">
        Loading platform storage statistics...
      </div>
    );
  }

  const totalMb = storage.totalFileBytes / (1024 * 1024);

  const moduleData = [
    { name: "Projects", count: storage.counts.projects },
    { name: "Assignments", count: storage.counts.assignments },
    { name: "MATLAB", count: storage.counts.matlabProjects },
    { name: "Research", count: storage.counts.researchProjects },
    { name: "AI Lessons", count: storage.counts.tutorSessions },
    { name: "Data Lab", count: storage.counts.dataProjects },
    { name: "Writing", count: storage.counts.writingDocuments },
    { name: "Chats", count: storage.counts.conversations },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-4 py-3 flex items-center gap-3 text-xs text-slate-600">
        <Lock className="w-4 h-4 text-emerald-700 shrink-0" />
        <span>
          <strong>Privacy Guarantee:</strong> Document storage metrics aggregate counts and byte
          sizes only. Private student file contents, essays, datasets, and code are never read or
          displayed in the Admin Console.
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        {[
          { label: "Saved Documents", value: storage.counts.files },
          { label: "Total Storage Used", value: `${totalMb.toFixed(2)} MB` },
          { label: "Academic Projects", value: storage.counts.projects },
          { label: "Conversations", value: storage.counts.conversations },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl bg-white border border-slate-200 p-4">
            <p className="text-[11px] font-medium text-slate-500">{kpi.label}</p>
            <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#0B132B]">
              {kpi.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl bg-white border border-slate-200 p-5">
          <h3 className="text-sm font-bold text-[#0B132B]">Project Statistics by Studio</h3>
          <p className="text-[11px] text-slate-500 mb-4">Aggregate Firestore document counts</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={moduleData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#64748B" }} />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" name="Items" fill="#0B132B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-5">
          <h3 className="text-sm font-bold text-[#0B132B] flex items-center gap-2 mb-4">
            <HardDrive className="w-4 h-4 text-[#2563EB]" />
            Storage Breakdown by File Type
          </h3>
          {storage.fileTypeBreakdown.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-400">No files saved yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {storage.fileTypeBreakdown
                .slice()
                .sort((a, b) => b.bytes - a.bytes)
                .map((row) => (
                  <div key={row.fileType} className="py-2.5 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-[#0B132B] uppercase">{row.fileType}</p>
                      <p className="text-[11px] text-slate-400 tabular-nums">{row.count} file(s)</p>
                    </div>
                    <span className="font-mono font-semibold text-slate-700 tabular-nums">
                      {(row.bytes / 1024).toFixed(1)} KB
                    </span>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
