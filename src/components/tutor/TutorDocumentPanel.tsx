import React, { useRef, useState } from "react";
import { BookOpen, FileUp, Loader2, Sparkles, ClipboardCheck, Layers } from "lucide-react";
import { TutorChapterOutline, TutorSourceFileType } from "../../types/tutor";
import { prepareUploadedDocument } from "../../lib/documentParser";
import { extractStudyDocument } from "../../lib/tutorApi";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  sourceFileName: string;
  documentText: string;
  chapters: TutorChapterOutline[];
  activeChapterId: string | null;
  onSelectChapter: (chapter: TutorChapterOutline | null) => void;
  onDocumentUploaded: (payload: {
    fileName: string;
    fileType: TutorSourceFileType;
    suggestedTitle: string;
    suggestedDiscipline: string;
    extractedText: string;
    chapters: TutorChapterOutline[];
  }) => Promise<void>;
  onStudyChapter: (chapter: TutorChapterOutline) => void;
  onGenerateQuizFromDoc: (chapter?: TutorChapterOutline) => void;
}

export const TutorDocumentPanel: React.FC<Props> = ({
  sourceFileName,
  documentText,
  chapters,
  activeChapterId,
  onSelectChapter,
  onDocumentUploaded,
  onStudyChapter,
  onGenerateQuizFromDoc,
}) => {
  const { notify } = useNotification();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleFile = async (file: File) => {
    setUploading(true);
    try {
      const prepared = await prepareUploadedDocument(file);
      const extracted = await extractStudyDocument({
        fileName: prepared.fileName,
        text: prepared.text,
        fileData: prepared.fileData,
        mimeType: prepared.mimeType,
      });
      await onDocumentUploaded({
        fileName: prepared.fileName,
        fileType: prepared.sourceFileType as TutorSourceFileType,
        suggestedTitle: extracted.suggestedTitle,
        suggestedDiscipline: extracted.suggestedDiscipline,
        extractedText: extracted.extractedText,
        chapters: extracted.chapters,
      });
      notify(
        `Processed "${prepared.fileName}" — detected ${extracted.chapters.length} study sections.`,
        "success"
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not process document.", "error");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const activeChapter = chapters.find((c) => c.id === activeChapterId) || null;

  return (
    <div className="space-y-5">
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0B132B]">
            Document-Grounded Study Materials
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload textbooks, lecture notes, PDFs, DOCX files, slides, or images. Ask questions
            linked to exact page numbers, study chapters individually, or generate quizzes straight
            from the material.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.docx,.txt,.md,.tex,.png,.jpg,.jpeg,.webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg disabled:opacity-60"
          >
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileUp className="w-4 h-4" />
            )}
            {uploading ? "Extracting Pages & Chapters..." : "Upload Study Material"}
          </button>
          {documentText && (
            <button
              type="button"
              onClick={() => onGenerateQuizFromDoc(activeChapter || undefined)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg"
            >
              <ClipboardCheck className="w-4 h-4" />
              Generate Quiz & Flashcards
            </button>
          )}
        </div>
      </section>

      {!documentText ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-12 text-center space-y-2">
          <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-[#0B132B]">No study material uploaded yet</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Upload a PDF textbook chapter, lecture notes (.docx/.md/.txt), or worksheet photo to
            unlock chapter-by-chapter tutoring and page-cited follow-up answers.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Chapter / Section Outline */}
          <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="pb-2 border-b border-slate-100">
              <p className="text-xs font-bold text-[#0B132B] truncate" title={sourceFileName}>
                {sourceFileName || "Uploaded Document"}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                {chapters.length} detected sections • {documentText.length.toLocaleString()} chars
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectChapter(null)}
              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                !activeChapterId
                  ? "bg-[#0B132B] text-white"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              Full Document Overview
            </button>
            <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
              {chapters.map((ch) => {
                const selected = activeChapterId === ch.id;
                return (
                  <div
                    key={ch.id}
                    className={`rounded-lg border p-2.5 transition-colors ${
                      selected
                        ? "bg-blue-50 border-[#2563EB]"
                        : "bg-white border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectChapter(ch)}
                      className="w-full text-left"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-[#2563EB]">{ch.label}</span>
                        <span className="text-slate-400 font-mono">{ch.pageRef}</span>
                      </div>
                      <p className="text-xs font-semibold text-[#0B132B] mt-0.5 leading-snug">
                        {ch.title}
                      </p>
                    </button>
                    <div className="flex items-center gap-2 mt-2">
                      <button
                        type="button"
                        onClick={() => onStudyChapter(ch)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded"
                      >
                        <Sparkles className="w-3 h-3" />
                        Teach Chapter
                      </button>
                      <button
                        type="button"
                        onClick={() => onGenerateQuizFromDoc(ch)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#2563EB] hover:bg-blue-100 rounded"
                      >
                        <Layers className="w-3 h-3" />
                        Quiz
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Extracted Content Viewer */}
          <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-[#0B132B]">
                  {activeChapter ? `${activeChapter.label}: ${activeChapter.title}` : "Extracted Page-Tagged Text"}
                </h3>
                {activeChapter && (
                  <p className="text-[11px] text-slate-500 font-mono">
                    Source Reference: {activeChapter.pageRef}
                  </p>
                )}
              </div>
              {activeChapter && (
                <button
                  type="button"
                  onClick={() => onStudyChapter(activeChapter)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Build Lesson from This Chapter
                </button>
              )}
            </div>
            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700 max-h-[500px] overflow-y-auto pr-2">
              {activeChapter ? activeChapter.excerpt || documentText : documentText}
            </pre>
          </section>
        </div>
      )}
    </div>
  );
};
