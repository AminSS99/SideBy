import { brand } from "@/config/brand";
import { useT } from "@/i18n";

/** "Made by SnapSolve" credit with the current SnapSolve mark. */
export const BrandFooter = ({ className = "" }: { className?: string }) => {
  const t = useT();
  return (
    <a
      href={brand.companyUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={`group inline-flex min-h-12 max-w-full items-center justify-center gap-3 rounded-2xl border border-white/12 bg-white/[0.04] py-2 pl-2 pr-5 text-sm font-medium normal-case tracking-normal text-[#fdfbf7]/80 shadow-[0_12px_36px_rgba(0,0,0,0.28)] transition-colors duration-300 hover:border-[#bc2a30]/50 hover:bg-[#bc2a30]/[0.08] hover:text-[#fdfbf7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${className}`}
    >
      <img
        src="/snapsolve-mark.png"
        alt=""
        width={32}
        height={32}
        className="h-8 w-8 shrink-0 rounded-[0.55rem] shadow-[0_4px_14px_rgba(188,42,48,0.35)] transition-transform duration-300 group-hover:scale-105"
      />
      <span className="whitespace-nowrap leading-none">{t("brand.madeBySnapSolve")}</span>
    </a>
  );
};
