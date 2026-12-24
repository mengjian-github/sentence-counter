"use client";

import type { NativeRouteProps } from "@/components/native/registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Section, RichText } from "@/components/native/Sections";

/**
 * /contact/ — the address where the eye lands, then the form. The form
 * posts to the site's own Worker and reports back in its status line.
 */
export function ContactPage({ content }: NativeRouteProps) {

  return (
    <>
      <SiteHeader />

      <section className="sc-hero sc-hero-plain">
        <div className="sc-container">
          <h1 className="sc-h1">{content.h1}</h1>
          <p className="sc-lede sc-hero-lede">{content.hero?.description}</p>

          <div className="sc-contact-grid">
            <div className="sc-contact-info">
              <p>
                <strong>Email</strong>
                <br />
                <a href="mailto:hello@sentencecounter.com">
                  hello@sentencecounter.com
                </a>
              </p>
              <p>
                <strong>What to send</strong>
                <br />
                The page you were on, what went wrong, and what you expected.
                Attach the file if a count looks wrong — it stays between us.
              </p>
              <p className="sc-note">
                Replies within one working day, Monday to Friday.
              </p>
            </div>

            <form
              className="sc-form"
              data-shipsite-contact
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const status = form.querySelector<HTMLElement>(
                  "[data-shipsite-status]",
                );
                const btn = form.querySelector<HTMLButtonElement>("button[type=submit]");
                if (status) status.textContent = "Sending…";
                if (btn) btn.setAttribute("aria-busy", "true");
                try {
                  const data = Object.fromEntries(new FormData(form));
                  const res = await fetch("/api/_site/contact", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(data),
                  });
                  const json = (await res.json().catch(() => ({}))) as {
                    ok?: boolean;
                    error?: string;
                  };
                  if (res.ok && json.ok) {
                    if (status)
                      status.textContent = "Stored — we'll reply to your email.";
                    form.reset();
                  } else if (status) {
                    status.textContent = json.error
                      ? `Not sent: ${json.error}`
                      : "Not sent — try again, or email us directly.";
                  }
                } catch {
                  if (status)
                    status.textContent =
                      "Not sent — check your connection and try again.";
                } finally {
                  if (btn) btn.removeAttribute("aria-busy");
                }
              }}
            >
              <label className="sc-field">
                <span>Your email (for the reply)</span>
                <input type="email" name="email" required autoComplete="email" />
              </label>
              <label className="sc-field">
                <span>Message</span>
                <textarea name="message" rows={6} required />
              </label>
              <button className="ss-primary" type="submit">
                Send message
              </button>
              <p
                className="sc-form-status"
                data-shipsite-status
                role="status"
                aria-live="polite"
              />
            </form>
          </div>
        </div>
      </section>

      {(content.sections ?? []).map((s, i) => (
        <Section key={s.id} id={s.id} title={s.title} band={i % 2 === 1}>
          <RichText text={s.body} />
          {s.items?.length ? (
            <ul>
              {s.items.map((it) => (
                <li key={it.title}>
                  <strong>{it.title}</strong> <RichText text={it.body} />
                </li>
              ))}
            </ul>
          ) : null}
        </Section>
      ))}

      <SiteFooter />
    </>
  );
}
