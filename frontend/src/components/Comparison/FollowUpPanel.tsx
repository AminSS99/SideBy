import React, { useState, useRef, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Sparkles, Bot, User, Loader2, AlertCircle } from "@/components/icons";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { apiFetch, ApiError } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { toast } from "sonner";
import { KeyboardSpacer } from "@/components/KeyboardSpacer";
import { AiPrompt } from "@/components/kokonutui/ai-prompt";
import type { FollowUpEvidence } from "./types";
import { safeHref } from "@/lib/safe-url";
import { useT, type MessageKey } from "@/i18n";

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

interface SelectableModelOption {
  id: string;
  label: string;
  provider?: string;
  badge?: string;
}

const DEFAULT_MODEL_OPTIONS: SelectableModelOption[] = [
  { id: "auto", label: "Auto (Best Available)" },
];

const suggestedQuestionKeys: MessageKey[] = ["fu.q1", "fu.q2", "fu.q3"];

interface FollowUpPanelProps {
  comparisonId: string;
}

export const FollowUpPanel = ({ comparisonId }: FollowUpPanelProps) => {
  const t = useT();
  const suggestedQuestions = suggestedQuestionKeys.map((key) => t(key));
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [selectedModelId, setSelectedModelId] = useState("auto");
  const [isTyping, setIsTyping] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const modelsQuery = useQuery({
    queryKey: ["ai-selectable-models"],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      try {
        const res = await apiFetch(buildApiUrl("/api/chat?models=1"));
        if (!res.ok) return DEFAULT_MODEL_OPTIONS;
        const data = (await res.json()) as { models?: SelectableModelOption[] };
        return Array.isArray(data.models) && data.models.length > 0
          ? data.models
          : DEFAULT_MODEL_OPTIONS;
      } catch {
        return DEFAULT_MODEL_OPTIONS;
      }
    },
  });
  const modelOptions = modelsQuery.data ?? DEFAULT_MODEL_OPTIONS;

  const containerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  // Synchronous duplicate lock: state alone can't stop a fast double submit.
  const typingRef = useRef(false);

  // Remaining allowance comes from the live usage contract (shared cache),
  // never a hardcoded plan number. Failure keeps the generic allowance note.
  const quotaQuery = useQuery({
    queryKey: ["usage-followup"],
    queryFn: async () => {
      const res = await apiFetch(buildApiUrl("/api/usage"));
      if (!res.ok) return null;
      const data = (await res.json()) as {
        usage?: { followUp?: { remaining?: number; limit?: number } };
      };
      const followUp = data.usage?.followUp;
      return typeof followUp?.remaining === "number" && typeof followUp?.limit === "number"
        ? { remaining: followUp.remaining, limit: followUp.limit }
        : null;
    },
  });
  const quota = quotaQuery.data ?? null;

  useGSAP(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const tl = gsap.timeline({ defaults: { clearProps: "transform,opacity" } });
    tl.from(".fu-header", { y: -20, opacity: 0, duration: 0.8, ease: "power3.out" })
      .from(".fu-suggestion", { y: 20, opacity: 0, stagger: 0.1, duration: 0.6, ease: "power2.out" }, "-=0.6")
      .from(".fu-input", { y: 20, opacity: 0, duration: 0.8, ease: "power3.out" }, "-=0.4");
  }, { scope: containerRef });

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping]);

  const handleAsk = async (question: string) => {
    if (!question.trim() || typingRef.current) return;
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
          ...(selectedModelId && selectedModelId !== "auto" ? { modelId: selectedModelId } : {}),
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
        evidence: Array.isArray(answer.evidence) ? (answer.evidence as FollowUpEvidence[]) : undefined,
        model: typeof answer.model === "string" ? answer.model : undefined,
      };
      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : t("fu.error");
      setError(msg);
      toast.error(t("fu.errorToast"), { description: msg });
    } finally {
      typingRef.current = false;
      setIsTyping(false);
    }
  };

  return (
    <div ref={containerRef} className="mt-12 rounded-sm border border-[#2a2a2a] bg-[#111] p-6 sm:p-8">
      <div className="fu-header mb-8 flex flex-wrap items-start justify-between gap-4 border-b border-[#2a2a2a] pb-6">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-orange-500" />
            <p className="text-[10px] font-bold uppercase tracking-widest text-orange-500">
              {t("fu.kicker")}
            </p>
          </div>
          <h3 className="mt-2 font-serif text-2xl text-[#fdfbf7]">
            {t("fu.title")}
          </h3>
          <p className="mt-2 text-sm text-[#fdfbf7]/50">
            {t("fu.lede")}
          </p>
        </div>

        <div className="flex w-full shrink-0 flex-col gap-1 sm:w-auto">
          <label
            htmlFor={`followup-model-${comparisonId}`}
            className="text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/40"
          >
            AI Model
          </label>
          <select
            id={`followup-model-${comparisonId}`}
            value={selectedModelId}
            onChange={(e) => setSelectedModelId(e.target.value)}
            disabled={isTyping}
            aria-label="AI Model"
            className="min-h-10 w-full max-w-full rounded-sm border border-[#2a2a2a] bg-[#0c0b0a] px-3 py-1.5 text-xs text-[#fdfbf7] focus:border-orange-500 focus:outline-none sm:w-56"
          >
            {modelOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {messages.length > 0 && (
        <div className="mb-8 max-h-[400px] space-y-6 overflow-y-auto pr-2 scroll-smooth">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-4 ${
                msg.role === "assistant" ? "flex-row" : "flex-row-reverse"
              }`}
            >
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border ${
                  msg.role === "assistant"
                    ? "bg-orange-500/10 text-orange-400 border-orange-500/20"
                    : "bg-[#222] text-[#fdfbf7]/80 border-[#444]"
                }`}
              >
                {msg.role === "assistant" ? (
                  <Bot className="h-4 w-4" />
                ) : (
                  <User className="h-4 w-4" />
                )}
              </div>
              <div
                className={`max-w-[85%] rounded-sm p-4 border ${
                  msg.role === "assistant"
                    ? "bg-[#0c0b0a] border-[#333] text-[#fdfbf7]/90"
                    : "bg-[#1a1a1a] border-[#444] text-[#fdfbf7]"
                }`}
              >
                <p className="text-sm leading-relaxed font-serif">{msg.content}</p>
                {msg.role === "assistant" && msg.type && (
                  <>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest ${
                        msg.type === "grounded"
                          ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-400"
                          : msg.type === "inference"
                            ? "border-amber-500/20 bg-amber-500/10 text-amber-400"
                            : "border-red-500/20 bg-red-500/10 text-red-400"
                      }`}>
                        {msg.type === "grounded" ? "Source-backed" : msg.type === "inference" ? "Inference" : "Insufficient data"}
                      </span>
                      {typeof msg.confidence === "number" && (
                        <span className="text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/30">
                          {Math.round(msg.confidence * 100)}% confidence
                        </span>
                      )}
                      {msg.citations && msg.citations.length > 0 && (
                        <span className="text-[9px] font-bold uppercase tracking-widest text-[#fdfbf7]/30">
                          Citations: {msg.citations.join(", ")}
                        </span>
                      )}
                      {msg.model && (
                        <span className="rounded-sm border border-[#2a2a2a] bg-[#161513] px-1.5 py-0.5 font-mono text-[9px] text-[#fdfbf7]/45">
                          {msg.model}
                        </span>
                      )}
                    </div>

                    {msg.evidence && msg.evidence.length > 0 && (
                      <div className="mt-4 space-y-2 border-t border-[#2a2a2a] pt-3">
                        <p className="text-[9px] font-bold uppercase tracking-widest text-orange-400/70">
                          {t("fu.evidence")}
                        </p>
                        {msg.evidence.map((item) => (
                          <div
                            key={item.id}
                            className="rounded-sm border border-orange-500/20 bg-orange-500/10 p-3"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <p className="truncate text-[10px] font-bold uppercase tracking-widest text-orange-300">
                                {item.label}
                              </p>
                              <span className="shrink-0 font-mono text-[10px] text-[#fdfbf7]/40">
                                {Math.round(item.confidence * 100)}%
                              </span>
                            </div>
                            <p className="mt-2 text-xs leading-relaxed text-[#fdfbf7]/70">
                              {item.value}
                            </p>
                            {safeHref(item.sourceUrl) && (
                              <a
                                href={safeHref(item.sourceUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-2 inline-flex text-[10px] uppercase tracking-widest text-orange-300/70 hover:text-orange-300"
                              >
                                {item.sourceTitle || item.sourceUrl}
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
          {isTyping && (
            <div className="flex gap-4">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-orange-500/10 text-orange-400 border border-orange-500/20">
                <Sparkles className="h-3 w-3 animate-pulse" />
              </div>
              <div className="flex items-center rounded-sm bg-[#0c0b0a] border border-[#333] px-4 py-3">
                <Loader2 className="h-3 w-3 animate-spin text-orange-400" />
                <span className="ml-2 text-[10px] font-bold uppercase tracking-widest text-[#fdfbf7]/40">{t("fu.synthesizing")}</span>
              </div>
            </div>
          )}
          {error && (
            <div className="flex gap-4">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-red-500/10 text-red-400 border border-red-500/20">
                <AlertCircle className="h-4 w-4" />
              </div>
              <div className="max-w-[85%] rounded-sm p-4 border border-red-500/20 bg-red-500/5 text-red-300 text-sm">
                {error}
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
      )}

      <KeyboardSpacer />

      <AiPrompt
        className="fu-input"
        value={input}
        onChange={setInput}
        onSubmit={(question) => void handleAsk(question)}
        placeholder={t("fu.placeholder")}
        submitAriaLabel={t("fu.sendAria")}
        suggestions={messages.length === 0 ? suggestedQuestions : undefined}
        suggestionsLabel={t("fu.suggested")}
        suggestionClassName="fu-suggestion"
        isLoading={isTyping}
        footerNote={
          <>
            {t("fu.disclaimer")}
            {quota ? ` ${t("fu.quota", { remaining: quota.remaining, limit: quota.limit })}` : ""}
          </>
        }
      />
    </div>
  );
};
