import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { Sparkles, Loader2, AlertCircle, Send } from "@/components/icons";
import { apiFetch, ApiError } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { toast } from "sonner";
import type { ComparisonData, FollowUpEvidence } from "./types";
import { safeHref } from "@/lib/safe-url";
import { useT } from "@/i18n";
import { useKeyboardInset } from "@/hooks/useKeyboardInset";
import { Sheet, SheetContent, SheetTitle, SheetDescription, SheetTrigger } from "@/components/ui/sheet";
import { useOptionalBilling } from "@/contexts/BillingContext";
import { UpgradeGateOverlay } from "@/components/billing/UpgradeGateOverlay";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: string[];
  confidence?: number;
  type?: "grounded" | "inference" | "insufficient";
  evidence?: FollowUpEvidence[];
  model?: string;
}

interface FollowUpPanelProps {
  comparisonId: string;
  result?: ComparisonData;
  desktopHost?: HTMLDivElement | null;
  isDesktop?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  unavailable?: boolean;
}

export const FollowUpPanel = ({ comparisonId, result, desktopHost, isDesktop = true, open = false, onOpenChange, unavailable = false }: FollowUpPanelProps) => {
  const t = useT();
  const billing = useOptionalBilling();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const typingRef = useRef(false);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const keyboardInset = useKeyboardInset(!isDesktop && open);
  const suggestions = result ? [
    t("fu.q1", { entity: result.entities.a.name }),
    t("fu.q2", { a: result.entities.a.name, b: result.entities.b.name }),
    t("fu.q3"),
  ] : [t("fu.q3")];
  useEffect(() => {
    const transcript = transcriptRef.current;
    if (transcript) transcript.scrollTop = transcript.scrollHeight;
  }, [messages, isTyping, open, isDesktop]);

  const quotaQuery = useQuery({
    queryKey: ["usage-followup"],
    enabled: !billing,
    queryFn: async () => {
      const res = await apiFetch(buildApiUrl("/api/usage"));
      if (!res.ok) return null;
      const data = (await res.json()) as {
        usage?: { followUp?: { remaining?: number; limit?: number } };
        monthly?: { followUp?: { remaining?: number; limit?: number } };
        canonicalPlan?: string;
      };
      const followUp =
        data.canonicalPlan === "flow" && data.monthly?.followUp
          ? data.monthly.followUp
          : data.usage?.followUp;
      return typeof followUp?.remaining === "number" && typeof followUp?.limit === "number"
        ? { remaining: followUp.remaining, limit: followUp.limit }
        : null;
    },
  });
  const quota = billing?.usageLoaded && billing.followUpQuota.reported !== false
    ? { remaining: billing.followUpQuota.remaining, limit: billing.followUpQuota.limit }
    : quotaQuery.data ?? null;

  const handleAsk = async (question: string) => {
    if (!question.trim() || typingRef.current || unavailable || quota?.remaining === 0) return;
    question = question.trim();
    typingRef.current = true;
    setError(null);

    const userMessage: Message = {
      id: Date.now().toString(),
      role: "user",
      content: question,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setIsTyping(true);

    try {
      const res = await apiFetch(buildApiUrl(`/api/comparisons/${comparisonId}/actions`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "follow-up",
          question,
        }),
      });

      const data: unknown = await res.json();
      if (
        typeof data !== "object" ||
        data === null ||
        typeof (data as Record<string, unknown>).answer !== "string" ||
        ((data as Record<string, unknown>).answer as string).length === 0
      ) {
        throw new Error("The follow-up came back in an unexpected shape. Please try again.");
      }
      const answer = data as {
        answer: string;
        citations?: unknown;
        confidence?: unknown;
        type?: unknown;
        evidence?: unknown;
        model?: unknown;
      };

      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: answer.answer,
        citations: Array.isArray(answer.citations)
          ? answer.citations.filter((item): item is string => typeof item === "string")
          : undefined,
        confidence: typeof answer.confidence === "number" ? answer.confidence : undefined,
        type:
          answer.type === "grounded" || answer.type === "inference" || answer.type === "insufficient"
            ? answer.type
            : undefined,
        evidence: Array.isArray(answer.evidence) ? answer.evidence.filter((item): item is FollowUpEvidence =>
          typeof item === "object" && item !== null &&
          typeof item.id === "string" && typeof item.label === "string" && typeof item.value === "string" &&
          typeof item.confidence === "number" &&
          (item.sourceTitle == null || typeof item.sourceTitle === "string") &&
          (item.sourceUrl == null || typeof item.sourceUrl === "string")
        ) : undefined,
        model: typeof answer.model === "string" ? answer.model : undefined,
      };
      setMessages((prev) => [...prev, assistantMessage]);
      if (billing) void billing.refreshUsage();
      else void quotaQuery.refetch();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : t("fu.error");
      setError(msg);
      setInput(question);
      toast.error(t("fu.errorToast"), { description: msg });
    } finally {
      typingRef.current = false;
      setIsTyping(false);
    }
  };

  const blocked = unavailable || isTyping || quota?.remaining === 0;
  const panel = (
    <section id="follow-up-section" aria-label={t("fu.title")} className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-[#111] text-[#fdfbf7]">
      <header className="shrink-0 border-b border-white/10 p-4 pr-12">
        <h2 className="flex items-center gap-2 font-serif text-xl"><Sparkles className="h-4 w-4 shrink-0 text-orange-400" />{t("fu.title")}</h2>
        {result && <p className="mt-2 break-words text-sm text-white/70">{result.entities.a.name} vs {result.entities.b.name}</p>}
        <p className="mt-2 text-xs leading-relaxed text-white/60">{t("fu.lede")}</p>
      </header>
      <div ref={transcriptRef} role="log" aria-label={t("fu.conversation")} aria-live="polite" aria-busy={isTyping} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 [overflow-wrap:anywhere]">
        {unavailable ? <p className="text-sm leading-relaxed text-amber-200">{t("fu.unavailable")}</p> : messages.length === 0 && (
          <div className="space-y-2">
            <p className="mb-3 text-xs text-white/60">{t("fu.suggested")}</p>
            {suggestions.map(question => <button key={question} type="button" disabled={blocked} onClick={() => void handleAsk(question)} className="min-h-11 w-full rounded-lg border border-white/15 px-3 py-3 text-left text-sm text-white/80 hover:border-orange-400/50 hover:bg-orange-500/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400 disabled:opacity-50">{question}</button>)}
          </div>
        )}
        {messages.map(msg => <article key={msg.id} className={msg.role === "user" ? "ml-6 rounded-lg bg-white/[0.07] p-3" : "space-y-3 border-b border-white/10 pb-4"}>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</p>
          {msg.role === "assistant" && <>
            <div className="flex flex-wrap gap-2 text-xs text-white/60">
              {msg.type && <span className={msg.type === "grounded" ? "text-emerald-300" : "text-amber-200"}>{t(msg.type === "grounded" ? "fu.grounded" : msg.type === "inference" ? "fu.inference" : "fu.insufficient")}</span>}
              {typeof msg.confidence === "number" && <span>{t("fu.confidence", { value: Math.round(msg.confidence * 100) })}</span>}
              {!!msg.citations?.length && <span>{t("fu.citations")}: {msg.citations.join(", ")}</span>}
            </div>
            {!!msg.evidence?.length && <details className="rounded-lg border border-white/10 p-3">
              <summary className="min-h-8 cursor-pointer text-xs text-orange-300">{t("fu.evidence")} ({msg.evidence.length})</summary>
              <div className="mt-2 space-y-3">{msg.evidence.map(item => <div key={item.id} className="space-y-1 text-xs leading-relaxed text-white/70">
                <p className="font-medium text-white/90">{item.label}</p><p>{item.value}</p>
                {item.sourceUrl && <a href={safeHref(item.sourceUrl)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-8 items-center text-orange-300 underline underline-offset-4">{item.sourceTitle || item.sourceUrl}</a>}
              </div>)}</div>
            </details>}
          </>}
        </article>)}
        {isTyping && <p role="status" className="flex items-center gap-2 text-xs text-white/70"><Loader2 className="h-4 w-4 animate-spin text-orange-400" />{t("fu.synthesizing")}</p>}
        {error && <p role="alert" className="flex items-start gap-2 rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>}
      </div>
      <form className="shrink-0 space-y-2 border-t border-white/10 bg-[#111] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" onSubmit={event => { event.preventDefault(); void handleAsk(input); }}>
        {quota?.remaining === 0 && !billing?.isPaid ? (
          <UpgradeGateOverlay
            compact
            feature="followUp"
            title="Free preview turn used"
            description="Upgrade to Pulse (3-day free trial) for 30 cited follow-up Q&As per day."
            ctaLabel="Unlock Follow-ups"
            onUpgrade={(feature, recommendedPlan) =>
              billing?.openUpgradeDrawer({ feature, recommendedPlan })
            }
          />
        ) : (
          <>
            <div className="flex items-end gap-2 rounded-lg border border-white/20 p-2 focus-within:border-orange-400">
              <textarea aria-label={t("fu.placeholder")} placeholder={t("fu.placeholder")} value={input} onChange={event => setInput(event.target.value)} rows={2} maxLength={2000} disabled={blocked}
                onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void handleAsk(input); } }}
                className="max-h-32 min-h-12 w-full resize-y bg-transparent p-1 text-base leading-relaxed outline-none placeholder:text-white/60 disabled:opacity-50" />
              <button type="submit" aria-label={t("fu.sendAria")} disabled={blocked || !input.trim()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-orange-400 text-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40"><Send className="h-4 w-4" /></button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] leading-relaxed text-white/60">{quota?.remaining === 0 ? t("fu.exhausted") : t("fu.disclaimer")}{quota && ` ${t("fu.quota", { remaining: quota.remaining, limit: quota.limit })}`}</p>
              {quota && (
                <div aria-hidden="true" className="h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-400 transition-[width] duration-500 ease-out motion-reduce:transition-none"
                    style={{ width: `${Math.min(100, Math.max(0, (quota.remaining / Math.max(1, quota.limit)) * 100))}%` }}
                  />
                </div>
              )}
            </div>
          </>
        )}
      </form>
    </section>
  );

  if (desktopHost === undefined) return <div className="mt-8 h-[640px]">{panel}</div>;
  if (isDesktop && desktopHost) return createPortal(<div className="h-[min(640px,calc(100dvh-24rem))] min-h-[400px]">{panel}</div>, desktopHost);
  return <Sheet open={open} onOpenChange={onOpenChange}>
    {isDesktop && <SheetTrigger asChild><button id="follow-up-trigger" type="button" className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-orange-400/30 bg-orange-500/10 px-4 py-3 text-sm font-medium text-orange-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400"><Sparkles className="h-4 w-4" />{t("fu.open")}</button></SheetTrigger>}
    <SheetContent onCloseAutoFocus={event => { const trigger = document.getElementById("follow-up-trigger"); if (trigger) { event.preventDefault(); trigger.focus(); } }} side="bottom" style={{ bottom: keyboardInset, height: `min(90dvh, calc(100dvh - ${keyboardInset}px))` }} className="data-[state=open]:duration-200 data-[state=closed]:duration-150 motion-reduce:animate-none flex min-h-0 flex-col rounded-t-2xl border-white/10 bg-[#111] p-0 [&>button]:flex [&>button]:h-11 [&>button]:w-11 [&>button]:items-center [&>button]:justify-center [&>button]:right-2 [&>button]:top-2">
      <SheetTitle className="sr-only">{t("fu.title")}</SheetTitle>
      <SheetDescription className="sr-only">{t("fu.lede")}</SheetDescription>
      {panel}
    </SheetContent>
  </Sheet>;
};
