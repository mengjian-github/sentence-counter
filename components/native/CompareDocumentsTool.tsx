"use client";
import { useToolAllowance } from "./useToolAllowance";

import { useMemo, useRef, useState } from "react";
import {
  splitSentences,
  countWords,
  countCharacters,
  countParagraphs,
  countSyllables,
  readability,
  formatNumber,
} from "../../lib/text-analysis";
import { PaywallProvider } from "@/components/site/PaywallProvider";
import type { PaywallOffer } from "@/components/Paywall";

type Doc = {
  name: string;
  text: string;
  sentences: ReturnType<typeof splitSentences>;
  words: number;
  chars: number;
  charsNoSpaces: number;
  paragraphs: number;
  average: number;
  longest: number;
  syllables: number;
  read: ReturnType<typeof readability>;
};

function analyse(name: string, text: string): Doc {
  const sentences = splitSentences(text);
  const words = countWords(text);
  const syllables = sentences.reduce(
    (sum, s) => sum + s.text.split(/\s+/).filter(Boolean).reduce((n, w) => n + countSyllables(w), 0),
    0,
  );
  return {
    name,
    text,
    sentences,
    words,
    chars: countCharacters(text.trim()),
    charsNoSpaces: countCharacters(text.replace(/\s/g, "")),
    paragraphs: countParagraphs(text),
    average: sentences.length ? Math.round((words / sentences.length) * 10) / 10 : 0,
    longest: sentences.reduce((m, s) => Math.max(m, s.words), 0),
    syllables,
    read: readability(text),
  };
}

const SAMPLE_A = `The lab kept its samples in three fridges, and each fridge had its own key. Rosa kept the keys on a ring by the door, which everyone agreed was convenient and nobody thought was safe.

On Tuesday the third fridge stopped cooling. By the time anyone noticed, the freezer had drifted four degrees above its setting, and the note taped to the door — written in a hurry by the evening technician, who had already left for the night — said only that the alarm had been reset.`;

const SAMPLE_B = `Two fridges held the samples. One key opened both. Nobody wrote down who held it.

When the second fridge failed, the alarm sounded for eleven minutes before anyone came. The samples were moved to the remaining fridge within the hour, and the log was signed by two people, which had never happened before.`;

interface DocSlot {
  name: string;
  text: string;
}

