import type { NativeRouteProps } from "@/components/native/registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { PageSections, RichText } from "@/components/native/Sections";

/**
 * /about/ — the about page: what the tool is, how its counting is decided,
 * what stays in the browser. Content only: the shared header, footer, hero
 * and section furniture; the words come from content/about.json untouched.
 */
export function AboutPage({ content }: NativeRouteProps) {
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

      {primary ? (
        <section className="sc-section" id="try-it" data-section="try-it">
          <div className="sc-container">
            <h2 className="sc-h2">See it on your own text</h2>
            <div className="sc-prose">
              <p>
                <RichText text="Counts, the numbered sentence list and the readability estimate are one paste away — nothing to install, no account needed." />
              </p>
              <p>
                <a className="ss-primary" href={primary.href}>
                  {primary.label}
                </a>
              </p>
            </div>
          </div>
        </section>
      ) : null}

      <section className="sc-section" id="related" data-section="related">
        <div className="sc-container">
          <div className="sc-prose">
            <p>
              Where it fits: the <a href="/">sentence counter</a> counts one text,{" "}
              <a href="/compare-documents/">Compare Documents</a> reads two side by side, and{" "}
              <a href="/custom-reports/">Custom Reports</a> turns the counts into a report you can share.
            </p>
          </div>
        </div>
      </section>

      <SiteFooter />
    </>
  );
}
