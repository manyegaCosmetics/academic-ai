import React, { useMemo, useRef } from "react";

interface MatlabCodeEditorProps {
  value: string;
  onChange: (next: string) => void;
  scriptName: string;
  readOnly?: boolean;
  heightClass?: string;
}

const KEYWORDS = new Set([
  "function",
  "end",
  "if",
  "elseif",
  "else",
  "for",
  "while",
  "parfor",
  "switch",
  "case",
  "otherwise",
  "try",
  "catch",
  "return",
  "break",
  "continue",
  "global",
  "persistent",
  "clear",
  "clearvars",
  "clc",
  "close",
  "classdef",
  "properties",
  "methods",
  "true",
  "false",
]);

const BUILTINS = new Set([
  "plot",
  "plot3",
  "subplot",
  "figure",
  "hold",
  "grid",
  "xlabel",
  "ylabel",
  "zlabel",
  "title",
  "legend",
  "axis",
  "xlim",
  "ylim",
  "surf",
  "mesh",
  "contour",
  "meshgrid",
  "scatter",
  "bar",
  "hist",
  "histogram",
  "stem",
  "semilogy",
  "loglog",
  "disp",
  "fprintf",
  "sprintf",
  "error",
  "warning",
  "linspace",
  "logspace",
  "zeros",
  "ones",
  "eye",
  "rand",
  "randn",
  "size",
  "length",
  "numel",
  "reshape",
  "transpose",
  "inv",
  "pinv",
  "det",
  "rank",
  "trace",
  "norm",
  "eig",
  "svd",
  "qr",
  "lu",
  "chol",
  "ode45",
  "ode23",
  "ode15s",
  "fzero",
  "fminbnd",
  "fminsearch",
  "roots",
  "poly",
  "polyfit",
  "polyval",
  "interp1",
  "integral",
  "quad",
  "trapz",
  "diff",
  "gradient",
  "fft",
  "ifft",
  "fftshift",
  "abs",
  "angle",
  "real",
  "imag",
  "conj",
  "sin",
  "cos",
  "tan",
  "asin",
  "acos",
  "atan",
  "atan2",
  "exp",
  "log",
  "log10",
  "sqrt",
  "mean",
  "std",
  "var",
  "median",
  "min",
  "max",
  "sum",
  "prod",
  "sort",
  "find",
  "csvread",
  "readmatrix",
  "load",
  "save",
  "pi",
  "inf",
  "NaN",
  "eps",
]);

function tokenizeMatlabLine(line: string, lineIdx: number, inBlockComment: boolean): {
  nodes: React.ReactNode[];
  stillInBlockComment: boolean;
} {
  const nodes: React.ReactNode[] = [];
  let i = 0;
  let block = inBlockComment;
  const trimmed = line.trim();

  if (block) {
    nodes.push(
      <span key={`${lineIdx}-bc`} className="text-slate-500 italic">
        {line || " "}
      </span>
    );
    if (trimmed === "%}") block = false;
    return { nodes, stillInBlockComment: block };
  }

  if (trimmed === "%{") {
    nodes.push(
      <span key={`${lineIdx}-bc-start`} className="text-slate-500 italic">
        {line}
      </span>
    );
    return { nodes, stillInBlockComment: true };
  }

  if (trimmed.startsWith("%%")) {
    nodes.push(
      <span key={`${lineIdx}-sec`} className="text-purple-300 font-semibold">
        {line}
      </span>
    );
    return { nodes, stillInBlockComment: false };
  }

  while (i < line.length) {
    const ch = line[i];

    // Comment to end of line
    if (ch === "%") {
      nodes.push(
        <span key={`${lineIdx}-c-${i}`} className="text-slate-500 italic">
          {line.slice(i)}
        </span>
      );
      break;
    }

    // Double-quoted string
    if (ch === '"') {
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '"' && line[j + 1] === '"') {
          j += 2;
          continue;
        }
        if (line[j] === '"') {
          j += 1;
          break;
        }
        j += 1;
      }
      nodes.push(
        <span key={`${lineIdx}-ds-${i}`} className="text-emerald-300">
          {line.slice(i, j)}
        </span>
      );
      i = j;
      continue;
    }

    // Single-quoted string (distinguish from transpose operator ')
    if (ch === "'") {
      const prev = i > 0 ? line[i - 1] : "";
      const isTranspose = /[a-zA-Z0-9_)\]}]/.test(prev);
      if (isTranspose) {
        nodes.push(
          <span key={`${lineIdx}-tr-${i}`} className="text-sky-300">
            {"'"}
          </span>
        );
        i += 1;
        continue;
      }
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === "'" && line[j + 1] === "'") {
          j += 2;
          continue;
        }
        if (line[j] === "'") {
          j += 1;
          break;
        }
        j += 1;
      }
      nodes.push(
        <span key={`${lineIdx}-ss-${i}`} className="text-emerald-300">
          {line.slice(i, j)}
        </span>
      );
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch) && (i === 0 || !/[a-zA-Z_]/.test(line[i - 1]))) {
      let j = i;
      while (j < line.length && /[0-9.eE+-]/.test(line[j])) {
        if ((line[j] === "+" || line[j] === "-") && !/[eE]/.test(line[j - 1])) break;
        j += 1;
      }
      nodes.push(
        <span key={`${lineIdx}-num-${i}`} className="text-amber-300">
          {line.slice(i, j)}
        </span>
      );
      i = j;
      continue;
    }

    // Identifiers, keywords, built-ins
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[a-zA-Z0-9_]/.test(line[j])) j += 1;
      const word = line.slice(i, j);
      if (KEYWORDS.has(word)) {
        nodes.push(
          <span key={`${lineIdx}-kw-${i}`} className="text-purple-400 font-medium">
            {word}
          </span>
        );
      } else if (BUILTINS.has(word)) {
        nodes.push(
          <span key={`${lineIdx}-bi-${i}`} className="text-sky-300">
            {word}
          </span>
        );
      } else {
        nodes.push(<React.Fragment key={`${lineIdx}-id-${i}`}>{word}</React.Fragment>);
      }
      i = j;
      continue;
    }

    // Operators
    if (/[+\-*/\\^=<>~&|:;,.()\[\]{}]/.test(ch)) {
      nodes.push(
        <span key={`${lineIdx}-op-${i}`} className="text-slate-300">
          {ch}
        </span>
      );
      i += 1;
      continue;
    }

    nodes.push(<React.Fragment key={`${lineIdx}-ch-${i}`}>{ch}</React.Fragment>);
    i += 1;
  }

  return { nodes: nodes.length > 0 ? nodes : [" "], stillInBlockComment: block };
}

