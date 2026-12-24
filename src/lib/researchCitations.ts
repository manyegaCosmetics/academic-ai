import {
  ResearchCitationStyle,
  ResearchSourceRecord,
  parseJsonStringArray,
} from "../types/research";

interface ParsedAuthor {
  raw: string;
  first: string;
  middle: string;
  last: string;
  initials: string;
}

function parseAuthor(rawName: string): ParsedAuthor {
  const clean = rawName.trim().replace(/\s+/g, " ");
  if (!clean) return { raw: "Anon.", first: "", middle: "", last: "Anon.", initials: "" };

  // Handle "Last, First Middle"
  if (clean.includes(",")) {
    const [lastPart, restPart] = clean.split(",", 2).map((s) => s.trim());
    const givenTokens = (restPart || "").split(" ").filter(Boolean);
    const first = givenTokens[0] || "";
    const middle = givenTokens.slice(1).join(" ");
    const initials = givenTokens.map((t) => `${t[0].toUpperCase()}.`).join(" ");
    return { raw: clean, first, middle, last: lastPart || clean, initials };
  }

  const tokens = clean.split(" ").filter(Boolean);
  if (tokens.length === 1) {
    return { raw: clean, first: "", middle: "", last: tokens[0], initials: "" };
  }
  const last = tokens[tokens.length - 1];
  const givenTokens = tokens.slice(0, -1);
  const first = givenTokens[0] || "";
  const middle = givenTokens.slice(1).join(" ");
  const initials = givenTokens.map((t) => `${t[0].toUpperCase()}.`).join(" ");
  return { raw: clean, first, middle, last, initials };
}

function getAuthors(source: ResearchSourceRecord): ParsedAuthor[] {
  return parseJsonStringArray(source.authorsJson).map(parseAuthor);
}

function cleanYear(year: string): string {
  const m = (year || "").match(/\d{4}/);
  return m ? m[0] : "n.d.";
}

function doiLink(doi: string): string {
  const d = (doi || "")
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "");
  return d ? `https://doi.org/${d}` : "";
}

function formatApaAuthors(authors: ParsedAuthor[]): string {
  if (authors.length === 0) return "Unknown Author";
  const fmt = (a: ParsedAuthor) => (a.initials ? `${a.last}, ${a.initials}` : a.last);
  if (authors.length === 1) return fmt(authors[0]);
  if (authors.length <= 20) {
    return `${authors.slice(0, -1).map(fmt).join(", ")}, & ${fmt(authors[authors.length - 1])}`;
  }
  return `${authors.slice(0, 19).map(fmt).join(", ")}, ... ${fmt(authors[authors.length - 1])}`;
}

function formatHarvardAuthors(authors: ParsedAuthor[]): string {
  if (authors.length === 0) return "Anon.";
  const fmt = (a: ParsedAuthor) => (a.initials ? `${a.last}, ${a.initials}` : a.last);
  if (authors.length === 1) return fmt(authors[0]);
  if (authors.length === 2) return `${fmt(authors[0])} and ${fmt(authors[1])}`;
  if (authors.length === 3) return `${fmt(authors[0])}, ${fmt(authors[1])} and ${fmt(authors[2])}`;
  return `${fmt(authors[0])} et al.`;
}

function formatMlaAuthors(authors: ParsedAuthor[]): string {
  if (authors.length === 0) return "";
  const firstFull = authors[0].first
    ? `${authors[0].last}, ${authors[0].first}${authors[0].middle ? ` ${authors[0].middle}` : ""}`
    : authors[0].last;
  if (authors.length === 1) return firstFull;
  if (authors.length === 2) return `${firstFull}, and ${authors[1].raw}`;
  return `${firstFull}, et al.`;
}

