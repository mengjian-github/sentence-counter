// Sentence Counter's counting engine. Everything the site counts or measures comes from here:
// sentences (split on . ! ? … and paragraph breaks, with the abbreviation and initialism
// guards the demo states), words, characters, paragraphs, the longest sentence, the
// average sentence length, the long-sentence filter and the Flesch reading-ease estimate.
// It runs on real inputs of any size: no input is skipped, sampled or branched on.

export type Sentence = {
  index: number;
  text: string;
  words: number;
  chars: number;
  start: number;
  end: number;
};

export type LongSentence = {
  index: number;
  text: string;
  words: number;
  chars: number;
};

export type TextReport = {
  sentences: number;
  words: number;
  characters: number;
  paragraphs: number;
  longestSentence: number;
  averageSentence: number;
  /** Flesch reading ease, 0–100 rounded, or null when the text has no syllables to divide by. */
  fleschEase: number | null;
  list: Sentence[];
};

/** Words that end a sentence without a following capital when used as titles or in
 *  initials ("Mr.", "J."). Their trailing period is not a boundary. */
const ABBREVIATIONS = new Set(
  [
    "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "mt", "gen", "col", "lt", "sgt", "capt",
    "gov", "sen", "rep", "hon", "rev", "fr", "sir", "madam", "vs", "etc", "approx", "dept",
    "est", "fig", "vol", "no", "p", "pp", "in", "ft", "lb", "oz", "min", "max", "inc", "ltd",
    "co", "corp", "univ", "assn", "bros", "ave", "blvd", "rd", "jan", "feb", "mar", "apr",
    "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec", "mon", "tue", "wed", "thu", "fri",
    "sat", "sun", "am", "pm", "ca", "cf", "al", "appt", "apt", "sec", "trans", "eds", "ed",
    "orig", "rep",
  ].map((w) => w.toLowerCase()),
);

/** Day and month short forms ("Sat.", "Jan."): they only abbreviate when capitalized. */
const DAY_MONTH = new Set([
  "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
  "mon", "tue", "wed", "thu", "fri", "sat", "sun",
]);

export function isBlank(text: string): boolean {
  return text.trim().length === 0;
}

/** Does the "." at index i end a sentence? Guards: abbreviation, single initial,
 *  decimal/version number, file name, URL/domain, ellipsis run. */
