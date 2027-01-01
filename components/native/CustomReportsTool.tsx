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

const SAMPLE = `Rosa kept the lab keys on a ring by the door, which everyone agreed was convenient and nobody thought was safe.

When the third fridge stopped cooling, the note taped to the door said only that the alarm had been reset — written in a hurry by the evening technician, who had already left for the night, and who would not be back until Thursday morning at the earliest.`;

type Section = { title: string; body: string };

function reportDoc(text: string): Section[] {
  const sentences = splitSentences(text);
  const words = countWords(text);
  const chars = countCharacters(text.trim());
  const charsNoSpaces = countCharacters(text.replace(/\s/g, ""));
  const paragraphs = countParagraphs(text);
  const syllables = sentences.reduce(
    (sum, s) => sum + s.text.split(/\s+/).filter(Boolean).reduce((n, w) => n + countSyllables(w), 0),
    0,
  );
  const read = readability(text);
  const average = sentences.length ? Math.round((words / sentences.length) * 10) / 10 : 0;
  const longest = sentences.reduce((m, s) => Math.max(m, s.words), 0);
  const ease = read.fleschEase === null ? "too short to score" : `${read.fleschEase} / 100`;
  const grade = read.fleschKincaidGrade === null ? "—" : String(read.fleschKincaidGrade);
  const flagged = sentences.filter((s) => s.words >= 30);

  return [
    {
      title: "Counts",
      body: `${formatNumber(sentences.length)} sentences · ${formatNumber(words)} words · ${formatNumber(chars)} characters (${formatNumber(charsNoSpaces)} without spaces) · ${formatNumber(paragraphs)} paragraphs · ${formatNumber(syllables)} syllables.`,
    },
    {
      title: "Sentence length",
      body: `Average ${average} words per sentence; the longest sentence runs ${formatNumber(longest)} words. ${flagged.length} sentence${flagged.length === 1 ? "" : "s"} reach${flagged.length === 1 ? "es" : ""} the 30-word threshold.`,
    },
    {
      title: "Readability (estimate)",
      body: `Reading ease ${ease}; grade level ${grade}. Formula inputs: ${formatNumber(sentences.length)} sentences, ${formatNumber(words)} words, ${formatNumber(syllables)} syllables.`,
    },
  ];
}

interface DocSlot {
  name: string;
  text: string;
}

