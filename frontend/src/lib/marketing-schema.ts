/**
 * Structured data shared by the React marketing pages and the build-time
 * prerender, so both publish the same facts under the same script ids.
 */
import { brand } from "../config/brand.js";
import { buildSnapSolveBillingUrl } from "./snapsolve-plans.js";
import type { MessageKey } from "../i18n/locales/en.js";

type Translate = (key: MessageKey) => string;

export const PRICING_TIERS = [
  { id: "flow", price: "free", suffix: false, featured: false, featureCount: 5, hasTerms: false, href: "/auth/sign-up", external: false },
  { id: "pulse", price: "$9", suffix: true, featured: true, featureCount: 6, hasTerms: true, href: buildSnapSolveBillingUrl("pulse"), external: true },
  { id: "core", price: "$19", suffix: true, featured: false, featureCount: 7, hasTerms: true, href: buildSnapSolveBillingUrl("core"), external: true },
  { id: "orbit", price: "$39.99", suffix: true, featured: false, featureCount: 7, hasTerms: true, href: buildSnapSolveBillingUrl("orbit"), external: true },
] as const;

export const PRICING_FAQ_COUNT = 5;
export const FEATURE_COUNT = 6;
export const RESEARCH_STEP_COUNT = 4;
export const PRINCIPLE_COUNT = 3;

const numbers = (count: number) => Array.from({ length: count }, (_, index) => index + 1);
const key = (value: string) => value as MessageKey;

const breadcrumbs = (name: string, path: string) => ({
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: `${brand.url}/` },
    { "@type": "ListItem", position: 2, name, item: `${brand.url}${path}` },
  ],
});

export function buildPricingSchema(t: Translate) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: `${brand.productName} — SnapSolve Ecosystem`,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web, iOS",
        url: `${brand.url}/pricing`,
        offers: PRICING_TIERS.map((tier) => ({
          "@type": "Offer",
          name: tier.id.charAt(0).toUpperCase() + tier.id.slice(1),
          description: t(key(`pricing.${tier.id}.desc`)),
          price: tier.price === "free" ? "0" : tier.price.replace(/[^0-9.]/g, ""),
          priceCurrency: "USD",
          url: tier.external ? tier.href : `${brand.url}${tier.href}`,
        })),
      },
      breadcrumbs("Pricing", "/pricing"),
      {
        "@type": "FAQPage",
        mainEntity: numbers(PRICING_FAQ_COUNT).map((n) => ({
          "@type": "Question",
          name: t(key(`pricing.faq.q${n}`)),
          acceptedAnswer: { "@type": "Answer", text: t(key(`pricing.faq.a${n}`)) },
        })),
      },
    ],
  };
}

export function buildFeaturesSchema(t: Translate) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${brand.url}/features`,
        url: `${brand.url}/features`,
        name: t("mkt.features.pageTitle"),
        description: t("mkt.features.body"),
        isPartOf: { "@id": `${brand.url}/#website` },
      },
      breadcrumbs("Features", "/features"),
      {
        "@type": "ItemList",
        name: t("mkt.features.sectionTitle"),
        numberOfItems: FEATURE_COUNT,
        itemListElement: numbers(FEATURE_COUNT).map((n) => ({
          "@type": "ListItem",
          position: n,
          name: t(key(`mkt.features.f${n}.title`)),
          description: t(key(`mkt.features.f${n}.desc`)),
        })),
      },
    ],
  };
}

export function buildAboutSchema(t: Translate) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "AboutPage",
        "@id": `${brand.url}/about`,
        url: `${brand.url}/about`,
        name: t("mkt.about.pageTitle"),
        description: t("mkt.about.heroBody"),
        isPartOf: { "@id": `${brand.url}/#website` },
        about: { "@id": `${brand.url}/#organization` },
      },
      breadcrumbs("About", "/about"),
    ],
  };
}
