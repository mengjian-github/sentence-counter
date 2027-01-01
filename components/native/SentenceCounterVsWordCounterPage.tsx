import type { NativeRouteProps } from "@/components/native/registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { PageSections, Faq, RichText } from "@/components/native/Sections";

/**
 * /sentence-counter-vs-word-counter/ — the comparison: what each counter
 * counts, the jobs each one answers, and the loop that uses both on one draft.
 * Content only: shared header, footer, hero and section furniture; the words
 * come from content/sentence-counter-vs-word-counter.json untouched.
 */
export function SentenceCounterVsWordCounterPage({ content }: NativeRouteProps) {
  const primary = content.ctas?.[0];

  return (
    <>
      <SiteHeader />

      <section className="sc-hero sc-hero-plain">
        <div className="sc-container">
          <h1 className="sc-h1">{content.h1}</h1>
          <p className="sc-lede sc-hero-lede">
            <RichText text={content.heroText ?? ""} />
          </p>
          {primary ? (
            <p className="sc-hero-ctas">
              <a className="ss-primary" href={primary.href}>
                {primary.label}
              </a>
            </p>
          ) : null}
        </div>
      </section>

      <PageSections sections={content.sections} />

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
              Want both numbers on one screen? The counter on the <a href="/">home page</a> reports a total word count and a
              numbered sentence list for the same draft. Compare two versions side by side in{" "}
              <a href="/compare-documents/">Compare Documents</a>, or follow{" "}
              <a href="/how-to-shorten-sentences/">how to shorten a sentence</a> once you know which sentences to cut, or
              turn one draft's counts into a <a href="/custom-reports/">custom text report</a>.
            </p>
          </div>
        </div>
      </section>

      <SiteFooter />
    </>
  );
}
