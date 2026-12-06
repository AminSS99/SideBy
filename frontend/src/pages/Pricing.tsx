import { FaqDrawer } from "@/components/ui/faq-drawer";
import { BorderBeam } from "@/components/ui/border-beam";
import { Fragment, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  ArrowRight,
  Check,
  CircleDollarSign,
  Orbit,
  ShieldCheck,
  Sparkles,
  Zap,
} from "@/components/icons";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { MarketingNav } from "@/components/brand/MarketingNav";
import { MarketingFooter } from "@/components/brand/MarketingFooter";
import { usePageTitle } from "@/hooks/usePageTitle";
import { brand } from "@/config/brand";
import BackgroundPaths from "@/components/kokonutui/background-paths";
import { ParticleButton } from "@/components/kokonutui/particle-button";
import { ShimmerText } from "@/components/kokonutui/shimmer-text";
import { useT, type MessageKey } from "@/i18n";

type TierDef = {
  id: "flow" | "pulse" | "core" | "orbit";
  price: string;
  suffix?: boolean;
  featured?: boolean;
  featureCount: number;
  hasTerms: boolean;
  href: string;
  external: boolean;
  icon: typeof Zap;
};

const TIERS: readonly TierDef[] = [
  { id: "flow", price: "free", featureCount: 5, hasTerms: false, href: "/auth/sign-up", external: false, icon: Zap },
  { id: "pulse", price: "$9", suffix: true, featured: true, featureCount: 6, hasTerms: true, href: brand.billingUrl, external: true, icon: Sparkles },
  { id: "core", price: "$19", suffix: true, featureCount: 7, hasTerms: true, href: brand.billingUrl, external: true, icon: ShieldCheck },
  { id: "orbit", price: "$39", suffix: true, featureCount: 7, hasTerms: true, href: "/contact", external: false, icon: Orbit },
];

const FAQ_COUNT = 5;

