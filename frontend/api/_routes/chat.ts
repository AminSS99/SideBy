import { sendJson } from "../_lib/sideby.js";
import { isAuthEnabled, requireAuth } from "../_lib/auth.js";
import { llmChat, llmChatStream, type LLMMessage } from "../_lib/llm.js";
import { listSelectableModels } from "../_lib/providers/index.js";
import { logger } from "../_lib/log.js";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createDbClient } from "../../src/db/index.js";
import {
  assertKnowledgeScopeAccess,
  formatKnowledgeContext,
  KnowledgeApiError,
  searchKnowledgeChunks,
} from "../_lib/knowledge.js";
import { loadComparisonDigests, searchComparisonLibrary } from "../_lib/library-search.js";
import { embedText } from "../_lib/embeddings.js";
import { captureServerEvent } from "../_lib/analytics.js";
import { sanitizeLlmText } from "../_lib/sanitize.js";
import { sendAtCapacityResponse, sendGlobalBudgetResponse, withRateLimit } from "../_lib/route-guard.js";
import { checkGlobalDailyBudget, getGlobalChatDailyCap } from "../_lib/rate-limit.js";
import { z } from "zod";

export const config = {
  runtime: "nodejs",
  maxDuration: 60,
  api: {
    bodyParser: {
      sizeLimit: "1mb",
    },
  },
};

const ChatBodySchema = z.object({
  messages: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().trim().min(1).max(8000),
  })).min(1).max(40),
  workspaceId: z.string().uuid().optional(),
  projectId: z.string().uuid().nullable().optional(),
  documentIds: z.array(z.string().uuid()).max(25).optional(),
  stream: z.boolean().optional(),
  modelId: z.string().trim().max(120).optional(),
});

function wantsStream(request: VercelRequest, body: z.infer<typeof ChatBodySchema>) {
  const accept = request.headers.accept;
  const acceptHeader = Array.isArray(accept) ? accept.join(",") : accept || "";
  return body.stream === true || acceptHeader.includes("text/event-stream");
}

function extractAnswerContent(content: string) {
  try {
    const parsed = JSON.parse(content) as { answer?: unknown };
    if (parsed && typeof parsed === "object" && typeof parsed.answer === "string") {
      return sanitizeLlmText(parsed.answer, 8000);
    }
    return sanitizeLlmText(JSON.stringify(parsed, null, 2), 8000);
  } catch {
    return sanitizeLlmText(content, 8000);
  }
}

function writeSse(response: VercelResponse, event: string, data: unknown) {
  response.write(`event: ${event}\n`);
  response.write(`data: ${JSON.stringify(data)}\n\n`);
}

/** App-owned client-facing texts (auth, CSRF, burst limit) that may be echoed. */
const CLIENT_SAFE_CHAT_MESSAGES = new Set([
  "Authentication required.",
  "Too many requests. Please slow down.",
  "Invalid request origin.",
  "Cross-site request blocked.",
  "CSRF token missing or invalid.",
]);

/** Generic, translated texts per status for every other error. */
const GENERIC_CHAT_MESSAGES: Record<number, string> = {
  400: "Invalid request.",
  401: "Authentication required.",
  403: "You don't have access to this in the current workspace.",
  404: "That record no longer exists or isn't shared with you.",
  408: "The request timed out. Check your connection and try again.",
  429: "Too many requests. Please slow down.",
};

/**
 * The message a chat client may see for an error that carries a status. Only
 * app-owned texts are echoed; provider, driver or other internal text never
 * reaches the client (it is logged server-side instead).
 */
export function clientSafeChatError(status: number, error: unknown): string {
  if (status >= 500) return "Chat request failed.";
  if (error instanceof KnowledgeApiError) return error.message;
  if (error instanceof Error && CLIENT_SAFE_CHAT_MESSAGES.has(error.message)) return error.message;
  return GENERIC_CHAT_MESSAGES[status] ?? "Invalid request.";
}

/** Only real HTTP error codes are sent; anything else is a server failure. */
function toErrorStatus(status: unknown): number {
  return typeof status === "number" && Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500;
}

