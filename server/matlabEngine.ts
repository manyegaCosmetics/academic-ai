import {
  complex,
  Complex,
  det as mathDet,
  eigs as mathEigs,
  inv as mathInv,
  lup as mathLup,
  multiply as mathMultiply,
  qr as mathQr,
  usolve as mathUsolve,
  lsolve as mathLsolve,
  gamma as mathGamma,
  erf as mathErf,
  pow as mathPow,
  sin as mathSin,
  cos as mathCos,
  exp as mathExp,
  log as mathLog,
  tan as mathTan,
  sqrt as mathSqrt,
} from "mathjs";
import {
  AxesState,
  createAxesState,
  createFigureState,
  FigureState,
  nextPlotColor,
  renderFigureToSvg,
} from "./matlabPlotter.js";

// =====================================================================
// VALUE MODEL (Real/Complex 2D Matrices, Strings, Function Handles)
// =====================================================================
export interface MValueMatrix {
  kind: "matrix";
  rows: number;
  cols: number;
  re: number[][];
  im?: number[][];
}

export interface MValueString {
  kind: "string";
  value: string;
}

export interface MValueClosure {
  kind: "closure";
  params: string[];
  body: Expr;
  env: Env;
}

export interface MValueNamedFn {
  kind: "named_fn";
  name: string;
}

export type MValue = MValueMatrix | MValueString | MValueClosure | MValueNamedFn;

export interface MatlabDatasetInput {
  name: string;
  contentText: string;
}

export interface EngineExecutionOutput {
  exitCode: number;
  stdout: string;
  stderr: string;
  errorMessage: string | null;
  durationMs: number;
  variables: {
    name: string;
    className: string;
    size: string;
    bytes: number;
    preview: string;
  }[];
  figures: {
    id: string;
    title: string;
    mimeType: string;
    dataBase64: string;
  }[];
}

class MatlabError extends Error {
  line: number;
  constructor(message: string, line = 1) {
    super(message);
    this.line = line;
  }
}

class BreakSignal {}
class ContinueSignal {}
class ReturnSignal {}

// Helpers to build matrices cleanly
function scalar(re: number, im = 0): MValueMatrix {
  if (Math.abs(im) > 1e-15) {
    return { kind: "matrix", rows: 1, cols: 1, re: [[re]], im: [[im]] };
  }
  return { kind: "matrix", rows: 1, cols: 1, re: [[re]] };
}

function emptyMatrix(): MValueMatrix {
  return { kind: "matrix", rows: 0, cols: 0, re: [] };
}

function matrixFromReal(data: number[][]): MValueMatrix {
  const rows = data.length;
  const cols = rows > 0 ? data[0].length : 0;
  return { kind: "matrix", rows, cols, re: data };
}

function rowVec(arr: number[]): MValueMatrix {
  if (arr.length === 0) return emptyMatrix();
  return { kind: "matrix", rows: 1, cols: arr.length, re: [arr.slice()] };
}

function colVec(arr: number[]): MValueMatrix {
  if (arr.length === 0) return emptyMatrix();
  return { kind: "matrix", rows: arr.length, cols: 1, re: arr.map((v) => [v]) };
}

function matrixFromComplex(re: number[][], im: number[][]): MValueMatrix {
  const rows = re.length;
  const cols = rows > 0 ? re[0].length : 0;
  let hasIm = false;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (Math.abs(im[r][c]) > 1e-14) {
        hasIm = true;
        break;
      }
    }
    if (hasIm) break;
  }
  return hasIm
    ? { kind: "matrix", rows, cols, re, im }
    : { kind: "matrix", rows, cols, re };
}

function isScalar(v: MValue): v is MValueMatrix {
  return v.kind === "matrix" && v.rows === 1 && v.cols === 1;
}

function toNum(v: MValue, line = 1): number {
  if (v.kind === "matrix" && v.rows === 1 && v.cols === 1) return v.re[0][0];
  if (v.kind === "matrix" && v.rows * v.cols === 1) return v.re[0][0];
  throw new MatlabError("Expected a scalar numeric value.", line);
}

function asMatrix(v: MValue, line = 1): MValueMatrix {
  if (v.kind === "matrix") return v;
  if (v.kind === "string") {
    if (v.value.length === 0) return emptyMatrix();
    return rowVec(Array.from(v.value).map((ch) => ch.charCodeAt(0)));
  }
  throw new MatlabError("Expected a numeric matrix or vector.", line);
}

function flattenReal(m: MValueMatrix): number[] {
  // Column-major like MATLAB
  const out: number[] = [];
  for (let c = 0; c < m.cols; c++) {
    for (let r = 0; r < m.rows; r++) {
      out.push(m.re[r][c]);
    }
  }
  return out;
}

function formatNum(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  if (Math.abs(n) < 1e-14) return "0";
  const abs = Math.abs(n);
  if (abs >= 1e5 || (abs > 0 && abs < 1e-4)) return n.toExponential(4);
  return Number(n.toFixed(4)).toString();
}

function formatComplex(re: number, im: number): string {
  if (Math.abs(im) < 1e-14) return formatNum(re);
  if (Math.abs(re) < 1e-14) return `${formatNum(im)}i`;
  const sign = im >= 0 ? "+" : "-";
  return `${formatNum(re)} ${sign} ${formatNum(Math.abs(im))}i`;
}

function formatValueForDisplay(v: MValue): string {
  if (v.kind === "string") return v.value;
  if (v.kind === "closure") return `@(${v.params.join(",")}) <anonymous>`;
  if (v.kind === "named_fn") return `@${v.name}`;
  if (v.rows === 0 || v.cols === 0) return "[]";
  if (v.rows === 1 && v.cols === 1) {
    return formatComplex(v.re[0][0], v.im?.[0][0] ?? 0);
  }
  const maxRows = Math.min(v.rows, 20);
  const maxCols = Math.min(v.cols, 12);
  const lines: string[] = [];
  for (let r = 0; r < maxRows; r++) {
    const cells: string[] = [];
    for (let c = 0; c < maxCols; c++) {
      cells.push(formatComplex(v.re[r][c], v.im?.[r][c] ?? 0).padStart(10));
    }
    if (v.cols > maxCols) cells.push("   ...");
    lines.push(cells.join("  "));
  }
  if (v.rows > maxRows) lines.push(`  ... (${v.rows - maxRows} more rows)`);
  return lines.join("\n");
}

function formatPreview(v: MValue): string {
  if (v.kind === "string") return v.value.slice(0, 44);
  if (v.kind === "closure") return `@(${v.params.join(",")})`;
  if (v.kind === "named_fn") return `@${v.name}`;
  if (v.rows === 0 || v.cols === 0) return "[]";
  if (v.rows === 1 && v.cols === 1) {
    return formatComplex(v.re[0][0], v.im?.[0][0] ?? 0);
  }
  if (v.rows * v.cols <= 8) {
    const rows = v.re.map((row, r) =>
      row.map((val, c) => formatComplex(val, v.im?.[r][c] ?? 0)).join(", ")
    );
    return `[${rows.join("; ")}]`.slice(0, 48);
  }
  return `[${v.rows}x${v.cols} ${v.im ? "complex" : "double"}]`;
}

// =====================================================================
// LEXER
// =====================================================================
type TokenType =
  | "NUM"
  | "STR"
  | "ID"
  | "OP"
  | "LPAREN"
  | "RPAREN"
  | "LBRACK"
  | "RBRACK"
  | "LBRACE"
  | "RBRACE"
  | "COMMA"
  | "SEMI"
  | "COLON"
  | "AT"
  | "NL"
  | "EOF";

interface Token {
  type: TokenType;
  value: string;
  line: number;
  spaceBefore: boolean;
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  // Normalize CRLF and handle line continuations `...`
  let text = source.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  // Remove block comments %{ ... %} while keeping newlines for accurate line numbers
  text = text.replace(/^[ \t]*%\{[\s\S]*?^[ \t]*%\}/gm, (m) => m.replace(/[^\n]/g, ""));

  let i = 0;
  let line = 1;
  let spaceBefore = false;
  let bracketDepth = 0;

  const canTranspose = (): boolean => {
    if (tokens.length === 0) return false;
    const prev = tokens[tokens.length - 1];
    return (
      prev.type === "ID" ||
      prev.type === "NUM" ||
      prev.type === "RPAREN" ||
      prev.type === "RBRACK" ||
      prev.type === "RBRACE" ||
      (prev.type === "OP" && (prev.value === "'" || prev.value === ".'"))
    );
  };

  while (i < text.length) {
    const ch = text[i];

    // Spaces/tabs
    if (ch === " " || ch === "\t") {
      spaceBefore = true;
      i += 1;
      continue;
    }

    // Line continuation `...`
    if (ch === "." && text.slice(i, i + 3) === "...") {
      while (i < text.length && text[i] !== "\n") i += 1;
      if (text[i] === "\n") {
        i += 1;
        line += 1;
      }
      spaceBefore = true;
      continue;
    }

    // Comments `%`
    if (ch === "%") {
      while (i < text.length && text[i] !== "\n") i += 1;
      continue;
    }

    // Newline
    if (ch === "\n") {
      if (bracketDepth === 0) {
        if (tokens.length > 0 && tokens[tokens.length - 1].type !== "NL") {
          tokens.push({ type: "NL", value: "\n", line, spaceBefore: false });
        }
      } else {
        // Inside brackets, newline acts as row separator `;`
        tokens.push({ type: "SEMI", value: ";", line, spaceBefore: false });
      }
      i += 1;
      line += 1;
      spaceBefore = false;
      continue;
    }

    // Single-quoted string OR transpose operator
    if (ch === "'") {
      if (canTranspose()) {
        tokens.push({ type: "OP", value: "'", line, spaceBefore });
        i += 1;
        spaceBefore = false;
        continue;
      }
      let j = i + 1;
      let str = "";
      while (j < text.length) {
        if (text[j] === "'" && text[j + 1] === "'") {
          str += "'";
          j += 2;
        } else if (text[j] === "'") {
          j += 1;
          break;
        } else if (text[j] === "\n") {
          throw new MatlabError("Unterminated string literal.", line);
        } else {
          str += text[j];
          j += 1;
        }
      }
      tokens.push({ type: "STR", value: str, line, spaceBefore });
      i = j;
      spaceBefore = false;
      continue;
    }

    // Double-quoted string
    if (ch === '"') {
      let j = i + 1;
      let str = "";
      while (j < text.length) {
        if (text[j] === '"' && text[j + 1] === '"') {
          str += '"';
          j += 2;
        } else if (text[j] === '"') {
          j += 1;
          break;
        } else if (text[j] === "\n") {
          throw new MatlabError("Unterminated double-quoted string.", line);
        } else {
          str += text[j];
          j += 1;
        }
      }
      tokens.push({ type: "STR", value: str, line, spaceBefore });
      i = j;
      spaceBefore = false;
      continue;
    }

    // Numbers (support imaginary suffix like 3i, 2.5j)
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(text[i + 1] || ""))) {
      let j = i;
      while (j < text.length && /[0-9]/.test(text[j])) j += 1;
      if (text[j] === "." && text[j + 1] !== "." && !/[*\/\\^']/.test(text[j + 1] || "")) {
        j += 1;
        while (j < text.length && /[0-9]/.test(text[j])) j += 1;
      }
      if (text[j] === "e" || text[j] === "E") {
        let k = j + 1;
        if (text[k] === "+" || text[k] === "-") k += 1;
        if (/[0-9]/.test(text[k] || "")) {
          j = k;
          while (j < text.length && /[0-9]/.test(text[j])) j += 1;
        }
      }
      if ((text[j] === "i" || text[j] === "j") && !/[a-zA-Z0-9_]/.test(text[j + 1] || "")) {
        j += 1;
      }
      tokens.push({ type: "NUM", value: text.slice(i, j), line, spaceBefore });
      i = j;
      spaceBefore = false;
      continue;
    }

    // Identifiers & keywords
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i + 1;
      while (j < text.length && /[a-zA-Z0-9_]/.test(text[j])) j += 1;
      tokens.push({ type: "ID", value: text.slice(i, j), line, spaceBefore });
      i = j;
      spaceBefore = false;
      continue;
    }

    // Multi-char operators
    const two = text.slice(i, i + 2);
    if (
      [".*", "./", ".\\", ".^", ".'", "==", "~=", "!=", "<=", ">=", "&&", "||"].includes(two)
    ) {
      tokens.push({ type: "OP", value: two === "!=" ? "~=" : two, line, spaceBefore });
      i += 2;
      spaceBefore = false;
      continue;
    }

    // Single-char punctuation & operators
    if (ch === "(") {
      tokens.push({ type: "LPAREN", value: ch, line, spaceBefore });
    } else if (ch === ")") {
      tokens.push({ type: "RPAREN", value: ch, line, spaceBefore });
    } else if (ch === "[") {
      bracketDepth += 1;
      tokens.push({ type: "LBRACK", value: ch, line, spaceBefore });
    } else if (ch === "]") {
      bracketDepth = Math.max(0, bracketDepth - 1);
      tokens.push({ type: "RBRACK", value: ch, line, spaceBefore });
    } else if (ch === "{") {
      bracketDepth += 1;
      tokens.push({ type: "LBRACE", value: ch, line, spaceBefore });
    } else if (ch === "}") {
      bracketDepth = Math.max(0, bracketDepth - 1);
      tokens.push({ type: "RBRACE", value: ch, line, spaceBefore });
    } else if (ch === ",") {
      tokens.push({ type: "COMMA", value: ch, line, spaceBefore });
    } else if (ch === ";") {
      tokens.push({ type: "SEMI", value: ch, line, spaceBefore });
    } else if (ch === ":") {
      tokens.push({ type: "COLON", value: ch, line, spaceBefore });
    } else if (ch === "@") {
      tokens.push({ type: "AT", value: ch, line, spaceBefore });
    } else if ("+-*/\\^=<>~&|".includes(ch)) {
      tokens.push({ type: "OP", value: ch, line, spaceBefore });
    } else if (ch === ".") {
      tokens.push({ type: "OP", value: ch, line, spaceBefore });
    } else {
      throw new MatlabError(`Unexpected character '${ch}'.`, line);
    }

    i += 1;
    spaceBefore = false;
  }

  tokens.push({ type: "EOF", value: "", line, spaceBefore: false });
  return tokens;
}

