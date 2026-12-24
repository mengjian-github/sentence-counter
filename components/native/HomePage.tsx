import type { NativeRouteProps } from "@/components/native/registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { SentenceCounterTool } from "@/components/native/SentenceCounterTool";
import { PageSections, Faq } from "@/components/native/Sections";
import { Closing } from "@/components/Layout";

/**
 * / — the tool itself on the first screen, then the questions
 * visitors ask, in the order they ask them. Copy from content/home.json.
 */
export function HomePage({ content }: NativeRouteProps) {
  return (
    <>
      <SiteHeader />

      <section className="sc-hero sc-hero-tool" id="tool">
        <div className="sc-container sc-hero-inner">
          <h1 className="sc-h1">{content.h1}</h1>
          <p className="sc-lede sc-hero-lede">{content.hero?.description}</p>

          <SentenceCounterTool />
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

      <Closing
        title="Count your text now"
        line="Paste your text into the tool above and count sentences, words and reading ease in one pass."
        action={<a className="ss-primary" href="#sc-tool">Count now</a>}
      />
      <SiteFooter />
    </>
  );
}
