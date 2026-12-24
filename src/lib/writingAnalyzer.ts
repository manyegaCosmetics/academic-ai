import {
  ConsistencyIssue,
  ReadabilityMetrics,
  WritingDocumentType,
  WritingSuggestion,
} from "../types/writing";

function countSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!clean) return 0;
  if (clean.length <= 3) return 1;
  const trimmed = clean
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "")
    .replace(/^y/, "");
  const matches = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, matches ? matches.length : 1);
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\b(e\.g|i\.e|et al|Dr|Prof|Mr|Mrs|Ms|Fig|Eq|Ref|vs|No|Vol|pp)\./gi, "$1\u200B")
    .split(/(?<=[.!?])\s+|\n{2,}/)
    .map((s) => s.replace(/\u200B/g, ".").trim())
    .filter((s) => s.length > 0 && /[a-zA-Z0-9]/.test(s));
}

function isLikelyPassive(sentence: string): boolean {
  return /\b(am|is|are|was|were|be|been|being)\s+(?:\w+ly\s+)?(?:\w+(?:ed|en)|built|done|found|given|held|known|made|shown|taken|written|seen|sent|set|used|run|kept|led)\b/i.test(
    sentence
  );
}

export function analyzeReadability(text: string): ReadabilityMetrics {
  const trimmed = (text || "").trim();
  if (!trimmed) {
    return {
      wordCount: 0,
      characterCount: 0,
      sentenceCount: 0,
      paragraphCount: 0,
      syllableCount: 0,
      avgWordsPerSentence: 0,
      avgSyllablesPerWord: 0,
      fleschReadingEase: 0,
      fleschKincaidGrade: 0,
      gunningFog: 0,
      automatedReadabilityIndex: 0,
      readingTimeMinutes: 0,
      passiveSentenceCount: 0,
      passivePercent: 0,
      longSentenceCount: 0,
      lexicalDiversityPercent: 0,
      readingLevelLabel: "—",
    };
  }

  const words = trimmed.match(/[A-Za-z0-9'’-]+/g) || [];
  const wordCount = words.length;
  const characterCount = trimmed.length;
  const sentences = splitSentences(trimmed);
  const sentenceCount = Math.max(1, sentences.length);
  const paragraphCount = trimmed.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length;

  let syllableCount = 0;
  let complexWordCount = 0;
  let letterDigitChars = 0;
  const uniqueWords = new Set<string>();

  for (const w of words) {
    const clean = w.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (clean) uniqueWords.add(clean);
    letterDigitChars += clean.length;
    const syl = countSyllables(w);
    syllableCount += syl;
    if (syl >= 3 && !/(?:es|ed|ing)$/i.test(w)) complexWordCount++;
  }

  const avgWordsPerSentence = wordCount / sentenceCount;
  const avgSyllablesPerWord = wordCount > 0 ? syllableCount / wordCount : 0;

  const fleschRaw =
    206.835 - 1.015 * avgWordsPerSentence - 84.6 * avgSyllablesPerWord;
  const fleschReadingEase = Math.max(0, Math.min(100, Number(fleschRaw.toFixed(1))));

  const fkGradeRaw =
    0.39 * avgWordsPerSentence + 11.8 * avgSyllablesPerWord - 15.59;
  const fleschKincaidGrade = Math.max(0, Number(fkGradeRaw.toFixed(1)));

  const fogRaw =
    0.4 * (avgWordsPerSentence + 100 * (wordCount > 0 ? complexWordCount / wordCount : 0));
  const gunningFog = Math.max(0, Number(fogRaw.toFixed(1)));

  const ariRaw =
    4.71 * (wordCount > 0 ? letterDigitChars / wordCount : 0) +
    0.5 * avgWordsPerSentence -
    21.43;
  const automatedReadabilityIndex = Math.max(0, Number(ariRaw.toFixed(1)));

  const passiveSentenceCount = sentences.filter(isLikelyPassive).length;
  const passivePercent = sentenceCount > 0 ? (passiveSentenceCount / sentenceCount) * 100 : 0;
  const longSentenceCount = sentences.filter((s) => (s.match(/[A-Za-z0-9'’-]+/g) || []).length > 30).length;
  const lexicalDiversityPercent = wordCount > 0 ? (uniqueWords.size / wordCount) * 100 : 0;

  let readingLevelLabel = "Academic / Postgraduate";
  if (fleschReadingEase >= 70) readingLevelLabel = "Accessible / General";
  else if (fleschReadingEase >= 60) readingLevelLabel = "Standard / Undergraduate";
  else if (fleschReadingEase >= 45) readingLevelLabel = "College / Technical";
  else if (fleschReadingEase >= 30) readingLevelLabel = "University / Scholarly";

  return {
    wordCount,
    characterCount,
    sentenceCount,
    paragraphCount,
    syllableCount,
    avgWordsPerSentence: Number(avgWordsPerSentence.toFixed(1)),
    avgSyllablesPerWord: Number(avgSyllablesPerWord.toFixed(2)),
    fleschReadingEase,
    fleschKincaidGrade,
    gunningFog,
    automatedReadabilityIndex,
    readingTimeMinutes: Math.max(1, Math.ceil(wordCount / 225)),
    passiveSentenceCount,
    passivePercent: Number(passivePercent.toFixed(1)),
    longSentenceCount,
    lexicalDiversityPercent: Number(lexicalDiversityPercent.toFixed(1)),
    readingLevelLabel,
  };
}

const SPELLING_PAIRS: [RegExp, RegExp, string][] = [
  [/\banalyze\w*/gi, /\banalyse\w*/gi, "analyze / analyse"],
  [/\borganiz\w*/gi, /\borganis\w*/gi, "organize / organise"],
  [/\bcolor\w*/gi, /\bcolour\w*/gi, "color / colour"],
  [/\bbehavior\w*/gi, /\bbehaviour\w*/gi, "behavior / behaviour"],
  [/\bcenter\w*/gi, /\bcentre\w*/gi, "center / centre"],
  [/\brecogniz\w*/gi, /\brecognis\w*/gi, "recognize / recognise"],
  [/\butiliz\w*/gi, /\butilis\w*/gi, "utilize / utilise"],
  [/\bmodeling\b/gi, /\bmodelling\b/gi, "modeling / modelling"],
  [/\bprogram\b/gi, /\bprogramme\b/gi, "program / programme"],
  [/\bfavor\w*/gi, /\bfavour\w*/gi, "favor / favour"],
  [/\bemphasiz\w*/gi, /\bemphasis\w*/gi, "emphasize / emphasise"],
  [/\bsummariz\w*/gi, /\bsummaris\w*/gi, "summarize / summarise"],
];

const INFORMAL_PHRASES = [
  "a lot of",
  "lots of",
  "kind of",
  "sort of",
  "pretty much",
  "really good",
  "very good",
  "very bad",
  "basically",
  "obviously",
  "get rid of",
  "huge",
  "stuff",
  "things",
  "gonna",
  "wanna",
];

export function checkConsistency(
  text: string,
  docType: WritingDocumentType
): ConsistencyIssue[] {
  const issues: ConsistencyIssue[] = [];
  if (!text.trim()) return issues;

  // 1. Mixed US/UK spelling
  const mixedPairs: string[] = [];
  for (const [usRe, ukRe, label] of SPELLING_PAIRS) {
    if (usRe.test(text) && ukRe.test(text)) mixedPairs.push(label);
  }
  if (mixedPairs.length > 0) {
    issues.push({
      id: "us-uk-mix",
      kind: "spelling_variant",
      severity: "warning",
      title: "Mixed US and UK spelling variants",
      detail: "Choose one English standard (American or British) and apply it consistently across the document.",
      examples: mixedPairs,
    });
  }

  // 2. Contractions in formal/academic writing
  const isAcademic = ["essay", "report", "dissertation", "proposal", "literature_review", "technical"].includes(docType);
  if (isAcademic) {
    const contractions = Array.from(
      new Set(
        (text.match(/\b(?:don't|can't|won't|isn't|aren't|wasn't|weren't|hasn't|haven't|didn't|couldn't|wouldn't|shouldn't|it's|that's|there's|they're|we're|you're)\b/gi) || [])
          .map((c) => c.toLowerCase())
      )
    );
    if (contractions.length > 0) {
      issues.push({
        id: "contractions",
        kind: "contraction",
        severity: "warning",
        title: `Contractions detected (${contractions.length})`,
        detail: "Expand contractions in formal academic or technical documents (e.g., \"do not\" instead of \"don't\").",
        examples: contractions.slice(0, 8),
      });
    }
  }

  // 3. Mixed citation styles
  const hasAuthorYear = /\([A-Z][a-zA-Z\-']+(?:\s+(?:&|and)\s+[A-Z][a-zA-Z\-']+|\s+et\s+al\.)?,?\s+\d{4}[a-z]?\)/.test(text);
  const hasNumeric = /\[\d+(?:\s*[-–,]\s*\d+)*\]/.test(text);
  if (hasAuthorYear && hasNumeric) {
    issues.push({
      id: "citation-mix",
      kind: "citation_mix",
      severity: "warning",
      title: "Possible mixed citation formats",
      detail: "Both author–year citations (e.g., (Smith, 2022)) and numeric citations (e.g., [1]) appear in the text.",
    });
  }

  // 4. Repeated adjacent words
  const repeats = Array.from(
    new Set(
      Array.from(text.matchAll(/\b([a-zA-Z]{2,})\s+\1\b/gi)).map((m) => `${m[1]} ${m[1]}`)
    )
  );
  if (repeats.length > 0) {
    issues.push({
      id: "repeated-words",
      kind: "repetition",
      severity: "warning",
      title: `Adjacent repeated words (${repeats.length})`,
      detail: "Remove accidentally duplicated words.",
      examples: repeats.slice(0, 6),
    });
  }

  // 5. Spacing / punctuation issues
  const doubleSpaces = (text.match(/[^\n] {2,}[^\n]/g) || []).length;
  const spaceBeforePunct = (text.match(/\s+[,.;:!?]/g) || []).length;
  if (doubleSpaces > 0 || spaceBeforePunct > 0) {
    issues.push({
      id: "spacing",
      kind: "spacing",
      severity: "info",
      title: "Minor spacing inconsistencies",
      detail: `Found ${doubleSpaces} double-space run(s) and ${spaceBeforePunct} space(s) before punctuation.`,
    });
  }

  // 6. Informal phrases in academic register
  if (isAcademic) {
    const lower = text.toLowerCase();
    const hits = INFORMAL_PHRASES.filter((p) => new RegExp(`\\b${p.replace(/\s+/g, "\\s+")}\\b`, "i").test(lower));
    if (hits.length > 0) {
      issues.push({
        id: "informal",
        kind: "informal",
        severity: "info",
        title: `Informal phrasing detected (${hits.length})`,
        detail: "Consider replacing colloquial phrases with precise academic language.",
        examples: hits.slice(0, 8),
      });
    }
  }

  return issues;
}

export function applySuggestionToText(
  text: string,
  suggestion: WritingSuggestion
): { updated: string; applied: boolean } {
  if (!suggestion.original) return { updated: text, applied: false };
  const idx = text.indexOf(suggestion.original);
  if (idx === -1) return { updated: text, applied: false };
  return {
    updated: text.slice(0, idx) + suggestion.suggested + text.slice(idx + suggestion.original.length),
    applied: true,
  };
}

export function revertSuggestionInText(
  text: string,
  suggestion: WritingSuggestion
): { updated: string; reverted: boolean } {
  if (!suggestion.suggested) return { updated: text, reverted: false };
  const idx = text.indexOf(suggestion.suggested);
  if (idx === -1) return { updated: text, reverted: false };
  return {
    updated: text.slice(0, idx) + suggestion.original + text.slice(idx + suggestion.suggested.length),
    reverted: true,
  };
}
