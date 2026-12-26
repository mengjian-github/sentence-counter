import type { ReactNode } from "react";
import type { NativeRouteProps } from "@/components/native/registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { PageSections, Faq } from "@/components/native/Sections";

/**
 * /sentence-counter-vs-word-counter/ — a content page in the same family as
 * /how-to-shorten-sentences/: the site's own header, footer and section
 * components, and every word from content/sentence-counter-vs-word-counter.json
 * rendered as written. The passage, the counted rows and the two-answer
 * figure are drawn in code from that same copy so the reader can see the
 * two counts instead of only reading about them.
 */

const PASSAGE = "Test Dr. Kim paid $3.50. Did it work? Yes!";

/** The three sentences of the documented sample, with their word counts. */
const SENTENCES: { words: number; text: string }[] = [
  { words: 5, text: "Test Dr. Kim paid $3.50." },
  { words: 3, text: "Did it work?" },
  { words: 1, text: "Yes!" },
];

const MAX_WORDS = 5;

function bodyParts(body: string): { text: string; code: boolean }[] {
  return body
    .split("```")
    .filter((part) => part.length > 0)
    .map((part, i) => ({ text: part, code: i % 2 === 1 }));
}

function inlineBold(text: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    return <span key={i}>{part}</span>;
  });
}

/** Inline [label](target) links and **bold**, as the copy writes them. */
function inline(text: string): React.ReactNode[] {
  return text
    .split(/(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*)|\n+/g)
    .map((part, i) => {
      if (!part) return null;
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
      if (link) {
        return (
          <a key={i} href={link[2]}>
            {link[1]}
          </a>
        );
      }
      if (part.startsWith("**") && part.endsWith("**")) {
        return <strong key={i}>{part.slice(2, -2)}</strong>;
      }
      return <span key={i}>{part}</span>;
    });
}

/** A copy paragraph, keeping its own line breaks as <br /> (the sample lines). */
function CopyParagraph({ text }: { text: string }) {
  return (
    <p>
      {text.split("\n").map((line, i) => (
        <span key={i}>
          {i > 0 ? <br /> : null}
          {inline(line)}
        </span>
      ))}
    </p>
  );
}

/** A copy paragraph with the site's documented sample shown as its own lines. */
function CopyParagraphWithSample({ text, sample }: { text: string; sample?: string }) {
  return (
    <p>
      {text.split("\n").map((line, i) => (
        <span key={i}>
          {i > 0 ? <br /> : null}
          {inline(line)}
          {sample && line.includes(sample) ? (
            <>
              <br />
              <span className="sc-quote">
                <code>{sample}</code>
              </span>
            </>
          ) : null}
        </span>
      ))}
    </p>
  );
}

/** A copy bullet: **title** body, or plain text. */
function CopyItem({ text }: { text: string }) {
  const m = /^(\*\*[^*]+\*\*)\s*([\s\S]*)$/.exec(text);
  return (
    <li>
      {m ? (
        <>
          <strong>{m[1].slice(2, -2)}</strong> {inline(m[2])}
        </>
      ) : (
        inline(text)
      )}
    </li>
  );
}

/** The documented sample passage and what each counter makes of it. */
function SamplePanel() {
  return (
    <aside className="sc-note" aria-label="Documented sample and both counts">
      <dl className="sc-figure-grid">
        <div>
          <dt>Passage</dt>
          <dd>
            <code>{PASSAGE}</code>
          </dd>
        </div>
        <div>
          <dt>Word counter</dt>
          <dd>9 words</dd>
        </div>
        <div>
          <dt>Sentence counter</dt>
          <dd>3 sentences</dd>
        </div>
      </dl>
      <ol aria-label="The three sentences of the sample">
        {SENTENCES.map((sentence) => (
          <li key={sentence.text}>
            <span>{sentence.text}</span>
            <span className="sc-vsc-bar" aria-hidden="true">
              <span style={{ width: `${(sentence.words / MAX_WORDS) * 100}%` }} />
            </span>
            <span className="sc-vsc-words">{sentence.words} words</span>
          </li>
        ))}
      </ol>
    </aside>
  );
}

function Figure({ count }: { count: number }) {
  return (
    <p className="sc-vsc-caption">
      {count === 3 ? "Three sentences · nine words" : null}
      {count === 4 ? "Every full stop splits the text" : null}
    </p>
  );
}

function HeroFigure() {
  return (
    <figure className="sc-vsc-figure">
      <figcaption className="sc-vsc-figure-title">The same short passage, counted both ways</figcaption>
      <div>
        <span className="sc-vsc-tag">Sentence counter</span>
        <div className="sc-vsc-rows">
          {SENTENCES.map((sentence) => (
            <div className="sc-vsc-row" key={sentence.text}>
              <span className="sc-vsc-text">{sentence.text}</span>
              <span className="sc-vsc-bar" aria-hidden="true">
                <span style={{ width: `${(sentence.words / MAX_WORDS) * 100}%` }} />
              </span>
              <span className="sc-vsc-words">{sentence.words} words</span>
            </div>
          ))}
        </div>
        <Figure count={3} />
      </div>
      <div>
        <span className="sc-vsc-tag">Word counter</span>
        <div className="sc-vsc-tokens" aria-label="Nine tokens counted by a word counter">
          <span>Test</span>
          <span>Dr.</span>
          <span>Kim</span>
          <span>paid</span>
          <span>$3.50.</span>
          <span>Did</span>
          <span>it</span>
          <span>work?</span>
          <span>Yes!</span>
        </div>
        <Figure count={4} />
      </div>
    </figure>
  );
}

