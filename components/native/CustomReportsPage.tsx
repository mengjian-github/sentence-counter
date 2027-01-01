import type { NativeRouteProps } from "@/components/native/registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { CustomReportsTool } from "@/components/native/CustomReportsTool";
import { PageSections, Faq } from "@/components/native/Sections";

/**
 * /custom-reports/ — one document, chosen sections, a printed report:
 * counts, sentence length, readability and the long-sentence list.
 * Drawn as its own page: the result is a paper report, not the strip.
 */
export function CustomReportsPage({ content }: NativeRouteProps) {
  return (
    <>
      <SiteHeader />

      <section className="sc-hero sc-hero-tool" id="tool">
        <div className="sc-container sc-hero-inner">
          <h1 className="sc-h1">{content.h1}</h1>
          <p className="sc-lede sc-hero-lede">{content.hero?.description}</p>

          <CustomReportsTool />
        </div>
      </section>

      <PageSections sections={content.sections} />

      <section className="sc-section" id="related" data-section="related">
        <div className="sc-container">
          <div className="sc-prose">
            <p>
              New to Sentence Counter? <a href="/about/">Read about what it counts and how it works</a>, or{" "}
              <a href="/#tool">count your text now</a>. To list the sentences over 25 words before you build the report, use the{" "}
              <a href="/long-sentence-finder/">long sentence finder</a>.
            </p>
          </div>
        </div>
      </section>

      {content.faq?.length ? (
        <section className="sc-section" id="report-questions">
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