function formatChicagoAuthors(authors: ParsedAuthor[]): string {
  if (authors.length === 0) return "Unknown Author";
  const firstFull = authors[0].first
    ? `${authors[0].last}, ${authors[0].first}${authors[0].middle ? ` ${authors[0].middle}` : ""}`
    : authors[0].last;
  if (authors.length === 1) return firstFull;
  if (authors.length <= 10) {
    const rest = authors.slice(1).map((a) => a.raw);
    return `${firstFull}, ${rest.slice(0, -1).join(", ")}${rest.length > 1 ? ", and " : " and "}${rest[rest.length - 1]}`;
  }
  return `${authors.slice(0, 7).map((a, i) => (i === 0 ? firstFull : a.raw)).join(", ")}, et al.`;
}

function formatIeeeAuthors(authors: ParsedAuthor[]): string {
  if (authors.length === 0) return "Unknown Author";
  const fmt = (a: ParsedAuthor) => (a.initials ? `${a.initials} ${a.last}` : a.last);
  if (authors.length === 1) return fmt(authors[0]);
  if (authors.length === 2) return `${fmt(authors[0])} and ${fmt(authors[1])}`;
  if (authors.length <= 6) {
    return `${authors.slice(0, -1).map(fmt).join(", ")}, and ${fmt(authors[authors.length - 1])}`;
  }
  return `${fmt(authors[0])} et al.`;
}

function formatVancouverAuthors(authors: ParsedAuthor[]): string {
  if (authors.length === 0) return "Unknown";
  const compact = (a: ParsedAuthor) =>
    a.initials ? `${a.last} ${a.initials.replace(/[.\s]/g, "")}` : a.last;
  if (authors.length <= 6) return authors.map(compact).join(", ");
  return `${authors.slice(0, 6).map(compact).join(", ")}, et al.`;
}

export function formatInTextCitation(
  source: ResearchSourceRecord,
  style: ResearchCitationStyle,
  index = 1
): string {
  const authors = getAuthors(source);
  const year = cleanYear(source.year);
  const firstLast = authors[0]?.last || "Anon.";
  const secondLast = authors[1]?.last || "";

  switch (style) {
    case "IEEE":
      return `[${index}]`;
    case "Vancouver":
      return `(${index})`;
    case "AMA":
      return `[${index}]`;
    case "MLA 9": {
      const pageHint = source.pages ? ` ${source.pages.split(/[-–]/)[0]}` : "";
      if (authors.length === 1) return `(${firstLast}${pageHint})`;
      if (authors.length === 2) return `(${firstLast} and ${secondLast}${pageHint})`;
      return `(${firstLast} et al.${pageHint})`;
    }
    case "Harvard": {
      if (authors.length === 1) return `(${firstLast}, ${year})`;
      if (authors.length === 2) return `(${firstLast} and ${secondLast}, ${year})`;
      return `(${firstLast} et al., ${year})`;
    }
    case "Chicago":
    case "Turabian": {
      if (authors.length === 1) return `(${firstLast} ${year})`;
      if (authors.length === 2) return `(${firstLast} and ${secondLast} ${year})`;
      if (authors.length === 3) return `(${firstLast}, ${secondLast}, and ${authors[2].last} ${year})`;
      return `(${firstLast} et al. ${year})`;
    }
    case "APA 7":
    default: {
      if (authors.length === 1) return `(${firstLast}, ${year})`;
      if (authors.length === 2) return `(${firstLast} & ${secondLast}, ${year})`;
      return `(${firstLast} et al., ${year})`;
    }
  }
}

