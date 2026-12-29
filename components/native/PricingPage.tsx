"use client";

import type { NativeRouteProps } from "@/components/native/registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Faq, RichText } from "@/components/native/Sections";

/**
 * /pricing/ — the pricing contract made visible: three tiers, one
 * monthly/annual toggle (both sets in the HTML), a comparison table and an FAQ.
 * Every price is the contract's; every checkout link goes straight to its tier.
 */

type Tier = {
  id: string;
  name: string;
  monthly?: { price: string; terms: string };
  annual?: { price: string; terms: string };
  tagline: string;
  bullets: string[];
  cta: string;
  popular?: boolean;
  checkout?: boolean;
};

const OFFER_ID = "pro-intro";

const ENTRY: { id: string; tierId: string; button: string; terms: string; href: string } = {
  id: OFFER_ID,
  tierId: "pro",
  button: "Start Pro — $7/month",
  terms: "Cancel anytime from your account.",
  href: "/pricing/",
};

const TIERS: Tier[] = [
  {
    id: "free",
    name: "Free",
    tagline: "The full counter, in your browser, for every quick count.",
    bullets: [
      "Sentence, word and character counts as you type",
      "Every sentence numbered with its length bar",
      "Copy summary and CSV export",
      "No account and no text uploaded",
    ],
    cta: "Start counting free",
    checkout: false,
  },
  {
    id: "pro",
    name: "Pro",
    monthly: { price: "$7", terms: "per month" },
    annual: { price: "$60", terms: "per year — $5/mo" },
    tagline: "For editors and writers working across several drafts.",
    bullets: [
      "Compare up to 5 documents side by side",
      "100 comparisons and 100 reports a month",
      "Custom reports with CSV export",
      "Commercial use of your reports",
      "The free toolkit, still in your browser",
    ],
    cta: "Start Pro — $7/month",
    popular: true,
    checkout: true,
  },
  {
    id: "pro-annual",
    name: "Pro annual",
    monthly: { price: "$60", terms: "per year — $5/mo" },
    tagline: "The same Pro plan, billed once a year.",
    bullets: [
      "Everything in Pro",
      "One payment of $60 a year instead of $7 a month",
      "29% less than paying monthly",
      "Compare, report and export across every draft",
    ],
    cta: "Start Pro annual — $60/year",
    checkout: true,
  },
];

const COMPARE_ROWS: { label: string; free: string; pro: string; annual: string }[] = [
  { label: "Documents per comparison", free: "1 document", pro: "Up to 5", annual: "Up to 5" },
  { label: "Comparisons per month", free: "—", pro: "100", annual: "100" },
  { label: "Custom reports per month", free: "—", pro: "100", annual: "100" },
  { label: "Sentence, word and character counts", free: "Yes", pro: "Yes", annual: "Yes" },
  { label: "Sentence bar and numbered list", free: "Yes", pro: "Yes", annual: "Yes" },
  { label: "Copy summary and CSV export", free: "Yes", pro: "Yes", annual: "Yes" },
  { label: "Side-by-side document statistics", free: "—", pro: "Yes", annual: "Yes" },
  { label: "Custom report sections", free: "—", pro: "Yes", annual: "Yes" },
  { label: "Commercial use of reports", free: "—", pro: "Yes", annual: "Yes" },
  { label: "Runs in your browser", free: "Yes", pro: "Yes", annual: "Yes" },
];

