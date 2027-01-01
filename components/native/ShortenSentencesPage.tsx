import type { NativeRouteProps } from "@/components/native/registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { PageSections, Faq, RichText } from "@/components/native/Sections";

/**
 * /how-to-shorten-sentences/ — the guide: the three edit moves, a worked
 * before/after example and how the home counter proves the length dropped.
 * Content only: shared header, footer, hero and section furniture; the words
 * come from content/how-to-shorten-sentences.json untouched.
 */
export function ShortenSentencesPage({ content }: NativeRouteProps) {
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
              Editing several drafts of the same paragraph?{" "}
              <a href="/compare-documents/">Compare Documents</a> puts their counts side by side so you can see which
              version reads lightest. Need to send the before and after to someone? Build a custom text report from the same
              counts: <a href="/custom-reports/">custom text report</a>. To pick out the sentences worth cutting first, a{" "}
              <a href="/long-sentence-finder/">long sentence finder</a> lists every sentence over 25 words with its word count.
            </p>
          </div>
        </div>
      </section>

      <SiteFooter />
    </>
  );
}
