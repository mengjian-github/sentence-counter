"use client";

import { useMemo, useRef, useState } from "react";
import { OfferCard, offerIsShowable, type PaywallOffer } from "@/components/Paywall";
import {
  track,
} from "@/lib/shipsite-events";
import {
  splitSentences,
  countWords,
  countCharacters,
  countParagraphs,
  countSyllables,
  readability,
  listWords,
  formatNumber,
} from "../../lib/text-analysis";

const SAMPLE = `Dr. Kim paid $3.50 at the corner shop, and she still had change for the bus. Did it work out? Yes!

In the morning she counted the coins twice, because the till had shown a strange total the night before — a total that no one on the evening shift could explain, and that the manager promised to look into as soon as the delivery arrived, though everyone knew the delivery was late. She wrote it down.

Wait... really?`;

/** "Used the tool" fires at most once per session per source (kit dedupes against site reports too). */
const usedToolSources = new Set<string>();
function trackUsedTool(source: string) {
  if (!usedToolSources.has(source)) {
    usedToolSources.add(source);
    track("used_tool", { path: "/" });
  }
}

interface ToolProps {
  /** Words a sentence must reach to count as long (acceptance sample: 30). */
  initialThreshold?: number;
  /** Count without pressing the button, as the sample does. */
  autoRun?: boolean;
  /** The pricing contract's entry offer, offered once at the result. */
  offer?: PaywallOffer | null;
}

