import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { CheckCircle2, XCircle } from "@/components/icons";
import { useT } from "@/i18n";
import { DURATION, EASE, runGsapMotion } from "@/lib/motion";
import type { ProConItem, ProsCons } from "@/lib/insights";
import { BasisBadge, EmptyNote, EvidenceLink } from "./primitives";

export function ProsConsView({ prosCons, names }: { prosCons: ProsCons; names: { a: string; b: string } }) {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  const total = prosCons.a.pros.length + prosCons.a.cons.length + prosCons.b.pros.length + prosCons.b.cons.length;

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root || total === 0) return;
      return runGsapMotion(() => {
        const items = gsap.utils.toArray<HTMLElement>(".pc-item", root);
        if (items.length) {
          gsap.from(items, {
            y: 8,
            duration: DURATION.short,
            stagger: 0.04,
            ease: EASE.out,
            clearProps: "transform",
          });
        }
      });
    },
    { scope: rootRef, dependencies: [total] },
  );

  if (total === 0) return <EmptyNote>{t("st.pc.empty")}</EmptyNote>;
  return (
    <div ref={rootRef} className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {(["a", "b"] as const).map((key) => (
          <div key={key} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
            <h3 className="mb-3 truncate font-serif text-xl text-[#fffaf1]">{names[key]}</h3>
            <ItemList items={prosCons[key].pros} kind="pro" emptyLabel={t("st.pc.noPros")} />
            <div className="my-4 h-px bg-white/[0.06]" />
            <ItemList items={prosCons[key].cons} kind="con" emptyLabel={t("st.pc.noCons")} />
          </div>
        ))}
      </div>
      <p className="text-[11px] leading-5 text-white/60">{t("st.pc.footnote")}</p>
    </div>
  );
}

function ItemList({ items, kind, emptyLabel }: { items: ProConItem[]; kind: "pro" | "con"; emptyLabel: string }) {
  const t = useT();
  const Icon = kind === "pro" ? CheckCircle2 : XCircle;
  return (
    <div>
      <p className={`mb-2 text-[10px] font-bold uppercase tracking-widest ${kind === "pro" ? "text-emerald-300" : "text-white/60"}`}>
        {kind === "pro" ? t("st.pc.advantages") : t("st.pc.disadvantages")}
      </p>
      {items.length === 0 ? (
        <p className="text-xs text-white/60">{emptyLabel}</p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id} className="pc-item flex gap-2.5">
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${kind === "pro" ? "text-emerald-400" : "text-white/60"}`} />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-[13px] font-semibold text-white/90">{item.title}</p>
                  <BasisBadge basis={item.basis === "measured_spec" ? "computed" : "ai"} />
                  {item.deltaPct !== null && <span className="text-[10px] font-semibold tabular-nums text-yellow-300">{item.deltaPct}%</span>}
                </div>
                {item.detail && <p className="text-xs leading-5 text-white/60">{item.detail}</p>}
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  {item.evidence.slice(0, 2).map((evidence, evidenceIndex) => (
                    <EvidenceLink key={evidenceIndex} evidence={evidence} />
                  ))}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
