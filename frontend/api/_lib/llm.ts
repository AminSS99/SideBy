import { buildAzureChatCompletionsUrl, isAzureOpenAIConfigured } from "./providers/azure.js";
import { checkGlobalDailyBudget, configuredQuota } from "./rate-limit.js";
import { scrubProviderError } from "./sanitize.js";
import { logger } from "./log.js";

/** Gemini is deliberately tiny: pinned model with low thinking, hard daily call cap, short outputs. */
const GEMINI_DEFAULT_MODEL = "gemini-4-hydrogen";
const DEFAULT_LLM_TIMEOUT_MS = 30_000;

function composeSignal(signal?: AbortSignal, timeoutMs = DEFAULT_LLM_TIMEOUT_MS): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
}

type LLMProvider = "openai" | "azure" | "anthropic" | "gemini" | "deepseek";

type LLMMessage = { role: "system" | "user" | "assistant"; content: string };

type LLMResponse = {
  content: string;
  model: string;
  provider: LLMProvider;
};

const isKeyConfigured = (key?: string) => {
  return Boolean(key && key.trim() !== "" && key !== "sk-placeholder");
};

const detectProvider = (): LLMProvider | null => {
  const preferred = process.env.AI_PRIMARY_PROVIDER?.trim().toLowerCase();
  if (preferred === "azure" && isAzureOpenAIConfigured()) return "azure";
  if (preferred === "deepseek" && isKeyConfigured(process.env.DEEPSEEK_API_KEY)) return "deepseek";
  if (preferred === "openai" && isKeyConfigured(process.env.OPENAI_API_KEY)) return "openai";

  if (isKeyConfigured(process.env.OPENAI_API_KEY)) return "openai";
  if (isAzureOpenAIConfigured()) return "azure";
  if (isKeyConfigured(process.env.ANTHROPIC_API_KEY)) return "anthropic";
  if (isKeyConfigured(process.env.DEEPSEEK_API_KEY)) return "deepseek";
  if (isKeyConfigured(process.env.GEMINI_API_KEY)) return "gemini";
  return null;
};

const isProviderConfigured = (provider: LLMProvider): boolean => {
  if (provider === "azure") return isAzureOpenAIConfigured();
  if (provider === "openai") return isKeyConfigured(process.env.OPENAI_API_KEY);
  if (provider === "anthropic") return isKeyConfigured(process.env.ANTHROPIC_API_KEY);
  if (provider === "gemini") return isKeyConfigured(process.env.GEMINI_API_KEY);
  if (provider === "deepseek") return isKeyConfigured(process.env.DEEPSEEK_API_KEY);
  return false;
};

const resolveProviderAndModel = (
  modelId?: string,
): { provider: LLMProvider; modelOverride?: string } | null => {
  if (modelId && modelId !== "auto") {
    const colonIdx = modelId.indexOf(":");
    if (colonIdx > 0) {
      const requestedProvider = modelId.slice(0, colonIdx).trim().toLowerCase() as LLMProvider;
      const requestedModel = modelId.slice(colonIdx + 1).trim();
      if (
        (requestedProvider === "openai" ||
          requestedProvider === "azure" ||
          requestedProvider === "anthropic" ||
          requestedProvider === "gemini" ||
          requestedProvider === "deepseek") &&
        isProviderConfigured(requestedProvider)
      ) {
        return {
          provider: requestedProvider,
          modelOverride: requestedModel || undefined,
        };
      }
    }
  }
  const fallback = detectProvider();
  return fallback ? { provider: fallback } : null;
};

const callOpenAI = async (messages: LLMMessage[], modelOverride?: string, signal?: AbortSignal): Promise<string> => {
  const key = process.env.OPENAI_API_KEY!;
  const url = process.env.OPENAI_API_URL || "https://api.openai.com/v1/chat/completions";
  const model = modelOverride || process.env.OPENAI_MODEL || "gpt-4o-mini";

  const response = await fetch(url, {
    method: "POST",
    signal: composeSignal(signal),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.3,
      max_tokens: 4000,
      response_format: { type: "json_object" },
    }),
  });

  if (!response.ok) {
    throw new Error(`OpenAI error: ${response.status} ${scrubProviderError(await response.text().catch(() => ""))}`);
  }

  const data = (await response.json()) as {
    choices: Array<{ message: { content: string } }>;
  };
  return data.choices[0].message.content;
};