export default async function handler(
  request: VercelRequest,
  response: VercelResponse,
) {
  if (request.method !== "GET" && request.method !== "POST") {
    return sendJson(response, { error: "Method not allowed" }, 405);
  }

  let auth: Awaited<ReturnType<typeof requireAuth>> | null = null;
  if (isAuthEnabled()) {
    try {
      auth = await requireAuth(request);
    } catch (error) {
      const status = toErrorStatus(
        error instanceof Error && "statusCode" in error
          ? (error as Error & { statusCode: unknown }).statusCode
          : 401,
      );
      return sendJson(
        response,
        { error: status < 500 ? clientSafeChatError(status, error) : "Authentication required." },
        status,
      );
    }
  }

  if (request.method === "GET") {
    return sendJson(
      response,
      {
        models: listSelectableModels().map(({ id, label, badge }) => ({
          id,
          label,
          ...(badge ? { badge } : {}),
        })),
      },
      200,
    );
  }

  try {
    return await runRateLimitedChat(request, response, auth);
  } catch (error) {
    // Admission errors thrown by withRateLimit (outside the turn's own try).
    // A counter-store outage is answered as 503 AT_CAPACITY inside the
    // wrapper; other expected statuses are answered here; only genuine bugs
    // without a status reach the catch-all and Sentry.
    const status = error instanceof Error && "statusCode" in error
      ? (error as Error & { statusCode: unknown }).statusCode
      : undefined;
    if (typeof status !== "number") throw error;
    if (status === 503) return sendAtCapacityResponse(response, Date.now() + 30_000);
    const errorStatus = toErrorStatus(status);
    return sendJson(response, { error: clientSafeChatError(errorStatus, error) }, errorStatus);
  }
}

function runRateLimitedChat(
  request: VercelRequest,
  response: VercelResponse,
  auth: Awaited<ReturnType<typeof requireAuth>> | null,
) {
  return withRateLimit(request, response, "chat", async () => {
    try {
      const body = ChatBodySchema.parse(request.body || {});

      // Every chat turn is a paid LLM call: cap total turns across all users.
      const globalBudget = await checkGlobalDailyBudget("chat", getGlobalChatDailyCap());
      if (!globalBudget.allowed) {
        return sendGlobalBudgetResponse(response, globalBudget);
      }

      const selectedDocumentIds = Array.isArray(body.documentIds)
        ? body.documentIds.filter((id): id is string => typeof id === "string" && id.length > 0)
        : [];
      const latestUserMessage = [...body.messages]
        .reverse()
        .find((message) => message.role === "user")
        ?.content.trim();
      let retrievedContext = "";
      let retrievalCount = 0;
      let selectedKnowledgeButNoContext = false;
      let libraryContext = "";

      if (selectedDocumentIds.length > 0) {
        if (!auth?.userId) {
          return sendJson(response, { error: "Authentication required for knowledge chat." }, 401);
        }
        if (!body.workspaceId) {
          return sendJson(response, { error: "workspaceId is required when documents are selected." }, 400);
        }
      }

      const sharedDb =
        selectedDocumentIds.length > 0 || (auth?.userId && latestUserMessage)
          ? createDbClient()
          : null;

      // Enforce workspace/project access BEFORE spending any embedding API calls
      // or kicking off library retrieval.
      if (selectedDocumentIds.length > 0 && auth?.userId && body.workspaceId && sharedDb && latestUserMessage) {
        await assertKnowledgeScopeAccess(sharedDb, auth.userId, body.workspaceId, body.projectId || null);
      }

      const shouldShareEmbedding = Boolean(
        selectedDocumentIds.length > 0 &&
          auth?.userId &&
          body.workspaceId &&
          latestUserMessage &&
          latestUserMessage.length <= 500,
      );
      let sharedEmbeddingFailed = false;
      const sharedQueryEmbedding = shouldShareEmbedding
        ? await embedText(latestUserMessage).catch(() => {
            sharedEmbeddingFailed = true;
            return null;
          })
        : null;

      const knowledgePromise =
        selectedDocumentIds.length > 0 && auth?.userId && body.workspaceId && sharedDb
          ? (latestUserMessage
              // Without a shared vector the search embeds itself, so a provider
              // failure is reported instead of looking like "nothing found".
              ? searchKnowledgeChunks(sharedDb, {
                    userId: auth.userId,
                    workspaceId: body.workspaceId,
                    projectId: body.projectId || null,
                    documentIds: selectedDocumentIds,
                    query: latestUserMessage,
                    topK: 8,
                    queryEmbedding: sharedQueryEmbedding ?? undefined,
                  })
              : Promise.resolve([]))
          : null;

      // Ground answers in the user's own SideBy research when it is relevant
      // ("which phone did I conclude was better for photos?"). Best-effort:
      // retrieval failures never block the chat turn.
      const libraryPromise =
        auth?.userId && latestUserMessage && sharedDb
          ? searchComparisonLibrary(sharedDb, auth, latestUserMessage.slice(0, 500), 3, {
              queryEmbedding: sharedQueryEmbedding,
              skipSemantic: sharedEmbeddingFailed,
            })
              .then((hits) => loadComparisonDigests(sharedDb, auth, hits.map((hit) => hit.id)))
              .catch(() => "")
          : Promise.resolve("");

      if (knowledgePromise) {
        const [chunks, resolvedLibraryContext] = await Promise.all([knowledgePromise, libraryPromise]);
        libraryContext = resolvedLibraryContext;
        retrievalCount = chunks.length;
        retrievedContext = chunks.length > 0 ? formatKnowledgeContext(chunks) : "";
        selectedKnowledgeButNoContext = chunks.length === 0;

        captureServerEvent(auth!.userId, "knowledge_chat_retrieval", {
          workspace_id: body.workspaceId,
          project_id: body.projectId || null,
          selected_document_count: selectedDocumentIds.length,
          retrieval_count: retrievalCount,
        });
      } else {
        libraryContext = await libraryPromise;
      }

      const sysMsg: LLMMessage = {
        role: "system",
        content: buildSystemPrompt(
          retrievedContext,
          selectedKnowledgeButNoContext,
          wantsStream(request, body) ? "text" : "json",
          libraryContext,
        ),
      };

      const messagesToRun = [
        sysMsg,
        ...body.messages.map((m) => ({ role: m.role, content: m.content })),
      ] as LLMMessage[];

      if (wantsStream(request, body)) {
        const streamAbort = new AbortController();
        const onClose = () => {
          if (!response.writableEnded) streamAbort.abort();
        };
        response.on?.("close", onClose);
        try {
          response.writeHead(200, {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            Connection: "keep-alive",
            "X-Accel-Buffering": "no",
          });
          response.flushHeaders?.();
          writeSse(response, "meta", { retrievalCount });

          const result = await llmChatStream(
            messagesToRun,
            (token) => {
              if (!streamAbort.signal.aborted) {
                writeSse(response, "token", { token: sanitizeLlmText(token, 1000) });
              }
            },
            { modelId: body.modelId, signal: streamAbort.signal },
          );
          if (!streamAbort.signal.aborted) {
            writeSse(response, "final", {
              answer: extractAnswerContent(result.content),
              retrievalCount,
              model: result.model,
              provider: result.provider,
            });
            response.end();
          }
        } catch (streamError) {
          if (streamAbort.signal.aborted) return;
          throw streamError;
        } finally {
          response.off?.("close", onClose);
        }
        return;
      }

      const result = await llmChat(messagesToRun, { modelId: body.modelId });
      const answerContent = extractAnswerContent(result.content);

      return sendJson(response, {
        answer: answerContent,
        retrievalCount,
        model: result.model,
        provider: result.provider,
      });
    } catch (error) {
      logger.error("Chat API error", error instanceof Error ? error : undefined);
      if (response.headersSent) {
        writeSse(response, "error", { error: "Chat stream interrupted. Please try again." });
        response.end();
        return;
      }
      const status =
        error instanceof z.ZodError
          ? 400
          : toErrorStatus(
              error instanceof Error && "statusCode" in error
                ? (error as Error & { statusCode: unknown }).statusCode
                : 500,
            );
      return sendJson(
        response,
        {
          // Zod texts come from our own schema; everything else goes through
          // the client-safe mapping so provider/internal text never leaks.
          error: error instanceof z.ZodError
            ? error.issues[0]?.message || "Invalid request body."
            : clientSafeChatError(status, error),
        },
        status,
      );
    }
  });
}

