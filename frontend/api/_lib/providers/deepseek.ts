/**
 * DeepSeek AI Provider Adapter
 */
import { z } from "zod";
import type { AIProvider, GenerateOptions, GenerateResult } from "../ai-adapter.js";
import { estimateCost, estimateTokens, validateWithRepair, withOutputContract } from "../ai-adapter.js";
import { scrubProviderError } from "../sanitize.js";

export class DeepSeekAdapter implements AIProvider {
  name = "deepseek";

  async generateObject<T>(
    messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
    schema: z.ZodType<T>,
    options?: GenerateOptions,
  ): Promise<GenerateResult<T>> {
    const textResult = await this.generateText(withOutputContract(messages, schema), {
      ...options,
      responseFormat: "json",
    });

    const data = await validateWithRepair(textResult.raw, schema, this, options?.model, options, repair => {
      textResult.inputTokens += repair.inputTokens;
      textResult.outputTokens += repair.outputTokens;
      textResult.estimatedCost += repair.estimatedCost;
      textResult.latencyMs += repair.latencyMs;
    });

    return {
      ...textResult,
      data,
    };
  }

  async generateText(
    messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
    options?: GenerateOptions,
  ): Promise<GenerateResult<string>> {
    const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
    if (!apiKey || apiKey === "sk-placeholder") {
      throw new Error("DeepSeek API key not configured.");
    }
    const apiUrl = process.env.DEEPSEEK_API_URL || "https://api.deepseek.com/v1/chat/completions";
    const model = options?.model || process.env.DEEPSEEK_MODEL?.trim() || "deepseek-flash";
    const startTime = Date.now();

    const inputText = messages.map((m) => m.content).join("\n");
    const inputTokens = estimateTokens(inputText);

    const controller = new AbortController();
    const timeout = options?.timeoutMs || 60000;
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      await options?.beforeRequest?.();
      const response = await fetch(apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: options?.temperature ?? 0.3,
          max_tokens: options?.maxTokens ?? 4000,
          response_format: options?.responseFormat === "json" ? { type: "json_object" } : undefined,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new Error(`DeepSeek error ${response.status}: ${scrubProviderError(text)}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
        usage?: { prompt_tokens: number; completion_tokens: number };
        model?: string;
      };

      const raw = data.choices[0]?.message?.content || "";
      const latencyMs = Date.now() - startTime;
      const outputTokens = data.usage?.completion_tokens || estimateTokens(raw);
      const actualInputTokens = data.usage?.prompt_tokens || inputTokens;

      const result: GenerateResult<string> = {
        data: raw,
        raw,
        model: data.model || model,
        provider: this.name,
        inputTokens: actualInputTokens,
        outputTokens,
        latencyMs,
        estimatedCost: estimateCost(actualInputTokens, outputTokens, model),
      };
      await options?.onResponse?.(result);
      return result;
    } catch (error) {
      clearTimeout(timeoutId);
      throw error;
    }
  }

  estimateCost(inputTokens: number, outputTokens: number, model: string): number {
    return estimateCost(inputTokens, outputTokens, model);
  }

  async healthCheck(): Promise<{ ok: boolean; latencyMs: number }> {
    const start = Date.now();
    try {
      await this.generateText(
        [{ role: "user", content: "Say 'ok'" }],
        { maxTokens: 10, timeoutMs: 10000 },
      );
      return { ok: true, latencyMs: Date.now() - start };
    } catch {
      return { ok: false, latencyMs: Date.now() - start };
    }
  }
}