/** The boundary rule of the sample, shown as a figure beside the passage. */
function SampleFigure() {
  return (
    <figure className="sc-vsc-figure sc-vsc-figure--single">
      <figcaption className="sc-vsc-figure-title">The boundary rules in one sentence</figcaption>
      <div className="sc-vsc-rows">
        {SENTENCES.map((sentence) => (
          <div className="sc-vsc-row" key={sentence.text}>
            <span className="sc-vsc-text">{sentence.text}</span>
            <span className="sc-vsc-bar" aria-hidden="true">
              <span style={{ width: `${(sentence.words / MAX_WORDS) * 100}%` }} />
            </span>
            <span className="sc-vsc-words">{sentence.words} words</span>
          </div>
        ))}
      </div>
      <p className="sc-vsc-caption">
        The period after <code>Dr.</code> belongs to an abbreviation; the point inside <code>$3.50</code> is a decimal.
        Both survive intact, so the passage splits into exactly three sentences — while a word counter counts nine tokens.
      </p>
    </figure>
  );
}

function ComparisonTable({ items }: { items?: { title?: string; body?: string }[] }) {
  const rows = (items ?? []).filter((item) => item.title && item.body);
  if (!rows.length) return null;
  return (
    <figure className="sc-vsc-figure">
      <figcaption className="sc-vsc-figure-title">What each counter counts</figcaption>
      <div className="ss-scroll">
        <table className="sc-table">
          <thead>
            <tr>
              <th scope="col">{rows[0].title}</th>
              <th scope="col">Word counter</th>
              <th scope="col">Sentence counter</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const parts = (row.body ?? "").split(/(Word counter:|Sentence counter:)/).filter(Boolean);
              const word: string[] = [];
              const sentence: string[] = [];
              let target = word;
              for (const part of parts) {
                if (part === "Word counter:") {
                  target = word;
                  continue;
                }
                if (part === "Sentence counter:") {
                  target = sentence;
                  continue;
                }
                target.push(part);
              }
              return (
                <tr key={row.title}>
                  <th scope="row">{row.title}</th>
                  <td>{inline(word.join("").trim())}</td>
                  <td>{inline(sentence.join("").trim())}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

export function SentenceCounterVsWordCounterPage({ content }: NativeRouteProps) {
  const heroText = content.hero?.description ?? "";
  const sections = (content.sections ?? []) as { id?: string; title?: string; body?: string; items?: { title?: string; body?: string }[] }[];
  const byId = (id: string) => sections.find((section) => section.id === id);
  const workedExample = byId("worked-example");
  const comparisonTable = byId("comparison-table");
  const workedTitle = workedExample?.title ? [workedExample.title] : undefined;
  const workedBody = workedExample?.body ?? "";
  const tableBody = (comparisonTable?.body ?? "").replace(/^[^.]*\.\s*/, "");

  return (
    <>
      <SiteHeader />

      <section className="sc-page">
        <div className="sc-container">
          <h1 className="sc-h1">{content.h1}</h1>
          <div className="sc-prose sc-vsc-hero-prose">
            {heroText ? <CopyParagraph text={heroText} /> : null}
          </div>
        </div>
      </section>

      <PageSections sections={workedTitle} />
      {workedBody ? (
        <div className="sc-page sc-vsc-passage">
          <div className="sc-container">
            <div className="sc-prose">
              {bodyParts(workedBody).map((part, i) =>
                part.code ? (
                  <span className="sc-quote" key={i}>
                    <code>{part.text.replace(/^\n+|\n+$/g, "")}</code>
                  </span>
                ) : (
                  <CopyParagraphWithSample key={i} text={part.text.trim()} sample={PASSAGE} />
                )
              )}
              {workedExample?.items?.length ? (
                <ul>
                  {workedExample.items.map((item) =>
                    item.body ? (
                      <li key={item.title ?? ""}>
                        <strong>{item.title}</strong> {inline(item.body)}
                      </li>
                    ) : null
                  )}
                </ul>
              ) : null}
            </div>
            <SampleFigure />
          </div>
        </div>
      ) : null}

      <PageSections sections={sections.filter((section) => section.id !== "worked-example" && section.id !== "comparison-table")} />

      {comparisonTable ? (
        <div className="sc-page">
          <div className="sc-container">
            <div className="sc-prose">
              {comparisonTable.title ? <h2 className="sc-h2">{comparisonTable.title}</h2> : null}
              {tableBody ? <CopyParagraph text={tableBody} /> : null}
              <ComparisonTable items={comparisonTable.items} />
            </div>
          </div>
        </div>
      ) : null}

      {content.faq?.length ? (
        <section className="sc-section" id="faq">
          <div className="sc-container">
            <h2 className="sc-h2">Questions</h2>
            <Faq items={content.faq} />
          </div>
        </section>
      ) : null}

      <section className="sc-section" id="related" data-section="related">
        <div className="sc-container">
          <div className="sc-prose">
            <p>
              Keep checking: the [home-page counter](/) reports both numbers from one paste, [how to shorten a sentence](/how-to-shorten-sentences/){" "}
              walks through cut-split-verify edits, and [Compare Documents](/compare-documents/) puts two versions side by side.
            </p>
          </div>
        </div>
      </section>

      <SiteFooter />
    </>
  );
}