// =====================================================================
// AST DEFINITIONS
// =====================================================================
type Expr =
  | { kind: "num"; value: string; line: number }
  | { kind: "str"; value: string; line: number }
  | { kind: "id"; name: string; line: number }
  | { kind: "end"; line: number }
  | { kind: "colon_all"; line: number }
  | { kind: "matrix"; rows: Expr[][]; line: number }
  | { kind: "anon"; params: string[]; body: Expr; line: number }
  | { kind: "named_fn"; name: string; line: number }
  | { kind: "unary"; op: string; expr: Expr; line: number }
  | { kind: "postfix"; op: "'" | ".'"; expr: Expr; line: number }
  | { kind: "binary"; op: string; left: Expr; right: Expr; line: number }
  | { kind: "range"; start: Expr; step?: Expr; stop: Expr; line: number }
  | { kind: "call"; name: string; args: Expr[]; line: number };

type Stmt =
  | { kind: "expr"; expr: Expr; suppressed: boolean; line: number }
  | { kind: "assign"; target: string; indices?: Expr[]; value: Expr; suppressed: boolean; line: number }
  | { kind: "multi_assign"; targets: string[]; value: Expr; suppressed: boolean; line: number }
  | { kind: "if"; branches: { cond: Expr; body: Stmt[] }[]; elseBody?: Stmt[]; line: number }
  | { kind: "for"; varName: string; iter: Expr; body: Stmt[]; line: number }
  | { kind: "while"; cond: Expr; body: Stmt[]; line: number }
  | { kind: "switch"; expr: Expr; cases: { value: Expr; body: Stmt[] }[]; otherwiseBody?: Stmt[]; line: number }
  | { kind: "try"; body: Stmt[]; catchVar?: string; catchBody: Stmt[]; line: number }
  | { kind: "break"; line: number }
  | { kind: "continue"; line: number }
  | { kind: "return"; line: number }
  | { kind: "func_def"; name: string; params: string[]; returns: string[]; body: Stmt[]; line: number };

const BLOCK_END_KEYWORDS = new Set(["end", "else", "elseif", "case", "otherwise", "catch"]);

// =====================================================================
// RECURSIVE-DESCENT PARSER
// =====================================================================
class Parser {
  private tokens: Token[];
  private pos = 0;

  private matrixDepth = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): Token {
    return this.tokens[this.pos + offset] || this.tokens[this.tokens.length - 1];
  }

  private consume(): Token {
    const t = this.peek();
    this.pos += 1;
    return t;
  }

  private match(type: TokenType, value?: string): boolean {
    const t = this.peek();
    if (t.type === type && (value === undefined || t.value === value)) {
      this.pos += 1;
      return true;
    }
    return false;
  }

  private expect(type: TokenType, value?: string): Token {
    const t = this.peek();
    if (t.type === type && (value === undefined || t.value === value)) {
      return this.consume();
    }
    throw new MatlabError(
      `Syntax error: expected ${value || type}, got '${t.value || t.type}'.`,
      t.line
    );
  }

  private skipSeparators() {
    while (this.peek().type === "NL" || this.peek().type === "SEMI" || this.peek().type === "COMMA") {
      this.consume();
    }
  }

  parseProgram(): Stmt[] {
    const stmts: Stmt[] = [];
    this.skipSeparators();
    while (this.peek().type !== "EOF") {
      stmts.push(this.parseStmt());
      this.skipSeparators();
    }
    return stmts;
  }

  private parseBlock(stopWords: Set<string> = BLOCK_END_KEYWORDS): Stmt[] {
    const stmts: Stmt[] = [];
    this.skipSeparators();
    while (this.peek().type !== "EOF") {
      const t = this.peek();
      if (t.type === "ID" && stopWords.has(t.value)) break;
      stmts.push(this.parseStmt());
      this.skipSeparators();
    }
    return stmts;
  }

  private consumeSuppression(): boolean {
    if (this.peek().type === "SEMI") {
      this.consume();
      return true;
    }
    if (this.peek().type === "COMMA" || this.peek().type === "NL") {
      this.consume();
    }
    return false;
  }

  private parseStmt(): Stmt {
    const t = this.peek();

    if (t.type === "ID") {
      if (t.value === "function") return this.parseFuncDef();
      if (t.value === "if") return this.parseIf();
      if (t.value === "for") return this.parseFor();
      if (t.value === "while") return this.parseWhile();
      if (t.value === "switch") return this.parseSwitch();
      if (t.value === "try") return this.parseTry();
      if (t.value === "break") {
        this.consume();
        this.consumeSuppression();
        return { kind: "break", line: t.line };
      }
      if (t.value === "continue") {
        this.consume();
        this.consumeSuppression();
        return { kind: "continue", line: t.line };
      }
      if (t.value === "return") {
        this.consume();
        this.consumeSuppression();
        return { kind: "return", line: t.line };
      }
    }

    // Check multi-output assignment: [a, b] = expr
    if (t.type === "LBRACK") {
      const saved = this.pos;
      try {
        this.consume();
        const targets: string[] = [];
        while (this.peek().type !== "RBRACK" && this.peek().type !== "EOF") {
          const id = this.expect("ID");
          targets.push(id.value);
          this.match("COMMA");
        }
        this.expect("RBRACK");
        if (this.match("OP", "=")) {
          const value = this.parseExpr();
          const suppressed = this.consumeSuppression();
          return { kind: "multi_assign", targets, value, suppressed, line: t.line };
        }
      } catch {
        // Fall back to regular expression parsing
      }
      this.pos = saved;
    }

    // Check single/indexed assignment: x = expr or A(i,j) = expr
    if (t.type === "ID") {
      if (this.peek(1).type === "OP" && this.peek(1).value === "=") {
        const name = this.consume().value;
        this.consume(); // =
        const value = this.parseExpr();
        const suppressed = this.consumeSuppression();
        return { kind: "assign", target: name, value, suppressed, line: t.line };
      }
      if (this.peek(1).type === "LPAREN") {
        const saved = this.pos;
        try {
          const name = this.consume().value;
          this.consume(); // (
          const indices = this.parseArgList();
          this.expect("RPAREN");
          if (this.match("OP", "=")) {
            const value = this.parseExpr();
            const suppressed = this.consumeSuppression();
            return { kind: "assign", target: name, indices, value, suppressed, line: t.line };
          }
        } catch {
          // fall back
        }
        this.pos = saved;
      }

      // Command syntax support: `grid on`, `hold off`, `clear all`, `clc`, `close all`, `format long`
      if (
        ["grid", "hold", "clear", "clearvars", "clc", "close", "more", "format", "axis"].includes(t.value) &&
        this.peek(1).type === "ID" &&
        !["=", "+", "-", "*", "/", "\\", "^", "(", "[", ","].includes(this.peek(1).value)
      ) {
        const cmd = this.consume().value;
        const args: Expr[] = [];
        while (this.peek().type !== "NL" && this.peek().type !== "SEMI" && this.peek().type !== "EOF") {
          const tok = this.consume();
          args.push({ kind: "str", value: tok.value, line: tok.line });
        }
        const suppressed = this.consumeSuppression();
        return { kind: "expr", expr: { kind: "call", name: cmd, args, line: t.line }, suppressed, line: t.line };
      }
    }

    const expr = this.parseExpr();
    const suppressed = this.consumeSuppression();
    return { kind: "expr", expr, suppressed, line: t.line };
  }

  private parseFuncDef(): Stmt {
    const start = this.consume(); // function
    let returns: string[] = [];
    let name = "";

    if (this.peek().type === "LBRACK") {
      this.consume();
      while (this.peek().type !== "RBRACK" && this.peek().type !== "EOF") {
        returns.push(this.expect("ID").value);
        this.match("COMMA");
      }
      this.expect("RBRACK");
      this.expect("OP", "=");
      name = this.expect("ID").value;
    } else if (this.peek(1).type === "OP" && this.peek(1).value === "=") {
      returns = [this.expect("ID").value];
      this.consume(); // =
      name = this.expect("ID").value;
    } else {
      name = this.expect("ID").value;
    }

    const params: string[] = [];
    if (this.match("LPAREN")) {
      while (this.peek().type !== "RPAREN" && this.peek().type !== "EOF") {
        params.push(this.expect("ID").value);
        this.match("COMMA");
      }
      this.expect("RPAREN");
    }

    this.skipSeparators();
    const body = this.parseBlock(new Set(["end"]));
    this.expect("ID", "end");
    return { kind: "func_def", name, params, returns, body, line: start.line };
  }

  private parseIf(): Stmt {
    const start = this.consume(); // if
    const branches: { cond: Expr; body: Stmt[] }[] = [];
    const cond = this.parseExpr();
    this.skipSeparators();
    const body = this.parseBlock();
    branches.push({ cond, body });

    while (this.peek().type === "ID" && this.peek().value === "elseif") {
      this.consume();
      const c = this.parseExpr();
      this.skipSeparators();
      branches.push({ cond: c, body: this.parseBlock() });
    }

    let elseBody: Stmt[] | undefined;
    if (this.peek().type === "ID" && this.peek().value === "else") {
      this.consume();
      this.skipSeparators();
      elseBody = this.parseBlock();
    }
    this.expect("ID", "end");
    return { kind: "if", branches, elseBody, line: start.line };
  }

  private parseFor(): Stmt {
    const start = this.consume(); // for
    const varName = this.expect("ID").value;
    this.expect("OP", "=");
    const iter = this.parseExpr();
    this.skipSeparators();
    const body = this.parseBlock();
    this.expect("ID", "end");
    return { kind: "for", varName, iter, body, line: start.line };
  }

  private parseWhile(): Stmt {
    const start = this.consume(); // while
    const cond = this.parseExpr();
    this.skipSeparators();
    const body = this.parseBlock();
    this.expect("ID", "end");
    return { kind: "while", cond, body, line: start.line };
  }

  private parseSwitch(): Stmt {
    const start = this.consume(); // switch
    const expr = this.parseExpr();
    this.skipSeparators();
    const cases: { value: Expr; body: Stmt[] }[] = [];
    let otherwiseBody: Stmt[] | undefined;

    while (this.peek().type === "ID" && this.peek().value === "case") {
      this.consume();
      const value = this.parseExpr();
      this.skipSeparators();
      cases.push({ value, body: this.parseBlock() });
    }
    if (this.peek().type === "ID" && this.peek().value === "otherwise") {
      this.consume();
      this.skipSeparators();
      otherwiseBody = this.parseBlock();
    }
    this.expect("ID", "end");
    return { kind: "switch", expr, cases, otherwiseBody, line: start.line };
  }

  private parseTry(): Stmt {
    const start = this.consume(); // try
    this.skipSeparators();
    const body = this.parseBlock(new Set(["catch", "end"]));
    let catchVar: string | undefined;
    let catchBody: Stmt[] = [];
    if (this.peek().type === "ID" && this.peek().value === "catch") {
      this.consume();
      if (this.peek().type === "ID" && this.peek().value !== "end") {
        catchVar = this.consume().value;
      }
      this.skipSeparators();
      catchBody = this.parseBlock(new Set(["end"]));
    }
    this.expect("ID", "end");
    return { kind: "try", body, catchVar, catchBody, line: start.line };
  }

  private parseExpr(): Expr {
    return this.parseOrShort();
  }

  private parseOrShort(): Expr {
    let left = this.parseAndShort();
    while (this.peek().type === "OP" && this.peek().value === "||") {
      const op = this.consume();
      const right = this.parseAndShort();
      left = { kind: "binary", op: op.value, left, right, line: op.line };
    }
    return left;
  }

  private parseAndShort(): Expr {
    let left = this.parseOrElem();
    while (this.peek().type === "OP" && this.peek().value === "&&") {
      const op = this.consume();
      const right = this.parseOrElem();
      left = { kind: "binary", op: op.value, left, right, line: op.line };
    }
    return left;
  }

  private parseOrElem(): Expr {
    let left = this.parseAndElem();
    while (this.peek().type === "OP" && this.peek().value === "|") {
      const op = this.consume();
      const right = this.parseAndElem();
      left = { kind: "binary", op: op.value, left, right, line: op.line };
    }
    return left;
  }

  private parseAndElem(): Expr {
    let left = this.parseComparison();
    while (this.peek().type === "OP" && this.peek().value === "&") {
      const op = this.consume();
      const right = this.parseComparison();
      left = { kind: "binary", op: op.value, left, right, line: op.line };
    }
    return left;
  }

  private parseComparison(): Expr {
    let left = this.parseRange();
    while (
      this.peek().type === "OP" &&
      ["==", "~=", "<", "<=", ">", ">="].includes(this.peek().value)
    ) {
      const op = this.consume();
      const right = this.parseRange();
      left = { kind: "binary", op: op.value, left, right, line: op.line };
    }
    return left;
  }

  private parseRange(): Expr {
    if (this.peek().type === "COLON") {
      const t = this.consume();
      return { kind: "colon_all", line: t.line };
    }
    const start = this.parseAdd();
    if (this.peek().type === "COLON") {
      const t = this.consume();
      const mid = this.parseAdd();
      if (this.peek().type === "COLON") {
        this.consume();
        const stop = this.parseAdd();
        return { kind: "range", start, step: mid, stop, line: t.line };
      }
      return { kind: "range", start, stop: mid, line: t.line };
    }
    return start;
  }

  private parseAdd(): Expr {
    let left = this.parseMul();
    while (this.peek().type === "OP" && (this.peek().value === "+" || this.peek().value === "-")) {
      const opTok = this.peek();
      // In MATLAB matrix literals: `[1 -3 2]` splits into [1, -3, 2], whereas `[1 - 3]` or `[1-3]` subtracts
      if (this.matrixDepth > 0 && opTok.spaceBefore && !this.peek(1).spaceBefore) {
        break;
      }
      const op = this.consume();
      const right = this.parseMul();
      left = { kind: "binary", op: op.value, left, right, line: op.line };
    }
    return left;
  }

  private parseMul(): Expr {
    let left = this.parseUnary();
    while (
      this.peek().type === "OP" &&
      ["*", ".*", "/", "./", "\\", ".\\"].includes(this.peek().value)
    ) {
      const op = this.consume();
      const right = this.parseUnary();
      left = { kind: "binary", op: op.value, left, right, line: op.line };
    }
    return left;
  }

  private parseUnary(): Expr {
    if (this.peek().type === "OP" && ["+", "-", "~"].includes(this.peek().value)) {
      const op = this.consume();
      return { kind: "unary", op: op.value, expr: this.parseUnary(), line: op.line };
    }
    return this.parsePower();
  }

  private parsePower(): Expr {
    let left = this.parsePostfix();
    if (this.peek().type === "OP" && (this.peek().value === "^" || this.peek().value === ".^")) {
      const op = this.consume();
      const right = this.parseUnary();
      left = { kind: "binary", op: op.value, left, right, line: op.line };
    }
    return left;
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();
    while (this.peek().type === "OP" && (this.peek().value === "'" || this.peek().value === ".'")) {
      const op = this.consume();
      expr = { kind: "postfix", op: op.value as "'" | ".'", expr, line: op.line };
    }
    return expr;
  }

  private parsePrimary(): Expr {
    const t = this.peek();

    if (t.type === "NUM") {
      this.consume();
      return { kind: "num", value: t.value, line: t.line };
    }

    if (t.type === "STR") {
      this.consume();
      return { kind: "str", value: t.value, line: t.line };
    }

    if (t.type === "AT") {
      this.consume();
      if (this.match("LPAREN")) {
        const params: string[] = [];
        while (this.peek().type !== "RPAREN" && this.peek().type !== "EOF") {
          params.push(this.expect("ID").value);
          this.match("COMMA");
        }
        this.expect("RPAREN");
        const body = this.parseExpr();
        return { kind: "anon", params, body, line: t.line };
      }
      const name = this.expect("ID").value;
      return { kind: "named_fn", name, line: t.line };
    }

    if (t.type === "LPAREN") {
      this.consume();
      const saved = this.matrixDepth;
      this.matrixDepth = 0;
      const expr = this.parseExpr();
      this.matrixDepth = saved;
      this.expect("RPAREN");
      return expr;
    }

    if (t.type === "LBRACK") {
      return this.parseMatrixLiteral();
    }

    if (t.type === "LBRACE") {
      // Basic cell array fallback parsed like row list for legend({'a','b'})
      this.consume();
      const items: Expr[] = [];
      while (this.peek().type !== "RBRACE" && this.peek().type !== "EOF") {
        items.push(this.parseExpr());
        this.match("COMMA");
      }
      this.expect("RBRACE");
      return { kind: "matrix", rows: [items], line: t.line };
    }

    if (t.type === "ID") {
      this.consume();
      if (t.value === "end") {
        return { kind: "end", line: t.line };
      }
      if (this.match("LPAREN")) {
        const args = this.parseArgList();
        this.expect("RPAREN");
        return { kind: "call", name: t.value, args, line: t.line };
      }
      return { kind: "id", name: t.value, line: t.line };
    }

    throw new MatlabError(`Unexpected token '${t.value || t.type}' in expression.`, t.line);
  }

  private parseArgList(): Expr[] {
    const args: Expr[] = [];
    if (this.peek().type === "RPAREN") return args;
    args.push(this.parseExpr());
    while (this.match("COMMA")) {
      args.push(this.parseExpr());
    }
    return args;
  }

  private parseMatrixLiteral(): Expr {
    const start = this.consume(); // [
    const rows: Expr[][] = [];
    let currentRow: Expr[] = [];

    while (this.peek().type === "SEMI") this.consume();
    if (this.match("RBRACK")) {
      return { kind: "matrix", rows: [], line: start.line };
    }

    this.matrixDepth += 1;
    try {
      while (this.peek().type !== "RBRACK" && this.peek().type !== "EOF") {
        if (this.match("SEMI")) {
          if (currentRow.length > 0) {
            rows.push(currentRow);
            currentRow = [];
          }
          continue;
        }
        if (this.match("COMMA")) {
          continue;
        }
        const elem = this.parseMatrixElement();
        currentRow.push(elem);
      }
    } finally {
      this.matrixDepth -= 1;
    }

    if (currentRow.length > 0) rows.push(currentRow);
    this.expect("RBRACK");
    return { kind: "matrix", rows, line: start.line };
  }

  private parseMatrixElement(): Expr {
    // Inside [ ... ], spaces separate elements: `[1 -2]` is `[1, -2]` while `[1 - 2]` is `[1-2]`
    const t = this.peek();
    if (t.type === "OP" && ["+", "-", "~"].includes(t.value)) {
      const next = this.peek(1);
      if (next.spaceBefore === false) {
        return this.parseExpr();
      }
    }
    return this.parseExpr();
  }
}

