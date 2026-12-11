import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ArrowRight, Sparkles, X } from "@/components/icons";
import { DiscoveryVisual } from "@/components/discoveries/DiscoveryVisual";
import { useDiscovery, useMarkShownOnMount } from "@/hooks/useDiscovery";
import { EASE, runGsapMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n";

/**
 * "We found something for you": one dismissible card with a single primary
 * action. Space is released through a 0fr → 1fr grid row instead of popping
 * content below it; with reduced motion it simply appears.
 */
export function DiscoveryCard({ className }: { className?: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { discovery, markShown, record } = useDiscovery();
  const root = useRef<HTMLElement>(null);
  const wasCached = useRef(discovery !== null);
  const [expanded, setExpanded] = useState(wasCached.current);

  useMarkShownOnMount(discovery, markShown, "card");

  useEffect(() => {
    if (!discovery || expanded) return;
    const frame = requestAnimationFrame(() => setExpanded(true));
    return () => cancelAnimationFrame(frame);
  }, [discovery, expanded]);

  useGSAP(
    () => {
      const scope = root.current;
      if (!scope || !discovery) return;
      return runGsapMotion(() => {
        const tiles = scope.querySelectorAll("[data-discovery-tile]");
        const lines = scope.querySelectorAll("[data-discovery-line]");
        const tl = gsap.timeline({ defaults: { ease: EASE.out } });
        tl.from(tiles, { y: 14, scale: 0.9, opacity: 0, duration: 0.55, stagger: 0.09 }, 0.12)
          .from(lines, { y: 8, opacity: 0, duration: 0.45, stagger: 0.07 }, 0.18);
      });
    },
    { scope: root, dependencies: [discovery?.id] },
  );

  if (!discovery) return <div hidden data-discovery-slot />;

  const open = () => {
    void record(discovery, "opened", "card");
    navigate(discovery.url);
  };

  return (
    <div
      data-discovery-slot
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none",
        expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        className,
      )}
    >
      <section
        ref={root}
        role="region"
        aria-label={t("discoveries.region")}
        aria-live="polite"
        className="group/discovery relative min-h-0 overflow-hidden rounded-[24px] border border-[#ff8a3d]/25 bg-[radial-gradient(120%_140%_at_0%_0%,rgba(255,138,61,0.17),transparent_55%),linear-gradient(180deg,#15110e,#0c0b0a)] shadow-[0_24px_60px_-34px_rgba(255,138,61,0.55)]"
      >
        <span
          aria-hidden="true"
          className="sb-discovery-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/[0.09] to-transparent"
        />

        <button
          type="button"
          onClick={() => void record(discovery, "dismissed", "card")}
          aria-label={t("discoveries.dismiss")}
          className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-full text-[#fdfbf7]/45 transition-colors hover:bg-white/5 hover:text-[#fdfbf7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff8a3d]/80 motion-reduce:transition-none"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="grid gap-5 p-5 pr-14 sm:gap-6 sm:p-7 sm:pr-16 lg:grid-cols-[auto_1fr_auto] lg:items-center">
          <DiscoveryVisual a={discovery.visual.a} b={discovery.visual.b} className="justify-self-start lg:pl-2" />

          <div className="min-w-0">
            <p
              data-discovery-line
              className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[#ff9a55]"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t("discoveries.kicker")}</span>
            </p>
            <h2 data-discovery-line className="mt-2 break-words font-serif text-2xl leading-tight text-[#fffaf1] sm:text-[1.7rem]">
              {discovery.title}
            </h2>
            <p data-discovery-line className="mt-2 max-w-2xl break-words text-sm leading-6 text-[#c9c9c6]">
              {discovery.body}
            </p>
            <p data-discovery-line className="mt-3 text-[11px] leading-snug text-[#fdfbf7]/40">
              <span className="sr-only">{t("discoveries.reason")}: </span>
              {t(`discoveries.reason.${discovery.kind}`)}
            </p>
          </div>

          <div data-discovery-line className="flex flex-col gap-1 sm:flex-row sm:items-center lg:flex-col lg:items-stretch">
            <button
              type="button"
              onClick={open}
              className="group inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#ff8a3d] px-5 text-sm font-bold text-[#140a03] shadow-[0_10px_28px_-12px_rgba(255,138,61,0.9)] transition hover:bg-[#ffa05e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd9bd] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0c0b0a] motion-reduce:transition-none"
            >
              {discovery.cta}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void record(discovery, "not_interested", "card")}
              className="inline-flex min-h-11 items-center justify-center rounded-full px-4 text-xs font-semibold text-[#fdfbf7]/55 underline-offset-4 transition-colors hover:text-[#fdfbf7] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff8a3d]/80 motion-reduce:transition-none"
            >
              {t("discoveries.notInterested")}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
