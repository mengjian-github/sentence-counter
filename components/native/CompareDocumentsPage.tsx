import type { NativeRouteProps } from "@/components/native/registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { CompareDocumentsTool } from "@/components/native/CompareDocumentsTool";
import { PageSections, Faq } from "@/components/native/Sections";

/**
 * /compare-documents/ — two or more documents, side by side:
 * one ledger table, the difference line, the long-sentence list per document.
 * Drawn as its own page: the result is a two-column ledger, not the strip.
 */
export function CompareDocumentsPage({ content }: NativeRouteProps) {
  return (
    <>
      <SiteHeader />

      <section className="sc-hero sc-hero-tool" id="tool">
        <div className="sc-container sc-hero-inner">
          <h1 className="sc-h1">{content.h1}</h1>
          <p className="sc-lede sc-hero-lede">{content.hero?.description}</p>

          <CompareDocumentsTool />
        </div>
      </section>

      <PageSections sections={content.sections} />

      <section className="sc-section" id="related" data-section="related">
        <div className="sc-container">
          <div className="sc-prose">
            <p>
              New to Sentence Counter? <a href="/about/">Read about what it counts and how it works</a>, or learn{" "}
              <a href="/how-to-shorten-sentences/">how to shorten a sentence</a> and check the new counts — or{" "}
              <a href="/#tool">count a single document now</a>.
            </p>
          </div>
        </div>
      </section>

      {content.faq?.length ? (
        <section className="sc-section" id="comparison-questions">
          <div className="sc-container">
            <h2 className="sc-h2">Questions</h2>
            <Faq items={content.faq} />
          </div>
        </section>
      ) : null}

      <SiteFooter />
    </>
  );
}
