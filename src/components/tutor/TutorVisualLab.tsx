import React, { useMemo, useState } from "react";
import { Download, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { saveAs } from "file-saver";
import { generateTutorVisual } from "../../lib/tutorApi";
import { useNotification } from "../../contexts/NotificationContext";

interface Props {
  topic: string;
  discipline: string;
  visualSvg: string;
  visualCaption: string;
  onVisualUpdated: (svg: string, caption: string) => Promise<void>;
}

const VISUAL_TYPES: {
  id:
    | "math_graph"
    | "scientific_diagram"
    | "engineering_illustration"
    | "flowchart"
    | "conceptual_model";
  label: string;
  hint: string;
}[] = [
  { id: "conceptual_model", label: "Concept Model", hint: "Hierarchy & construct links" },
  { id: "math_graph", label: "Math Graph", hint: "Labeled curves, axes & intercepts" },
  { id: "scientific_diagram", label: "Scientific Diagram", hint: "Mechanism or cycle view" },
  { id: "engineering_illustration", label: "Engineering Schematic", hint: "Block / circuit / free-body" },
  { id: "flowchart", label: "Process Flowchart", hint: "Step-by-step decision logic" },
];

export const TutorVisualLab: React.FC<Props> = ({
  topic,
  discipline,
  visualSvg,
  visualCaption,
  onVisualUpdated,
}) => {
  const { notify } = useNotification();
  const [visualType, setVisualType] = useState<typeof VISUAL_TYPES[number]["id"]>("conceptual_model");
  const [customPrompt, setCustomPrompt] = useState("");
  const [busy, setBusy] = useState(false);

  // Render sanitized SVG safely through an image data URI (zero raw HTML injection)
  const svgDataUri = useMemo(() => {
    if (!visualSvg || !visualSvg.trim()) return "";
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(visualSvg)}`;
  }, [visualSvg]);

  const handleGenerate = async () => {
    if (!topic.trim()) {
      notify("Enter a topic or generate a lesson first.", "info");
      return;
    }
    setBusy(true);
    try {
      const res = await generateTutorVisual({
        topic,
        discipline,
        visualType,
        customPrompt: customPrompt.trim() || undefined,
      });
      await onVisualUpdated(res.visualSvg, res.visualCaption);
      notify("Visual diagram updated.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not generate visual.", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = () => {
    if (!visualSvg) return;
    const blob = new Blob([visualSvg], { type: "image/svg+xml;charset=utf-8" });
    saveAs(blob, `${topic.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 48) || "diagram"}.svg`);
  };

  return (
    <div className="space-y-5">
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B132B]">Visual Learning Studio</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Generate clean mathematical graphs, scientific diagrams, engineering schematics,
              flowcharts, and conceptual models.
            </p>
          </div>
          {visualSvg && (
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              Download SVG
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {VISUAL_TYPES.map((vt) => {
            const active = visualType === vt.id;
            return (
              <button
                key={vt.id}
                type="button"
                onClick={() => setVisualType(vt.id)}
                className={`text-left p-2.5 rounded-lg border transition-colors ${
                  active
                    ? "bg-[#0B132B] text-white border-[#0B132B]"
                    : "bg-white text-[#0B132B] border-slate-200 hover:bg-slate-50"
                }`}
              >
                <p className="text-xs font-bold">{vt.label}</p>
                <p className={`text-[10px] mt-0.5 ${active ? "text-slate-300" : "text-slate-500"}`}>
                  {vt.hint}
                </p>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            placeholder="Optional focus (e.g., highlight damping regimes ζ < 1, ζ = 1, ζ > 1 or label force vectors)..."
            className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
          />
          <button
            type="button"
            disabled={busy}
            onClick={handleGenerate}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-60 shrink-0"
          >
            {busy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : visualSvg ? (
              <RefreshCw className="w-3.5 h-3.5" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {visualSvg ? "Regenerate Visual" : "Generate Visual"}
          </button>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col items-center justify-center min-h-[360px]">
        {busy ? (
          <div className="flex flex-col items-center gap-2 text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-[#2563EB]" />
            <p className="text-xs">Rendering labeled educational diagram...</p>
          </div>
        ) : svgDataUri ? (
          <div className="w-full max-w-3xl space-y-3">
            <div className="border border-slate-200 rounded-lg overflow-hidden bg-white p-2">
              <img
                src={svgDataUri}
                alt={visualCaption || `Educational diagram for ${topic}`}
                className="w-full h-auto block"
              />
            </div>
            {visualCaption && (
              <p className="text-xs text-slate-600 text-center leading-relaxed">{visualCaption}</p>
            )}
          </div>
        ) : (
          <div className="text-center text-xs text-slate-400 max-w-sm">
            Generate a lesson or choose a visual style above to create a labeled mathematical
            graph, scientific diagram, engineering illustration, flowchart, or conceptual model.
          </div>
        )}
      </section>
    </div>
  );
};
