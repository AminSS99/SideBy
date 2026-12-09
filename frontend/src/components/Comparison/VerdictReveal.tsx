import { useMemo, useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n";
import { DURATION, EASE } from "@/lib/motion";
import { panelClass } from "./constants";
import type { ComparisonData } from "./types";

interface VerdictRevealProps {
  result: ComparisonData;
  /** True when the user watched this research run finish: plays the full reveal. */
  cinematic?: boolean;
  className?: string;
}

const MAX_ROWS = 5;

// Scores out of 100 read better as whole numbers; out of 10 keep one decimal.
const fmtScore = (score: number, fullMark: number) => score.toFixed(fullMark > 10 ? 0 : 1);

const percent = (score: number, fullMark: number) =>
  `${Math.max(0, Math.min(100, (score / (fullMark || 10)) * 100))}%`;

/**
 * The payoff of a research run: the scores of both options face each other,
 * bars grow out from the centre, the leader lights up yellow, and the verdict
 * lands last. Uses only real scores from the result; nothing is invented.
 * Reduced motion shows the finished state immediately.
 */
export function VerdictReveal({ result, cinematic = false, className }: VerdictRevealProps) {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);

  // The dimensions where the options differ most tell the story best.
  const rows = useMemo(
    () =>
      result.dimensions
        .filter((d) => Number.isFinite(d.a) && Number.isFinite(d.b))
        .map((d, index) => ({ ...d, index, gap: Math.abs(d.a - d.b) }))
        .sort((x, y) => y.gap - x.gap || x.index - y.index)
        .slice(0, MAX_ROWS),
    [result.dimensions],
  );

  const { a, b } = result.entities;
  const best = result.verdict.bestOverall?.trim();

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root || rows.length === 0) return;
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const bars = gsap.utils.toArray<HTMLElement>(".vr-bar", root);
        const scores = gsap.utils.toArray<HTMLElement>(".vr-score", root);
        const winners = gsap.utils.toArray<HTMLElement>(".vr-win", root);

        scores.forEach((el) => {
          el.textContent = fmtScore(0, Number(el.dataset.full));
        });

        const tl = gsap.timeline({ defaults: { ease: EASE.out } });
        tl.from(root, { opacity: 0, y: 14, duration: 0.5 })
          .from(".vr-name-a", { x: -22, opacity: 0, duration: 0.6 }, 0.1)
          .from(".vr-name-b", { x: 22, opacity: 0, duration: 0.6 }, 0.1)
          .from(".vr-label", { opacity: 0, y: 6, stagger: 0.08, duration: 0.4 }, 0.25)
          .from(bars, { scaleX: 0, stagger: 0.09, duration: DURATION.long, ease: EASE.settle }, 0.35);

        scores.forEach((el, i) => {
          const target = Number(el.dataset.value);
          const counter = { v: 0 };
          tl.to(
            counter,
            {
              v: target,
              duration: 1,
              ease: "power2.out",
              onUpdate: () => {
                el.textContent = fmtScore(counter.v, Number(el.dataset.full));
              },
              onComplete: () => {
                el.textContent = fmtScore(target, Number(el.dataset.full));
              },
            },
            0.35 + Math.floor(i / 2) * 0.09,
          );
        });

        tl.from(".vr-best", { opacity: 0, scale: 0.92, y: 6, duration: 0.5, ease: EASE.pop }, ">-0.2");

        if (cinematic) {
          tl.fromTo(
            winners,
            { boxShadow: "0 0 0 rgba(250,204,21,0)" },
            { boxShadow: "0 0 18px rgba(250,204,21,.55)", duration: 0.45, yoyo: true, repeat: 1, stagger: 0.06 },
            "-=0.5",
          );
          // Bring the reveal into view if the page opened above it.
          const rect = root.getBoundingClientRect();
          if (rect.bottom > window.innerHeight || rect.top < 0) {
            gsap.delayedCall(0.5, () => root.scrollIntoView({ behavior: "smooth", block: "center" }));
          }
          // A short tap on phones that support it: the work is done.
          if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(18);
        } else {
          tl.timeScale(2.4);
        }
      });
      return () => mm.revert();
    },
    { scope: rootRef, dependencies: [result.slug, cinematic] },
  );

  if (rows.length === 0) return null;

  return (
    <section
      ref={rootRef}
      aria-label={t("res.reveal.aria", { a: a.name, b: b.name })}
      className={cn(panelClass, "relative overflow-hidden p-5 sm:p-7", className)}
    >
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full bg-yellow-300/[0.07] blur-3xl" />

      <div className="relative grid grid-cols-[1fr_auto_1fr] items-baseline gap-3">
        <p className="vr-name-a truncate text-right font-serif text-xl text-[#f6f4ee] sm:text-2xl" title={a.name}>{a.name}</p>
        <span className="text-xs italic text-white/45">vs</span>
        <p className="vr-name-b truncate font-serif text-xl text-[#f6f4ee] sm:text-2xl" title={b.name}>{b.name}</p>
      </div>

      <ul className="relative mt-5 space-y-3">
        {rows.map((row) => {
          const aWins = row.a > row.b;
          const bWins = row.b > row.a;
          return (
            <li key={row.subject} className="grid grid-cols-[1fr_6.5rem_1fr] items-center gap-2 sm:grid-cols-[1fr_9rem_1fr] sm:gap-3">
              <span className="sr-only">
                {row.subject}: {a.name} {fmtScore(row.a, row.fullMark)}, {b.name} {fmtScore(row.b, row.fullMark)}
              </span>
              <div aria-hidden="true" className="flex min-w-0 flex-row-reverse items-center gap-2">
                <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
                  <div
                    className={cn(
                      "vr-bar absolute inset-y-0 right-0 origin-right rounded-full",
                      aWins ? "vr-win bg-gradient-to-l from-yellow-300 to-amber-400" : "bg-gradient-to-l from-[#4b4a46] to-[#6b6a65]",
                    )}
                    style={{ width: percent(row.a, row.fullMark) }}
                  />
                </div>
                <span data-value={row.a} data-full={row.fullMark} className={cn("vr-score w-8 shrink-0 text-left text-xs font-medium tabular-nums", aWins ? "text-yellow-200" : "text-white/55")}>
                  {fmtScore(row.a, row.fullMark)}
                </span>
              </div>
              <span aria-hidden="true" className="vr-label truncate text-center text-[11px] leading-4 text-white/65 sm:text-xs" title={row.subject}>
                {row.subject}
              </span>
              <div aria-hidden="true" className="flex min-w-0 items-center gap-2">
                <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
                  <div
                    className={cn(
                      "vr-bar absolute inset-y-0 left-0 origin-left rounded-full",
                      bWins ? "vr-win bg-gradient-to-r from-yellow-300 to-amber-400" : "bg-gradient-to-r from-[#4b4a46] to-[#6b6a65]",
                    )}
                    style={{ width: percent(row.b, row.fullMark) }}
                  />
                </div>
                <span data-value={row.b} data-full={row.fullMark} className={cn("vr-score w-8 shrink-0 text-right text-xs font-medium tabular-nums", bWins ? "text-yellow-200" : "text-white/55")}>
                  {fmtScore(row.b, row.fullMark)}
                </span>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="relative mt-5 border-t border-white/[0.07] pt-4">
        {best && (
          <p className="vr-best inline-flex max-w-full items-center gap-2 rounded-full border border-yellow-300/25 bg-yellow-300/[0.08] px-3 py-1.5 text-sm font-semibold text-yellow-100">
            <span className="text-[11px] font-medium text-yellow-200/70">{t("res.guide.overall")}</span>
            <span className="truncate">{best}</span>
          </p>
        )}
        <p className="mt-3 text-[11px] text-white/45">{t("res.reveal.sources", { count: result.sourceCount })}</p>
      </div>
    </section>
  );
}