// =====================================================================
// NUMERICAL SOLVER HELPERS
// =====================================================================
function computeFft(reIn: number[], imIn: number[], inverse = false): { re: number[]; im: number[] } {
  const n = reIn.length;
  if (n <= 1) return { re: reIn.slice(), im: imIn.slice() };

  // Check power of two for Cooley-Tukey
  if ((n & (n - 1)) === 0) {
    const re = reIn.slice();
    const im = imIn.slice();
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        [re[i], re[j]] = [re[j], re[i]];
        [im[i], im[j]] = [im[j], im[i]];
      }
    }
    const dir = inverse ? 1 : -1;
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (dir * 2 * Math.PI) / len;
      const wlenRe = Math.cos(ang);
      const wlenIm = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let wRe = 1;
        let wIm = 0;
        for (let j = 0; j < len / 2; j++) {
          const uRe = re[i + j];
          const uIm = im[i + j];
          const vRe = re[i + j + len / 2] * wRe - im[i + j + len / 2] * wIm;
          const vIm = re[i + j + len / 2] * wIm + im[i + j + len / 2] * wRe;
          re[i + j] = uRe + vRe;
          im[i + j] = uIm + vIm;
          re[i + j + len / 2] = uRe - vRe;
          im[i + j + len / 2] = uIm - vIm;
          const nwRe = wRe * wlenRe - wIm * wlenIm;
          wIm = wRe * wlenIm + wIm * wlenRe;
          wRe = nwRe;
        }
      }
    }
    if (inverse) {
      for (let i = 0; i < n; i++) {
        re[i] /= n;
        im[i] /= n;
      }
    }
    return { re, im };
  }

  // Exact DFT fallback for arbitrary N
  const sign = inverse ? 1 : -1;
  const re = new Array(n).fill(0);
  const im = new Array(n).fill(0);
  for (let k = 0; k < n; k++) {
    let sr = 0;
    let si = 0;
    for (let t = 0; t < n; t++) {
      const ang = (sign * 2 * Math.PI * k * t) / n;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      sr += reIn[t] * c - imIn[t] * s;
      si += reIn[t] * s + imIn[t] * c;
    }
    re[k] = inverse ? sr / n : sr;
    im[k] = inverse ? si / n : si;
  }
  return { re, im };
}

function polyRoots(coeffs: number[]): { re: number[]; im: number[] } {
  // Trim leading zeros
  let start = 0;
  while (start < coeffs.length && Math.abs(coeffs[start]) < 1e-15) start += 1;
  const c = coeffs.slice(start);
  const deg = c.length - 1;
  if (deg <= 0) return { re: [], im: [] };
  const lead = c[0];
  const p = c.map((v) => v / lead);
  if (deg === 1) return { re: [-p[1]], im: [0] };

  // Durand-Kerner complex root finder
  const maxAbs = Math.max(...p.slice(1).map(Math.abs), 1);
  const radius = 1 + maxAbs * 0.5;
  const rRe: number[] = [];
  const rIm: number[] = [];
  for (let k = 0; k < deg; k++) {
    const ang = (2 * Math.PI * k) / deg + 0.13;
    rRe.push(radius * Math.cos(ang));
    rIm.push(radius * Math.sin(ang));
  }

  for (let iter = 0; iter < 500; iter++) {
    let maxDelta = 0;
    for (let i = 0; i < deg; i++) {
      // Evaluate p(z_i) via Horner
      let pRe = 1;
      let pIm = 0;
      for (let k = 1; k <= deg; k++) {
        const nr = pRe * rRe[i] - pIm * rIm[i] + p[k];
        const ni = pRe * rIm[i] + pIm * rRe[i];
        pRe = nr;
        pIm = ni;
      }
      // Denominator product
      let dRe = 1;
      let dIm = 0;
      for (let j = 0; j < deg; j++) {
        if (i === j) continue;
        const dr = rRe[i] - rRe[j];
        const di = rIm[i] - rIm[j];
        const nr = dRe * dr - dIm * di;
        const ni = dRe * di + dIm * dr;
        dRe = nr;
        dIm = ni;
      }
      const denom = dRe * dRe + dIm * dIm;
      if (denom < 1e-30) continue;
      const qRe = (pRe * dRe + pIm * dIm) / denom;
      const qIm = (pIm * dRe - pRe * dIm) / denom;
      rRe[i] -= qRe;
      rIm[i] -= qIm;
      maxDelta = Math.max(maxDelta, Math.hypot(qRe, qIm));
    }
    if (maxDelta < 1e-12) break;
  }

  return {
    re: rRe,
    im: rIm.map((v) => (Math.abs(v) < 1e-10 ? 0 : v)),
  };
}

function solveLinearLeastSquares(A: number[][], B: number[][], line: number): number[][] {
  const m = A.length;
  const n = A[0]?.length || 0;
  const kCols = B[0]?.length || 0;
  if (m === 0 || n === 0 || B.length !== m) {
    throw new MatlabError("Matrix dimensions must agree for backslash solve (A \\ b).", line);
  }
  if (m === n) {
    try {
      const invA = mathInv(A) as number[][];
      return mathMultiply(invA, B) as number[][];
    } catch {
      // fall through to normal equations
    }
  }
  // Normal equations (A^T A) X = A^T B
  const AT: number[][] = Array.from({ length: n }, (_, j) =>
    Array.from({ length: m }, (_, i) => A[i][j])
  );
  const ATA = mathMultiply(AT, A) as number[][];
  const ATB = mathMultiply(AT, B) as number[][];
  try {
    const invATA = mathInv(ATA) as number[][];
    return mathMultiply(invATA, ATB) as number[][];
  } catch {
    throw new MatlabError("Matrix is singular or badly scaled.", line);
  }
}

function parseCsvDataset(content: string): number[][] {
  const rows: number[][] = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith("%")) continue;
    const parts = line.split(/[,\t;\s]+/).filter(Boolean);
    const nums = parts.map((p) => Number(p));
    if (nums.every((n) => Number.isFinite(n))) {
      rows.push(nums);
    }
  }
  return rows;
}

