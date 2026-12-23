import type { NativeRouteProps } from "@/components/native/registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { SentenceCounterTool } from "@/components/native/SentenceCounterTool";
import { PageSections, Faq } from "@/components/native/Sections";

/**
 * /privacy/ /terms/ /cookies/ /refund/ — one legal reading page:
 * its sections in the order content/<key>.json gives them, on the
 * reading column, nothing else on the page.
 */
function LegalPage({ content }: NativeRouteProps) {
  return (
    <>
      <SiteHeader />

      <section className="sc-hero sc-hero-plain">
        <div className="sc-container">
          <h1 className="sc-h1">{content.h1}</h1>
          <p className="sc-lede sc-hero-lede">{content.hero?.description}</p>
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

      <SiteFooter />
    </>
  );
}

export const PrivacyPage = (props: NativeRouteProps) => (
  <LegalPage {...props} />
);

export const TermsPage = (props: NativeRouteProps) => (
  <LegalPage {...props} />
);

export const CookiesPage = (props: NativeRouteProps) => (
  <LegalPage {...props} />
);

export const RefundPage = (props: NativeRouteProps) => (
  <LegalPage {...props} />
);
