"use client";

// Sentence Counter's own chrome: the header (brand, one compact nav row, the
// account) and the footer (every top-level page, in columns). The look lives in
// app/globals.css (.sc-*); the words come from lib/ui-strings.ts by key.

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { siteConfig, type SiteConfig } from "@/lib/site-config";
import { uiStringsFor, type UiStrings } from "@/lib/ui-strings";
import { SiteEvents } from "@/components/SiteEvents";
import { AccountArea } from "@/components/AccountArea";

function currentPathOf(item: { label: string; href: string }, path: string): boolean {
  return path === item.href || (item.href !== "/" && path.startsWith(item.href));
}

export function SiteHeader({
  config = siteConfig,
  currentPath,
  language,
}: {
  config?: SiteConfig;
  currentPath?: string;
  language?: string;
}) {
  const t: UiStrings = uiStringsFor((language as never) ?? "en");
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const path = currentPath ?? pathname ?? "/";
  const close = () => setOpen(false);
  return (
    <header className="sc-header">
      <SiteEvents />
      <div className="sc-header-inner">
        <a className="sc-brand" href="/" aria-label={config.brandName ?? "Sentence Counter"}>
          {config.brandLogo ? <img src={config.brandLogo} alt="" width={26} height={26} /> : null}
          <span>{config.brandName ?? "Sentence Counter"}</span>
        </a>
        <nav className="sc-nav" aria-label="Main">
          {(config.nav ?? []).map((item) => (
            <a key={item.href} href={item.href} aria-current={currentPathOf(item, path) ? "page" : undefined}>{item.label}</a>
          ))}
        </nav>
        <div className="sc-actions">
          <Link className="sc-header-cta" href="/pricing/">{t.navPricing}</Link>
          <AccountArea layout="menu" pricingHref="/pricing/" portalHref="/api/pay/portal/" />
        </div>
        <button
          type="button"
          className="sc-menu-btn"
          aria-expanded={open}
          aria-controls="sc-menu-panel"
          onClick={() => setOpen(!open)}
        >
          <span aria-hidden="true">{open ? "✕" : "☰"}</span>
          <span className="sc-visually-hidden">{open ? t.menuClose : t.menuOpen}</span>
        </button>
      </div>
      <div id="sc-menu-panel" className="sc-menu-panel" data-open={open}>
        <nav className="sc-menu-links" aria-label="All pages">
          {(config.nav ?? []).map((item) => (
            <a key={item.href} href={item.href} aria-current={currentPathOf(item, path) ? "page" : undefined} onClick={close}>{item.label}</a>
          ))}
          {(config.nav ?? []).some((item) => item.href === "/pricing/") ? null : (
            <a href="/pricing/" onClick={close}>Pricing</a>
          )}
        </nav>
        <div className="sc-menu-account">
          <AccountArea layout="list" pricingHref="/pricing/" portalHref="/api/pay/portal/" />
        </div>
      </div>
    </header>
  );
}

export function SiteFooter({ config = siteConfig, language }: { config?: SiteConfig; language?: string }) {
  const t: UiStrings = uiStringsFor((language as never) ?? "en");
  const groups = config.footerGroups ?? [];
  return (
    <footer className="sc-footer">
      <SiteEvents />
      <div className="sc-footer-inner">
        <div className="sc-footer-cols">
          {groups.map((group) => (
            <div key={group.title} className="sc-footer-group">
              <h2>{group.title}</h2>
              <ul>
                {group.links.map((item) => (
                  <li key={item.href}><a href={item.href}>{item.label}</a></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        {config.footerNote ? <p className="sc-footer-small">{config.footerNote}</p> : null}
        <p className="sc-footer-small">{t.footerNote}</p>
      </div>
    </footer>
  );
}