function buildSystemPrompt(
  retrievedContext: string,
  selectedKnowledgeButNoContext: boolean,
  responseMode: "json" | "text",
  libraryContext = "",
) {
  const outputInstruction = responseMode === "json"
    ? "Return a JSON object with an answer string."
    : "Stream plain text only. Do not wrap the answer in JSON.";
  const library = libraryContext
    ? `\n\nRelevant comparisons from the user's SideBy library (cite as [comparison: query] when you use them; they may be dated, so say so for fast-changing topics):\n${libraryContext}`
    : "";
  const base =
    `You are the SideBy Research Engine, an assistant that helps people compare everyday choices: products, software, services, places, food, sports, media, and their own uploaded documents. Do not rank people (other than athletes' public career records), and do not give medical, legal, or personalized financial advice. ${outputInstruction}${library}`;

  if (retrievedContext) {
    return `${base}

The user selected uploaded knowledge base documents. Answer from the retrieved chunks below when they are relevant. Cite uploaded evidence inline using the exact format [document name chunk N]. If the retrieved chunks do not contain enough information to answer a requested claim, clearly say the uploaded context is insufficient for that part before offering any general guidance.

Retrieved uploaded context:
${retrievedContext}`;
  }

  if (selectedKnowledgeButNoContext) {
    return `${base}

The user selected uploaded knowledge base documents, but no relevant chunks were retrieved. Answer using general SideBy knowledge only, and clearly mention that the uploaded context did not contain relevant support for the question.`;
  }

  return `${base}

No uploaded documents are active for this turn. Provide clear, accurate, concise guidance, and suggest running a SideBy comparison when a source-backed answer would help.`;
}
