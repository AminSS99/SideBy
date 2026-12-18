/** Says when the connection drops and when it returns, and refreshes on return. */
import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "@/components/icons";
import { refreshResearchFeed } from "@/lib/research-feed";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";

const BACK_VISIBLE_MS = 3000;

export function ConnectionStatus() {
  const t = useT();
  const [state, setState] = useState<"online" | "offline" | "back">(() =>
    typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "online",
  );

  useEffect(() => {
    let timer = 0;
    const offline = () => {
      window.clearTimeout(timer);
      setState("offline");
    };
    const online = () => {
      setState("back");
      void refreshResearchFeed();
      timer = window.setTimeout(() => setState("online"), BACK_VISIBLE_MS);
    };
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
    };
  }, []);

  // The region stays mounted so screen readers hear the change.
  return (
    <div role="status" aria-live="polite">
      {state !== "online" && (
        <p
          className={cn(
            "flex items-center justify-center gap-2 border-t px-4 py-2 text-center text-xs font-medium animate-in fade-in slide-in-from-top-2 motion-reduce:animate-none",
            state === "offline" ? "border-amber-400/20 bg-amber-500/10 text-amber-100" : "border-emerald-400/20 bg-emerald-500/10 text-emerald-100",
          )}
        >
          {state === "offline" ? <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> : <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
          {t(state === "offline" ? "exp.net.offline" : "exp.net.back")}
        </p>
      )}
    </div>
  );
}
