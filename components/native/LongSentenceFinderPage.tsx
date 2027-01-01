import type { NativeRouteProps } from "@/components/native/registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { PageSections, Section, Faq, RichText } from "@/components/native/Sections";

const CLOSING_SECTION_ID = "start-checking";
const FAQ_SECTION_ID = "faq";

/**
 * /long-sentence-finder/ — a content page in the same family as
 * /how-to-shorten-sentences/: shared header, footer, hero and section
 * furniture; the words come from content/long-sentence-finder.json untouched.
 * The heroText sits once in the page's main prose below the <h1>, every other
 * section stays in its authored order (the FAQ section carries the question
 * list), and the closing "start-checking" section renders once at the very
 * end by its stable id, after every other section including later examples.
 */
export function LongSentenceFinderPage({ content }: NativeRouteProps) {
  const sections = content.sections ?? [];
  const closing = sections.find((s) => typeof s !== "string" && s.id === CLOSING_SECTION_ID);
  const bodySections = sections.filter((s) => typeof s === "string" || s.id !== CLOSING_SECTION_ID);
  const faqIndex = bodySections.findIndex((s) => typeof s !== "string" && s.id === FAQ_SECTION_ID);
  const beforeFaq = faqIndex >= 0 ? bodySections.slice(0, faqIndex) : bodySections;
  const faqBlock = faqIndex >= 0 ? bodySections[faqIndex] : undefined;
  const afterFaq = faqIndex >= 0 ? bodySections.slice(faqIndex + 1) : [];
  const faqBlockData = faqBlock && typeof faqBlock !== "string" ? faqBlock : undefined;
  const faqItems = content.faq ?? [];
  const closingData = closing && typeof closing !== "string" ? closing : undefined;

  return (
    <>
      <SiteHeader />

      <section className="sc-hero sc-hero-plain">
        <div className="sc-container">
          <h1 className="sc-h1">{content.h1}</h1>
          <p className="sc-lede sc-hero-lede">
            <RichText text={content.heroText ?? ""} />
          </p>
        </div>
      </section>

      <PageSections sections={beforeFaq} />

      {(faqBlockData || faqItems.length) ? (
        <Section id={FAQ_SECTION_ID} title={faqBlockData?.title}>
          {faqBlockData?.body ? (
            <p>
              <RichText text={faqBlockData.body} />
            </p>
          ) : null}
          {faqItems.length ? <Faq items={faqItems} /> : null}
        </Section>
      ) : null}

      <PageSections sections={afterFaq} />

      {closingData ? (
        <Section id={closingData.id} title={closingData.title}>
          {(closingData.body ?? "")
            .split(/\n{2,}/)
            .filter((paragraph) => paragraph.trim().length > 0)
            .map((paragraph, i) => (
              <p key={i}>
                <RichText text={paragraph} />
              </p>
            ))}
        </Section>
      ) : null}

      <SiteFooter />
    </>
  );
}