export function PricingPage({ content }: NativeRouteProps) {
  const plan = content as unknown as {
    h1?: string;
    heroText?: string;
    tiers?: Tier[];
    comparison?: { headers?: string[]; rows?: { label: string; values?: string[] }[] };
    faq?: { question: string; answer: string }[];
    lastCheckedAt?: string;
  };

  const rows = plan.comparison?.rows
    ? plan.comparison.rows.map((r, i) => ({
        label: r.label,
        free: r.values?.[0] ?? COMPARE_ROWS[i]?.free ?? "",
        pro: r.values?.[1] ?? COMPARE_ROWS[i]?.pro ?? "",
        annual: r.values?.[2] ?? COMPARE_ROWS[i]?.annual ?? "",
      }))
    : COMPARE_ROWS;

  const tiers = plan.tiers?.length
    ? plan.tiers.map((t) => {
        const base = TIERS.find((x) => x.id === t.id) ?? t;
        return { ...base, ...t, checkout: t.id !== "free" };
      })
    : TIERS;

  return (
    <>
      <SiteHeader />

      <main className="sc-pricing">
        <section className="sc-hero sc-hero-plain">
          <div className="sc-container sc-hero-inner">
            <h1 className="sc-h1">{plan.h1 ?? content.h1}</h1>
            <p className="sc-lede sc-hero-lede">
            <RichText text={plan.heroText ?? content.heroText ?? ""} />
          </p>
          </div>
        </section>

        <section className="sc-section sc-band" id="plans" data-section="plans">
          <div className="sc-container">
            <div className="sc-billing" role="group" aria-label="Billing period">
              <button
                type="button"
                className="sc-billing-btn is-on"
                aria-pressed="true"
                data-billing="month"
                onClick={(e) => setBilling(e.currentTarget)}
              >
                Monthly
              </button>
              <button
                type="button"
                className="sc-billing-btn"
                aria-pressed="false"
                data-billing="year"
                onClick={(e) => setBilling(e.currentTarget)}
              >
                Annual <span className="sc-billing-save">save 29%</span>
              </button>
            </div>

            <div className="sc-tiers" data-pricing-tiers>
              {tiers.map((t) => (
                <article
                  key={t.id}
                  className={"sc-tier" + (t.popular ? " is-popular" : "")}
                  data-tier={t.id}
                  data-shipsite-plan-option={t.checkout ? t.id : undefined}
                  data-product={t.checkout ? t.id : undefined}
                >
                  {t.popular ? <p className="sc-tier-flag">Most popular</p> : null}
                  <h2 className="sc-tier-name">{t.name}</h2>
                  <p className="sc-tier-price">
                    <span className="sc-tier-amount" data-price-monthly={t.monthly?.price} data-price-annual={t.annual?.price ?? t.monthly?.price}>
                      {t.monthly?.price ?? "$0"}
                    </span>
                    <span className="sc-tier-terms" data-terms-monthly={t.monthly?.terms} data-terms-annual={t.annual?.terms ?? t.monthly?.terms}>
                      {t.monthly?.terms ?? "forever"}
                    </span>
                  </p>
                  <p className="sc-tier-tagline">{t.tagline}</p>
                  <ul className="sc-tier-list">
                    {t.bullets.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                  {t.checkout ? (
                    <a
                      className="sc-btn sc-btn-primary sc-tier-cta"
                      href={`/api/pay/checkout?plan=${t.id}`}
                      data-shipsite-checkout
                      data-product={t.id}
                      data-cta-monthly={t.id === "pro" ? "Start Pro — $7/month" : t.cta}
                      data-cta-annual={t.cta}
                      data-href-monthly={t.id === "pro" ? "/api/pay/checkout?plan=pro" : `/api/pay/checkout?plan=${t.id}`}
                      data-href-annual={`/api/pay/checkout?plan=${t.id === "pro" ? "pro-annual" : t.id}`}
                      rel="nofollow"
                    >
                      {t.cta}
                    </a>
                  ) : (
                    <a className="sc-btn sc-btn-quiet sc-tier-cta" href="/">
                      {t.cta}
                    </a>
                  )}
                  {t.checkout && t.id === "pro" ? (
                    <p className="sc-tier-note">{ENTRY.terms}</p>
                  ) : null}
                </article>
              ))}
            </div>
            <p className="sc-billing-portal-note">
              Already on Pro?{" "}
              <a href="/api/pay/portal" data-shipsite-billing-portal="true" rel="nofollow">
                Manage or cancel your Pro subscription
              </a>{" "}
              — the same place renews, changes or cancels your plan.
            </p>
          </div>
        </section>

        <section className="sc-section" id="sample" data-section="sample">
          <div className="sc-container">
            <h2 className="sc-h2">See Pro&apos;s counting on a sample</h2>
            <p>
              Pro uses the same counting engine as the free counter. On this fixed two-sentence sample it
              returns exactly these numbers — you can check them by hand:
            </p>
            <blockquote className="sc-quote">
              <p>The cat sat. It rained all night.</p>
            </blockquote>
            <ul className="sc-sample-facts">
              <li>2 sentences</li>
              <li>7 words</li>
              <li>longest sentence 4 words</li>
              <li>average 3.5 words per sentence</li>
            </ul>
            <p>
              The free counter produces the same numbers on the same text —{" "}
              <a href="/">try it on the home tool</a>.
            </p>
            <p>
              Pro is for the same counting across up to 5 documents at once and custom reports. After Pro works for you, tell us how it went via{" "}
              <a href="/contact/">/contact/</a>.
            </p>
          </div>
        </section>

        <section className="sc-section" id="comparison" data-section="comparison">
          <div className="sc-container">
            <h2 className="sc-h2">Free and Pro, line by line</h2>
            <div className="ss-scroll">
              <table className="sc-table sc-table-compare">
                <thead>
                  <tr>
                    <th scope="col">What you get</th>
                    <th scope="col">Free</th>
                    <th scope="col">Pro</th>
                    <th scope="col">Pro annual</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label}>
                      <th scope="row">{r.label}</th>
                      <td>{r.free}</td>
                      <td>{r.pro}</td>
                      <td>{r.annual}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {plan.lastCheckedAt ? (
              <p className="sc-meta">
                Prices last checked <time dateTime={plan.lastCheckedAt}>{plan.lastCheckedAt}</time>.
              </p>
            ) : null}
          </div>
        </section>

        <section className="sc-section sc-band" id="faq" data-section="faq">
          <div className="sc-container">
            <h2 className="sc-h2">Questions about plans</h2>
            <Faq items={plan.faq} />
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}

/** Switches every tier card between its monthly and its annual figure. */
function setBilling(button: HTMLButtonElement) {
  const period = button.dataset.billing === "year" ? "year" : "month";
  const group = button.parentElement;
  if (!group) return;
  for (const el of group.querySelectorAll<HTMLButtonElement>(".sc-billing-btn")) {
    const on = el === button;
    el.classList.toggle("is-on", on);
    el.setAttribute("aria-pressed", String(on));
  }
  const root = group.parentElement?.querySelector("[data-pricing-tiers]");
  if (!root) return;
  for (const card of root.querySelectorAll<HTMLElement>("[data-tier]")) {
    const amount = card.querySelector<HTMLElement>(".sc-tier-amount");
    const terms = card.querySelector<HTMLElement>(".sc-tier-terms");
    if (amount) {
      const value = period === "year" ? amount.dataset.priceAnnual : amount.dataset.priceMonthly;
      if (value) amount.textContent = value;
    }
    if (terms) {
      const value = period === "year" ? terms.dataset.termsAnnual : terms.dataset.termsMonthly;
      if (value) terms.textContent = value;
    }
    const cta = card.querySelector<HTMLAnchorElement>("a.sc-tier-cta[data-href-monthly]");
    if (cta) {
      const text = period === "year" ? cta.dataset.ctaAnnual : cta.dataset.ctaMonthly;
      const href = period === "year" ? cta.dataset.hrefAnnual : cta.dataset.hrefMonthly;
      if (text) cta.textContent = text;
      if (href) cta.setAttribute("href", href);
    }
  }
}
