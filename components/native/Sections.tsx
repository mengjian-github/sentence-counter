import type { ReactNode } from "react";

/**
 * The shared section furniture every inner page is composed from.
 * Copy comes from content/<page>.json; ids stay the draft's.
 */
export function Section({
  id,
  title,
  children,
  band,
  wide,
}: {
  id?: string;
  title?: string;
  children: ReactNode;
  band?: boolean;
  wide?: boolean;
}) {
  return (
    <section
      id={id}
      className={"sc-section" + (band ? " sc-band" : "") + (wide ? " sc-wide" : "")}
      data-section={id}
    >
      <div className="sc-container">
        {title ? (
          <h2 className="sc-h2" data-section-title={id}>
            {title}
          </h2>
        ) : null}
        <div className="sc-prose">{children}</div>
      </div>
    </section>
  );
}

/**
 * Renders approved copy as text, turning the copy's inline
 * [label](target) links into real anchors instead of raw bracket syntax.
 */
export function RichText({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return (
    <>
      {parts.map((part, i) => {
        const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
        if (!m) return <span key={i}>{part}</span>;
        return (
          <a key={i} href={m[2]}>
            {m[1]}
          </a>
        );
      })}
    </>
  );
}

export function Faq({ items }: { items?: { question: string; answer: string }[] }) {
  return (
    <div className="faq-list">
      {(items ?? []).map((f) => (
        <details className="faq-item" key={f.question}>
          <summary>{f.question}</summary>
          <div className="faq-answer">
            <RichText text={f.answer} />
          </div>
        </details>
      ))}
    </div>
  );
}

type Block = {
  id?: string;
  title?: string;
  body?: string;
  items?: Item[];
  steps?: { title?: string; body?: string }[];
  table?: SectionTable;
};

type Item = string | Block;

type SectionTable = {
  caption?: string;
  head?: string[];
  columns?: string[];
  rows: string[][] | { cells: string[] }[];
};

function tableCells(table: SectionTable): { head: string[]; rows: string[][] } {
  return {
    head: table.head ?? table.columns ?? [],
    rows: table.rows.map((r) => (Array.isArray(r) ? r : r.cells)),
  };
}

function renderItem(it: Item, key: string): ReactNode {
  if (typeof it === "string") return <li key={key}>{it}</li>;
  return (
    <li key={key}>
      {it.title ? <strong>{it.title}</strong> : null}
      {it.body ? (
        <span>
          {" "}
          <RichText text={it.body} />
        </span>
      ) : null}
    </li>
  );
}

/**
 * A page's sections in their authored order, straight from content/<page>.json.
 */
export function PageSections({ sections }: { sections?: Item[] }) {
  const list = sections ?? [];
  if (!list.length) return null;
  return (
    <>
      {list.map((s, i) => {
        const o: Block = typeof s === "string" ? { body: s } : s;
        const table = o.table ? tableCells(o.table) : null;
        return (
          <Section key={o.id ?? `s${i}`} id={o.id} title={o.title} band={i % 2 === 1}>
            {o.body ? (
              <p>
                <RichText text={o.body} />
              </p>
            ) : null}
            {o.items?.length ? <ul>{o.items.map((it, j) => renderItem(it, String(j)))}</ul> : null}
            {o.steps?.length ? (
              <ol>
                {o.steps.map((st, j) => (
                  <li key={j}>
                    {st.title ? <strong>{st.title}</strong> : null}
                    {st.body ? (
                      <span>
                        {st.title ? " " : ""}
                        <RichText text={st.body} />
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>
            ) : null}
            {table ? (
              <div className="ss-scroll sc-table-wrap">
                <table className="sc-table">
                  {o.table?.caption ? <caption>{o.table.caption}</caption> : null}
                  <thead>
                    <tr>
                      {table.head.map((h, k) => (
                        <th key={k} scope="col">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((r, k) => (
                      <tr key={k}>
                        {r.map((c, m) => (
                          <td key={m}>{c}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </Section>
        );
      })}
    </>
  );
}
