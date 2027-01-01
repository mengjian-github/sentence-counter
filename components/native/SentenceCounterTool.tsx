"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  report,
  longSentences,
  type TextReport,
  type Sentence,
} from "@/lib/text-analysis";
import { recipeStyles } from "./recipe-styles";
import { track } from "@/lib/shipsite-events";

/** The site's own demo text: one click fills the editor, never a prefill. */
const SAMPLE_TEXT = `Dr. Kim paid $3.50 at the corner shop, and she still had change for the bus. Did it work out? Yes! The review team met on Monday to plan the spring newsletter. They agreed the opening paragraph had grown far too long for a sentence that only needed to say when the meeting happened and who was there. Everyone brought one idea.`;

/** The tool's own state, exported for tests and analytics. */
export type SentenceCounterState = {
  text: string;
  running: boolean;
  counted: boolean;
  report: TextReport | null;
  error: string | null;
  /** The sentence bar the visitor last chose, or -1. */
  current: number;
  /** The threshold the long-sentence filter runs on. */
  threshold: number;
  /** The sentence list's last active sentence index, or -1. */
  selected: number;
};

/** One sentence's bar width: its share of the longest sentence, never a fixed column. */
function barWidth(words: number, maxWords: number): string {
  const share = maxWords > 0 ? Math.max(words / maxWords, 0) : 0;
  return `${Math.min(Math.max(share, 0.06) * 100, 100)}%`;
}

/** Every rung on the threshold stepper, so the list can be scrolled to the sentence
 *  that crosses the line — the visitor's own decision point. */
function thresholdSteps(threshold: number): number[] {
  const steps = new Set<number>();
  for (let t = 5; t <= 60; t += 5) steps.add(t);
  steps.add(threshold);
  return [...steps].sort((a, b) => a - b);
}

/** The exact sentence the threshold change moved: the first one meeting the new
 *  count, or the first the visitor was already past. */
function sentenceAtThreshold(list: { words: number }[], threshold: number, from: number): number {
  const hit = list.findIndex((s) => s.words >= threshold);
  if (hit >= 0) return hit;
  if (from >= 0 && from < list.length) return from;
  return list.length > 0 ? list.length - 1 : -1;
}

/** CSV: four columns, header included — the sentence's own text is the last field. */
function csvCell(value: string | number): string {
  const raw = String(value);
  const text = typeof value === "string" && /^[\t\r\n]|^\s*[=+@-]/u.test(raw) ? "'" + raw : raw;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Read-only mirror of the textarea: the visitor's text, with the long-sentence
 *  marks and the bar's current sentence laid over it by exact offset. */
function SourceView({
  ref,
  text,
  list,
  threshold,
  current,
  onPick,
}: {
  ref: React.Ref<HTMLDivElement>;
  text: string;
  list: Array<{ index: number; start: number; end: number; words: number }>;
  threshold: number;
  current: number;
  onPick: (start: number) => void;
}) {
  const nodes: React.ReactNode[] = [];
  let at = 0;
  let key = 0;

  const pushPlain = (slice: string) => {
    if (!slice) return;
    nodes.push(<span key={`t${key++}`}>{slice}</span>);
  };

  // Every sentence is its own control, carrying its exact start offset in the
  // text: a click (or Enter/Space) selects that occurrence, never a first match.
  for (const sentence of list) {
    if (sentence.start > at) pushPlain(text.slice(at, sentence.start));
    if (sentence.end <= at) continue;
    const start = Math.max(sentence.start, at);
    const slice = text.slice(start, sentence.end);
    if (!slice) continue;
    const long = sentence.words >= threshold;
    nodes.push(
      <span
        key={`s${key++}`}
        className={long ? "sc-source-mark" : "sc-source-sentence"}
        data-sentence-start={sentence.start}
        data-current={sentence.index === current ? "true" : undefined}
        role="button"
        tabIndex={0}
        onPointerDown={(event) => {
          event.preventDefault();
          onPick(sentence.start);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onPick(sentence.start);
          }
        }}
      >
        {slice}
      </span>,
    );
    at = Math.max(at, sentence.end);
  }
  if (at < text.length) pushPlain(text.slice(at));

  return (
    <div
      ref={ref}
      className="sc-source"
      data-test="source-view"
      style={{ whiteSpace: "pre-wrap" }}
    >
      {nodes}
    </div>
  );
}