export function formatReferenceEntry(
  source: ResearchSourceRecord,
  style: ResearchCitationStyle,
  index = 1
): string {
  const authors = getAuthors(source);
  const year = cleanYear(source.year);
  const title = (source.title || "Untitled").replace(/\.$/, "");
  const journal = (source.journal || "").trim();
  const vol = (source.volume || "").trim();
  const issue = (source.issue || "").trim();
  const pages = (source.pages || "").trim();
  const link = doiLink(source.doi) || source.url || "";

  switch (style) {
    case "APA 7": {
      const vi = vol ? `, ${vol}${issue ? `(${issue})` : ""}` : "";
      const pg = pages ? `, ${pages}` : "";
      const venuePart = journal ? ` ${journal}${vi}${pg}.` : "";
      const linkPart = link ? ` ${link}` : "";
      return `${formatApaAuthors(authors)} (${year}). ${title}.${venuePart}${linkPart}`.trim();
    }
    case "Harvard": {
      const vi = vol ? ` ${vol}${issue ? `(${issue})` : ""}` : "";
      const pg = pages ? `, pp. ${pages}` : "";
      const venuePart = journal ? ` ${journal},${vi}${pg}.` : "";
      const linkPart = source.doi
        ? ` doi:${source.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")}.`
        : source.url
        ? ` Available at: ${source.url}.`
        : "";
      return `${formatHarvardAuthors(authors)} (${year}) '${title}',${venuePart}${linkPart}`
        .replace(/\s+/g, " ")
        .trim();
    }
    case "MLA 9": {
      const auth = formatMlaAuthors(authors);
      const prefix = auth ? `${auth}. ` : "";
      const volPart = vol ? `, vol. ${vol}` : "";
      const issPart = issue ? `, no. ${issue}` : "";
      const yrPart = year !== "n.d." ? `, ${year}` : "";
      const pgPart = pages ? `, pp. ${pages}` : "";
      const venuePart = journal ? ` ${journal}${volPart}${issPart}${yrPart}${pgPart}.` : yrPart ? ` ${year}.` : "";
      const linkPart = link ? ` ${link}.` : "";
      return `${prefix}"${title}."${venuePart}${linkPart}`.replace(/\s+/g, " ").trim();
    }
    case "Chicago":
    case "Turabian": {
      const auth = formatChicagoAuthors(authors);
      const volPart = vol ? ` ${vol}` : "";
      const issPart = issue ? `, no. ${issue}` : "";
      const pgPart = pages ? `: ${pages}` : "";
      const venuePart = journal ? ` ${journal}${volPart}${issPart} (${year})${pgPart}.` : ` (${year}).`;
      const linkPart = link ? ` ${link}.` : "";
      return `${auth}. "${title}."${venuePart}${linkPart}`.replace(/\s+/g, " ").trim();
    }
    case "IEEE": {
      const volPart = vol ? `, vol. ${vol}` : "";
      const issPart = issue ? `, no. ${issue}` : "";
      const pgPart = pages ? `, pp. ${pages}` : "";
      const venuePart = journal ? ` ${journal}${volPart}${issPart}${pgPart},` : "";
      const doiPart = source.doi
        ? ` doi: ${source.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")}.`
        : link
        ? ` [Online]. Available: ${link}.`
        : "";
      return `[${index}] ${formatIeeeAuthors(authors)}, "${title},"${venuePart} ${year}.${doiPart}`
        .replace(/\s+/g, " ")
        .trim();
    }
    case "Vancouver": {
      const vi = vol ? `${vol}${issue ? `(${issue})` : ""}` : "";
      const pg = pages ? `:${pages}` : "";
      const venuePart = journal ? ` ${journal}. ${year};${vi}${pg}.` : ` ${year}.`;
      const doiPart = source.doi
        ? ` doi:${source.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")}`
        : link
        ? ` Available from: ${link}`
        : "";
      return `${index}. ${formatVancouverAuthors(authors)}. ${title}.${venuePart}${doiPart}`
        .replace(/\s+/g, " ")
        .trim();
    }
    case "AMA": {
      const vi = vol ? `${vol}${issue ? `(${issue})` : ""}` : "";
      const pg = pages ? `:${pages}` : "";
      const venuePart = journal ? ` ${journal}. ${year};${vi}${pg}.` : ` ${year}.`;
      const doiPart = source.doi
        ? ` doi:${source.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")}`
        : link
        ? ` ${link}`
        : "";
      return `${index}. ${formatVancouverAuthors(authors)}. ${title}.${venuePart}${doiPart}`
        .replace(/\s+/g, " ")
        .trim();
    }
    default:
      return `${formatApaAuthors(authors)} (${year}). ${title}.`;
  }
}

