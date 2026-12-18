/**
 * Initial HTML for the public pages that React replaces on mount. Pricing,
 * features and about reuse the English strings the app renders.
 */
import { en, type MessageKey } from "../src/i18n/locales/en.js";
import {
  buildAboutSchema,
  buildFeaturesSchema,
  buildPricingSchema,
  FEATURE_COUNT,
  PRICING_FAQ_COUNT,
  PRICING_TIERS,
  PRINCIPLE_COUNT,
  RESEARCH_STEP_COUNT,
} from "../src/lib/marketing-schema.js";
import { publicPageIntros } from "../src/lib/public-page-seo.js";

export type PageContent = {
  heading: string;
  answer: string;
  sections?: string;
  jsonLd?: { id: string; data: Record<string, unknown> };
};

export const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]!);

const t = (key: string) => {
  const value = (en as Record<string, string>)[key as MessageKey];
  if (!value) throw new Error(`Missing English string: ${key}`);
  return value;
};
const numbers = (count: number) => Array.from({ length: count }, (_, index) => index + 1);
const tag = (name: string, text: string) => `<${name}>${escapeHtml(text)}</${name}>`;
const block = (title: string, ...lines: string[]) =>
  tag("h3", title) + lines.map((line) => tag("p", line)).join("");

const pricing: PageContent = {
  heading: `${t("pricing.title1")} ${t("pricing.title2")}`,
  answer: t("pricing.lede"),
  sections: [
    tag("p", t("pricing.strip")),
    ...PRICING_TIERS.map((tier) => [
      tag("h2", `${tier.id.charAt(0).toUpperCase()}${tier.id.slice(1)}: ${tier.price === "free" ? t("pricing.free") : `${tier.price} ${t("pricing.perMonth")}`}`),
      tag("p", t(`pricing.${tier.id}.desc`)),
      `<ul>${numbers(tier.featureCount).map((n) => tag("li", t(`pricing.${tier.id}.f${n}`))).join("")}</ul>`,
      tier.hasTerms ? tag("p", t(`pricing.${tier.id}.terms`)) : "",
    ].join("")),
    ...numbers(PRICING_FAQ_COUNT).map((n) => block(t(`pricing.faq.q${n}`), t(`pricing.faq.a${n}`))),
  ].join("\n"),
  jsonLd: { id: "jsonld-pricing", data: buildPricingSchema(t) },
};

const features: PageContent = {
  heading: `${t("mkt.features.titleA")} ${t("mkt.features.titleAccent")}`,
  answer: t("mkt.features.body"),
  sections: [
    tag("h2", t("mkt.features.sectionTitle")),
    tag("p", t("mkt.features.sectionBody")),
    ...numbers(FEATURE_COUNT).map((n) =>
      block(t(`mkt.features.f${n}.title`), t(`mkt.features.f${n}.desc`), t(`mkt.features.f${n}.proof`))),
  ].join("\n"),
  jsonLd: { id: "jsonld-features", data: buildFeaturesSchema(t) },
};

const about: PageContent = {
  heading: `${t("mkt.about.heroTitle")} ${t("mkt.about.heroAccent")}`,
  answer: t("mkt.about.heroBody"),
  sections: [
    tag("h2", t("mkt.about.stagesTitle")),
    ...numbers(RESEARCH_STEP_COUNT).map((n) =>
      block(t(`mkt.about.research${n}.title`), t(`mkt.about.research${n}.body`))),
    ...numbers(PRINCIPLE_COUNT).map((n) =>
      block(t(`mkt.about.principle${n}.title`), t(`mkt.about.principle${n}.body`))),
  ].join("\n"),
  jsonLd: { id: "jsonld-about", data: buildAboutSchema(t) },
};

export const publicPageContent: Record<string, PageContent> = {
  ...publicPageIntros,
  "/pricing": pricing,
  "/features": features,
  "/about": about,
};
