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

export function Faq({ items }: { items?: { question: string; answer: string }[] }) {
  return (
    <div className="faq-list">
      {(items ?? []).map((f) => (
        <details className="faq-item" key={f.question}>
          <summary>{f.question}</summary>
          <div className="faq-answer">{f.answer}</div>
        </details>
      ))}
    </div>
  );
}

type Item =
  | string
  | { id?: string; title?: string; body?: string };

function renderItem(it: Item, key: string): ReactNode {
  if (typeof it === "string") return <li key={key}>{it}</li>;
  return (
    <li key={key}>
      {it.title ? <strong>{it.title}</strong> : null}
      {it.body ? <span>{it.body}</span> : null}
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
        const o =
          typeof s === "string" ? { body: s } : (s as { id?: string; title?: string; body?: string; items?: Item[] });
        return (
          <Section key={o.id ?? `s${i}`} id={o.id} title={o.title} band={i % 2 === 1}>
            {o.body ? <p>{o.body}</p> : null}
            {o.items?.length ? <ul>{o.items.map((it, j) => renderItem(it, String(j)))}</ul> : null}
          </Section>
        );
      })}
    </>
  );
}