export function CompareDocumentsTool({ offer = null }: { offer?: PaywallOffer | null }) {
  const [docs, setDocs] = useState<DocSlot[]>([
    { name: "draft-one.txt", text: "" },
    { name: "draft-two.txt", text: "" },
  ]);
  const allowance = useToolAllowance();
  const [counted, setCounted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showLong, setShowLong] = useState(true);
  const [threshold, setThreshold] = useState(25);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileTargetRef = useRef<number>(0);

  const filled = docs.filter((d) => d.text.trim().length > 0).length;
  const ready = filled > 0;
  const result = useMemo(() => {
    if (!counted || !ready) return null;
    return docs.filter((d) => d.text.trim().length > 0).map((d) => analyse(d.name, d.text));
  }, [docs, counted, ready]);
  const state = error ? "error" : result ? "success" : "idle";

  function setText(i: number, text: string) {
    setError(null);
    setDocs((prev) => prev.map((d, j) => (j === i ? { ...d, text } : d)));
    allowance.changed();
    setCounted(false);
  }

  function loadFile(i: number, file: File | undefined | null) {
    setError(null);
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError("That file is larger than 2 MB. Paste a smaller part of it instead.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setDocs((prev) => prev.map((d, j) => (j === i ? { ...d, name: file.name, text: String(reader.result ?? "") } : d)));
      allowance.changed();
      setCounted(false);
    };
    reader.onerror = () => setError("The file could not be read. Try again.");
    reader.readAsText(file);
  }

  function addDoc() {
    if (docs.length >= 5) return;
    setDocs((prev) => [...prev, { name: `draft-${prev.length + 1}.txt`, text: "" }]);
    allowance.changed();
    setCounted(false);
  }

  function removeDoc(i: number) {
    setDocs((prev) => prev.filter((_, j) => j !== i));
    allowance.changed();
    setCounted(false);
    setError(null);
  }

  function run() {
    if (!ready) {
      setError("Add text to at least one document before comparing.");
      return;
    }
    setError(null);
    if (counted) return;
    void allowance.check("compare", filled, () => setCounted(true));
  }

  function exportCsv() {
    if (!result) return;
    const cell = (v: string) => {
      const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const metrics: [string, (d: Doc) => string | number][] = [
      ["Sentences", (d) => d.sentences.length],
      ["Words", (d) => d.words],
      ["Characters", (d) => d.chars],
      ["Characters (no spaces)", (d) => d.charsNoSpaces],
      ["Paragraphs", (d) => d.paragraphs],
      ["Average words per sentence", (d) => d.average],
      ["Longest sentence (words)", (d) => d.longest],
      ["Reading ease", (d) => (d.read.fleschEase === null ? "" : d.read.fleschEase)],
    ];
    const rows = [
      ["Metric", ...result.map((d) => d.name)].map(cell).join(","),
      ...metrics.map(([label, get]) => [label, ...result.map((d) => String(get(d)))].map(cell).join(",")),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "document-comparison.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const rows: { key: string; label: string; get: (d: Doc) => string; best?: "low" | "high" }[] = [
    { key: "sentences", label: "Sentences", get: (d) => formatNumber(d.sentences.length) },
    { key: "words", label: "Words", get: (d) => formatNumber(d.words) },
    { key: "chars", label: "Characters", get: (d) => formatNumber(d.chars) },
    { key: "chars-ns", label: "Characters (no spaces)", get: (d) => formatNumber(d.charsNoSpaces) },
    { key: "paragraphs", label: "Paragraphs", get: (d) => formatNumber(d.paragraphs) },
    { key: "avg", label: "Average words / sentence", get: (d) => String(d.average) },
    { key: "longest", label: "Longest sentence", get: (d) => `${formatNumber(d.longest)} words` },
    {
      key: "ease",
      label: "Reading ease",
      get: (d) => (d.read.fleschEase === null ? "too short" : `${d.read.fleschEase} / 100`),
    },
  ];

  return (
    <section
      id="cd-tool"
      className="editor-well sc-tool-panel"
      data-capability="sentence-counter-core"
      data-operation="compare"
      data-state={state}
      aria-label="Document comparison tool"
    >
      <input
        ref={fileInputRef}
        type="file"
        name="file"
        data-tool-input="file"
        accept=".txt,.md,.text,text/plain"
        className="sc-visually-hidden"
        aria-label="Load a .txt file"
        onChange={(e) => {
          const target = fileTargetRef.current;
          loadFile(target, e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className="cd-inputs">
        {docs.map((d, i) => (
          <div className="cd-doc" key={i}>
            <div className="cd-doc-head">
              <label className="sc-tool-label" htmlFor={`cd-text-${i}`}>
                Document {i + 1}
                {docs.length > 2 ? "" : ""}
              </label>
              <span className="cd-doc-name" data-doc-name={i}>
                {d.name}
              </span>
              {docs.length > 2 ? (
                <button type="button" className="ss-quiet cd-remove" onClick={() => removeDoc(i)}>
                  Remove
                </button>
              ) : null}
            </div>
            <textarea
              id={`cd-text-${i}`}
              name={`document-${i + 1}`}
              data-tool-input={i === 0 ? "text" : `document-${i + 1}`}
              value={d.text}
              onChange={(e) => setText(i, e.target.value)}
              placeholder={`Paste or type the text of document ${i + 1}…`}
              spellCheck={false}
            />
            <div className="sc-tool-row">
              <button
                type="button"
                className="ss-secondary"
                onClick={() => {
                  fileTargetRef.current = i;
                  fileInputRef.current?.click();
                }}
              >
                Choose file (.txt)
              </button>
              {i < 2 ? (
                <button
                  type="button"
                  className="ss-quiet"
                  data-shipsite-sample
                  onClick={() => setText(i, i === 0 ? SAMPLE_A : SAMPLE_B)}
                >
                  Try a sample
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      <details className="ss-tool-more">
        <summary>More options</summary>

        <div className="cd-add-row">
          {docs.length < 5 ? (
            <button type="button" className="ss-secondary" onClick={addDoc}>
              Add a document ({docs.length} of 5)
            </button>
          ) : (
            <span className="status-line">Five documents is the Pro limit.</span>
          )}
        </div>

        <div className="cd-add-row cd-options">
          <label className="sc-check">
            <input
              type="checkbox"
              checked={showLong}
              onChange={(e) => setShowLong(e.target.checked)}
            />
            Long sentences
          </label>
        </div>

        {showLong ? (
          <div className="cd-add-row cd-options">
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
          </div>
        ) : null}
      </details>

      <div className="sc-tool-actions">
        <button
          type="button"
          id="cd-run"
          data-tool-action="run"
          data-jtbd-action="compare-documents"
          className="ss-primary sc-run"
          aria-disabled={!ready}
          disabled={allowance.checking}
          aria-busy={allowance.checking}
          onClick={run}
        >
          {ready ? `Compare ${filled} document${filled === 1 ? "" : "s"}` : "Add text to a document"}
        </button>
        <button type="button" className="ss-secondary" onClick={exportCsv} disabled={!result}>
          Export CSV
        </button>
      </div>

      <p className="status-line" role="status">
        {allowance.checking ? "Checking your plan…" : allowance.notice ? (
          <>
            {allowance.notice} <a href="/pricing/">View plans</a> · <a href="/">Free counter</a>
            <PaywallProvider
              rootId="cd-limit-offer"
              moment="limit"
              limitLabel="documents per comparison"
              limit={{ free: 1, paid: 5, unit: "documents" }}
              workaround="Count one document at a time for free."
              title="Compare up to five documents at once"
              bullets={[
                "Up to five documents in one side-by-side table",
                "CSV export of the whole comparison",
                "100 comparisons a month, still running in your browser",
              ]}
              offer={{
                id: "pro",
                tierId: "pro",
                button: "Get Pro — $7/month",
                terms: "Cancel anytime from your account.",
                href: "/api/pay/checkout?plan=pro",
              }}
            />
          </>
        ) : error ??
          (result
            ? "Differences are highlighted; the wider number in each row leads."
            : ready
              ? "Ready. Your text stays in your browser."
              : "Your comparison will appear here. Your text stays in your browser.")}
      </p>

      {result ? (
        <div
          id="cd-result"
          className="sc-result cd-result"
          data-tool-output="comparison"
          role="region"
          aria-label="Comparison"
        >
          <div className="cd-scroll">
            <table className="cd-table">
              <caption className="sc-visually-hidden">Statistics for each document</caption>
              <thead>
                <tr>
                  <th scope="col">Metric</th>
                  {result.map((d, i) => (
                    <th key={i} scope="col">
                      {d.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const values = result.map((d) => d.read.fleschEase);
                  return (
                    <tr key={row.key}>
                      <th scope="row">{row.label}</th>
                      {result.map((d, i) => (
                        <td
                          key={i}
                          className={
                            result.length === 2 && values[0] !== null && values[1] !== null
                              ? undefined
                              : undefined
                          }
                        >
                          {row.get(d)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {result.length === 2 ? (
            <p className="cd-delta" data-tool-output="delta">
              Document 2 has {formatNumber(Math.abs(result[1].words - result[0].words))}{" "}
              {result[1].words >= result[0].words ? "more" : "fewer"} words and{" "}
              {formatNumber(Math.abs(result[1].sentences.length - result[0].sentences.length))}{" "}
              {result[1].sentences.length >= result[0].sentences.length ? "more" : "fewer"} sentences than
              document 1.
            </p>
          ) : null}

          {showLong ? (
            <div className="cd-long" data-tool-output="long-sentences">
              <h3 className="sc-result-h">Long sentences, per document</h3>
              {result.map((d, i) => {
                const flagged = d.sentences.filter((s) => s.words >= threshold);
                return (
                  <div className="cd-long-doc" key={i}>
                    <h4>
                      {d.name} · {flagged.length} at {threshold}+ words
                    </h4>
                    {flagged.length === 0 ? (
                      <p className="status-line">No sentence reaches {threshold} words.</p>
                    ) : (
                      <ul className="sc-flag-list">
                        {flagged.map((s) => (
                          <li key={s.index}>
                            <mark className="flag-long">{s.text}</mark>{" "}
                            <span className="sentence-words">({s.words} words)</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}

          <PaywallProvider
            rootId="cd-offer"
            moment="result"
            limitLabel="documents per comparison"
            limit={{ free: 1, paid: 5, unit: "documents" }}
            workaround="Count one document at a time for free."
            title="Compare up to five documents at once"
            bullets={[
              "Up to five documents in one side-by-side table",
              "CSV export of the whole comparison",
              "100 comparisons a month, still running in your browser",
            ]}
            offer={
              offer ?? {
                id: "pro",
                tierId: "pro",
                button: "Get Pro — $7/month",
                terms: "Cancel anytime from your account.",
                href: "/api/pay/checkout?plan=pro",
              }
            }
          />
        </div>
      ) : null}
    </section>
  );
}
