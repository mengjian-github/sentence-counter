import content from "@/content/sentence-counter-vs-word-counter.json";
import { SiteHeader } from "@/components/site/SiteChrome";
import { PageSections, Section, Faq, type SectionItem } from "@/components/native/Sections";
import { SiteFooter } from "@/components/site/SiteChrome";

type RelatedLink = { label: string; href: string };

const relatedLinks: RelatedLink[] = [
  { label: "Home page counter", href: "/" },
  { label: "Compare Documents", href: "/compare-documents/" },
  { label: "How to Shorten Sentences", href: "/how-to-shorten-sentences/" },
];

export function SentenceCounterVsWordCounterPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="sc-main">
        <section className="sc-hero">
          <div className="sc-container sc-hero-inner">
            <p className="sc-eyebrow">{content.eyebrow}</p>
            <h1 className="sc-h1">{content.h1}</h1>
            <p className="sc-lead">{content.heroText}</p>
            <div className="sc-ctas">
              {content.ctas.map((cta) => (
                <a className="sc-btn-primary" href={cta.href} key={cta.label}>
                  {cta.label}
                </a>
              ))}
            </div>
          </div>
        </section>
        <PageSections sections={content.sections as { id: string; title: string; body?: string; items?: SectionItem[] }[]} />
        <Section id="related-guides" title="Related guides">
          <p>
            Read the related guides for the two sides of this comparison, or start from the counter itself and run your own
            draft through it.
          </p>
          <ul className="sc-list">
            {relatedLinks.map((link) => (
              <li key={link.href}>
                <a href={link.href}>{link.label}</a>
              </li>
            ))}
          </ul>
        </Section>
        <Faq items={content.faq} />
      </main>
      <SiteFooter />
    </>
  );
}
