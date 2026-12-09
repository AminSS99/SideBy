import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowUpRight, Menu, X } from "@/components/icons";
import { Link, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import type { TubelightNavItem } from "@/components/ui/tubelight-navbar";
import { cn } from "@/lib/utils";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useT } from "@/i18n";

export function MobileMarketingMenu({ items }: { items: TubelightNavItem[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { pathname, search, hash } = useLocation();

  useEffect(() => { setOpen(false); }, [pathname, search, hash]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 768px)");
    const onChange = () => { if (desktop.matches) setOpen(false); };
    desktop.addEventListener("change", onChange);
    return () => desktop.removeEventListener("change", onChange);
  }, []);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <motion.button
          whileTap={{ scale: 0.92 }}
          transition={{ type: "spring", stiffness: 400, damping: 25 }}
          type="button"
          aria-label={t("menu.open")}
          className="grid h-11 w-11 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-[#fffaf1] transition duration-200 hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300 md:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </motion.button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 motion-reduce:animate-none" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-[100] max-h-[calc(100dvh-env(safe-area-inset-top,0px)-1rem)] overflow-y-auto rounded-t-[2rem] border border-white/10 bg-[#0d0b0a] pl-[max(1.25rem,env(safe-area-inset-left,0px))] pr-[max(1.25rem,env(safe-area-inset-right,0px))] pb-[max(1.5rem,env(safe-area-inset-bottom,0px))] pt-6 text-[#fffaf1] shadow-[0_-24px_100px_rgba(0,0,0,.5)] duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:slide-in-from-bottom-8 data-[state=closed]:slide-out-to-bottom-8 motion-reduce:animate-none">
          <div aria-hidden="true" className="mx-auto mb-5 h-1 w-10 rounded-full bg-white/15" />
          <div className="mb-5 pr-14">
            <Dialog.Title className="font-serif text-2xl tracking-tight">{t("menu.title")}</Dialog.Title>
            <Dialog.Description className="mt-1.5 text-sm leading-relaxed text-white/60">
              {t("menu.desc")}
            </Dialog.Description>
          </div>
          <Dialog.Close asChild>
            <motion.button
              whileTap={{ scale: 0.9 }}
              type="button"
              aria-label={t("menu.close")}
              className="absolute right-4 top-5 grid h-11 w-11 place-items-center rounded-full border border-white/10 text-white/70 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </motion.button>
          </Dialog.Close>
          <nav aria-label={t("menu.aria")} className="space-y-1">
            {items.map(({ name, url, icon: Icon }) => {
              const active = pathname === url;
              return (
                <Dialog.Close key={url} asChild>
                  <motion.div whileTap={{ scale: 0.98 }} transition={{ type: "spring", stiffness: 400, damping: 25 }}>
                    <Link to={url} aria-current={active ? "page" : undefined} className={cn(
                      "group flex min-h-14 items-center gap-3.5 rounded-2xl border px-4 py-3 text-base font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300",
                      active ? "border-yellow-300/20 bg-yellow-300/[0.08] text-yellow-200" : "border-transparent text-white/75 hover:border-white/[0.06] hover:bg-white/[0.04]",
                    )}>
                      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                      <span>{name}</span>
                      {active ? <span className="ml-auto text-[10px] font-semibold uppercase tracking-widest">{t("menu.current")}</span> : <ArrowUpRight className="ml-auto h-4 w-4 text-white/50" aria-hidden="true" />}
                    </Link>
                  </motion.div>
                </Dialog.Close>
              );
            })}
          </nav>
          <div className="mt-5">
            <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white/60">{t("menu.language")}</p>
            <LanguageSwitcher variant="list" />
          </div>
          <Dialog.Close asChild>
            <motion.div whileTap={{ scale: 0.98 }} transition={{ type: "spring", stiffness: 400, damping: 25 }}>
              <Link to="/app" className="mt-6 flex min-h-12 items-center justify-between rounded-2xl bg-gradient-to-r from-yellow-300 to-yellow-400 px-5 py-3 text-sm font-semibold text-black shadow-[0_8px_28px_rgba(250,204,21,.15)] transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-200">
                {t("nav.openWorkbench")} <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </motion.div>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

