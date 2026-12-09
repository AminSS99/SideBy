import { BottomNavBar } from "@/components/ui/bottom-nav-bar";
import { Link, useLocation } from "react-router-dom";
import { ArrowUpRight, BookOpenText, CircleDollarSign, House, Sparkles, UsersRound } from "@/components/icons";
import { TubelightNavbar, type TubelightNavItem } from "@/components/ui/tubelight-navbar";
import { MobileMarketingMenu } from "@/components/brand/MobileMarketingMenu";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useT } from "@/i18n";
import { LiquidMetalButton } from "@/components/ui/liquid-metal-button";

export const MarketingNav = () => {
  const t = useT();
  const location = useLocation();
  const navItems: TubelightNavItem[] = [
    { name: t("nav.home"), url: "/", icon: House },
    { name: t("nav.features"), url: "/features", icon: Sparkles },
    { name: t("nav.pricing"), url: "/pricing", icon: CircleDollarSign },
    { name: t("nav.docs"), url: "/docs", icon: BookOpenText },
    { name: t("nav.about"), url: "/about", icon: UsersRound },
  ];

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-[#050403]/75 pt-[env(safe-area-inset-top,0px)] backdrop-blur-2xl">
        <div className="mx-auto flex h-16 sm:h-[4.75rem] w-full max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link
            to="/"
            aria-label={t("nav.homeAria")}
            className="group inline-flex min-h-11 items-center gap-3 rounded-lg text-[#fffaf1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 focus-visible:ring-offset-4 focus-visible:ring-offset-[#050403]"
          >
            <span className="relative h-8 w-8 shrink-0 overflow-hidden" aria-hidden="true">
              <img
                src="/sideby-mark.png"
                alt=""
                className="absolute -left-[26px] -top-[22px] h-[84px] w-[84px] max-w-none object-contain transition-transform duration-500 ease-out group-hover:scale-[1.04]"
              />
            </span>
            <span className="font-serif text-[1.35rem] tracking-[-0.025em]">SideBy</span>
          </Link>

          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <LiquidMetalButton
              to="/app"
              size="sm"
              aria-label={t("nav.openWorkbench")}
              className="h-11 px-3.5 font-semibold sm:px-5"
            >
              <span className="hidden sm:inline">{t("nav.openWorkbench")}</span>
              <ArrowUpRight className="transition-transform duration-300 group-hover:-translate-y-px group-hover:translate-x-px" />
            </LiquidMetalButton>
            <MobileMarketingMenu items={navItems} />
          </div>
        </div>
        <TubelightNavbar items={navItems} />
      </header>
      <BottomNavBar
        stickyBottom
        className="md:hidden"
        ariaLabel="Main navigation"
        activeIndex={navItems.findIndex((item) => item.url === location.pathname)}
        items={navItems.map((item) => ({ label: item.name, icon: item.icon, to: item.url }))}
      />
      <TubelightNavbar items={navItems} className="hidden md:block" />
    </>
  );
};

export default MarketingNav;