const Pricing = () => {
  const t = useT();
  usePageTitle(t("pricing.pageTitle"));
  const key = (tier: string, suffix: string) => `pricing.${tier}.${suffix}` as MessageKey;
  const faqItems = Array.from({ length: FAQ_COUNT }, (_, index) => ({
    question: t(`pricing.faq.q${index + 1}` as MessageKey),
    answer: t(`pricing.faq.a${index + 1}` as MessageKey),
    topic: t(`pricing.faq.t${index + 1}` as MessageKey),
  }));
  const pageRef = useRef<HTMLDivElement>(null);

  const pricingSchema = useMemo(
    () => ({
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "SoftwareApplication",
          name: `${brand.productName} — SnapSolve Ecosystem`,
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web, iOS",
          url: `${brand.url}/pricing`,
          offers: TIERS.map((tier) => ({
            "@type": "Offer",
            name: tier.id.charAt(0).toUpperCase() + tier.id.slice(1),
            description: t(key(tier.id, "desc")),
            price: tier.price === "free" ? "0" : tier.price.replace(/[^0-9.]/g, ""),
            priceCurrency: "USD",
            url: tier.external ? tier.href : `${brand.url}${tier.href}`,
          })),
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${brand.url}/` },
            { "@type": "ListItem", position: 2, name: "Pricing", item: `${brand.url}/pricing` },
          ],
        },
        {
          "@type": "FAQPage",
          mainEntity: faqItems.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {
              "@type": "Answer",
              text: item.answer,
            },
          })),
        },
      ],
    }),
    [faqItems, t],
  );

  useGSAP(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.timeline()
      .from(".pricing-header", { y: 24, duration: 0.7, ease: "power3.out" })
      .from(".pricing-control", { y: 16, duration: 0.5, ease: "power2.out" }, "-=0.35")
      .from(".pricing-card", { y: 28, stagger: 0.1, duration: 0.65, ease: "power3.out" }, "-=0.25");
  }, { scope: pageRef });

  return (
    <div ref={pageRef} className="relative min-h-screen overflow-hidden bg-[#070605] text-[#fdfbf7] selection:bg-orange-500/30">
      <JsonLd id="jsonld-pricing" data={pricingSchema} />
      <div className="pointer-events-none fixed inset-0 opacity-[0.035] [background-image:linear-gradient(rgba(255,255,255,.35)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.35)_1px,transparent_1px)] [background-size:72px_72px] [mask-image:linear-gradient(to_bottom,black,transparent_75%)]" />
      <div className="pointer-events-none absolute -left-40 top-32 h-[420px] w-[420px] rounded-full bg-orange-500/10 blur-[120px]" />
      <div className="pointer-events-none absolute -right-48 top-[32rem] h-[480px] w-[480px] rounded-full bg-fuchsia-500/[0.08] blur-[140px]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[560px] max-md:hidden">
        <BackgroundPaths
          count={21}
          interactive={false}
          speed={0.6}
          className="h-full min-h-0 bg-transparent text-orange-300/55 dark:bg-transparent"
        >
          {null}
        </BackgroundPaths>
      </div>
      <MarketingNav />

      <main className="relative z-10 mx-auto max-w-7xl px-4 pb-20 pt-12 sm:px-6 sm:pb-28 sm:pt-20">
        <header className="pricing-header mx-auto max-w-4xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-orange-300/20 bg-orange-400/[0.08] px-3.5 py-2 text-[9px] font-bold uppercase tracking-[0.18em] text-orange-200">
            <CircleDollarSign className="h-3.5 w-3.5" />{" "}
            <ShimmerText tone="amber">{t("pricing.kicker")}</ShimmerText>
          </div>
          <h1 className="mt-6 font-serif text-5xl leading-[0.94] tracking-[-0.04em] text-[#fffaf1] sm:text-7xl">
            {t("pricing.title1")} <span className="bg-gradient-to-r from-orange-300 via-amber-300 to-fuchsia-300 bg-clip-text italic text-transparent">{t("pricing.title2")}</span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-base leading-7 text-white/50 sm:text-lg">
            {t("pricing.lede")}
          </p>
        </header>

        <div className="pricing-control mx-auto mt-8 flex max-w-xl items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-3 text-center text-[10px] font-semibold uppercase tracking-[0.15em] text-white/45 sm:mt-10">
          {t("pricing.strip")}
        </div>

        <section className="mx-auto mt-10 grid max-w-7xl gap-4 md:grid-cols-2 lg:mt-14 xl:grid-cols-4 xl:items-stretch">
          {TIERS.map((tier) => {
            const isFeatured = Boolean(tier.featured);
            const ctaClass = `group mt-7 flex min-h-[52px] items-center justify-center gap-2 rounded-2xl px-5 text-center text-[10px] font-bold uppercase tracking-[0.16em] transition hover:brightness-110 ${isFeatured ? "bg-gradient-to-r from-orange-500 via-amber-500 to-fuchsia-500 text-black" : "border border-white/10 bg-white/[0.04] text-white/70"}`;
            const card = (
              <article className={`pricing-card relative flex h-full flex-col overflow-hidden rounded-[28px] border p-5 sm:p-7 ${isFeatured ? "border-orange-300/25 bg-gradient-to-br from-orange-500/[0.13] via-amber-500/[0.06] to-fuchsia-500/[0.07] shadow-[0_28px_80px_-40px_rgba(245,158,11,.75)]" : "border-white/[0.09] bg-white/[0.035]"}`}>
                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-orange-300/60 to-transparent" />
                <div className="flex items-start justify-between gap-4">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-black/25 text-orange-300"><tier.icon className="h-5 w-5" /></div>
                  <span className={`rounded-full border px-3 py-1.5 text-[8px] font-bold uppercase tracking-[0.16em] ${tier.id === "flow" ? "border-emerald-400/20 bg-emerald-400/[0.08] text-emerald-300" : "border-orange-300/20 bg-orange-400/[0.08] text-orange-200"}`}>
                    {isFeatured ? (
                      <ShimmerText tone="amber">{t(key(tier.id, "status"))}</ShimmerText>
                    ) : (
                      t(key(tier.id, "status"))
                    )}
                  </span>
                </div>
                <div className="mt-6">
                  <h2 className="font-serif text-3xl text-white">
                    {tier.id.charAt(0).toUpperCase() + tier.id.slice(1)}
                  </h2>
                  <p className="mt-2 min-h-12 text-sm leading-6 text-white/45">{t(key(tier.id, "desc"))}</p>
                </div>
                <div className="mt-6 flex items-end gap-1.5">
                  <span className="font-serif text-5xl tracking-tight text-white">{tier.price === "free" ? t("pricing.free") : tier.price}</span>
                  {tier.suffix && <span className="mb-1.5 text-sm text-white/35">{t("pricing.perMonth")}</span>}
                </div>
                {tier.hasTerms && <p data-billing-terms className="mt-3 text-xs leading-5 text-white/55">{t(key(tier.id, "terms"))}</p>}
                <div className="my-6 h-px bg-white/[0.08]" />
                <ul className="flex-1 space-y-3.5">
                  {Array.from({ length: tier.featureCount }, (_, index) => (
                    <li key={index} className="flex items-start gap-3 text-sm text-white/65"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" /><span>{t(key(tier.id, `f${index + 1}`))}</span></li>
                  ))}
                </ul>
                {isFeatured ? (
                  <ParticleButton
                    tone="ember"
                    href={tier.external ? tier.href : undefined}
                    to={!tier.external ? tier.href : undefined}
                    className={ctaClass}
                  >
                    {t(key(tier.id, "cta"))} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </ParticleButton>
                ) : tier.external ? (
                  <a href={tier.href} className={ctaClass}>
                    {t(key(tier.id, "cta"))} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </a>
                ) : (
                  <Link to={tier.href} className={ctaClass}>
                    {t(key(tier.id, "cta"))} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </Link>
                )}
              </article>
            );
            return isFeatured ? (
              <BorderBeam key={tier.id} size="md" colorVariant="gold" theme="dark" strength={0.7} duration={3.4} className="h-full">
                {card}
              </BorderBeam>
            ) : (
              <Fragment key={tier.id}>{card}</Fragment>
            );
          })}
        </section>

        <section className="mx-auto mt-8 grid max-w-6xl grid-cols-3 gap-2 sm:mt-10 sm:gap-4">
          {([[ShieldCheck, "pricing.trust1"], [Zap, "pricing.trust2"], [Orbit, "pricing.trust3"]] as const).map(([TrustIcon, base]) => (
            <div key={base} className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3 text-center sm:p-5"><TrustIcon className="mx-auto h-4 w-4 text-orange-300" /><p className="mt-2 text-xs font-semibold text-white sm:text-sm">{t(`${base}.value` as MessageKey)}</p><p className="mt-1 text-[8px] uppercase tracking-wider text-white/30 sm:text-[9px]">{t(`${base}.label` as MessageKey)}</p></div>
          ))}
        </section>

        <div className="mx-auto mt-16 max-w-5xl rounded-3xl border border-white/10 sm:mt-24">
          <FaqDrawer
            items={faqItems}
            label={t("pricing.faq.label")}
            title={t("pricing.faq.title")}
            lead={t("pricing.faq.lead")}
            drawer="SideBy"
            action={{ href: "/contact", label: t("pricing.faq.action"), note: t("pricing.faq.actionNote") }}
          />
        </div>
      </main>

      <MarketingFooter />
    </div>
  );
};

export default Pricing;
