"use client";

// The site's analytics tags, loaded only on a production build. Shipsite keeps
// lib/site-config.json's analyticsTags current; this component reads it and
// appends each vendor's script with document.createElement("script"), once.
// Every vendor bootstrap here is ordinary code in the effect — never script
// text, which a strict CSP script-src would refuse.
import { useEffect } from "react";
import siteConfig from "../lib/site-config.json";

type Plausible = { src: string; domain: string };
type AnalyticsTags = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  plausible?: Plausible;
};

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
    __analyticsTagsLoaded?: boolean;
  }
}

function appendScript(src: string, attrs: Record<string, string> = {}) {
  const script = document.createElement("script");
  script.src = src;
  script.async = true;
  for (const [key, value] of Object.entries(attrs)) script.setAttribute(key, value);
  document.head.appendChild(script);
}

export default function AnalyticsTags() {
  useEffect(() => {
    // Production builds only; the preview and every other build stay clean.
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    if (window.__analyticsTagsLoaded) return;
    window.__analyticsTagsLoaded = true;
    const tags = (siteConfig as { analyticsTags?: AnalyticsTags }).analyticsTags;
    if (!tags) return;

    if (tags.gtm) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      appendScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tags.gtm)}`);
    }
    if (tags.ga4) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function gtag(...args: unknown[]) {
        window.dataLayer!.push(args);
      };
      window.gtag("js", new Date());
      window.gtag("config", tags.ga4);
      appendScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`);
    }
    if (tags.clarity) {
      window.clarity =
        window.clarity ||
        function clarity(...args: unknown[]) {
          (window.clarity!.q = window.clarity!.q || []).push(args);
        };
      appendScript(`https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`);
    }
    if (tags.plausible) {
      try {
        const url = new URL(tags.plausible.src);
        if (url.protocol === "https:") {
          appendScript(url.toString(), {
            "data-domain": tags.plausible.domain,
            defer: "defer",
          });
        }
      } catch {
        // Invalid src: skip rather than fail the page.
      }
    }
    // Cloudflare's beacon token comes from analyticsTags.cloudflare when set.
    const cloudflareToken = (siteConfig as { analyticsTags?: AnalyticsTags & { cloudflare?: string } })
      .analyticsTags?.cloudflare;
    if (cloudflareToken) {
      appendScript("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: cloudflareToken }),
      });
    }
  }, []);
  return null;
}
