import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import { useT } from "@/i18n";

interface PreviewCard {
  title: string;
  body: string;
  when: string;
}

const defaultCards = (t: ReturnType<typeof useT>): PreviewCard[] => [
  { title: t("exp.x.preview.doneTitle"), body: t("exp.x.preview.doneBody"), when: t("exp.x.preview.now") },
  { title: t("exp.x.preview.nextTitle"), body: t("exp.x.preview.nextBody"), when: t("exp.x.preview.hours") },
  { title: t("exp.x.preview.waitTitle"), body: t("exp.x.preview.waitBody"), when: t("exp.x.preview.yesterday") },
];

/**
 * A lock-screen mock that plays the three notification moments SideBy sends:
 * a finished comparison, a personalised suggestion and a "come back"
 * reminder. Cards rise in one by one, hold, then drift out and loop. With
 * reduced motion the cards simply sit stacked and static.
 */
export function NotificationPreview({ cards: provided }: { cards?: PreviewCard[] }) {
  const t = useT();
  const cards = provided ?? defaultCards(t);
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const scope = root.current;
      if (!scope) return;
      return runGsapMotion(() => {
        const items = gsap.utils.toArray<HTMLElement>("[data-preview-card]", scope);
        const clock = scope.querySelector<HTMLElement>("[data-preview-clock]");
        const glow = scope.querySelector<HTMLElement>("[data-preview-glow]");

        gsap.set(items, { autoAlpha: 0, y: 36, scale: 0.94 });
        if (clock) gsap.from(clock, { autoAlpha: 0, y: -8, duration: DURATION.medium, ease: EASE.out });

        const timeline = gsap.timeline({ repeat: -1, repeatDelay: 0.4, defaults: { ease: EASE.out } });
        items.forEach((item, index) => {
          timeline.to(item, { autoAlpha: 1, y: 0, scale: 1, duration: DURATION.medium, ease: EASE.pop }, index * 1.1);
          // A soft pulse as each one lands, like a haptic tap.
          if (glow) {
            timeline.fromTo(
              glow,
              { opacity: 0.25, scale: 0.9 },
              { opacity: 0.6, scale: 1.05, duration: 0.5, yoyo: true, repeat: 1, ease: "sine.inOut" },
              index * 1.1,
            );
          }
        });
        timeline.to(items, { autoAlpha: 0, y: -18, duration: DURATION.short, stagger: 0.08, ease: EASE.inOut }, "+=2.2");

        return () => {
          timeline.kill();
        };
      });
    },
    { scope: root },
  );

  return (
    <div
      ref={root}
      role="img"
      aria-label={t("exp.x.preview.label")}
      className="relative mx-auto w-full max-w-[19rem] overflow-hidden rounded-[2rem] border border-[#2a2a2a] bg-gradient-to-b from-[#1a1a19] via-[#0f0f0e] to-black px-3 pb-4 pt-5 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.9)]"
    >
      <div
        data-preview-glow
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full bg-yellow-400/25 blur-3xl"
      />
      <div data-preview-clock className="relative mb-4 text-center">
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#fdfbf7]/45">{t("exp.x.preview.lock")}</p>
        <p className="mt-0.5 font-serif text-4xl text-[#fdfbf7]">9:41</p>
      </div>
      <ul className="relative space-y-2">
        {cards.map((card) => (
          <li
            key={card.title}
            data-preview-card
            className="flex gap-2.5 rounded-2xl border border-white/10 bg-white/[0.07] p-3 backdrop-blur-md"
          >
            <img
              src="/icon-192.png"
              alt=""
              width={28}
              height={28}
              className="mt-0.5 h-7 w-7 shrink-0 rounded-md"
              loading="lazy"
              draggable={false}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <p className="truncate text-[12px] font-semibold text-[#fdfbf7]">{card.title}</p>
                <span className="shrink-0 text-[10px] text-[#fdfbf7]/40">{card.when}</span>
              </div>
              <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[#fdfbf7]/65">{card.body}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
