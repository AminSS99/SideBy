import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowRight } from "@/components/icons";
import { useT, type MessageKey } from "@/i18n";
import { cn } from "@/lib/utils";

type Dimension = { label: MessageKey; a: number; b: number };
type Example = {
  /** Stays English: the research engine parses "X vs Y for Z". */
  query: string;
  a: string | MessageKey;
  b: string | MessageKey;
  context: MessageKey;
  dims: Dimension[];
  verdict: MessageKey;
  sources: number;
};

// Illustrative scores for the landing demo, captioned "Example result" in the UI.
const EXAMPLES: Example[] = [
  {
    query: "iPhone 16 vs Google Pixel 9 for photography",
    a: "iPhone 16",
    b: "Pixel 9",
    context: "home.live.ex1.context",
    dims: [
      { label: "home.live.ex1.d1", a: 7.8, b: 8.6 },
      { label: "home.live.ex1.d2", a: 9.1, b: 8.0 },
      { label: "home.live.ex1.d3", a: 7.4, b: 8.8 },
    ],
    verdict: "home.live.ex1.verdict",
    sources: 14,
  },
  {
    query: "Notion vs Obsidian for personal notes",
    a: "Notion",
    b: "Obsidian",
    context: "home.live.ex2.context",
    dims: [
      { label: "home.live.ex2.d1", a: 5.9, b: 9.4 },
      { label: "home.live.ex2.d2", a: 9.2, b: 6.1 },
      { label: "home.live.ex2.d3", a: 7.0, b: 9.0 },
    ],
    verdict: "home.live.ex2.verdict",
    sources: 11,
  },
  {
    query: "Portugal vs Spain for remote work",
    a: "home.live.ex3.a",
    b: "home.live.ex3.b",
    context: "home.live.ex3.context",
    dims: [
      { label: "home.live.ex3.d1", a: 8.7, b: 8.1 },
      { label: "home.live.ex3.d2", a: 7.9, b: 7.2 },
      { label: "home.live.ex3.d3", a: 8.3, b: 8.8 },
    ],
    verdict: "home.live.ex3.verdict",
    sources: 16,
  },
];

const CYCLE_MS = 6500;

function Bar({ value, wins, side, delay }: { value: number; wins: boolean; side: "a" | "b"; delay: number }) {
  return (
    <div aria-hidden="true" className={cn("flex min-w-0 items-center gap-2", side === "a" ? "flex-row-reverse" : "flex-row")}>
      <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
        <div
          className={cn(
            "live-bar absolute inset-y-0 rounded-full",
            side === "a" ? "right-0" : "left-0",
            wins
              ? "bg-gradient-to-r from-yellow-300 to-amber-400 shadow-[0_0_14px_rgba(250,204,21,.45)]"
              : "bg-gradient-to-r from-[#4b4a46] to-[#6b6a65]",
          )}
          style={
            {
              width: `${value * 10}%`,
              "--live-origin": side === "a" ? "right" : "left",
              "--live-delay": `${delay}ms`,
            } as CSSProperties
          }
        />
      </div>
      <span
        className={cn(
          "live-score w-7 shrink-0 font-medium tabular-nums text-xs",
          side === "a" ? "text-left" : "text-right",
          wins ? "text-yellow-200" : "text-white/55",
        )}
        style={{ "--live-delay": `${delay + 380}ms` } as CSSProperties}
      >
        {value.toFixed(1)}
      </span>
    </div>
  );
}

/**
 * A side-by-side ("butterfly") scorecard that plays through example
 * comparisons in the hero. Pauses on hover, focus, when off screen, and
 * stays on one example for people who prefer reduced motion.
 */
export function HeroLiveComparison({ onRun, className }: { onRun: (query: string) => void; className?: string }) {
  const t = useT();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(true);
  const [autoplay, setAutoplay] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setAutoplay(!query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const node = rootRef.current;
    if (!node || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.2 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!autoplay || paused || !visible) return;
    const timer = window.setTimeout(() => {
      if (!document.hidden) setIndex((current) => (current + 1) % EXAMPLES.length);
    }, CYCLE_MS);
    return () => window.clearTimeout(timer);
  }, [autoplay, paused, visible, index]);

  const label = useCallback((value: string) => (value.startsWith("home.") ? t(value as MessageKey) : value), [t]);
  const example = EXAMPLES[index];
  const nameA = label(example.a);
  const nameB = label(example.b);

  return (
    <div
      ref={rootRef}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
      }}
      className={cn(
        "relative overflow-hidden rounded-[22px] border border-white/[0.09] bg-[linear-gradient(180deg,rgba(255,255,255,.045),rgba(255,255,255,.015))] p-4 text-left shadow-[0_24px_60px_-30px_rgba(0,0,0,.9)] backdrop-blur-md sm:p-5",
        className,
      )}
    >

      <div key={index} className="live-swap relative" aria-live="polite">
        <div className="grid grid-cols-[1fr_auto_1fr] items-baseline gap-3">
          <p className="truncate text-right font-serif text-lg text-[#f4f2ec] sm:text-xl">{nameA}</p>
          <span className="text-[11px] italic text-white/45">vs</span>
          <p className="truncate font-serif text-lg text-[#f4f2ec] sm:text-xl">{nameB}</p>
        </div>
        <p className="mt-0.5 text-center text-xs text-white/50">{t(example.context)}</p>

        <ul className="mt-4 space-y-2.5">

          {example.dims.map((dim, row) => (
            <li key={dim.label} className="grid grid-cols-[1fr_6.75rem_1fr] items-center gap-2 sm:grid-cols-[1fr_8rem_1fr] sm:gap-3">
              <span className="sr-only">
                {t(dim.label)}: {nameA} {dim.a.toFixed(1)}, {nameB} {dim.b.toFixed(1)}
              </span>
              <Bar value={dim.a} wins={dim.a > dim.b} side="a" delay={180 + row * 140} />
              <span aria-hidden="true" className="truncate text-center text-[11px] leading-4 text-white/65 sm:text-xs">{t(dim.label)}</span>
              <Bar value={dim.b} wins={dim.b > dim.a} side="b" delay={180 + row * 140} />
            </li>
          ))}
        </ul>

        <p className="live-verdict mt-4 border-t border-white/[0.07] pt-3 text-sm leading-6 text-[#ecebe6]">{t(example.verdict)}</p>
      </div>

      <div className="relative mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-center gap-3 text-[11px] text-white/50">
          <span>{t("home.live.caption")}</span>
          <span className="h-3 w-px bg-white/15" aria-hidden="true" />
          <span>{t("home.live.sources", { n: example.sources })}</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1" role="group">
            {EXAMPLES.map((_, dot) => (
              <button
                key={dot}
                type="button"
                onClick={() => setIndex(dot)}
                aria-label={t("home.live.show", { n: dot + 1 })}
                aria-pressed={dot === index}
                className="grid h-6 w-6 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300"
              >
                <span
                  className={cn(
                    "block h-1.5 rounded-full transition-all duration-300",
                    dot === index ? "w-4 bg-yellow-300" : "w-1.5 bg-white/25 hover:bg-white/45",
                  )}
                />
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onRun(example.query)}
            className="group inline-flex min-h-8 items-center gap-1.5 rounded-full px-2 text-xs font-medium text-yellow-200 transition-colors hover:text-yellow-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300"
          >
            {t("home.live.run")}
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