// =====================================================================
// ENVIRONMENT & INTERPRETER
// =====================================================================
interface Env {
  vars: Map<string, MValue>;
  parent?: Env;
}

function lookupVar(env: Env, name: string): MValue | undefined {
  let cur: Env | undefined = env;
  while (cur) {
    if (cur.vars.has(name)) return cur.vars.get(name);
    cur = cur.parent;
  }
  return undefined;
}

function setVar(env: Env, name: string, val: MValue) {
  env.vars.set(name, val);
}

function applyPrintfFormat(fmt: string, args: MValue[]): string {
  let unescaped = fmt
    .replace(/\\n/g, "\n")
    .replace(/\\t/g, "\t")
    .replace(/\\r/g, "\r")
    .replace(/\\\\/g, "\\");

  let flatArgs: (number | string)[] = [];
  for (const a of args) {
    if (a.kind === "string") {
      flatArgs.push(a.value);
    } else if (a.kind === "matrix") {
      flatArgs.push(...flattenReal(a));
    }
  }

  let idx = 0;
  let out = "";
  const regex = /%%|%[-+ 0#]*(\d+)?(?:\.(\d+))?([diufegsc])/gi;
  let safety = 0;
  do {
    const startIdx = idx;
    const replaced = unescaped.replace(regex, (match, _w, precStr, spec: string) => {
      if (match === "%%") return "%";
      if (idx >= flatArgs.length) return match;
      const val = flatArgs[idx++];
      const s = spec.toLowerCase();
      if (s === "s") return String(val);
      if (s === "c") return typeof val === "number" ? String.fromCharCode(val) : String(val)[0] || "";
      const num = Number(val);
      if (!Number.isFinite(num)) return String(num);
      const prec = precStr !== undefined ? Math.min(12, Number(precStr)) : s === "f" ? 6 : 4;
      if (s === "d" || s === "i" || s === "u") return String(Math.round(num));
      if (s === "f") return num.toFixed(prec);
      if (s === "e") return num.toExponential(prec);
      return Number(num.toPrecision(Math.max(1, prec))).toString();
    });
    out += replaced;
    safety += 1;
    if (idx === startIdx || idx >= flatArgs.length || safety > 200) break;
  } while (true);
  return out;
}

export async function runMatlabScriptLocally(params: {
  code: string;
  timeoutMs?: number;
  datasets?: MatlabDatasetInput[];
}): Promise<EngineExecutionOutput> {
  const startTime = Date.now();
  const timeoutMs = Math.min(Math.max(params.timeoutMs ?? 15_000, 1000), 30_000);
  const maxSteps = 250_000;
  const maxDepth = 64;

  let steps = 0;
  let callDepth = 0;
  const stdoutChunks: string[] = [];
  const stderrChunks: string[] = [];
  const datasetMap = new Map<string, string>();
  for (const ds of params.datasets || []) {
    const base = ds.name.split(/[\\/]/).pop() || ds.name;
    datasetMap.set(base, ds.contentText);
  }

  const figures: FigureState[] = [];
  let activeFigure: FigureState | null = null;
  let ticStart = Date.now();
  let prngState = 123456789;

  const ensureFigure = (): FigureState => {
    if (!activeFigure) {
      activeFigure = createFigureState(figures.length + 1);
      figures.push(activeFigure);
    }
    return activeFigure;
  };

  const ensureAxes = (): AxesState => {
    const fig = ensureFigure();
    let ax = fig.axesMap.get(fig.activeAxesIndex);
    if (!ax) {
      ax = createAxesState(fig.rows, fig.cols, fig.activeAxesIndex);
      fig.axesMap.set(fig.activeAxesIndex, ax);
    }
    return ax;
  };

  const nextRand = (): number => {
    prngState = (1664525 * prngState + 1013904223) >>> 0;
    return prngState / 4294967296;
  };

  const nextRandn = (): number => {
    const u1 = Math.max(nextRand(), 1e-12);
    const u2 = nextRand();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };

  const tick = (line: number) => {
    steps += 1;
    if (steps > maxSteps) {
      throw new MatlabError(
        "Execution halted: maximum operation limit exceeded (check for infinite loops).",
        line
      );
    }
    if ((steps & 1023) === 0 && Date.now() - startTime > timeoutMs) {
      throw new MatlabError(`Execution timed out after ${timeoutMs / 1000}s.`, line);
    }
  };

  const globalEnv: Env = { vars: new Map() };
  const userFunctions = new Map<string, Extract<Stmt, { kind: "func_def" }>>();

  // Built-in constants via lookup fallback
  const BUILTIN_CONSTANTS: Record<string, MValue> = {
    pi: scalar(Math.PI),
    eps: scalar(Number.EPSILON),
    inf: scalar(Infinity),
    Inf: scalar(Infinity),
    nan: scalar(NaN),
    NaN: scalar(NaN),
    true: scalar(1),
    false: scalar(0),
    i: scalar(0, 1),
    j: scalar(0, 1),
    e: scalar(Math.E),
  };

  // Elementwise helpers
  const mapReal = (m: MValueMatrix, fn: (x: number) => number): MValueMatrix => ({
    kind: "matrix",
    rows: m.rows,
    cols: m.cols,
    re: m.re.map((row) => row.map(fn)),
  });

  const binaryElem = (
    a: MValueMatrix,
    b: MValueMatrix,
    op: string,
    line: number
  ): MValueMatrix => {
    const aScalar = a.rows === 1 && a.cols === 1;
    const bScalar = b.rows === 1 && b.cols === 1;
    const rows = aScalar ? b.rows : bScalar ? a.rows : a.rows;
    const cols = aScalar ? b.cols : bScalar ? a.cols : a.cols;
    if (!aScalar && !bScalar && (a.rows !== b.rows || a.cols !== b.cols)) {
      throw new MatlabError(
        `Matrix dimensions must agree (${a.rows}x${a.cols} vs ${b.rows}x${b.cols}) for '${op}'.`,
        line
      );
    }
    const hasIm = Boolean(a.im || b.im);
    const re: number[][] = [];
    const im: number[][] = hasIm ? [] : [];

    for (let r = 0; r < rows; r++) {
      const rr: number[] = [];
      const ii: number[] = [];
      for (let c = 0; c < cols; c++) {
        const ar = aScalar ? a.re[0][0] : a.re[r][c];
        const ai = aScalar ? a.im?.[0][0] ?? 0 : a.im?.[r][c] ?? 0;
        const br = bScalar ? b.re[0][0] : b.re[r][c];
        const bi = bScalar ? b.im?.[0][0] ?? 0 : b.im?.[r][c] ?? 0;
        let xr = 0;
        let xi = 0;
        switch (op) {
          case "+":
            xr = ar + br;
            xi = ai + bi;
            break;
          case "-":
            xr = ar - br;
            xi = ai - bi;
            break;
          case ".*":
            xr = ar * br - ai * bi;
            xi = ar * bi + ai * br;
            break;
          case "./": {
            const d = br * br + bi * bi;
            xr = (ar * br + ai * bi) / d;
            xi = (ai * br - ar * bi) / d;
            break;
          }
          case ".\\": {
            const d = ar * ar + ai * ai;
            xr = (br * ar + bi * ai) / d;
            xi = (bi * ar - br * ai) / d;
            break;
          }
          case ".^": {
            if (ai === 0 && bi === 0) {
              xr = Math.pow(ar, br);
              xi = 0;
              if (Number.isNaN(xr) && ar < 0) {
                const cRes = mathPow(complex(ar, 0), complex(br, 0)) as Complex;
                xr = cRes.re;
                xi = cRes.im;
              }
            } else {
              const cRes = mathPow(complex(ar, ai), complex(br, bi)) as Complex;
              xr = cRes.re;
              xi = cRes.im;
            }
            break;
          }
          case "==":
            xr = Math.abs(ar - br) < 1e-12 && Math.abs(ai - bi) < 1e-12 ? 1 : 0;
            break;
          case "~=":
            xr = Math.abs(ar - br) >= 1e-12 || Math.abs(ai - bi) >= 1e-12 ? 1 : 0;
            break;
          case "<":
            xr = ar < br ? 1 : 0;
            break;
          case "<=":
            xr = ar <= br ? 1 : 0;
            break;
          case ">":
            xr = ar > br ? 1 : 0;
            break;
          case ">=":
            xr = ar >= br ? 1 : 0;
            break;
          case "&":
          case "&&":
            xr = ar !== 0 && br !== 0 ? 1 : 0;
            break;
          case "|":
          case "||":
            xr = ar !== 0 || br !== 0 ? 1 : 0;
            break;
        }
        rr.push(xr);
        if (hasIm || Math.abs(xi) > 1e-14) ii.push(xi);
      }
      re.push(rr);
      if (hasIm) im.push(ii);
    }
    return hasIm ? matrixFromComplex(re, im) : matrixFromReal(re);
  };

  const matrixMul = (a: MValueMatrix, b: MValueMatrix, line: number): MValueMatrix => {
    if ((a.rows === 1 && a.cols === 1) || (b.rows === 1 && b.cols === 1)) {
      return binaryElem(a, b, ".*", line);
    }
    if (a.cols !== b.rows) {
      throw new MatlabError(
        `Inner matrix dimensions must agree (${a.rows}x${a.cols} * ${b.rows}x${b.cols}). Use .* for element-wise multiplication.`,
        line
      );
    }
    const hasIm = Boolean(a.im || b.im);
    const re: number[][] = Array.from({ length: a.rows }, () => new Array(b.cols).fill(0));
    const im: number[][] | undefined = hasIm
      ? Array.from({ length: a.rows }, () => new Array(b.cols).fill(0))
      : undefined;
    for (let r = 0; r < a.rows; r++) {
      for (let c = 0; c < b.cols; c++) {
        let sr = 0;
        let si = 0;
        for (let k = 0; k < a.cols; k++) {
          const ar = a.re[r][k];
          const ai = a.im?.[r][k] ?? 0;
          const br = b.re[k][c];
          const bi = b.im?.[k][c] ?? 0;
          sr += ar * br - ai * bi;
          si += ar * bi + ai * br;
        }
        re[r][c] = sr;
        if (im) im[r][c] = si;
      }
    }
    return im ? matrixFromComplex(re, im) : matrixFromReal(re);
  };

  const transposeMatrix = (m: MValueMatrix, conjugate: boolean): MValueMatrix => {
    const re: number[][] = Array.from({ length: m.cols }, (_, c) =>
      Array.from({ length: m.rows }, (_, r) => m.re[r][c])
    );
    if (!m.im) return matrixFromReal(re);
    const im: number[][] = Array.from({ length: m.cols }, (_, c) =>
      Array.from({ length: m.rows }, (_, r) => (conjugate ? -m.im![r][c] : m.im![r][c]))
    );
    return matrixFromComplex(re, im);
  };

  // Call any function handle (closure or named)
  const invokeCallable = (fn: MValue, args: MValue[], env: Env, line: number): MValue => {
    if (fn.kind === "closure") {
      callDepth += 1;
      if (callDepth > maxDepth) {
        throw new MatlabError("Maximum recursion depth exceeded.", line);
      }
      try {
        const localEnv: Env = { vars: new Map(), parent: fn.env };
        fn.params.forEach((p, idx) => {
          localEnv.vars.set(p, args[idx] ?? emptyMatrix());
        });
        return evalExpr(fn.body, localEnv);
      } finally {
        callDepth -= 1;
      }
    }
    if (fn.kind === "named_fn") {
      const outs = callFunctionByName(fn.name, args, env, line, 1);
      return outs[0] ?? emptyMatrix();
    }
    throw new MatlabError("Object is not callable as a function handle.", line);
  };

  const parseLineSpec = (spec: string): { color?: string; style?: "solid" | "dashed" | "dotted" | "none" } => {
    const colorMap: Record<string, string> = {
      b: "#2563EB",
      r: "#DC2626",
      g: "#059669",
      k: "#0F172A",
      m: "#7C3AED",
      c: "#0891B2",
      y: "#D97706",
    };
    let color: string | undefined;
    let style: "solid" | "dashed" | "dotted" | "none" | undefined;
    for (const key of Object.keys(colorMap)) {
      if (spec.includes(key)) {
        color = colorMap[key];
        break;
      }
    }
    if (spec.includes("--")) style = "dashed";
    else if (spec.includes(":")) style = "dotted";
    else if (spec.includes("-")) style = "solid";
    else if (/[ox+*s.^v]/.test(spec)) style = "none";
    return { color, style };
  };

  // Evaluate built-in or user-defined function returning array of outputs
  const callFunctionByName = (
    name: string,
    args: MValue[],
    env: Env,
    line: number,
    nargout = 1
  ): MValue[] => {
    tick(line);

    // 1. User-defined local functions
    const userFn = userFunctions.get(name);
    if (userFn) {
      callDepth += 1;
      if (callDepth > maxDepth) {
        throw new MatlabError(`Maximum recursion depth exceeded in '${name}'.`, line);
      }
      try {
        const localEnv: Env = { vars: new Map(), parent: globalEnv };
        userFn.params.forEach((p, idx) => {
          localEnv.vars.set(p, args[idx] ?? emptyMatrix());
        });
        try {
          execBlock(userFn.body, localEnv);
        } catch (sig) {
          if (!(sig instanceof ReturnSignal)) throw sig;
        }
        return userFn.returns.map((rName) => localEnv.vars.get(rName) ?? emptyMatrix());
      } finally {
        callDepth -= 1;
      }
    }

    // Helper for unary real/complex math functions
    const mathFnMap: Record<string, (x: number) => number> = {
      sin: Math.sin,
      cos: Math.cos,
      tan: Math.tan,
      cot: (x) => 1 / Math.tan(x),
      sec: (x) => 1 / Math.cos(x),
      csc: (x) => 1 / Math.sin(x),
      sind: (x) => Math.sin((x * Math.PI) / 180),
      cosd: (x) => Math.cos((x * Math.PI) / 180),
      tand: (x) => Math.tan((x * Math.PI) / 180),
      asin: Math.asin,
      acos: Math.acos,
      atan: Math.atan,
      sinh: Math.sinh,
      cosh: Math.cosh,
      tanh: Math.tanh,
      asinh: Math.asinh,
      acosh: Math.acosh,
      atanh: Math.atanh,
      exp: Math.exp,
      log: Math.log,
      log10: Math.log10,
      log2: Math.log2,
      sign: Math.sign,
      floor: Math.floor,
      ceil: Math.ceil,
      round: Math.round,
      fix: (x) => Math.trunc(x),
      deg2rad: (x) => (x * Math.PI) / 180,
      rad2deg: (x) => (x * 180) / Math.PI,
      gamma: (x) => Number(mathGamma(x)),
      erf: (x) => Number(mathErf(x)),
      erfc: (x) => 1 - Number(mathErf(x)),
      factorial: (x) => Number(mathGamma(x + 1)),
    };

    if (name in mathFnMap) {
      const m = asMatrix(args[0] ?? emptyMatrix(), line);
      if (m.im && ["sin", "cos", "exp", "log", "tan"].includes(name)) {
        const re: number[][] = [];
        const im: number[][] = [];
        for (let r = 0; r < m.rows; r++) {
          const rr: number[] = [];
          const ii: number[] = [];
          for (let c = 0; c < m.cols; c++) {
            const z = complex(m.re[r][c], m.im[r][c]);
            const out = (
              name === "sin"
                ? mathSin(z)
                : name === "cos"
                ? mathCos(z)
                : name === "exp"
                ? mathExp(z)
                : name === "log"
                ? mathLog(z)
                : mathTan(z)
            ) as Complex;
            rr.push(out.re);
            ii.push(out.im);
          }
          re.push(rr);
          im.push(ii);
        }
        return [matrixFromComplex(re, im)];
      }
      return [mapReal(m, mathFnMap[name])];
    }

    switch (name) {
      case "sqrt": {
        const m = asMatrix(args[0], line);
        const needsComplex =
          Boolean(m.im) || m.re.some((row) => row.some((v) => v < 0));
        if (!needsComplex) return [mapReal(m, Math.sqrt)];
        const re: number[][] = [];
        const im: number[][] = [];
        for (let r = 0; r < m.rows; r++) {
          const rr: number[] = [];
          const ii: number[] = [];
          for (let c = 0; c < m.cols; c++) {
            const z = mathSqrt(complex(m.re[r][c], m.im?.[r][c] ?? 0)) as Complex;
            rr.push(z.re);
            ii.push(z.im);
          }
          re.push(rr);
          im.push(ii);
        }
        return [matrixFromComplex(re, im)];
      }
      case "abs": {
        const m = asMatrix(args[0], line);
        const re = m.re.map((row, r) =>
          row.map((v, c) => Math.hypot(v, m.im?.[r][c] ?? 0))
        );
        return [matrixFromReal(re)];
      }
      case "angle": {
        const m = asMatrix(args[0], line);
        const re = m.re.map((row, r) =>
          row.map((v, c) => Math.atan2(m.im?.[r][c] ?? 0, v))
        );
        return [matrixFromReal(re)];
      }
      case "real": {
        const m = asMatrix(args[0], line);
        return [matrixFromReal(m.re.map((r) => r.slice()))];
      }
      case "imag": {
        const m = asMatrix(args[0], line);
        return [
          matrixFromReal(
            m.im ? m.im.map((r) => r.slice()) : m.re.map((r) => r.map(() => 0))
          ),
        ];
      }
      case "conj": {
        const m = asMatrix(args[0], line);
        if (!m.im) return [m];
        return [matrixFromComplex(m.re, m.im.map((r) => r.map((v) => -v)))];
      }
      case "atan2":
        return [binaryElem(asMatrix(args[0], line), asMatrix(args[1], line), ".*", line).re.length ? matrixFromReal(asMatrix(args[0], line).re.map((row, r) => row.map((y, c) => Math.atan2(y, asMatrix(args[1], line).re[r]?.[c] ?? asMatrix(args[1], line).re[0][0])))) : emptyMatrix()];
      case "mod": {
        const a = asMatrix(args[0], line);
        const b = asMatrix(args[1], line);
        const bs = toNum(b, line);
        return [mapReal(a, (x) => ((x % bs) + bs) % bs)];
      }
      case "rem": {
        const a = asMatrix(args[0], line);
        const bs = toNum(args[1], line);
        return [mapReal(a, (x) => x % bs)];
      }

      // Constructors
      case "zeros":
      case "ones": {
        const fill = name === "zeros" ? 0 : 1;
        const r = Math.max(0, Math.min(500, Math.round(toNum(args[0] ?? scalar(1), line))));
        const c =
          args.length >= 2
            ? Math.max(0, Math.min(500, Math.round(toNum(args[1], line))))
            : r;
        if (r === 0 || c === 0) return [emptyMatrix()];
        return [matrixFromReal(Array.from({ length: r }, () => new Array(c).fill(fill)))];
      }
      case "eye": {
        const r = Math.max(0, Math.min(300, Math.round(toNum(args[0] ?? scalar(1), line))));
        const c = args.length >= 2 ? Math.max(0, Math.min(300, Math.round(toNum(args[1], line)))) : r;
        return [
          matrixFromReal(
            Array.from({ length: r }, (_, i) =>
              Array.from({ length: c }, (_, j) => (i === j ? 1 : 0))
            )
          ),
        ];
      }
      case "rand": {
        const r = Math.max(1, Math.min(400, Math.round(toNum(args[0] ?? scalar(1), line))));
        const c = args.length >= 2 ? Math.max(1, Math.min(400, Math.round(toNum(args[1], line)))) : args.length === 1 ? r : 1;
        return [matrixFromReal(Array.from({ length: r }, () => Array.from({ length: c }, () => nextRand())))];
      }
      case "randn": {
        const r = Math.max(1, Math.min(400, Math.round(toNum(args[0] ?? scalar(1), line))));
        const c = args.length >= 2 ? Math.max(1, Math.min(400, Math.round(toNum(args[1], line)))) : args.length === 1 ? r : 1;
        return [matrixFromReal(Array.from({ length: r }, () => Array.from({ length: c }, () => nextRandn())))];
      }
      case "rng": {
        const seed = args[0] && args[0].kind === "matrix" ? Math.round(toNum(args[0], line)) : 42;
        prngState = Math.abs(seed * 2654435761) >>> 0 || 123456789;
        return [emptyMatrix()];
      }
      case "linspace": {
        const a = toNum(args[0], line);
        const b = toNum(args[1], line);
        const n = args[2] ? Math.round(toNum(args[2], line)) : 100;
        if (n <= 0) return [emptyMatrix()];
        if (n === 1) return [scalar(b)];
        const out: number[] = [];
        for (let k = 0; k < n; k++) out.push(a + ((b - a) * k) / (n - 1));
        return [rowVec(out)];
      }
      case "logspace": {
        const a = toNum(args[0], line);
        const b = toNum(args[1], line);
        const n = args[2] ? Math.round(toNum(args[2], line)) : 50;
        const out: number[] = [];
        for (let k = 0; k < n; k++) out.push(Math.pow(10, a + ((b - a) * k) / Math.max(1, n - 1)));
        return [rowVec(out)];
      }
      case "meshgrid": {
        const xv = flattenReal(asMatrix(args[0], line));
        const yv = args[1] ? flattenReal(asMatrix(args[1], line)) : xv;
        const X = yv.map(() => xv.slice());
        const Y = yv.map((y) => xv.map(() => y));
        return [matrixFromReal(X), matrixFromReal(Y)];
      }
      case "diag": {
        const m = asMatrix(args[0], line);
        if (m.rows === 1 || m.cols === 1) {
          const v = flattenReal(m);
          const n = v.length;
          return [matrixFromReal(Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => (r === c ? v[r] : 0))))];
        }
        const k = Math.min(m.rows, m.cols);
        return [colVec(Array.from({ length: k }, (_, i) => m.re[i][i]))];
      }
      case "size": {
        const m = asMatrix(args[0], line);
        if (args[1]) {
          const dim = toNum(args[1], line);
          return [scalar(dim === 1 ? m.rows : dim === 2 ? m.cols : 1)];
        }
        if (nargout >= 2) return [scalar(m.rows), scalar(m.cols)];
        return [rowVec([m.rows, m.cols])];
      }
      case "length": {
        const m = asMatrix(args[0], line);
        return [scalar(Math.max(m.rows, m.cols))];
      }
      case "numel": {
        const m = asMatrix(args[0], line);
        return [scalar(m.rows * m.cols)];
      }
      case "isempty":
        return [scalar(args[0].kind === "matrix" && args[0].rows * args[0].cols === 0 ? 1 : 0)];
      case "isnan":
        return [mapReal(asMatrix(args[0], line), (x) => (Number.isNaN(x) ? 1 : 0))];
      case "isinf":
        return [mapReal(asMatrix(args[0], line), (x) => (Number.isFinite(x) ? 0 : 1))];
      case "isfinite":
        return [mapReal(asMatrix(args[0], line), (x) => (Number.isFinite(x) ? 1 : 0))];
      case "transpose":
        return [transposeMatrix(asMatrix(args[0], line), false)];
      case "ctranspose":
        return [transposeMatrix(asMatrix(args[0], line), true)];
      case "reshape": {
        const m = asMatrix(args[0], line);
        const flat = flattenReal(m);
        const r = Math.round(toNum(args[1], line));
        const c = Math.round(toNum(args[2], line));
        if (r * c !== flat.length) {
          throw new MatlabError("reshape: number of elements must not change.", line);
        }
        const re = Array.from({ length: r }, (_, ri) =>
          Array.from({ length: c }, (_, ci) => flat[ci * r + ri])
        );
        return [matrixFromReal(re)];
      }
      case "fliplr": {
        const m = asMatrix(args[0], line);
        return [matrixFromReal(m.re.map((row) => row.slice().reverse()))];
      }
      case "flipud": {
        const m = asMatrix(args[0], line);
        return [matrixFromReal(m.re.slice().reverse().map((row) => row.slice()))];
      }
      case "find": {
        const flat = flattenReal(asMatrix(args[0], line));
        const idxs: number[] = [];
        flat.forEach((v, i) => {
          if (v !== 0) idxs.push(i + 1);
        });
        return [colVec(idxs)];
      }
      case "sort": {
        const flat = flattenReal(asMatrix(args[0], line));
        const pairs = flat.map((v, i) => ({ v, i: i + 1 })).sort((a, b) => a.v - b.v);
        if (nargout >= 2) {
          return [rowVec(pairs.map((p) => p.v)), rowVec(pairs.map((p) => p.i))];
        }
        return [rowVec(pairs.map((p) => p.v))];
      }
      case "diff": {
        const v = flattenReal(asMatrix(args[0], line));
        const out: number[] = [];
        for (let i = 1; i < v.length; i++) out.push(v[i] - v[i - 1]);
        return [rowVec(out)];
      }
      case "cumsum": {
        const v = flattenReal(asMatrix(args[0], line));
        let acc = 0;
        return [rowVec(v.map((x) => (acc += x)))];
      }

      // Statistics
      case "sum": {
        const m = asMatrix(args[0], line);
        if (m.rows === 1 || m.cols === 1) {
          return [scalar(flattenReal(m).reduce((a, b) => a + b, 0))];
        }
        const cols = Array.from({ length: m.cols }, (_, c) =>
          m.re.reduce((acc, row) => acc + row[c], 0)
        );
        return [rowVec(cols)];
      }
      case "prod": {
        const m = asMatrix(args[0], line);
        return [scalar(flattenReal(m).reduce((a, b) => a * b, 1))];
      }
      case "mean": {
        const v = flattenReal(asMatrix(args[0], line));
        return [scalar(v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN)];
      }
      case "median": {
        const v = flattenReal(asMatrix(args[0], line)).sort((a, b) => a - b);
        if (!v.length) return [scalar(NaN)];
        const mid = Math.floor(v.length / 2);
        return [scalar(v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2)];
      }
      case "var": {
        const v = flattenReal(asMatrix(args[0], line));
        if (v.length < 2) return [scalar(0)];
        const mu = v.reduce((a, b) => a + b, 0) / v.length;
        return [scalar(v.reduce((a, b) => a + (b - mu) ** 2, 0) / (v.length - 1))];
      }
      case "std": {
        const v = flattenReal(asMatrix(args[0], line));
        if (v.length < 2) return [scalar(0)];
        const mu = v.reduce((a, b) => a + b, 0) / v.length;
        return [scalar(Math.sqrt(v.reduce((a, b) => a + (b - mu) ** 2, 0) / (v.length - 1)))];
      }
      case "min": {
        if (args.length >= 2) {
          const a = asMatrix(args[0], line);
          const b = asMatrix(args[1], line);
          return [binaryElem(a, b, ".*", line).rows ? matrixFromReal(a.re.map((row, r) => row.map((v, c) => Math.min(v, b.re[r]?.[c] ?? b.re[0][0])))) : emptyMatrix()];
        }
        const v = flattenReal(asMatrix(args[0], line));
        let best = Infinity;
        let idx = 1;
        v.forEach((x, i) => {
          if (x < best) {
            best = x;
            idx = i + 1;
          }
        });
        return nargout >= 2 ? [scalar(best), scalar(idx)] : [scalar(best)];
      }
      case "max": {
        if (args.length >= 2) {
          const a = asMatrix(args[0], line);
          const b = asMatrix(args[1], line);
          return [matrixFromReal(a.re.map((row, r) => row.map((v, c) => Math.max(v, b.re[r]?.[c] ?? b.re[0][0]))))];
        }
        const v = flattenReal(asMatrix(args[0], line));
        let best = -Infinity;
        let idx = 1;
        v.forEach((x, i) => {
          if (x > best) {
            best = x;
            idx = i + 1;
          }
        });
        return nargout >= 2 ? [scalar(best), scalar(idx)] : [scalar(best)];
      }

      // Linear Algebra (powered by mathjs)
      case "det": {
        const m = asMatrix(args[0], line);
        return [scalar(Number(mathDet(m.re)))];
      }
      case "inv": {
        const m = asMatrix(args[0], line);
        return [matrixFromReal(mathInv(m.re) as number[][])];
      }
      case "trace": {
        const m = asMatrix(args[0], line);
        let s = 0;
        for (let i = 0; i < Math.min(m.rows, m.cols); i++) s += m.re[i][i];
        return [scalar(s)];
      }
      case "norm": {
        const m = asMatrix(args[0], line);
        const flat = flattenReal(m);
        return [scalar(Math.sqrt(flat.reduce((a, b) => a + b * b, 0)))];
      }
      case "dot": {
        const a = flattenReal(asMatrix(args[0], line));
        const b = flattenReal(asMatrix(args[1], line));
        let s = 0;
        for (let i = 0; i < Math.min(a.length, b.length); i++) s += a[i] * b[i];
        return [scalar(s)];
      }
      case "cross": {
        const a = flattenReal(asMatrix(args[0], line));
        const b = flattenReal(asMatrix(args[1], line));
        return [rowVec([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]])];
      }
      case "eig": {
        const m = asMatrix(args[0], line);
        try {
          const res = mathEigs(m.re) as {
            values: (number | Complex)[];
            eigenvectors?: { value: number | Complex; vector: (number | Complex)[] }[];
          };
          const vals = res.values.map((v) =>
            typeof v === "number" ? { re: v, im: 0 } : { re: v.re, im: v.im }
          );
          if (nargout >= 2 && res.eigenvectors) {
            const n = m.rows;
            const Vre = Array.from({ length: n }, () => new Array(n).fill(0));
            const Dre = Array.from({ length: n }, () => new Array(n).fill(0));
            res.eigenvectors.slice(0, n).forEach((ev, col) => {
              Dre[col][col] = typeof ev.value === "number" ? ev.value : ev.value.re;
              ev.vector.forEach((x, row) => {
                Vre[row][col] = typeof x === "number" ? x : x.re;
              });
            });
            return [matrixFromReal(Vre), matrixFromReal(Dre)];
          }
          return [
            matrixFromComplex(
              vals.map((v) => [v.re]),
              vals.map((v) => [v.im])
            ),
          ];
        } catch {
          throw new MatlabError("eig() could not converge on the given matrix.", line);
        }
      }
      case "lu": {
        const m = asMatrix(args[0], line);
        const res = mathLup(m.re) as { L: number[][]; U: number[][] };
        return [matrixFromReal(res.L), matrixFromReal(res.U)];
      }
      case "qr": {
        const m = asMatrix(args[0], line);
        const res = mathQr(m.re) as { Q: number[][]; R: number[][] };
        return [matrixFromReal(res.Q), matrixFromReal(res.R)];
      }
      case "rank": {
        const m = asMatrix(args[0], line);
        // Simple Gaussian elimination rank
        const A = m.re.map((r) => r.slice());
        let rnk = 0;
        for (let c = 0; c < m.cols && rnk < m.rows; c++) {
          let pivot = rnk;
          for (let r = rnk + 1; r < m.rows; r++) {
            if (Math.abs(A[r][c]) > Math.abs(A[pivot][c])) pivot = r;
          }
          if (Math.abs(A[pivot][c]) < 1e-10) continue;
          [A[rnk], A[pivot]] = [A[pivot], A[rnk]];
          const p = A[rnk][c];
          for (let r = rnk + 1; r < m.rows; r++) {
            const f = A[r][c] / p;
            for (let j = c; j < m.cols; j++) A[r][j] -= f * A[rnk][j];
          }
          rnk += 1;
        }
        return [scalar(rnk)];
      }

      // FFT & Signal Processing
      case "fft": {
        const m = asMatrix(args[0], line);
        const reIn = flattenReal(m);
        const imIn = m.im ? flattenReal({ ...m, re: m.im }) : reIn.map(() => 0);
        const res = computeFft(reIn, imIn, false);
        return [matrixFromComplex([res.re], [res.im])];
      }
      case "ifft": {
        const m = asMatrix(args[0], line);
        const reIn = flattenReal(m);
        const imIn = m.im ? flattenReal({ ...m, re: m.im }) : reIn.map(() => 0);
        const res = computeFft(reIn, imIn, true);
        return [matrixFromComplex([res.re], [res.im])];
      }
      case "fftshift": {
        const m = asMatrix(args[0], line);
        const n = m.cols > 1 ? m.cols : m.rows;
        const half = Math.floor(n / 2);
        const reFlat = flattenReal(m);
        const imFlat = m.im ? flattenReal({ ...m, re: m.im }) : reFlat.map(() => 0);
        const sr = [...reFlat.slice(half), ...reFlat.slice(0, half)];
        const si = [...imFlat.slice(half), ...imFlat.slice(0, half)];
        return [m.rows === 1 ? matrixFromComplex([sr], [si]) : matrixFromComplex(sr.map((x) => [x]), si.map((x) => [x]))];
      }

      // Polynomials
      case "roots": {
        const c = flattenReal(asMatrix(args[0], line));
        const res = polyRoots(c);
        return [matrixFromComplex(res.re.map((v) => [v]), res.im.map((v) => [v]))];
      }
      case "polyval": {
        const p = flattenReal(asMatrix(args[0], line));
        const x = asMatrix(args[1], line);
        return [
          mapReal(x, (xv) => {
            let acc = 0;
            for (const coeff of p) acc = acc * xv + coeff;
            return acc;
          }),
        ];
      }
      case "polyfit": {
        const x = flattenReal(asMatrix(args[0], line));
        const y = flattenReal(asMatrix(args[1], line));
        const deg = Math.max(0, Math.min(10, Math.round(toNum(args[2], line))));
        const A = x.map((xv) => Array.from({ length: deg + 1 }, (_, j) => Math.pow(xv, deg - j)));
        const B = y.map((yv) => [yv]);
        const sol = solveLinearLeastSquares(A, B, line);
        return [rowVec(sol.map((r) => r[0]))];
      }
      case "conv": {
        const a = flattenReal(asMatrix(args[0], line));
        const b = flattenReal(asMatrix(args[1], line));
        const out = new Array(Math.max(0, a.length + b.length - 1)).fill(0);
        for (let i = 0; i < a.length; i++) {
          for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j];
        }
        return [rowVec(out)];
      }

      // Numerical Solvers: ODE45 / ODE23 (RK4 fixed-adaptive step solver)
      case "ode45":
      case "ode23": {
        const odefun = args[0];
        const tspan = flattenReal(asMatrix(args[1], line));
        const y0 = flattenReal(asMatrix(args[2], line));
        if (tspan.length < 2) throw new MatlabError("ode45 requires tspan = [t0 tf].", line);
        const t0 = tspan[0];
        const tf = tspan[tspan.length - 1];
        const stepsCount = Math.min(400, Math.max(120, Math.round(Math.abs(tf - t0) * 40)));
        const dt = (tf - t0) / stepsCount;

        const evalDeriv = (tv: number, yv: number[]): number[] => {
          const out = invokeCallable(odefun, [scalar(tv), colVec(yv)], env, line);
          return flattenReal(asMatrix(out, line));
        };

        const ts: number[] = [t0];
        const ys: number[][] = [y0.slice()];
        let t = t0;
        let y = y0.slice();

        for (let k = 0; k < stepsCount; k++) {
          tick(line);
          // Classical 4th-order Runge-Kutta with 2 substeps per output sample for accuracy
          const h = dt / 2;
          for (let sub = 0; sub < 2; sub++) {
            const k1 = evalDeriv(t, y);
            const k2 = evalDeriv(t + h / 2, y.map((v, i) => v + (h / 2) * (k1[i] ?? 0)));
            const k3 = evalDeriv(t + h / 2, y.map((v, i) => v + (h / 2) * (k2[i] ?? 0)));
            const k4 = evalDeriv(t + h, y.map((v, i) => v + h * (k3[i] ?? 0)));
            y = y.map((v, i) => v + (h / 6) * ((k1[i] ?? 0) + 2 * (k2[i] ?? 0) + 2 * (k3[i] ?? 0) + (k4[i] ?? 0)));
            t += h;
          }
          ts.push(t);
          ys.push(y.slice());
        }
        return [colVec(ts), matrixFromReal(ys)];
      }

      case "trapz": {
        const y = args.length >= 2 ? flattenReal(asMatrix(args[1], line)) : flattenReal(asMatrix(args[0], line));
        const x = args.length >= 2 ? flattenReal(asMatrix(args[0], line)) : y.map((_, i) => i + 1);
        let area = 0;
        for (let i = 1; i < Math.min(x.length, y.length); i++) {
          area += 0.5 * (y[i] + y[i - 1]) * (x[i] - x[i - 1]);
        }
        return [scalar(area)];
      }

      case "integral":
      case "quad": {
        const fn = args[0];
        const a = toNum(args[1], line);
        const b = toNum(args[2], line);
        const n = 200;
        const h = (b - a) / n;
        const evalF = (xv: number) => toNum(invokeCallable(fn, [scalar(xv)], env, line), line);
        let s = evalF(a) + evalF(b);
        for (let i = 1; i < n; i++) {
          s += (i % 2 === 0 ? 2 : 4) * evalF(a + i * h);
        }
        return [scalar((s * h) / 3)];
      }

      case "fzero": {
        const fn = args[0];
        const x0 = toNum(args[1], line);
        const evalF = (xv: number) => toNum(invokeCallable(fn, [scalar(xv)], env, line), line);
        let a = x0 - 0.1 * (Math.abs(x0) || 1);
        let b = x0 + 0.1 * (Math.abs(x0) || 1);
        for (let k = 0; k < 80; k++) {
          const fa = evalF(a);
          const fb = evalF(b);
          if (Math.abs(fb) < 1e-12) return [scalar(b)];
          if (Math.abs(fb - fa) < 1e-15) break;
          const next = b - fb * ((b - a) / (fb - fa));
          a = b;
          b = next;
          if (!Number.isFinite(b)) break;
        }
        return [scalar(b)];
      }

      case "interp1": {
        const x = flattenReal(asMatrix(args[0], line));
        const y = flattenReal(asMatrix(args[1], line));
        const xq = asMatrix(args[2], line);
        const lerp = (xv: number): number => {
          if (xv <= x[0]) return y[0];
          if (xv >= x[x.length - 1]) return y[y.length - 1];
          for (let i = 1; i < x.length; i++) {
            if (xv <= x[i]) {
              const t = (xv - x[i - 1]) / (x[i] - x[i - 1] || 1);
              return y[i - 1] + t * (y[i] - y[i - 1]);
            }
          }
          return NaN;
        };
        return [mapReal(xq, lerp)];
      }

      // Dataset I/O (in-memory only!)
      case "csvread":
      case "readmatrix":
      case "dlmread": {
        const fname = args[0]?.kind === "string" ? args[0].value : "";
        const base = fname.split(/[\\/]/).pop() || fname;
        const content = datasetMap.get(base);
        if (content === undefined) {
          throw new MatlabError(
            `Dataset '${fname}' not found. Attach it under Supporting Datasets in the left panel.`,
            line
          );
        }
        const rows = parseCsvDataset(content);
        if (rows.length === 0) return [emptyMatrix()];
        const maxCols = Math.max(...rows.map((r) => r.length));
        const padded = rows.map((r) => (r.length === maxCols ? r : [...r, ...new Array(maxCols - r.length).fill(NaN)]));
        return [matrixFromReal(padded)];
      }

      // Output & Strings
      case "disp": {
        if (args.length > 0) stdoutChunks.push(formatValueForDisplay(args[0]) + "\n");
        return [emptyMatrix()];
      }
      case "fprintf": {
        if (args.length === 0) return [scalar(0)];
        const fmt = args[0].kind === "string" ? args[0].value : formatValueForDisplay(args[0]);
        const formatted = applyPrintfFormat(fmt, args.slice(1));
        stdoutChunks.push(formatted);
        return [scalar(formatted.length)];
      }
      case "sprintf": {
        const fmt = args[0]?.kind === "string" ? args[0].value : "";
        return [{ kind: "string", value: applyPrintfFormat(fmt, args.slice(1)) }];
      }
      case "num2str":
        return [{ kind: "string", value: formatValueForDisplay(args[0] ?? emptyMatrix()) }];
      case "mat2str":
        return [{ kind: "string", value: formatPreview(args[0] ?? emptyMatrix()) }];
      case "error": {
        const msg = args[0]?.kind === "string" ? args[0].value : "Runtime error.";
        throw new MatlabError(msg, line);
      }
      case "warning": {
        const msg = args[0]?.kind === "string" ? args[0].value : "Warning";
        stderrChunks.push(`Warning: ${msg}\n`);
        return [emptyMatrix()];
      }
      case "clc":
        stdoutChunks.length = 0;
        return [emptyMatrix()];
      case "clear":
      case "clearvars":
        if (args.length === 0 || (args[0].kind === "string" && args[0].value === "all")) {
          globalEnv.vars.clear();
        }
        return [emptyMatrix()];
      case "close":
        if (args[0]?.kind === "string" && args[0].value === "all") {
          figures.length = 0;
          activeFigure = null;
        }
        return [emptyMatrix()];
      case "more":
      case "format":
      case "axis":
        return [emptyMatrix()];
      case "tic":
        ticStart = Date.now();
        return [emptyMatrix()];
      case "toc": {
        const elapsed = (Date.now() - ticStart) / 1000;
        if (nargout === 0) stdoutChunks.push(`Elapsed time is ${elapsed.toFixed(4)} seconds.\n`);
        return [scalar(elapsed)];
      }
      case "lsolve":
        return [matrixFromReal(mathLsolve(asMatrix(args[0], line).re, asMatrix(args[1], line).re) as number[][])];
      case "usolve":
        return [matrixFromReal(mathUsolve(asMatrix(args[0], line).re, asMatrix(args[1], line).re) as number[][])];

      // Plotting
      case "figure": {
        activeFigure = createFigureState(figures.length + 1);
        figures.push(activeFigure);
        return [scalar(figures.length)];
      }
      case "subplot": {
        const rows = Math.max(1, Math.min(3, Math.round(toNum(args[0], line))));
        const cols = Math.max(1, Math.min(3, Math.round(toNum(args[1], line))));
        const idx = Math.max(1, Math.min(rows * cols, Math.round(toNum(args[2], line))));
        const fig = ensureFigure();
        fig.rows = rows;
        fig.cols = cols;
        fig.activeAxesIndex = idx;
        if (!fig.axesMap.has(idx)) {
          fig.axesMap.set(idx, createAxesState(rows, cols, idx));
        }
        return [scalar(idx)];
      }
      case "plot":
      case "semilogy":
      case "loglog":
      case "scatter":
      case "bar":
      case "stem": {
        const ax = ensureAxes();
        if (!ax.hold) {
          ax.series = [];
          ax.colorIndex = 0;
        }
        const plotType = name === "plot" ? "line" : name;
        let i = 0;
        while (i < args.length) {
          const a = args[i];
          if (a.kind === "string") break;
          let xData: number[] = [];
          let yData: number[] = [];
          if (i + 1 < args.length && args[i + 1].kind === "matrix") {
            const xMat = asMatrix(a, line);
            const yMat = asMatrix(args[i + 1], line);
            xData = flattenReal(xMat);
            yData = flattenReal(yMat);
            i += 2;
          } else {
            const yMat = asMatrix(a, line);
            yData = flattenReal(yMat);
            xData = yData.map((_, k) => k + 1);
            i += 1;
          }

          let color = nextPlotColor(ax);
          let style: "solid" | "dashed" | "dotted" | "none" = plotType === "scatter" ? "none" : "solid";
          let lineWidth = 2;

          // Consume optional format string & Name-Value pairs
          while (i < args.length && args[i].kind === "string") {
            const key = (args[i] as MValueString).value;
            const low = key.toLowerCase();
            if (low === "linewidth" && args[i + 1]) {
              lineWidth = Math.max(0.8, Math.min(5, toNum(args[i + 1], line)));
              i += 2;
            } else if (low === "displayname" && args[i + 1]?.kind === "string") {
              ax.legend.push((args[i + 1] as MValueString).value);
              i += 2;
            } else if (low === "color" && args[i + 1]?.kind === "string") {
              const parsed = parseLineSpec((args[i + 1] as MValueString).value);
              if (parsed.color) color = parsed.color;
              i += 2;
            } else if (low === "markersize" && args[i + 1]) {
              i += 2;
            } else {
              const spec = parseLineSpec(key);
              if (spec.color) color = spec.color;
              if (spec.style) style = spec.style;
              i += 1;
              if (!["linewidth", "displayname", "color"].includes(low)) break;
            }
          }

          ax.series.push({ type: plotType, x: xData, y: yData, color, lineWidth, style });
        }
        return [emptyMatrix()];
      }
      case "hist":
      case "histogram": {
        const ax = ensureAxes();
        if (!ax.hold) {
          ax.series = [];
          ax.colorIndex = 0;
        }
        const vals = flattenReal(asMatrix(args[0], line)).filter((v) => Number.isFinite(v));
        const bins = args[1] && args[1].kind === "matrix" ? Math.max(3, Math.round(toNum(args[1], line))) : Math.min(20, Math.max(5, Math.round(Math.sqrt(vals.length))));
        if (vals.length > 0) {
          const minV = Math.min(...vals);
          const maxV = Math.max(...vals);
          const span = maxV - minV || 1;
          const counts = new Array(bins).fill(0);
          vals.forEach((v) => {
            const idx = Math.min(bins - 1, Math.floor(((v - minV) / span) * bins));
            counts[idx] += 1;
          });
          const centers = Array.from({ length: bins }, (_, i) => minV + ((i + 0.5) / bins) * span);
          ax.series.push({ type: "hist", x: centers, y: counts, color: nextPlotColor(ax) });
        }
        return [emptyMatrix()];
      }
      case "surf":
      case "mesh":
      case "contour":
      case "imagesc": {
        const ax = ensureAxes();
        if (!ax.hold) ax.series = [];
        let x: number[] = [];
        let y: number[] = [];
        let zMat: MValueMatrix;
        if (args.length >= 3) {
          const X = asMatrix(args[0], line);
          const Y = asMatrix(args[1], line);
          zMat = asMatrix(args[2], line);
          x = X.rows > 1 ? X.re[0].slice() : flattenReal(X);
          y = Y.cols > 1 ? Y.re.map((r) => r[0]) : flattenReal(Y);
        } else {
          zMat = asMatrix(args[0], line);
          x = Array.from({ length: zMat.cols }, (_, i) => i + 1);
          y = Array.from({ length: zMat.rows }, (_, i) => i + 1);
        }
        ax.series.push({ type: "heatmap", x, y, z: zMat.re, color: "#2563EB" });
        return [emptyMatrix()];
      }
      case "grid": {
        const ax = ensureAxes();
        const mode = args[0]?.kind === "string" ? args[0].value.toLowerCase() : "on";
        ax.grid = mode !== "off";
        return [emptyMatrix()];
      }
      case "hold": {
        const ax = ensureAxes();
        const mode = args[0]?.kind === "string" ? args[0].value.toLowerCase() : "on";
        ax.hold = mode !== "off";
        return [emptyMatrix()];
      }
      case "title":
        ensureAxes().title = args[0]?.kind === "string" ? args[0].value : formatValueForDisplay(args[0]);
        return [emptyMatrix()];
      case "xlabel":
        ensureAxes().xlabel = args[0]?.kind === "string" ? args[0].value : formatValueForDisplay(args[0]);
        return [emptyMatrix()];
      case "ylabel":
        ensureAxes().ylabel = args[0]?.kind === "string" ? args[0].value : formatValueForDisplay(args[0]);
        return [emptyMatrix()];
      case "zlabel":
        return [emptyMatrix()];
      case "legend": {
        const ax = ensureAxes();
        if (args.length === 1 && args[0].kind === "matrix") return [emptyMatrix()];
        ax.legend = args
          .filter((a) => a.kind === "string")
          .map((a) => (a as MValueString).value);
        return [emptyMatrix()];
      }
      case "xlim": {
        const lim = flattenReal(asMatrix(args[0], line));
        if (lim.length >= 2) ensureAxes().xlim = [lim[0], lim[1]];
        return [emptyMatrix()];
      }
      case "ylim": {
        const lim = flattenReal(asMatrix(args[0], line));
        if (lim.length >= 2) ensureAxes().ylim = [lim[0], lim[1]];
        return [emptyMatrix()];
      }

      default:
        throw new MatlabError(`Undefined function or variable '${name}'.`, line);
    }
  };

  // Indexing helper A(idx1, idx2)
  const indexMatrix = (m: MValueMatrix, indices: Expr[], env: Env, line: number): MValue => {
    const evalIdx = (e: Expr, maxLen: number): number[] => {
      if (e.kind === "colon_all") {
        return Array.from({ length: maxLen }, (_, k) => k);
      }
      const prevEnd = env.vars.get("__end__");
      env.vars.set("__end__", scalar(maxLen));
      try {
        const val = asMatrix(evalExpr(e, env), line);
        return flattenReal(val).map((v) => {
          const i0 = Math.round(v) - 1;
          if (i0 < 0 || i0 >= maxLen) {
            throw new MatlabError(`Index ${Math.round(v)} exceeds matrix dimension (${maxLen}).`, line);
          }
          return i0;
        });
      } finally {
        if (prevEnd !== undefined) env.vars.set("__end__", prevEnd);
        else env.vars.delete("__end__");
      }
    };

    if (indices.length === 1) {
      const flat = flattenReal(m);
      const idxs = evalIdx(indices[0], flat.length);
      if (idxs.length === 1) return scalar(flat[idxs[0]]);
      return indices[0].kind === "colon_all"
        ? colVec(idxs.map((k) => flat[k]))
        : rowVec(idxs.map((k) => flat[k]));
    }
    const rIdxs = evalIdx(indices[0], m.rows);
    const cIdxs = evalIdx(indices[1], m.cols);
    const re = rIdxs.map((r) => cIdxs.map((c) => m.re[r][c]));
    if (!m.im) return matrixFromReal(re);
    const im = rIdxs.map((r) => cIdxs.map((c) => m.im![r][c]));
    return matrixFromComplex(re, im);
  };

  // Expression evaluator
  const evalExpr = (expr: Expr, env: Env): MValue => {
    tick(expr.line);
    switch (expr.kind) {
      case "num": {
        const raw = expr.value;
        if (raw.endsWith("i") || raw.endsWith("j")) {
          const n = Number(raw.slice(0, -1));
          return scalar(0, Number.isFinite(n) ? n : 1);
        }
        return scalar(Number(raw));
      }
      case "str":
        return { kind: "string", value: expr.value };
      case "end": {
        const eVal = env.vars.get("__end__");
        if (!eVal) throw new MatlabError("'end' used outside of indexing expression.", expr.line);
        return eVal;
      }
      case "colon_all":
        throw new MatlabError("':' is only valid inside array indexing.", expr.line);
      case "id": {
        const found = lookupVar(env, expr.name);
        if (found) return found;
        if (expr.name in BUILTIN_CONSTANTS) return BUILTIN_CONSTANTS[expr.name];
        // Zero-arg built-ins like `clc`, `toc`, `pi`
        if (["clc", "toc", "tic", "figure", "rand", "randn"].includes(expr.name)) {
          return callFunctionByName(expr.name, [], env, expr.line, 1)[0];
        }
        throw new MatlabError(`Undefined function or variable '${expr.name}'.`, expr.line);
      }
      case "anon":
        return { kind: "closure", params: expr.params, body: expr.body, env };
      case "named_fn":
        return { kind: "named_fn", name: expr.name };
      case "matrix": {
        if (expr.rows.length === 0) return emptyMatrix();
        // If all items are strings (e.g. legend({'a','b'})), return first string or joined
        const builtRows: MValueMatrix[] = [];
        for (const rExprs of expr.rows) {
          let rowConcat: MValueMatrix | null = null;
          for (const cell of rExprs) {
            const val = evalExpr(cell, env);
            const m = asMatrix(val, cell.line);
            if (m.rows === 0 && m.cols === 0) continue;
            if (!rowConcat) {
              rowConcat = m;
            } else {
              if (rowConcat.rows !== m.rows) {
                throw new MatlabError("Dimensions of matrices being concatenated are not consistent.", cell.line);
              }
              const newRe = rowConcat.re.map((rr, ri) => [...rr, ...m.re[ri]]);
              const hasIm = Boolean(rowConcat.im || m.im);
              if (hasIm) {
                const newIm = rowConcat.re.map((_, ri) => [
                  ...(rowConcat!.im?.[ri] ?? new Array(rowConcat!.cols).fill(0)),
                  ...(m.im?.[ri] ?? new Array(m.cols).fill(0)),
                ]);
                rowConcat = matrixFromComplex(newRe, newIm);
              } else {
                rowConcat = matrixFromReal(newRe);
              }
            }
          }
          if (rowConcat) builtRows.push(rowConcat);
        }
        if (builtRows.length === 0) return emptyMatrix();
        const targetCols = builtRows[0].cols;
        const allRe: number[][] = [];
        const anyIm = builtRows.some((b) => Boolean(b.im));
        const allIm: number[][] = [];
        for (const br of builtRows) {
          if (br.cols !== targetCols) {
            throw new MatlabError("Dimensions of matrices being concatenated vertically are not consistent.", expr.line);
          }
          for (let r = 0; r < br.rows; r++) {
            allRe.push(br.re[r].slice());
            if (anyIm) allIm.push(br.im ? br.im[r].slice() : new Array(targetCols).fill(0));
          }
        }
        return anyIm ? matrixFromComplex(allRe, allIm) : matrixFromReal(allRe);
      }
      case "unary": {
        const m = asMatrix(evalExpr(expr.expr, env), expr.line);
        if (expr.op === "+") return m;
        if (expr.op === "-") {
          return m.im
            ? matrixFromComplex(
                m.re.map((r) => r.map((v) => -v)),
                m.im.map((r) => r.map((v) => -v))
              )
            : mapReal(m, (v) => -v);
        }
        if (expr.op === "~") return mapReal(m, (v) => (v === 0 ? 1 : 0));
        throw new MatlabError(`Unsupported unary operator '${expr.op}'.`, expr.line);
      }
      case "postfix": {
        const m = asMatrix(evalExpr(expr.expr, env), expr.line);
        return transposeMatrix(m, expr.op === "'");
      }
      case "range": {
        const s = toNum(evalExpr(expr.start, env), expr.line);
        const step = expr.step ? toNum(evalExpr(expr.step, env), expr.line) : 1;
        const stop = toNum(evalExpr(expr.stop, env), expr.line);
        if (step === 0) return [emptyMatrix()][0];
        const out: number[] = [];
        const eps = Math.abs(step) * 1e-9;
        if (step > 0) {
          for (let x = s; x <= stop + eps && out.length < 50_000; x += step) out.push(x);
        } else {
          for (let x = s; x >= stop - eps && out.length < 50_000; x += step) out.push(x);
        }
        return rowVec(out);
      }
      case "binary": {
        const left = asMatrix(evalExpr(expr.left, env), expr.line);
        const right = asMatrix(evalExpr(expr.right, env), expr.line);
        if (expr.op === "*") return matrixMul(left, right, expr.line);
        if (expr.op === "/") {
          if (right.rows === 1 && right.cols === 1) return binaryElem(left, right, "./", expr.line);
          return matrixMul(left, matrixFromReal(mathInv(right.re) as number[][]), expr.line);
        }
        if (expr.op === "\\") {
          if (left.rows === 1 && left.cols === 1) return binaryElem(left, right, ".\\", expr.line);
          return matrixFromReal(solveLinearLeastSquares(left.re, right.re, expr.line));
        }
        if (expr.op === "^") {
          if (isScalar(left) && isScalar(right)) return binaryElem(left, right, ".^", expr.line);
          const p = Math.round(toNum(right, expr.line));
          if (left.rows !== left.cols || p < 0) {
            throw new MatlabError("Matrix power ^ requires a square matrix and non-negative integer exponent.", expr.line);
          }
          let res: MValueMatrix = matrixFromReal(
            Array.from({ length: left.rows }, (_, r) =>
              Array.from({ length: left.cols }, (_, c) => (r === c ? 1 : 0))
            )
          );
          for (let k = 0; k < p; k++) res = matrixMul(res, left, expr.line);
          return res;
        }
        return binaryElem(left, right, expr.op, expr.line);
      }
      case "call": {
        // Variable indexing OR function call
        const existing = lookupVar(env, expr.name);
        if (existing) {
          if (existing.kind === "closure" || existing.kind === "named_fn") {
            const evaledArgs = expr.args.map((a) => evalExpr(a, env));
            return invokeCallable(existing, evaledArgs, env, expr.line);
          }
          if (existing.kind === "matrix") {
            return indexMatrix(existing, expr.args, env, expr.line);
          }
        }
        const evaledArgs = expr.args.map((a) => evalExpr(a, env));
        return callFunctionByName(expr.name, evaledArgs, env, expr.line, 1)[0];
      }
    }
  };

  // Statement executor
  const execBlock = (stmts: Stmt[], env: Env) => {
    for (const stmt of stmts) {
      execStmt(stmt, env);
    }
  };

  const isTruthy = (v: MValue): boolean => {
    if (v.kind === "matrix") {
      if (v.rows === 0 || v.cols === 0) return false;
      for (const r of v.re) {
        for (const x of r) if (x === 0 || Number.isNaN(x)) return false;
      }
      return true;
    }
    return false;
  };

  const execStmt = (stmt: Stmt, env: Env) => {
    tick(stmt.line);
    switch (stmt.kind) {
      case "func_def":
        // Already hoisted before script execution
        return;
      case "expr": {
        const res = evalExpr(stmt.expr, env);
        if (
          !stmt.suppressed &&
          stmt.expr.kind !== "call" &&
          !(res.kind === "matrix" && res.rows === 0 && res.cols === 0)
        ) {
          setVar(env, "ans", res);
          stdoutChunks.push(`ans =\n${formatValueForDisplay(res)}\n`);
        }
        return;
      }
      case "assign": {
        const val = evalExpr(stmt.value, env);
        if (!stmt.indices) {
          setVar(env, stmt.target, val);
          if (!stmt.suppressed) {
            stdoutChunks.push(`${stmt.target} =\n${formatValueForDisplay(val)}\n`);
          }
        } else {
          // Indexed assignment A(r,c) = val
          let mat = lookupVar(env, stmt.target);
          if (!mat || mat.kind !== "matrix") mat = emptyMatrix();
          const newVal = asMatrix(val, stmt.line);
          const re = mat.re.map((r) => r.slice());
          const ensureSize = (tr: number, tc: number) => {
            while (re.length < tr) re.push(new Array(Math.max(tc, re[0]?.length || 0)).fill(0));
            for (const row of re) while (row.length < tc) row.push(0);
          };
          if (stmt.indices.length === 1) {
            const idx = Math.round(toNum(evalExpr(stmt.indices[0], env), stmt.line)) - 1;
            if (idx < 0) throw new MatlabError("Array index must be positive integer.", stmt.line);
            ensureSize(Math.max(re.length, 1), Math.max(re[0]?.length || 0, idx + 1));
            re[0][idx] = newVal.re[0]?.[0] ?? 0;
          } else {
            const rIdx = Math.round(toNum(evalExpr(stmt.indices[0], env), stmt.line)) - 1;
            const cIdx = Math.round(toNum(evalExpr(stmt.indices[1], env), stmt.line)) - 1;
            if (rIdx < 0 || cIdx < 0) throw new MatlabError("Array indices must be positive integers.", stmt.line);
            ensureSize(rIdx + 1, cIdx + 1);
            re[rIdx][cIdx] = newVal.re[0]?.[0] ?? 0;
          }
          setVar(env, stmt.target, matrixFromReal(re));
        }
        return;
      }
      case "multi_assign": {
        let outputs: MValue[];
        if (stmt.value.kind === "call") {
          const evaledArgs = stmt.value.args.map((a) => evalExpr(a, env));
          outputs = callFunctionByName(stmt.value.name, evaledArgs, env, stmt.line, stmt.targets.length);
        } else {
          outputs = [evalExpr(stmt.value, env)];
        }
        stmt.targets.forEach((t, idx) => {
          const v = outputs[idx] ?? emptyMatrix();
          setVar(env, t, v);
          if (!stmt.suppressed) {
            stdoutChunks.push(`${t} =\n${formatValueForDisplay(v)}\n`);
          }
        });
        return;
      }
      case "if": {
        for (const br of stmt.branches) {
          if (isTruthy(evalExpr(br.cond, env))) {
            execBlock(br.body, env);
            return;
          }
        }
        if (stmt.elseBody) execBlock(stmt.elseBody, env);
        return;
      }
      case "for": {
        const iter = asMatrix(evalExpr(stmt.iter, env), stmt.line);
        for (let c = 0; c < iter.cols; c++) {
          tick(stmt.line);
          const colVal = iter.rows === 1 ? scalar(iter.re[0][c]) : colVec(iter.re.map((r) => r[c]));
          setVar(env, stmt.varName, colVal);
          try {
            execBlock(stmt.body, env);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      }
      case "while": {
        while (isTruthy(evalExpr(stmt.cond, env))) {
          tick(stmt.line);
          try {
            execBlock(stmt.body, env);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      }
      case "switch": {
        const val = evalExpr(stmt.expr, env);
        for (const cs of stmt.cases) {
          const cv = evalExpr(cs.value, env);
          const eq =
            val.kind === "string" && cv.kind === "string"
              ? val.value === cv.value
              : val.kind === "matrix" && cv.kind === "matrix" && Math.abs(toNum(val, stmt.line) - toNum(cv, stmt.line)) < 1e-12;
          if (eq) {
            execBlock(cs.body, env);
            return;
          }
        }
        if (stmt.otherwiseBody) execBlock(stmt.otherwiseBody, env);
        return;
      }
      case "try": {
        try {
          execBlock(stmt.body, env);
        } catch (err) {
          if (err instanceof BreakSignal || err instanceof ContinueSignal || err instanceof ReturnSignal) throw err;
          if (stmt.catchVar) {
            setVar(env, stmt.catchVar, {
              kind: "string",
              value: err instanceof Error ? err.message : String(err),
            });
          }
          execBlock(stmt.catchBody, env);
        }
        return;
      }
      case "break":
        throw new BreakSignal();
      case "continue":
        throw new ContinueSignal();
      case "return":
        throw new ReturnSignal();
    }
  };

  let exitCode = 0;
  let errorMessage: string | null = null;

  try {
    const tokens = tokenize(params.code);
    const parser = new Parser(tokens);
    const program = parser.parseProgram();

    // Hoist local function definitions (MATLAB R2016b+ semantics)
    for (const stmt of program) {
      if (stmt.kind === "func_def") {
        userFunctions.set(stmt.name, stmt);
      }
    }

    execBlock(program, globalEnv);
  } catch (err) {
    exitCode = 1;
    if (err instanceof MatlabError) {
      errorMessage = `Error at line ${err.line}: ${err.message}`;
      stderrChunks.push(`${errorMessage}\n`);
    } else {
      errorMessage = err instanceof Error ? err.message : String(err);
      stderrChunks.push(`Error: ${errorMessage}\n`);
    }
  }

  // Snapshot workspace variables
  const variables: EngineExecutionOutput["variables"] = [];
  for (const [name, val] of globalEnv.vars.entries()) {
    if (name.startsWith("__")) continue;
    let className = "double";
    let size = "1x1";
    let bytes = 8;
    if (val.kind === "matrix") {
      className = val.im ? "complex" : "double";
      size = `${val.rows}x${val.cols}`;
      bytes = val.rows * val.cols * (val.im ? 16 : 8);
    } else if (val.kind === "string") {
      className = "char";
      size = `1x${val.value.length}`;
      bytes = val.value.length * 2;
    } else {
      className = "function_handle";
      bytes = 32;
    }
    variables.push({
      name,
      className,
      size,
      bytes,
      preview: formatPreview(val),
    });
  }

  // Render generated figures to real SVG plots
  const renderedFigures = figures
    .filter((f) => Array.from(f.axesMap.values()).some((a) => a.series.length > 0))
    .slice(0, 6)
    .map((f) => renderFigureToSvg(f));

  return {
    exitCode,
    stdout: stdoutChunks.join("").slice(0, 40_000),
    stderr: stderrChunks.join("").slice(0, 12_000),
    errorMessage,
    durationMs: Date.now() - startTime,
    variables,
    figures: renderedFigures,
  };
}
