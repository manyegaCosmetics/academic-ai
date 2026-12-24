export type PlotSeriesType =
  | "line"
  | "scatter"
  | "bar"
  | "stem"
  | "semilogy"
  | "loglog"
  | "hist"
  | "heatmap";

export interface PlotSeries {
  type: PlotSeriesType;
  x: number[];
  y: number[];
  z?: number[][]; // for surf/mesh/contour heatmap
  color: string;
  label?: string;
  lineWidth?: number;
  style?: "solid" | "dashed" | "dotted" | "none";
  marker?: "none" | "o" | "x" | "+" | "s";
}

export interface AxesState {
  row: number;
  col: number;
  rows: number;
  cols: number;
  series: PlotSeries[];
  title: string;
  xlabel: string;
  ylabel: string;
  legend: string[];
  grid: boolean;
  hold: boolean;
  xlim?: [number, number];
  ylim?: [number, number];
  colorIndex: number;
}

export interface FigureState {
  id: string;
  title: string;
  rows: number;
  cols: number;
  axesMap: Map<number, AxesState>;
  activeAxesIndex: number;
}

const PALETTE = [
  "#2563EB", // royal blue
  "#7C3AED", // academic violet
  "#059669", // emerald
  "#D97706", // amber
  "#DC2626", // crimson
  "#0891B2", // cyan
  "#475569", // slate
];

export function nextPlotColor(ax: AxesState): string {
  const c = PALETTE[ax.colorIndex % PALETTE.length];
  ax.colorIndex += 1;
  return c;
}

export function createAxesState(rows = 1, cols = 1, index = 1): AxesState {
  const idx0 = Math.max(0, index - 1);
  return {
    row: Math.floor(idx0 / cols),
    col: idx0 % cols,
    rows,
    cols,
    series: [],
    title: "",
    xlabel: "",
    ylabel: "",
    legend: [],
    grid: false,
    hold: false,
    colorIndex: 0,
  };
}

export function createFigureState(num: number): FigureState {
  const axesMap = new Map<number, AxesState>();
  axesMap.set(1, createAxesState(1, 1, 1));
  return {
    id: `fig_${num}`,
    title: `Figure ${num}`,
    rows: 1,
    cols: 1,
    axesMap,
    activeAxesIndex: 1,
  };
}

function escapeXml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatTick(val: number): string {
  if (!Number.isFinite(val)) return "";
  if (Math.abs(val) === 0) return "0";
  const abs = Math.abs(val);
  if (abs >= 1e4 || abs < 1e-3) {
    return val.toExponential(2);
  }
  if (abs >= 100) return val.toFixed(0);
  if (abs >= 10) return val.toFixed(1).replace(/\.0$/, "");
  return Number(val.toPrecision(4)).toString();
}

function niceTicks(min: number, max: number, targetCount = 6): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) {
    const pad = Math.abs(min) * 0.5 || 1;
    min -= pad;
    max += pad;
  }
  const range = max - min;
  const roughStep = range / Math.max(2, targetCount - 1);
  const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const norm = roughStep / mag;
  let niceNorm = 1;
  if (norm <= 1.5) niceNorm = 1;
  else if (norm <= 3) niceNorm = 2;
  else if (norm <= 7) niceNorm = 5;
  else niceNorm = 10;
  const step = niceNorm * mag;
  const start = Math.ceil(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 1e-9; v += step) {
    ticks.push(Math.abs(v) < step * 1e-10 ? 0 : v);
    if (ticks.length > 16) break;
  }
  if (ticks.length < 2) return [min, max];
  return ticks;
}

function heatmapColor(t: number): string {
  // Viridis-inspired clean scientific ramp (deep navy -> teal -> emerald -> gold)
  const c = Math.max(0, Math.min(1, t));
  const stops: [number, number, number][] = [
    [15, 23, 82],
    [37, 99, 185],
    [16, 155, 148],
    [110, 195, 92],
    [245, 208, 45],
  ];
  const scaled = c * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const f = scaled - idx;
  const a = stops[idx];
  const b = stops[idx + 1];
  const r = Math.round(a[0] + (b[0] - a[0]) * f);
  const g = Math.round(a[1] + (b[1] - a[1]) * f);
  const bl = Math.round(a[2] + (b[2] - a[2]) * f);
  return `rgb(${r},${g},${bl})`;
}