const callAzureOpenAI = async (messages: LLMMessage[], modelOverride?: string, signal?: AbortSignal): Promise<string> => {
  const key = process.env.AZURE_OPENAI_API_KEY!.trim();
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT!.trim();
  const model = (modelOverride || process.env.AZURE_OPENAI_DEPLOYMENT || "gpt-4o-mini").trim();
  const url = buildAzureChatCompletionsUrl(endpoint, model);

  const response = await fetch(url, {
    method: "POST",
    signal: composeSignal(signal),
    headers: {
      "Content-Type": "application/json",
      "api-key": key,
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.3,
      max_tokens: 4000,
      response_format: { type: "json_object" },
    }),
  });

  if (!response.ok) {
    throw new Error(`Azure OpenAI error: ${response.status} ${scrubProviderError(await response.text().catch(() => ""))}`);
  }

  const data = (await response.json()) as {
    choices: Array<{ message: { content: string } }>;
  };
  return data.choices[0]?.message?.content || "";
};

const callAnthropic = async (messages: LLMMessage[], modelOverride?: string, signal?: AbortSignal): Promise<string> => {
  const key = process.env.ANTHROPIC_API_KEY!;
  const url = process.env.ANTHROPIC_API_URL || "https://api.anthropic.com/v1/messages";
  const model = modelOverride || process.env.ANTHROPIC_MODEL || "claude-3-5-haiku-latest";

  const systemMsg = messages.find((m) => m.role === "system");
  const userMsgs = messages.filter((m) => m.role !== "system");

  const response = await fetch(url, {
    method: "POST",
    signal: composeSignal(signal),
    headers: {
      "Content-Type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      system: systemMsg?.content || "",
      messages: userMsgs.map((m) => ({ role: "user", content: m.content })),
      max_tokens: 4000,
      temperature: 0.3,
    }),
  });

  if (!response.ok) {
    throw new Error(`Anthropic error: ${response.status} ${scrubProviderError(await response.text().catch(() => ""))}`);
  }

  const data = (await response.json()) as {
    content: Array<{ type: string; text: string }>;
  };
  return data.content.find((c) => c.type === "text")?.text || "";
};