export const MatlabCodeEditor: React.FC<MatlabCodeEditorProps> = ({
  value,
  onChange,
  scriptName,
  readOnly = false,
  heightClass = "h-[400px]",
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const lines = useMemo(() => (value || "").split("\n"), [value]);

  const highlightedLines = useMemo(() => {
    let inBlock = false;
    return lines.map((line, idx) => {
      const res = tokenizeMatlabLine(line, idx, inBlock);
      inBlock = res.stillInBlockComment;
      return (
        <div key={idx} className="leading-6 min-h-6">
          {res.nodes}
        </div>
      );
    });
  }, [lines]);

  const handleScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (readOnly) return;
    if (e.key === "Tab") {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const next = value.slice(0, start) + "  " + value.slice(end);
      onChange(next);
      window.requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = start + 2;
      });
    }
  };

  return (
    <div className="rounded-xl overflow-hidden border border-[#1C2541] bg-[#0B132B]">
      {/* Editor top bar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-white/10 bg-[#080E20] text-xs text-slate-300">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-slate-100 truncate">{scriptName || "main.m"}</span>
          <span className="text-slate-500">MATLAB / GNU Octave</span>
        </div>
        <div className="flex items-center gap-4 text-slate-400 tabular-nums shrink-0">
          <span>{lines.length} lines</span>
          <span>{value.length} chars</span>
        </div>
      </div>

      {/* Editor surface */}
      <div className={`relative flex ${heightClass} font-mono text-[13px]`}>
        {/* Line number gutter */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-12 shrink-0 py-4 pr-3 pl-2 text-right select-none overflow-hidden bg-[#080E20]/80 border-r border-white/10 text-slate-500 tabular-nums"
        >
          {lines.map((_, idx) => (
            <div key={idx} className="leading-6 min-h-6">
              {idx + 1}
            </div>
          ))}
        </div>

        {/* Synchronized highlight + textarea */}
        <div className="relative flex-1 min-w-0 overflow-hidden">
          <pre
            ref={preRef}
            aria-hidden="true"
            className="absolute inset-0 m-0 p-4 overflow-hidden whitespace-pre pointer-events-none font-mono text-[13px] leading-6 text-slate-100"
          >
            {highlightedLines}
            <div className="h-12" />
          </pre>

          <textarea
            ref={textareaRef}
            value={value}
            readOnly={readOnly}
            onChange={(e) => onChange(e.target.value)}
            onScroll={handleScroll}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            aria-label="MATLAB code editor"
            className="relative z-10 w-full h-full m-0 p-4 resize-none overflow-auto whitespace-pre bg-transparent text-transparent caret-white outline-none selection:bg-blue-500/35 font-mono text-[13px] leading-6"
          />
        </div>
      </div>
    </div>
  );
};