function renderAxesSvg(
  ax: AxesState,
  x0: number,
  y0: number,
  width: number,
  height: number,
  clipId: string
): string {
  const padL = 62;
  const padR = 22;
  const padT = ax.title ? 34 : 20;
  const padB = ax.xlabel ? 46 : 32;
  const pw = Math.max(80, width - padL - padR);
  const ph = Math.max(60, height - padT - padB);
  const px = x0 + padL;
  const py = y0 + padT;

  const isLogX = ax.series.some((s) => s.type === "loglog");
  const isLogY = ax.series.some((s) => s.type === "semilogy" || s.type === "loglog");
  const hasHeatmap = ax.series.some((s) => s.type === "heatmap" && s.z && s.z.length > 0);

  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;

  const safeLog = (v: number) => (v > 0 && Number.isFinite(v) ? Math.log10(v) : NaN);

  for (const s of ax.series) {
    if (s.type === "heatmap" && s.z) {
      const zRows = s.z.length;
      const zCols = s.z[0]?.length || 0;
      const xs = s.x.length === zCols ? s.x : Array.from({ length: zCols }, (_, i) => i + 1);
      const ys = s.y.length === zRows ? s.y : Array.from({ length: zRows }, (_, i) => i + 1);
      xs.forEach((v) => {
        if (Number.isFinite(v)) {
          xMin = Math.min(xMin, v);
          xMax = Math.max(xMax, v);
        }
      });
      ys.forEach((v) => {
        if (Number.isFinite(v)) {
          yMin = Math.min(yMin, v);
          yMax = Math.max(yMax, v);
        }
      });
      continue;
    }

    const len = Math.min(s.x.length, s.y.length);
    for (let i = 0; i < len; i++) {
      const xv = isLogX ? safeLog(s.x[i]) : s.x[i];
      const yv = isLogY ? safeLog(s.y[i]) : s.y[i];
      if (Number.isFinite(xv) && Number.isFinite(yv)) {
        xMin = Math.min(xMin, xv);
        xMax = Math.max(xMax, xv);
        yMin = Math.min(yMin, yv);
        yMax = Math.max(yMax, yv);
      }
    }
    if (s.type === "bar" || s.type === "hist" || s.type === "stem") {
      yMin = Math.min(yMin, 0);
      yMax = Math.max(yMax, 0);
    }
  }

  if (!Number.isFinite(xMin) || !Number.isFinite(xMax)) {
    xMin = 0;
    xMax = 1;
  }
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
    yMin = 0;
    yMax = 1;
  }
  if (xMin === xMax) {
    xMin -= 1;
    xMax += 1;
  }
  if (yMin === yMax) {
    yMin -= 1;
    yMax += 1;
  }

  if (ax.xlim) {
    xMin = isLogX ? safeLog(ax.xlim[0]) : ax.xlim[0];
    xMax = isLogX ? safeLog(ax.xlim[1]) : ax.xlim[1];
  }
  if (ax.ylim) {
    yMin = isLogY ? safeLog(ax.ylim[0]) : ax.ylim[0];
    yMax = isLogY ? safeLog(ax.ylim[1]) : ax.ylim[1];
  } else if (!hasHeatmap) {
    const pad = (yMax - yMin) * 0.07;
    if (!ax.series.some((s) => s.type === "bar" || s.type === "hist") || yMin < 0) {
      yMin -= pad;
    }
    yMax += pad;
  }

  const mapX = (val: number) => px + ((val - xMin) / (xMax - xMin)) * pw;
  const mapY = (val: number) => py + ph - ((val - yMin) / (yMax - yMin)) * ph;

  const xTicks = niceTicks(xMin, xMax, 6);
  const yTicks = niceTicks(yMin, yMax, 6);

  const parts: string[] = [];

  // Plot frame background
  parts.push(`<rect x="${px}" y="${py}" width="${pw}" height="${ph}" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1"/>`);

  // Grid & ticks
  for (const xt of xTicks) {
    const sx = mapX(xt);
    if (ax.grid) {
      parts.push(`<line x1="${sx}" y1="${py}" x2="${sx}" y2="${py + ph}" stroke="#E2E8F0" stroke-width="1" stroke-dasharray="3 3"/>`);
    }
    parts.push(`<line x1="${sx}" y1="${py + ph}" x2="${sx}" y2="${py + ph + 5}" stroke="#475569" stroke-width="1"/>`);
    const label = isLogX ? `1e${Math.round(xt)}` : formatTick(xt);
    parts.push(`<text x="${sx}" y="${py + ph + 17}" text-anchor="middle" font-size="10.5" fill="#475569">${escapeXml(label)}</text>`);
  }

  for (const yt of yTicks) {
    const sy = mapY(yt);
    if (ax.grid) {
      parts.push(`<line x1="${px}" y1="${sy}" x2="${px + pw}" y2="${sy}" stroke="#E2E8F0" stroke-width="1" stroke-dasharray="3 3"/>`);
    }
    parts.push(`<line x1="${px - 5}" y1="${sy}" x2="${px}" y2="${sy}" stroke="#475569" stroke-width="1"/>`);
    const label = isLogY ? `1e${Math.round(yt)}` : formatTick(yt);
    parts.push(`<text x="${px - 9}" y="${sy + 3.5}" text-anchor="end" font-size="10.5" fill="#475569">${escapeXml(label)}</text>`);
  }

  // Clipped data layer
  parts.push(`<defs><clipPath id="${clipId}"><rect x="${px}" y="${py}" width="${pw}" height="${ph}"/></clipPath></defs>`);
  parts.push(`<g clip-path="url(#${clipId})">`);

  for (const s of ax.series) {
    if (s.type === "heatmap" && s.z && s.z.length > 0) {
      const zRows = s.z.length;
      const zCols = s.z[0]?.length || 1;
      let zMin = Infinity;
      let zMax = -Infinity;
      for (const row of s.z) {
        for (const v of row) {
          if (Number.isFinite(v)) {
            zMin = Math.min(zMin, v);
            zMax = Math.max(zMax, v);
          }
        }
      }
      const zSpan = zMax - zMin || 1;
      const cw = pw / zCols;
      const ch = ph / zRows;
      for (let r = 0; r < zRows; r++) {
        for (let c = 0; c < zCols; c++) {
          const val = s.z[r][c];
          const t = Number.isFinite(val) ? (val - zMin) / zSpan : 0;
          const rx = px + c * cw;
          const ry = py + ph - (r + 1) * ch;
          parts.push(`<rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${(cw + 0.5).toFixed(1)}" height="${(ch + 0.5).toFixed(1)}" fill="${heatmapColor(t)}"/>`);
        }
      }
      continue;
    }

    const len = Math.min(s.x.length, s.y.length);
    if (len === 0) continue;

    if (s.type === "bar" || s.type === "hist") {
      const gap = s.type === "hist" ? 0.5 : 0.25;
      const step = len > 1 ? Math.abs(s.x[1] - s.x[0]) : 1;
      const barW = Math.max(2, (pw / Math.max(1, (xMax - xMin) / (step || 1))) * (1 - gap));
      const baseY = mapY(0);
      for (let i = 0; i < len; i++) {
        const cx = mapX(s.x[i]);
        const cy = mapY(s.y[i]);
        const top = Math.min(cy, baseY);
        const h = Math.max(0.5, Math.abs(baseY - cy));
        parts.push(`<rect x="${(cx - barW / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" fill="${s.color}" fill-opacity="0.82" stroke="${s.color}" stroke-width="0.6"/>`);
      }
      continue;
    }

    if (s.type === "stem") {
      const baseY = mapY(0);
      const stride = Math.max(1, Math.floor(len / 200));
      for (let i = 0; i < len; i += stride) {
        const cx = mapX(s.x[i]);
        const cy = mapY(s.y[i]);
        parts.push(`<line x1="${cx.toFixed(1)}" y1="${baseY.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${cy.toFixed(1)}" stroke="${s.color}" stroke-width="1.4"/>`);
        parts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3" fill="#FFFFFF" stroke="${s.color}" stroke-width="1.6"/>`);
      }
      continue;
    }

    if (s.type === "scatter" || s.style === "none") {
      const stride = Math.max(1, Math.floor(len / 600));
      for (let i = 0; i < len; i += stride) {
        const xv = isLogX ? safeLog(s.x[i]) : s.x[i];
        const yv = isLogY ? safeLog(s.y[i]) : s.y[i];
        if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
        parts.push(`<circle cx="${mapX(xv).toFixed(1)}" cy="${mapY(yv).toFixed(1)}" r="3.2" fill="${s.color}" fill-opacity="0.8"/>`);
      }
      continue;
    }

    // Line / semilogy / loglog
    const dParts: string[] = [];
    let penDown = false;
    const stride = Math.max(1, Math.floor(len / 1200));
    for (let i = 0; i < len; i += stride) {
      const xv = isLogX ? safeLog(s.x[i]) : s.x[i];
      const yv = isLogY ? safeLog(s.y[i]) : s.y[i];
      if (!Number.isFinite(xv) || !Number.isFinite(yv)) {
        penDown = false;
        continue;
      }
      dParts.push(`${penDown ? "L" : "M"}${mapX(xv).toFixed(2)},${mapY(yv).toFixed(2)}`);
      penDown = true;
    }
    if (dParts.length > 0) {
      const dash =
        s.style === "dashed"
          ? ' stroke-dasharray="7 4"'
          : s.style === "dotted"
          ? ' stroke-dasharray="2 3"'
          : "";
      parts.push(`<path d="${dParts.join(" ")}" fill="none" stroke="${s.color}" stroke-width="${s.lineWidth || 2}" stroke-linejoin="round" stroke-linecap="round"${dash}/>`);
    }
  }

  parts.push(`</g>`);

  // Axes outer border
  parts.push(`<rect x="${px}" y="${py}" width="${pw}" height="${ph}" fill="none" stroke="#334155" stroke-width="1.2"/>`);

  // Title & axis labels
  if (ax.title) {
    parts.push(`<text x="${px + pw / 2}" y="${y0 + 21}" text-anchor="middle" font-size="13.5" font-weight="700" fill="#0B132B">${escapeXml(ax.title)}</text>`);
  }
  if (ax.xlabel) {
    parts.push(`<text x="${px + pw / 2}" y="${py + ph + 36}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#1E293B">${escapeXml(ax.xlabel)}</text>`);
  }
  if (ax.ylabel) {
    const lx = x0 + 17;
    const ly = py + ph / 2;
    parts.push(`<text x="${lx}" y="${ly}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#1E293B" transform="rotate(-90 ${lx} ${ly})">${escapeXml(ax.ylabel)}</text>`);
  }

  // Legend
  if (ax.legend.length > 0 && ax.series.length > 0) {
    const count = Math.min(ax.legend.length, ax.series.length, 6);
    const maxLen = Math.max(...ax.legend.slice(0, count).map((l) => l.length), 6);
    const lw = Math.min(pw - 16, Math.max(96, maxLen * 6.5 + 34));
    const lh = count * 17 + 10;
    const lx = px + pw - lw - 10;
    const ly = py + 10;
    parts.push(`<rect x="${lx}" y="${ly}" width="${lw}" height="${lh}" rx="5" fill="#FFFFFF" fill-opacity="0.93" stroke="#CBD5E1" stroke-width="1"/>`);
    for (let i = 0; i < count; i++) {
      const col = ax.series[i]?.color || PALETTE[i % PALETTE.length];
      const ry = ly + 15 + i * 17;
      parts.push(`<line x1="${lx + 8}" y1="${ry - 3.5}" x2="${lx + 24}" y2="${ry - 3.5}" stroke="${col}" stroke-width="2.2"/>`);
      parts.push(`<text x="${lx + 30}" y="${ry}" font-size="10.5" fill="#0F172A">${escapeXml(ax.legend[i].slice(0, 28))}</text>`);
    }
  }

  return parts.join("\n");
}

export function renderFigureToSvg(fig: FigureState): {
  id: string;
  title: string;
  mimeType: string;
  dataBase64: string;
} {
  const totalW = fig.cols > 1 ? 820 : 680;
  const totalH = fig.rows > 1 ? 520 : 400;
  const cellW = totalW / Math.max(1, fig.cols);
  const cellH = totalH / Math.max(1, fig.rows);

  const body: string[] = [];
  for (const [idx, ax] of fig.axesMap.entries()) {
    const r = Math.floor((idx - 1) / fig.cols);
    const c = (idx - 1) % fig.cols;
    body.push(renderAxesSvg(ax, c * cellW, r * cellH, cellW, cellH, `${fig.id}_clip_${idx}`));
  }

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif">
  <rect width="${totalW}" height="${totalH}" fill="#FFFFFF"/>
  ${body.join("\n")}
</svg>`;

  const titles = Array.from(fig.axesMap.values())
    .map((a) => a.title)
    .filter(Boolean);

  return {
    id: fig.id,
    title: titles[0] || fig.title,
    mimeType: "image/svg+xml",
    dataBase64: Buffer.from(svg, "utf8").toString("base64"),
  };
}