export function SentenceCounterTool({ companion }: { companion?: string } = {}) {
  const [text, setText] = useState("");
  const [running, setRunning] = useState(false);
  const [counted, setCounted] = useState(false);
  const [reportState, setReportState] = useState<TextReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [threshold, setThreshold] = useState(25);
  const [copied, setCopied] = useState(false);
  const [current, setCurrent] = useState(-1);
  const [selected, setSelected] = useState(-1);
  const [more, setMore] = useState(false);
  const [lastExport, setLastExport] = useState<string | null>(null);
  const inputRevision = useRef(0);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const sourceRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const countedText = counted ? text : "";
  const live = report(countedText);
  const sentences = useMemo(() => (counted ? live : { ...live, sentences: 0, list: [] }), [counted, live]);
  const maxWords = useMemo(
    () => sentences.list.reduce((max, s) => Math.max(max, s.words), 0),
    [sentences.list],
  );

  const flagged = useMemo(
    () => (counted ? longSentences(countedText, threshold) : []),
    [counted, countedText, threshold],
  );

  const longestList = useMemo(
    () => (counted ? [...sentences.list].sort((a, b) => b.words - a.words).slice(0, 10) : []),
    [counted, sentences.list],
  );

  const hasResult = counted;
  const ready = text.trim().length > 0;
  const state = error ? "error" : hasResult ? "success" : "idle";

  function run() {
    // A delayed file read must not replace a newer count.
    inputRevision.current += 1;
    setError(null);
    if (ready) {
      if (text === SAMPLE_TEXT) track("sample_used", { tool: "sentence-counter", action: "run" });
      else track("tool_used", { tool: "sentence-counter" });
    }
    const r = report(text);
    setReportState(r);
    setCounted(true);
    setCurrent(r.list.length > 0 ? r.list[0].index : -1);
    setSelected(-1);
    setMore(false);
    setRunning(true);
    window.setTimeout(() => {
      setRunning(false);
    }, 350);
  }

  function pickSentence(index: number) {
    const sentence = sentences.list[index];
    if (!sentence) return;
    setCurrent(index);
    setSelected(index);
    selectRange(sourceRef.current, sentence.start, sentence.end);
  }

  /** Select the exact occurrence in the read-only source and bring it into view. */
  function selectRange(node: HTMLElement | null, start: number, end: number) {
    if (!node) return;
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let offset = 0;
    let startNode: Text | null = null;
    let startOffset = 0;
    let endNode: Text | null = null;
    let endOffset = 0;
    while (walker.nextNode()) {
      const t = walker.currentNode as Text;
      const len = t.data.length;
      if (!startNode && offset + len > start) {
        startNode = t;
        startOffset = start - offset;
      }
      if (!endNode && offset + len >= end) {
        endNode = t;
        endOffset = end - offset;
      }
      offset += len;
    }
    if (!startNode || !endNode) return;
    const range = document.createRange();
    range.setStart(startNode, startOffset);
    range.setEnd(endNode, endOffset);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    range.startContainer.parentElement?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  /** A bar tap: the sentence in the list, the exact occurrence in the source. */
  function pickByOffset(start: number) {
    const sentence = sentences.list.find((s) => s.start === start);
    if (!sentence) return;
    pickSentence(sentence.index);
  }

  // Input changed: the old marks and selection belong to the text that is gone.
  // The report, export and copy state belong to one revision of the input.
  function invalidateReport() {
    inputRevision.current += 1;
    setCounted(false);
    setReportState(null);
    setLastExport(null);
    setCopied(false);
    setError(null);
    setCurrent(-1);
    setSelected(-1);
    setMore(false);
  }

  function onChange(next: string) {
    if (next === text) return;
    invalidateReport();
    setText(next);
    window.getSelection()?.removeAllRanges();
  }

  function loadSample() {
    invalidateReport();
    setText(SAMPLE_TEXT);
    track("sample_used", { tool: "sentence-counter" });
  }

  function tryFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    invalidateReport();
    const revision = inputRevision.current;
    const reader = new FileReader();
    reader.onload = () => {
      if (inputRevision.current !== revision) return;
      setText(String(reader.result ?? ""));
      track("file_uploaded", { tool: "sentence-counter" });
    };
    reader.onerror = () => {
      if (inputRevision.current === revision) setError("That file could not be read. Try a .txt file.");
    };
    reader.readAsText(file, "utf-8");
    event.target.value = "";
  }

  function exportCsv() {
    if (!reportState) return;
    const rows: string[] = [];
    rows.push(["Sentence", "Words", "Characters", "Text"].map(csvCell).join(","));
    for (const sentence of reportState.list) {
      rows.push([sentence.text, sentence.words, sentence.chars, sentence.text].map(csvCell).join(","));
    }
    const csv = "\uFEFF" + rows.join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "sentence-count.csv";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    setLastExport(new Date().toLocaleTimeString());
    if (text === SAMPLE_TEXT) track("sample_used", { tool: "sentence-counter", action: "export" });
    else track("export_used", { tool: "sentence-counter" });
  }

  async function copySummary() {
    if (!reportState) return;
    const revision = inputRevision.current;
    const summary = [
      `${reportState.sentences} sentences, ${reportState.words} words, ${reportState.characters} characters.`,
      `${reportState.paragraphs} paragraph(s), longest sentence ${reportState.longestSentence} words, average ${reportState.averageSentence}.`,
      reportState.fleschEase === null
        ? "Reading ease: not enough syllables to estimate."
        : `Flesch reading ease ${reportState.fleschEase}.`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(summary);
      if (inputRevision.current !== revision) return;
      setCopied(true);
      if (text === SAMPLE_TEXT) track("sample_used", { tool: "sentence-counter", action: "copy" });
      else track("copy_used", { tool: "sentence-counter" });
      window.setTimeout(() => {
        if (inputRevision.current === revision) setCopied(false);
      }, 2500);
    } catch {
      if (inputRevision.current !== revision) return;
      setError("Copy was blocked by the browser. Select the summary and copy it.");
    }
  }

  // Threshold change: the marks follow the new count, and the list moves to the
  // sentence that now crosses the line — the visitor's own decision point.
  const thresholdRef = useRef(threshold);
  const previousListRef = useRef<{ index: number; words: number }[]>([]);
  useLayoutEffect(() => {
    const before = thresholdRef.current;
    thresholdRef.current = threshold;
    if (!counted || before === threshold) return;
    const list = sentences.list;
    if (list.length === 0) return;
    const from = current >= 0 && current < list.length ? list[current].words : -1;
    const next = sentenceAtThreshold(list, threshold, from >= 0 && from >= threshold ? current : -1);
    if (next >= 0 && next !== current) {
      setCurrent(next);
      setSelected(next);
    }
    const node = listRef.current?.querySelector<HTMLElement>(`[data-index="${next}"]`);
    node?.scrollIntoView({ block: "nearest" });
    previousListRef.current = list;
  }, [threshold, counted, sentences.list, current]);

  // The list's active sentence stays visible when it changes from the source.
  useEffect(() => {
    if (selected < 0) return;
    const node = listRef.current?.querySelector<HTMLElement>(`[data-index="${selected}"]`);
    node?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  return (
    <>
      <style>{recipeStyles}</style>

      {/* Everything above stays visible in the export and the printed report. */}
      <span className="sc-visually-hidden" id="sc-tool-label">
        Paste your text into the tool above and count sentences, words and reading ease in one pass.
      </span>

      <div
        className="sc-tool"
        data-tool="sentence-counter"
        data-capability="sentence-counter-core"
        data-operation="count"
        data-state={state}
      >
        <div className="sc-tool-panel" id="sc-tool" tabIndex={-1}>
          <div className="sc-editor-well">
            <div className="sc-editor-head">
              <span className="sc-editor-label" id="sc-source-label">
                Your text
              </span>
              <span className="sc-editor-hint">
                {text.trim().length > 0 ? `${text.length} characters` : "Empty"}
              </span>
            </div>
            <textarea
              id="sc-source"
              name="text"
              data-tool-input="text"
              ref={textareaRef}
              className="sc-editor"
              value={text}
              onChange={(event) => onChange(event.target.value)}
              placeholder="Paste or type your text here. One or many sentences — the tool counts them all."
              aria-label="Your text"
              spellCheck={false}
            />
            {/* The mirror shows the same text with the long-sentence marks and the
                bar's current sentence laid over it by exact offset. */}
            <SourceView
              ref={sourceRef}
              text={text}
              list={sentences.list}
              threshold={threshold}
              current={current}
              onPick={pickByOffset}
            />
          </div>

          <div className="sc-tool-row" data-group="input">
            <label className="ss-secondary" htmlFor="sc-file">
              <input
                id="sc-file"
                type="file"
                data-tool-input="file"
                accept=".txt,.md,text/plain,text/markdown"
                onChange={tryFile}
                className="sc-visually-hidden"
              />
              Choose file (.txt)
            </label>
            <button type="button" className="ss-secondary" data-shipsite-sample onClick={loadSample}>
              Try a sample
            </button>
          </div>

          <div className="sc-tool-actions" data-group="run">
            <button
              id="sc-run"
              type="button"
              className="ss-primary"
              onClick={run}
              disabled={running}
              data-tool="sentence-counter"
              data-action="run"
              data-tool-action="run"
              data-jtbd-action="run"
            >
              Count now
            </button>
            {hasResult && reportState && (
              <>
                <button type="button" className="ss-secondary" onClick={copySummary} data-action="copy">
                  {copied ? "Copied" : "Copy summary"}
                </button>
                <button type="button" className="ss-secondary" onClick={exportCsv} data-action="export">
                  Export CSV
                </button>
              </>
            )}
          </div>

          {error && (
            <p className="sc-alert" role="alert">
              {error}
            </p>
          )}

          <div className="sc-tool-details">
            <details open={more} onToggle={(event) => setMore(event.currentTarget.open)}>
              <summary>More options</summary>
              <div className="sc-options">
                <label className="sc-field">
                  <span className="sc-field-label">Long-sentence threshold</span>
                  <span className="sc-field-control">
                    <input
                      type="range"
                      min={5}
                      max={60}
                      step={1}
                      value={threshold}
                      onChange={(event) => setThreshold(Number(event.target.value))}
                      aria-label="Long-sentence threshold in words"
                    />
                    <output className="sc-threshold">{threshold} words</output>
                  </span>
                </label>
                <div className="sc-threshold-steps" role="group" aria-label="Threshold steps">
                  {thresholdSteps(threshold).map((step) => (
                    <button
                      key={step}
                      type="button"
                      className="sc-threshold-step"
                      aria-pressed={step === threshold}
                      onClick={() => setThreshold(step)}
                    >
                      {step}
                    </button>
                  ))}
                </div>
              </div>
            </details>
          </div>

          {hasResult && reportState && (
            <div className="sc-result" data-testid="result" aria-live="polite">
              <h2 className="sc-h2">{running ? "Counting…" : "Your sentence count"}</h2>
              <div className="stat-primary" data-tool-output="stats">
                <div>
                  <div className="stat-value">{reportState.sentences}</div>
                  <div className="stat-label">Sentences</div>
                </div>
                <div>
                  <div className="stat-value">{reportState.words}</div>
                  <div className="stat-label">Words</div>
                </div>
                <div>
                  <div className="stat-value">{reportState.characters}</div>
                  <div className="stat-label">Characters</div>
                </div>
                <div>
                  <div className="stat-value">{countedText.replace(/\s/g, "").length}</div>
                  <div className="stat-label">Characters without spaces</div>
                </div>
                <div>
                  <div className="stat-value">{reportState.paragraphs}</div>
                  <div className="stat-label">Paragraphs</div>
                </div>
                <div>
                  <div className="stat-value">{reportState.longestSentence}</div>
                  <div className="stat-label">Longest sentence (words)</div>
                </div>
                <div>
                  <div className="stat-value">{reportState.averageSentence}</div>
                  <div className="stat-label">Average length (words)</div>
                </div>
                <div>
                  <div className="stat-value">
                    {reportState.fleschEase === null ? "—" : reportState.fleschEase}
                  </div>
                  <div className="stat-label">Reading ease / 100</div>
                </div>
              </div>

              {flagged.length > 0 && (
                <section className="sc-block" aria-labelledby="sc-long-heading">
                  <h3 className="sc-h3" id="sc-long-heading">
                    Long sentences ({flagged.length})
                  </h3>
                  <p className="sc-note">
                    Each sentence at or above {threshold} words. Select one to see it in your text above.
                  </p>
                  <div className="sc-sentence-list" ref={listRef}>
                    {flagged.map((sentence) => (
                      <button
                        key={sentence.index}
                        type="button"
                        data-index={sentence.index}
                        className="sentence-row"
                        aria-current={selected === sentence.index ? "true" : undefined}
                        onClick={() => pickSentence(sentence.index)}
                      >
                        <span className="sentence-num">{sentence.index + 1}</span>
                        <span className="sentence-text">{sentence.text}</span>
                        <span className="sentence-words">{sentence.words} words</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {longestList.length > 0 && (
                <section className="sc-block" aria-labelledby="sc-longest-heading">
                  <h3 className="sc-h3" id="sc-longest-heading">
                    Longest sentences
                  </h3>
                  <div className="sc-bar-list">
                    {longestList.map((sentence) => (
                      <div
                        key={sentence.index}
                        className="sentence-bar"
                        role="button"
                        tabIndex={0}
                        aria-label={`Sentence ${sentence.index + 1}, ${sentence.words} words`}
                        onClick={() => pickSentence(sentence.index)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            pickSentence(sentence.index);
                          }
                        }}
                      >
                        <span className="sentence-bar-label">
                          #{sentence.index + 1} · {sentence.words} words
                        </span>
                        <span
                          className={`sentence-bar-track${sentence.words >= threshold ? " is-over" : ""}`}
                        >
                          <span
                            className="sentence-bar-fill"
                            style={{ width: barWidth(sentence.words, maxWords) }}
                          />
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {lastExport && (
                <p className="sc-note" data-testid="last-export">
                  CSV downloaded at {lastExport}.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