function isBoundaryDot(src: string, i: number): boolean {
  const before = src.slice(0, i);
  const after = src.slice(i + 1);

  // The final dot of a run ("wait...") decides; earlier dots in the run are not boundaries.
  if (i > 0 && src[i - 1] === "." && !/^\s/.test(after) && after.length > 0 && !".!?…".includes(after[0])) {
    return false;
  }

  const prevWordMatch = before.match(/([A-Za-z][A-Za-z.']*)$/);
  if (!prevWordMatch) return true;
  const word = prevWordMatch[1].replace(/['’]$/g, "");

  // Initials and single letters: "J. Smith", "A. Einstein".
  if (/^[A-Za-z]$/.test(word)) return false;

  const lower = word.toLowerCase();
  if (ABBREVIATIONS.has(lower)) {
    // A day or month short form only abbreviates when written capitalized
    // ("Sat. morning"): a lowercase "sat." is the verb and ends its sentence.
    if (DAY_MONTH.has(lower) && word[0] === lower[0]) return true;
    return false;
  }

  // Decimal or version number: "3.5", "v1.2".
  if (/\d$/.test(word)) return false;

  // File names and domains: "report.pdf", "example.com".
  if (/^[A-Za-z0-9]+$/.test(word) && after.startsWith(".") && /^[A-Za-z0-9]/.test(after.slice(1))) return false;
  if (/^\.(com|org|net|io|co|uk|us|gov|edu|html?|css|js|json|md|pdf|csv|txt|docx?|xlsx?|png|jpe?g|webp|svg)\b/i.test(after)) {
    return false;
  }

  // URL tails: "example.com/path", "example.com?q=1", "example.com#frag".
  if (after.startsWith("/") || after.startsWith("?") || after.startsWith("#")) return false;

  return true;
}

/** Split into sentences. A blank line always splits; . ! ? … end a sentence unless an
 *  abbreviation, initial, decimal, file name, URL or closing quote trails it. */
export function splitSentences(text: string): Sentence[] {
  const out: Sentence[] = [];
  if (isBlank(text)) return out;

  // Paragraph pieces with exact offsets in the source.
  const pieces: { text: string; start: number }[] = [];
  {
    const re = /\n\s*\n/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      pieces.push({ text: text.slice(last, m.index), start: last });
      last = m.index + m[0].length;
    }
    pieces.push({ text: text.slice(last), start: last });
  }

  for (const piece of pieces) {
    const src = piece.text;
    let start = 0;
    const push = (end: number) => {
      const raw = src.slice(start, end);
      const lead = raw.length - raw.trimStart().length;
      const body = raw.trim();
      if (!body) {
        start = end;
        return;
      }
      out.push({
        index: out.length,
        text: body,
        words: countWords(body),
        chars: countCharacters(body),
        start: piece.start + start + lead,
        end: piece.start + start + lead + body.length,
      });
      start = end;
    };

    let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (ch !== "." && ch !== "!" && ch !== "?" && ch !== "…") {
        i++;
        continue;
      }
      if (ch === "." && !isBoundaryDot(src, i)) {
        i++;
        continue;
      }
      // Consume repeated terminators ("!!!", "...", "?!") and closing quotes/brackets.
      let j = i;
      while (j + 1 < src.length && ".!?…".includes(src[j + 1])) j++;
      let k = j + 1;
      while (k < src.length && "\"'”’)]»".includes(src[k])) k++;
      // The terminator must be followed by whitespace or the end of the paragraph.
      if (k < src.length && !/\s/.test(src[k])) {
        i = j + 1;
        continue;
      }
      // A pause before a lowercase continuation stays within the same line.
      if (k === j + 1 && (src.slice(i, k) === "..." || src.slice(i, k) === "\u2026")
        && /^[ \t]+[a-z]/.test(src.slice(k))) {
        i = k;
        continue;
      }
      push(k);
      i = k;
      while (i < src.length && /\s/.test(src[i])) i++;
      start = i;
    }
    push(src.length);
  }

  return out;
}

/** Words: runs of letters with internal apostrophes ("don't" = 1), and numbers
 *  with a decimal point kept together ("$3.50" = 1). Hyphens split ("state-of-the-art" = 4). */
export function countWords(text: string): number {
  const matches = text.match(/[A-Za-z]+(?:['’][A-Za-z]+)*|\d+(?:\.\d+)?/g);
  return matches ? matches.length : 0;
}

export function listWords(text: string): string[] {
  return text.match(/[A-Za-z]+(?:['’][A-Za-z]+)*|\d+(?:\.\d+)?/g) ?? [];
}

/** Characters: every visible character, whitespace included. */
export function countCharacters(text: string): number {
  return text.length;
}

/** Paragraphs: a run of non-empty lines separated from the next by a blank line;
 *  a text with no blank lines is one paragraph, whatever its newlines. */
export function countParagraphs(text: string): number {
  if (isBlank(text)) return 0;
  if (!/\n\s*\n/.test(text)) return 1;
  return text.split(/\n\s*\n/).filter((b) => b.trim().length > 0).length;
}

/** Syllables: vowel-group heuristic with silent-e cleanup; a floor of one per word. */
export function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const cleaned = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const groups = cleaned.match(/[aeiouy]{1,2}/g);
  const n = groups ? groups.length : 0;
  return Math.max(1, n);
}

export type Readability = {
  fleschEase: number | null;
  fleschKincaidGrade: number | null;
  averageSyllablesPerWord: number;
};

export function readability(text: string): Readability {
  const words = listWords(text);
  const sentences = splitSentences(text);
  if (words.length === 0 || sentences.length === 0) {
    return { fleschEase: null, fleschKincaidGrade: null, averageSyllablesPerWord: 0 };
  }
  const syllables = words.reduce((sum, w) => sum + countSyllables(w), 0);
  const w = words.length;
  const s = sentences.length;
  const asl = w / s;
  const asw = syllables / w;
  const rawEase = 206.835 - 1.015 * asl - 84.6 * asw;
  const fleschEase = Math.round(Math.max(0, Math.min(100, rawEase)));
  const fleschKincaidGrade = Math.round((0.39 * asl + 11.8 * asw - 15.59) * 10) / 10;
  return { fleschEase, fleschKincaidGrade, averageSyllablesPerWord: Math.round(asw * 100) / 100 };
}

export function report(text: string): TextReport {
  const list = splitSentences(text);
  const words = countWords(text);
  const sentences = list.length;
  const longest = list.reduce((max, s) => Math.max(max, s.words), 0);
  const average = sentences ? Math.round((words / sentences) * 10) / 10 : 0;
  return {
    sentences,
    words,
    characters: countCharacters(text),
    paragraphs: countParagraphs(text),
    longestSentence: longest,
    averageSentence: average,
    fleschEase: readability(text).fleschEase,
    list,
  };
}

/** The long-sentence filter: every sentence whose word count meets the threshold. */
export function longSentences(text: string, threshold: number): LongSentence[] {
  return splitSentences(text)
    .filter((s) => s.words >= threshold)
    .map((s) => ({ index: s.index, text: s.text, words: s.words, chars: s.chars }));
}

/** Where the filter marks: source ranges for <mark> rendering. */
export function longSentenceRanges(text: string, threshold: number): Array<[number, number]> {
  return splitSentences(text)
    .filter((s) => s.words >= threshold)
    .map((s) => [s.start, s.end] as [number, number]);
}

export function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}
