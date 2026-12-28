/**
 * Gemini AI Provider Adapter
 * Pinned model with low thinking, hard global daily call cap, header-only key
 * transmission, and strict timeout so calls never hang or leak secrets.
 */
import { z } from "zod";
import type { AIProvider, GenerateOptions, GenerateResult } from "../ai-adapter.js";
import { estimateCost, estimateTokens, validateWithRepair, withOutputContract } from "../ai-adapter.js";
import { scrubProviderError } from "../sanitize.js";

const DEFAULT_MODEL = "gemini-4-hydrogen";

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== "sk-placeholder");
}

export class GeminiAdapter implements AIProvider {
  name = "gemini";

  private assertConfigured(): { apiKey: string; model: string } {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === "sk-placeholder") {
      throw new Error("Gemini API key not configured.");
    }
    return {
      apiKey,
      model: process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL,
    };
  }

  async generateObject<T>(
    messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
    schema: z.ZodType<T>,
    options?: GenerateOptions,
  ): Promise<GenerateResult<T>> {
    this.assertConfigured();
    const textResult = await this.generateText(withOutputContract(messages, schema), {
      ...options,
      responseFormat: "json",
    });

    const data = await validateWithRepair(textResult.raw, schema, this, options?.model, options, (repair) => {
      textResult.inputTokens += repair.inputTokens;
      textResult.outputTokens += repair.outputTokens;
      textResult.estimatedCost += repair.estimatedCost;
      textResult.latencyMs += repair.latencyMs;
    });

    return { ...textResult, data };
  }

  async generateText(
    messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
    options?: GenerateOptions,
  ): Promise<GenerateResult<string>> {
    const { apiKey, model: defaultModel } = this.assertConfigured();
    const model = options?.model || defaultModel;

    const { checkGlobalDailyBudget, configuredQuota } = await import("../rate-limit.js");
    const budget = await checkGlobalDailyBudget("gemini", configuredQuota("GEMINI_DAILY_CALL_CAP", 40));
    if (!budget.allowed) {
      throw new Error(
        budget.reason === "store_unavailable"
          ? "Gemini unavailable: usage counter offline."
          : "Gemini daily call cap reached.",
      );
    }

    const url =
      process.env.GEMINI_API_URL ||
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const systemMsgs = messages.filter((m) => m.role === "system");
    const userMsgs = messages.filter((m) => m.role !== "system");
    const maxInputChars = configuredQuota("GEMINI_MAX_INPUT_CHARS", 24_000);
    const prompt = [
      systemMsgs.length > 0 ? `Instructions: ${systemMsgs.map((m) => m.content).join("\n\n")}\n\n` : "",
      ...userMsgs.map((m) => m.content),
    ]
      .join("\n\n")
      .slice(0, maxInputChars);

    const inputTokens = estimateTokens(prompt);
    const startTime = Date.now();
    const timeout = Math.min(options?.timeoutMs || 25_000, 30_000);

    await options?.beforeRequest?.();
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: options?.temperature ?? 0.3,
          maxOutputTokens: Math.min(options?.maxTokens ?? configuredQuota("GEMINI_MAX_OUTPUT_TOKENS", 1200), 2000),
          thinkingConfig: { thinkingLevel: "low" },
          ...(options?.responseFormat === "json" ? { responseMimeType: "application/json" } : {}),
        },
      }),
      signal: AbortSignal.timeout(timeout),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`Gemini error ${response.status}: ${scrubProviderError(text)}`);
    }

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };

    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const latencyMs = Date.now() - startTime;
    const actualInputTokens = data.usageMetadata?.promptTokenCount || inputTokens;
    const outputTokens = data.usageMetadata?.candidatesTokenCount || estimateTokens(raw);

    const result: GenerateResult<string> = {
      data: raw,
      raw,
      model,
      provider: this.name,
      inputTokens: actualInputTokens,
      outputTokens,
      latencyMs,
      estimatedCost: estimateCost(actualInputTokens, outputTokens, model),
    };
    await options?.onResponse?.(result);
    return result;
  }

  estimateCost(inputTokens: number, outputTokens: number, model: string): number {
    return estimateCost(inputTokens, outputTokens, model);
  }

  async healthCheck(): Promise<{ ok: boolean; latencyMs: number }> {
    const start = Date.now();
    try {
      await this.generateText(
        [{ role: "user", content: "Say 'ok'" }],
        { maxTokens: 16, timeoutMs: 10_000 },
      );
      return { ok: true, latencyMs: Date.now() - start };
    } catch {
      return { ok: false, latencyMs: Date.now() - start };
    }
  }
}