export function SentenceCounterTool({
  initialThreshold = 25,
  autoRun = false,
  offer = null,
}: ToolProps = {}) {
  const [text, setText] = useState("");
  const [threshold, setThreshold] = useState(initialThreshold);
  const [showReadability, setShowReadability] = useState(true);
  const [showLong, setShowLong] = useState(true);
  const [counted, setCounted] = useState(autoRun);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const r = useMemo(() => {
    const sentences = splitSentences(text);
    const words = countWords(text);
    const chars = countCharacters(text.trim());
    const charsNoSpaces = countCharacters(text.replace(/\s/g, ""));
    const paragraphs = countParagraphs(text);
    const longest = sentences.reduce((m, s) => Math.max(m, s.words), 0);
    const average = sentences.length
      ? Math.round((words / sentences.length) * 10) / 10
      : 0;
    const wordsList = listWords(text);
    const syllables = wordsList.reduce((sum, w) => sum + countSyllables(w), 0);
    const read = readability(text);
    const tooShort = wordsList.length < 30 || sentences.length < 3;
    return {
      sentences,
      words,
      chars,
      charsNoSpaces,
      paragraphs,
      longest,
      average,
      syllables,
      read,
      tooShort,
    };
  }, [text]);

  const hasResult = counted;
  const ready = text.trim().length > 0;
  const state = error ? "error" : hasResult ? "success" : "idle";

  function run() {
    setError(null);
    if (ready) trackUsedTool("run");
    setCounted(true);
  }

  function loadFile(file: File | undefined | null) {
    setError(null);
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError("That file is larger than 2 MB. Paste a smaller part of it instead.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setText(String(reader.result ?? ""));
      trackUsedTool("file");
      setCounted(true);
    };
    reader.onerror = () => setError("The file could not be read. Try again.");
    reader.readAsText(file);
  }

  function copySummary() {
    const lines = [
      `Sentences: ${r.sentences.length}`,
      `Words: ${r.words}`,
      `Characters (with spaces): ${r.chars}`,
      `Characters (no spaces): ${r.charsNoSpaces}`,
      `Paragraphs: ${r.paragraphs}`,
      `Average words per sentence: ${r.average}`,
      `Longest sentence: ${r.longest} words`,
    ];
    if (showReadability) {
      lines.push(
        `Reading ease (estimate): ${r.read.fleschEase ?? "too short to score"}`,
        `Grade level (estimate): ${r.read.fleschKincaidGrade ?? "too short to score"}`,
      );
    }
    navigator.clipboard
      .writeText(lines.join("\n"))
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => setError("Copying failed. Select the figures and copy them by hand."));
  }

  function exportCsv() {
    const cell = (v: string) => {
      const escaped = v.startsWith("=") || v.startsWith("+") || v.startsWith("-") || v.startsWith("@")
        ? `'${v}`
        : v;
      return `"${escaped.replace(/"/g, '""')}"`;
    };
    const rows = [
      ["Sentence", "Words", "Characters"].map(cell).join(","),
      ...r.sentences.map((s) =>
        [String(s.index + 1), String(s.words), String(s.chars)]
          .map(cell)
          .concat(cell(s.text))
          .join(","),
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sentence-counts.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const easeLabel = r.read.fleschEase === null
    ? "too short to score"
    : `${r.read.fleschEase} / 100`;

  return (
    <section
      id="sc-tool"
      className="editor-well sc-tool-panel"
      data-capability="sentence-counter-core"
      data-operation="tool-spec"
      data-state={state}
      aria-label="Sentence counting tool"
    >
      <div className="sc-tool-input">
        <label htmlFor="sc-text-input" className="sc-tool-label">
          Your text
        </label>
        <textarea
          id="sc-text-input"
          name="text"
          data-tool-input="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste or type English text here…"
          spellCheck={false}
        />
        <div className="sc-tool-row">
          <input
            ref={fileRef}
            type="file"
            name="file"
            data-tool-input="file"
            accept=".txt,.md,.text,text/plain"
            className="sc-visually-hidden"
            onChange={(e) => loadFile(e.target.files?.[0])}
            aria-label="Load a .txt file"
          />
          <button
            type="button"
            className="ss-secondary sc-tool-choose"
            onClick={() => fileRef.current?.click()}
          >
            Choose file (.txt)
          </button>
          <button
            type="button"
            className="ss-quiet"
            onClick={() => {
              setText(SAMPLE);
              trackUsedTool("sample");
              setCounted(true);
              setError(null);
            }}
          >
            Try a sample
          </button>
        </div>
        <p className="status-line" role="status">
          {error ?? (ready ? "Counts update as you type." : "Your counts will appear here. Nothing is uploaded.")}
        </p>
        {error ? null : (
          <div className="sc-tool-row sc-tool-options">
            <label className="sc-check">
              <input
                type="checkbox"
                checked={showLong}
                onChange={(e) => setShowLong(e.target.checked)}
              />
              Long sentences
            </label>
            {showLong ? (
              <label className="sc-threshold">
                Threshold
                <input
                  type="number"
                  name="threshold"
                  data-tool-input="threshold"
                  min={1}
                  max={200}
                  value={threshold}
                  onChange={(e) => setThreshold(Math.max(1, Number(e.target.value) || 1))}
                  className="sc-threshold-input"
                />
                words
              </label>
            ) : null}
            <details className="sc-tool-more">
              <summary>More options</summary>
              <label className="sc-check">
                <input
                  type="checkbox"
                  checked={showReadability}
                  onChange={(e) => setShowReadability(e.target.checked)}
                />
                Reading ease (estimate)
              </label>
              <button
                type="button"
                className="ss-quiet"
                onClick={() => {
                  setText("");
                  setCounted(false);
                  setError(null);
                }}
              >
                Clear
              </button>
            </details>
          </div>
        )}
      </div>

      <div className="sc-tool-actions">
        <button
          type="button"
          id="sc-run"
          data-tool-action="run"
          data-jtbd-action="count-sentences"
          className="ss-primary sc-run"
          onClick={run}
        >
          Count now
        </button>
        <button type="button" className="ss-secondary" onClick={copySummary}>
          {copied ? "Copied ✓" : "Copy summary"}
        </button>
        <button type="button" className="ss-secondary" onClick={exportCsv}>
          Export CSV
        </button>
      </div>

      {hasResult ? (
        <div
          id="sc-result"
          className="sc-result"
          data-tool-output="counts"
          role="region"
          aria-label="Counts"
        >
          <div className="sc-figures">
            <div className="stat-primary">
              <span className="stat-value">{formatNumber(r.sentences.length)}</span>
              <span className="stat-label">Sentences</span>
            </div>
            <dl className="sc-figure-grid">
              <div>
                <dt>Words</dt>
                <dd className="stat-figure">{formatNumber(r.words)}</dd>
              </div>
              <div>
                <dt>Characters (with spaces)</dt>
                <dd className="stat-figure">{formatNumber(r.chars)}</dd>
              </div>
              <div>
                <dt>Characters (no spaces)</dt>
                <dd className="stat-figure">{formatNumber(r.charsNoSpaces)}</dd>
              </div>
              <div>
                <dt>Paragraphs</dt>
                <dd className="stat-figure">{formatNumber(r.paragraphs)}</dd>
              </div>
              <div>
                <dt>Average words per sentence</dt>
                <dd className="stat-figure">{r.average}</dd>
              </div>
              <div>
                <dt>Longest sentence</dt>
                <dd className="stat-figure">{formatNumber(r.longest)} words</dd>
              </div>
            </dl>
          </div>

          {showReadability ? (
            <div className="sc-readability" data-capability="flesch-estimate" data-operation="tool-spec" data-state={state} data-tool-output="readability">
              <h3 className="sc-result-h">Reading ease (estimate)</h3>
              <p className="sc-ease-score">
                {r.read.fleschEase === null ? (
                  easeLabel
                ) : (
                  <>
                    <strong className="stat-figure">{r.read.fleschEase}</strong> / 100
                    <span className="sc-ease-grade">
                      {" "}
                      · grade level ≈ {r.read.fleschKincaidGrade}
                    </span>
                  </>
                )}
              </p>
              <p className="status-line">
                Formula inputs: {r.sentences.length} sentences · {formatNumber(r.words)} words ·{" "}
                {formatNumber(r.syllables)} syllables
              </p>
              {r.tooShort ? (
                <p className="status-line is-error">
                  This text is too short for a stable estimate — the score on a few sentences swings
                  widely.
                </p>
              ) : null}
            </div>
          ) : null}

          {showLong ? (
            <div className="sc-longlist" data-capability="long-sentence-filter" data-operation="tool-spec" data-state={state} data-tool-output="long-sentences">
              <h3 className="sc-result-h">
                Long sentences
                <span className="sc-threshold-note">
                  threshold: {threshold} words{r.sentences.length ? ` · ${r.sentences.filter((s) => s.words >= threshold).length} above it` : ""}
                </span>
              </h3>
              {r.sentences.filter((s) => s.words >= threshold).length === 0 ? (
                <p className="status-line">
                  No sentence reaches {threshold} words.
                </p>
              ) : (
                <ul className="sc-flag-list">
                  {r.sentences
                    .filter((s) => s.words >= threshold)
                    .map((s) => (
                      <li key={s.index}>
                        <mark className="flag-long">{s.text}</mark>{" "}
                        <span className="sentence-words">({s.words} words)</span>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          ) : null}

          {r.sentences.length > 0 ? (
            <div role="group" className="sc-sentence-list" data-tool-output="sentence-bars" aria-label="Sentences by length">
              <h3 className="sc-result-h">Every sentence, numbered</h3>
              <ol>
                {r.sentences.map((s) => (
                  <li key={s.index} className="sentence-row" id={`sc-sentence-${s.index + 1}`}>
                    <span className="sentence-num">{s.index + 1}</span>
                    <span className="sentence-track" aria-hidden="true">
                      <span
                        className={`sentence-bar${s.words >= threshold ? " is-long" : ""}`}
                        style={{
                          width: `${r.longest ? Math.max(6, Math.round((s.words / r.longest) * 100)) : 6}%`,
                        }}
                      />
                    </span>
                    <span className="sentence-words">{s.words} w</span>
                    <span className="sentence-text">
                      {s.words >= threshold ? <mark className="flag-long">{s.text}</mark> : s.text}
                    </span>
                  </li>
                ))}
              </ol>
              <p className="status-line">Gold bars mark sentences at or above the {threshold}-word threshold.</p>
            </div>
          ) : null}

          {offerIsShowable(offer) ? (
            <OfferCard
              moment="result"
              offer={offer}
              title="See what Pro includes"
              bullets={[
                "Compare two documents side by side",
                "Build a custom text report",
                "Export every count as CSV or PDF",
              ]}
              workaround="Trim the text and count again."
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