export function CustomReportsTool({ offer = null }: { offer?: PaywallOffer | null }) {
  const [doc, setDoc] = useState<DocSlot>({ name: "report-input.txt", text: "" });
  const [sections, setSections] = useState<Record<string, boolean>>({
    counts: true,
    length: true,
    readability: true,
    long: false,
  });
  const allowance = useToolAllowance();
  const [counted, setCounted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const ready = doc.text.trim().length > 0;
  const sectionsOut = useMemo(() => (counted && ready ? reportDoc(doc.text) : []), [doc.text, counted, ready]);
  const state = error ? "error" : sectionsOut.length ? "success" : "idle";

  const toggles: [keyof typeof sections, string][] = [
    ["counts", "Counts"],
    ["length", "Sentence length"],
    ["readability", "Readability"],
    ["long", "Long sentences (30+ words)"],
  ];

  function loadFile(file: File | undefined | null) {
    setError(null);
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError("That file is larger than 2 MB. Paste a smaller part of it instead.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setDoc({ name: file.name, text: String(reader.result ?? "") });
      allowance.changed();
      setCounted(false);
    };
    reader.onerror = () => setError("The file could not be read. Try again.");
    reader.readAsText(file);
  }

  function run() {
    if (!ready) {
      setError("Add text before building the report.");
      return;
    }
    const anyOn = Object.values(sections).some(Boolean);
    if (!anyOn) {
      setError("Choose at least one section for the report.");
      return;
    }
    setError(null);
    if (counted) return;
    void allowance.check("report", 1, () => setCounted(true));
  }

  function download() {
    if (!shown.length) return;
    const text = shown.map((s) => `${s.title}\n${s.body}`).join("\n\n");
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "text-report.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadCsv() {
    if (!shown.length) return;
    const cell = (value: string) => {
      // Long sentences can begin with spreadsheet formula characters.
      const text = /^[\t\r\n]|^\s*[=+@-]/u.test(value) ? "'" + value : value;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const rows = shown.map((s) => [s.title, s.body].map(cell).join(","));
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "text-report.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const visible = sectionsOut.filter((s) => {
    if (s.title === "Counts") return sections.counts;
    if (s.title === "Sentence length") return sections.length;
    if (s.title.startsWith("Readability")) return sections.readability;
    return sections.long;
  });

  const longSection: Section | null = sections.long
    ? (() => {
        const sentences = splitSentences(doc.text);
        const flagged = sentences.filter((s) => s.words >= 30);
        return {
          title: "Long sentences",
          body: flagged.length
            ? flagged.map((s) => `${s.text} (${s.words} words)`).join(" ")
            : "No sentence reaches 30 words.",
        };
      })()
    : null;

  const shown = counted && ready ? [...visible, ...(longSection && sections.long ? [longSection] : [])] : [];

  return (
    <section
      id="cr-tool"
      className="editor-well sc-tool-panel"
      data-capability="sentence-counter-core"
      data-operation="report"
      data-state={state}
      aria-label="Custom report builder"
    >
      <div className="sc-tool-input">
        <label htmlFor="cr-text-input" className="sc-tool-label">
          Your text
        </label>
        <textarea
          id="cr-text-input"
          name="text"
          data-tool-input="text"
          value={doc.text}
          onChange={(e) => {
            setError(null);
            setDoc({ ...doc, text: e.target.value });
            allowance.changed();
            setCounted(false);
          }}
          placeholder="Paste or type the text the report should describe…"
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
          <button type="button" className="ss-secondary" onClick={() => fileRef.current?.click()}>
            Choose file (.txt)
          </button>
          <button
            type="button"
            className="ss-quiet"
            onClick={() => {
              setDoc({ name: "sample.txt", text: SAMPLE });
              allowance.changed();
              setCounted(false);
              setError(null);
            }}
            data-shipsite-sample
          >
            Try a sample
          </button>
          <button
            type="button"
            className="ss-quiet"
            onClick={() => {
              setDoc({ name: "report-input.txt", text: "" });
              allowance.changed();
              setCounted(false);
              setError(null);
            }}
          >
            Clear
          </button>
          <span className="cd-doc-name">{doc.name}</span>
        </div>
      </div>

      <fieldset className="cr-sections">
        <legend className="sc-tool-label">Report sections</legend>
        <div className="sc-tool-row">
          {toggles.map(([key, label]) => (
            <label className="sc-check" key={key}>
              <input
                type="checkbox"
                checked={sections[key]}
                onChange={(e) => {
                  setError(null);
                  setSections({ ...sections, [key]: e.target.checked });
                  allowance.changed();
                  setCounted(false);
                }}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="sc-tool-actions">
        <button
          type="button"
          id="cr-run"
          data-tool-action="run"
          data-jtbd-action="build-report"
          className="ss-primary sc-run"
          aria-disabled={!ready}
          disabled={allowance.checking}
          aria-busy={allowance.checking}
          onClick={run}
        >
          {ready ? "Build the report" : "Add some text first"}
        </button>
        <button type="button" className="ss-secondary" onClick={download} disabled={!shown.length}>
          Download .txt
        </button>
        <button type="button" className="ss-secondary" onClick={downloadCsv} disabled={!shown.length}>
          Download .csv
        </button>
      </div>

      <p className="status-line" role="status">
        {allowance.checking ? "Checking your plan…" : allowance.notice ? (
          <>
            {allowance.notice} <a href="/pricing/">View plans</a> · <a href="/">Free counter</a>
            <PaywallProvider
              rootId="cr-limit-offer"
              moment="limit"
              limitLabel="custom reports per month"
              limit={{ free: 0, paid: 100, unit: "reports" }}
              workaround="Use the free counter for the same figures without saving a report."
              title="Build 100 reports a month"
              bullets={[
                "100 custom reports a month, formatted and CSV",
                "Commercial use of every report you generate",
                "The full free toolkit, still entirely in your browser",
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
          (shown.length
            ? `Report ready · ${shown.length} section${shown.length === 1 ? "" : "s"}. Your text stays in your browser.`
            : ready
              ? "Choose the sections you need, then build the report."
              : "Your report will appear here. Your text stays in your browser.")}
      </p>

      {shown.length ? (
        <div
          id="cr-result"
          className="sc-result cr-result"
          data-tool-output="report"
          role="region"
          aria-label="Report"
        >
          <article className="cr-paper">
            <h3 className="sc-result-h">Report · {doc.name}</h3>
            {shown.map((s) => (
              <section key={s.title} className="cr-block">
                <h4>{s.title}</h4>
                <p>{s.body}</p>
              </section>
            ))}
          </article>

          <PaywallProvider
            rootId="cr-offer"
            moment="export"
            limitLabel="custom reports per month"
            limit={{ free: 0, paid: 100, unit: "reports" }}
            workaround="Use the free counter for the same figures without saving a report."
            title="Build 100 reports a month"
            bullets={[
              "100 custom reports a month, formatted and CSV",
              "Commercial use of every report you generate",
              "The full free toolkit, still entirely in your browser",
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