export function sortSourcesForStyle(
  sources: ResearchSourceRecord[],
  style: ResearchCitationStyle
): ResearchSourceRecord[] {
  if (style === "IEEE" || style === "Vancouver" || style === "AMA") {
    return [...sources];
  }
  return [...sources].sort((a, b) => {
    const aKey = (getAuthors(a)[0]?.last || a.title || "").toLowerCase();
    const bKey = (getAuthors(b)[0]?.last || b.title || "").toLowerCase();
    return aKey.localeCompare(bKey);
  });
}

export function formatBibliography(
  sources: ResearchSourceRecord[],
  style: ResearchCitationStyle
): string[] {
  return sortSourcesForStyle(sources, style).map((src, idx) =>
    formatReferenceEntry(src, style, idx + 1)
  );
}

export function buildBibtexKey(source: ResearchSourceRecord, index = 1): string {
  const firstLast = (getAuthors(source)[0]?.last || "ref")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const year = cleanYear(source.year).replace(/[^0-9]/g, "") || "nd";
  const firstWord = (source.title || "work")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .split(/\s+/)
    .find((w) => w.length > 3) || `p${index}`;
  return `${firstLast || "ref"}${year}${firstWord}`;
}

export function exportSourcesBibtex(sources: ResearchSourceRecord[]): string {
  const used = new Set<string>();
  return sources
    .map((s, idx) => {
      let key = buildBibtexKey(s, idx + 1);
      if (used.has(key)) key = `${key}_${idx + 1}`;
      used.add(key);

      const authors = parseJsonStringArray(s.authorsJson).join(" and ");
      const year = cleanYear(s.year) === "n.d." ? "" : cleanYear(s.year);
      const entryType = s.journal ? "article" : "misc";
      const fields: string[] = [];
      fields.push(`  title = {${s.title.replace(/[{}]/g, "")}}`);
      if (authors) fields.push(`  author = {${authors.replace(/[{}]/g, "")}}`);
      if (year) fields.push(`  year = {${year}}`);
      if (s.journal) fields.push(`  journal = {${s.journal.replace(/[{}]/g, "")}}`);
      if (s.volume) fields.push(`  volume = {${s.volume}}`);
      if (s.issue) fields.push(`  number = {${s.issue}}`);
      if (s.pages) fields.push(`  pages = {${s.pages}}`);
      if (s.doi) fields.push(`  doi = {${s.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")}}`);
      if (s.url) fields.push(`  url = {${s.url}}`);
      if (s.abstractText) {
        fields.push(
          `  abstract = {${s.abstractText.replace(/[{}]/g, "").replace(/\s+/g, " ").slice(0, 1500)}}`
        );
      }
      return `@${entryType}{${key},\n${fields.join(",\n")}\n}`;
    })
    .join("\n\n");
}

export function exportSourcesRis(sources: ResearchSourceRecord[]): string {
  return sources
    .map((s) => {
      const lines: string[] = [];
      lines.push(`TY  - ${s.journal ? "JOUR" : "GEN"}`);
      lines.push(`TI  - ${s.title}`);
      parseJsonStringArray(s.authorsJson).forEach((author) => {
        lines.push(`AU  - ${author}`);
      });
      const year = cleanYear(s.year);
      if (year !== "n.d.") lines.push(`PY  - ${year}`);
      if (s.journal) lines.push(`JO  - ${s.journal}`);
      if (s.volume) lines.push(`VL  - ${s.volume}`);
      if (s.issue) lines.push(`IS  - ${s.issue}`);
      if (s.pages) {
        const [sp, ep] = s.pages.split(/[-–]/);
        if (sp?.trim()) lines.push(`SP  - ${sp.trim()}`);
        if (ep?.trim()) lines.push(`EP  - ${ep.trim()}`);
      }
      if (s.doi) lines.push(`DO  - ${s.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")}`);
      if (s.url) lines.push(`UR  - ${s.url}`);
      if (s.abstractText) lines.push(`AB  - ${s.abstractText.replace(/\s+/g, " ").slice(0, 2000)}`);
      lines.push(`ER  - `);
      return lines.join("\n");
    })
    .join("\n\n");
}
