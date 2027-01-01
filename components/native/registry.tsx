import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import { HomePage } from "./HomePage";
import { CompareDocumentsPage } from "./CompareDocumentsPage";
import { ContactPage } from "./ContactPage";
import { PrivacyPage } from "./LegalPage";
import { TermsPage } from "./LegalPage";
import { CookiesPage } from "./LegalPage";
import { RefundPage } from "./LegalPage";
import { CustomReportsPage } from "./CustomReportsPage";
import { PricingPage } from "./PricingPage";
import { AboutPage } from "./AboutPage";
import { ShortenSentencesPage } from "./ShortenSentencesPage";
import { SentenceCounterVsWordCounterPage } from "./SentenceCounterVsWordCounterPage";
import { LongSentenceFinderPage } from "./LongSentenceFinderPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/compare-documents/": CompareDocumentsPage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/custom-reports/": CustomReportsPage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refund/": RefundPage,
  "/terms/": TermsPage,
  "/about/": AboutPage,
  "/how-to-shorten-sentences/": ShortenSentencesPage,
  "/sentence-counter-vs-word-counter/": SentenceCounterVsWordCounterPage,
  "/long-sentence-finder/": LongSentenceFinderPage,
};