const callGemini = async (messages: LLMMessage[], modelOverride?: string, signal?: AbortSignal): Promise<string> => {
  const key = process.env.GEMINI_API_KEY!;
  const model = modelOverride || process.env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL;

  // Spend guard: a small global daily cap (UTC) so a leaked key or abusive traffic cannot run up charges.
  const budget = await checkGlobalDailyBudget("gemini", configuredQuota("GEMINI_DAILY_CALL_CAP", 40));
  if (!budget.allowed) {
    throw new Error(
      budget.reason === "store_unavailable" ? "Gemini unavailable: usage counter offline." : "Gemini daily call cap reached.",
    );
  }

  const url =
    process.env.GEMINI_API_URL ||
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const systemMsg = messages.find((m) => m.role === "system");
  const userMsgs = messages.filter((m) => m.role !== "system");
  const prompt = [
    systemMsg ? `Instructions: ${systemMsg.content}\n\n` : "",
    ...userMsgs.map((m) => m.content),
  ]
    .join("\n\n")
    .slice(0, configuredQuota("GEMINI_MAX_INPUT_CHARS", 24_000));

  const response = await fetch(url, {
    method: "POST",
    // Key travels in a header, never in the URL, so it cannot leak through logs or error text.
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: Math.min(configuredQuota("GEMINI_MAX_OUTPUT_TOKENS", 1000), 2000),
        // Gemini 4 thinks by default; keep it shallow so thoughts never eat the visible answer.
        thinkingConfig: { thinkingLevel: "low" },
      },
    }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    throw new Error(`Gemini error: ${response.status}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
};

/** Asks Gemini about one image. It has its own daily cap, apart from text calls. */
export const llmLook = async (
  question: string,
  image: { mimeType: string; data: string },
  opts: { budget: string; cap: number; signal?: AbortSignal },
): Promise<string> => {
  const key = process.env.GEMINI_API_KEY;
  if (!isKeyConfigured(key)) throw new Error("GEMINI_API_KEY not configured.");
  const budget = await checkGlobalDailyBudget(opts.budget, opts.cap);
  if (!budget.allowed) throw new Error("Image inspection daily cap reached.");
  const model = process.env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL;
  const url =
    process.env.GEMINI_API_URL ||
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const ask = () => fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key! },
    body: JSON.stringify({
      contents: [{ parts: [{ text: question }, { inline_data: { mime_type: image.mimeType, data: image.data } }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 600, thinkingConfig: { thinkingLevel: "low" } },
    }),
    signal: opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(12_000)]) : AbortSignal.timeout(12_000),
  });
  let response = await ask();
  // A short throttle is worth waiting out once.
  if (response.status === 429 || response.status === 503) {
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    response = await ask();
  }
  if (!response.ok) throw new Error(`Gemini error: ${response.status}`);
  const data = (await response.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
};

const callDeepSeek = async (messages: LLMMessage[], modelOverride?: string, signal?: AbortSignal): Promise<string> => {
  const key = process.env.DEEPSEEK_API_KEY!;
  const url = process.env.DEEPSEEK_API_URL || "https://api.deepseek.com/v1/chat/completions";
  const model = modelOverride || process.env.DEEPSEEK_MODEL || "deepseek-flash";

  const response = await fetch(url, {
    method: "POST",
    signal: composeSignal(signal),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.3,
      max_tokens: 4000,
      response_format: { type: "json_object" },
    }),
  });

  if (!response.ok) {
    throw new Error(`DeepSeek error: ${response.status} ${scrubProviderError(await response.text().catch(() => ""))}`);
  }

  const data = (await response.json()) as {
    choices: Array<{ message: { content: string } }>;
  };
  return data.choices[0].message.content;
};

const openAiCompatibleConfig = (
  provider: Extract<LLMProvider, "openai" | "azure" | "deepseek">,
  modelOverride?: string,
) => {
  if (provider === "openai") {
    return {
      key: process.env.OPENAI_API_KEY!,
      url: process.env.OPENAI_API_URL || "https://api.openai.com/v1/chat/completions",
      model: modelOverride || process.env.OPENAI_MODEL || "gpt-4o-mini",
      extraHeaders: {} as Record<string, string>,
    };
  }

  if (provider === "azure") {
    const key = process.env.AZURE_OPENAI_API_KEY!.trim();
    const endpoint = process.env.AZURE_OPENAI_ENDPOINT!.trim();
    const model = (modelOverride || process.env.AZURE_OPENAI_DEPLOYMENT || "gpt-4o-mini").trim();
    return {
      key,
      url: buildAzureChatCompletionsUrl(endpoint, model),
      model,
      extraHeaders: { "api-key": key },
    };
  }

  return {
    key: process.env.DEEPSEEK_API_KEY!,
    url: process.env.DEEPSEEK_API_URL || "https://api.deepseek.com/v1/chat/completions",
    model: modelOverride || process.env.DEEPSEEK_MODEL || "deepseek-flash",
    extraHeaders: {} as Record<string, string>,
  };
};

const callOpenAICompatibleStream = async (
  provider: Extract<LLMProvider, "openai" | "azure" | "deepseek">,
  messages: LLMMessage[],
  onToken: (token: string) => void,
  modelOverride?: string,
  signal?: AbortSignal,
): Promise<string> => {
  const config = openAiCompatibleConfig(provider, modelOverride);
  const response = await fetch(config.url, {
    method: "POST",
    signal: composeSignal(signal, 45_000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.key}`,
      ...config.extraHeaders,
    },
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature: 0.3,
      max_tokens: 4000,
      stream: true,
    }),
  });

  if (!response.ok || !response.body) {
    throw new Error(`${provider} stream error: ${response.status} ${scrubProviderError(await response.text().catch(() => ""))}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullContent = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;

      try {
        const data = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const token = data.choices?.[0]?.delta?.content || "";
        if (!token) continue;
        fullContent += token;
        onToken(token);
      } catch {
        // Ignore malformed provider heartbeat chunks.
      }
    }
  }

  return fullContent;
};

const providers: Record<
  LLMProvider,
  (messages: LLMMessage[], modelOverride?: string, signal?: AbortSignal) => Promise<string>
> = {
  openai: callOpenAI,
  azure: callAzureOpenAI,
  anthropic: callAnthropic,
  gemini: callGemini,
  deepseek: callDeepSeek,
};

export const llmChat = async (
  messages: LLMMessage[],
  opts?: { modelId?: string; signal?: AbortSignal; allowFallback?: boolean },
): Promise<LLMResponse> => {
  const resolved = resolveProviderAndModel(opts?.modelId);
  if (!resolved) {
    throw new Error(
      "No LLM provider configured. Set OPENAI_API_KEY, AZURE_OPENAI_API_KEY + AZURE_OPENAI_ENDPOINT, ANTHROPIC_API_KEY, GEMINI_API_KEY, or DEEPSEEK_API_KEY.",
    );
  }

  const { provider, modelOverride } = resolved;
  const models: Record<LLMProvider, string> = {
    openai: modelOverride || process.env.OPENAI_MODEL || "gpt-4o-mini",
    azure: modelOverride || process.env.AZURE_OPENAI_DEPLOYMENT || "gpt-4o-mini",
    anthropic: modelOverride || process.env.ANTHROPIC_MODEL || "claude-3-5-haiku-latest",
    gemini: modelOverride || process.env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL,
    deepseek: modelOverride || process.env.DEEPSEEK_MODEL || "deepseek-flash",
  };

  const fallbackOrder: LLMProvider[] = [
    provider,
    ...(["deepseek", "azure", "gemini", "openai", "anthropic"] as LLMProvider[]).filter(
      (candidate) => candidate !== provider && isProviderConfigured(candidate),
    ),
  ];

  const attemptOrder =
    opts?.allowFallback === false ? [provider] : fallbackOrder;

  let lastError: unknown;
  for (let i = 0; i < attemptOrder.length; i++) {
    const candidate = attemptOrder[i];
    if (opts?.signal?.aborted) {
      throw lastError ?? new Error("LLM request aborted.");
    }
    try {
      const content = await providers[candidate](
        messages,
        i === 0 ? modelOverride : undefined,
        opts?.signal,
      );
      return {
        content,
        model: candidate === provider ? models[candidate] : {
          openai: process.env.OPENAI_MODEL || "gpt-4o-mini",
          azure: process.env.AZURE_OPENAI_DEPLOYMENT || "gpt-4o-mini",
          anthropic: process.env.ANTHROPIC_MODEL || "claude-3-5-haiku-latest",
          gemini: process.env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL,
          deepseek: process.env.DEEPSEEK_MODEL || "deepseek-flash",
        }[candidate],
        provider: candidate,
      };
    } catch (error) {
      lastError = error;
      if (i + 1 < attemptOrder.length && !opts?.signal?.aborted) {
        logger.warn("LLM provider failed; failing over to backup provider", {
          failedProvider: candidate,
          nextProvider: attemptOrder[i + 1],
          error: scrubProviderError(error instanceof Error ? error.message : String(error)),
        });
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
};

export const llmChatStream = async (
  messages: LLMMessage[],
  onToken: (token: string) => void,
  opts?: { modelId?: string; signal?: AbortSignal },
): Promise<LLMResponse> => {
  const resolved = resolveProviderAndModel(opts?.modelId);
  if (!resolved) {
    throw new Error(
      "No LLM provider configured. Set OPENAI_API_KEY, AZURE_OPENAI_API_KEY + AZURE_OPENAI_ENDPOINT, ANTHROPIC_API_KEY, GEMINI_API_KEY, or DEEPSEEK_API_KEY.",
    );
  }

  const { provider, modelOverride } = resolved;
  const models: Record<LLMProvider, string> = {
    openai: modelOverride || process.env.OPENAI_MODEL || "gpt-4o-mini",
    azure: modelOverride || process.env.AZURE_OPENAI_DEPLOYMENT || "gpt-4o-mini",
    anthropic: modelOverride || process.env.ANTHROPIC_MODEL || "claude-3-5-haiku-latest",
    gemini: modelOverride || process.env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL,
    deepseek: modelOverride || process.env.DEEPSEEK_MODEL || "deepseek-flash",
  };

  if (provider === "openai" || provider === "azure" || provider === "deepseek") {
    const content = await callOpenAICompatibleStream(provider, messages, onToken, modelOverride, opts?.signal);
    return { content, model: models[provider], provider };
  }

  const result = await llmChat(messages, opts);
  if (result.content) onToken(result.content);
  return result;
};

export const isLLMAvailable = (): boolean => detectProvider() !== null;

export type { LLMMessage, LLMResponse, LLMProvider };
