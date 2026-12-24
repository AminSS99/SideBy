/**
 * SideBy Cloudflare Cron Worker
 *
 * Bridges Vercel Hobby's once-per-day cron limitation by running all scheduled
 * work on a single 3-hour slot (`0 *\/3 * * *`, 8x/day) so Neon wakes once per
 * window instead of every 15 minutes:
 *  - POST /api/jobs/drain (reclaims orphaned jobs & drains queued comparisons)
 *  - POST /api/jobs/engagement (push engagement cycle: welcome / suggestion /
 *    win-back nudges and 4-48h "your comparison is waiting" reminders)
 *  - GET  /api/watchlists-run (executes due watchlist refreshes and price alerts;
 *    route accepts GET only)
 *
 * Required secret:
 *   wrangler secret put CRON_SECRET
 */

export interface Env {
  SIDEBY_BASE_URL?: string;
  CRON_SECRET?: string;
}

interface ScheduledController {
  cron: string;
  scheduledTime: number;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

type CronTarget =
  | { path: "/api/jobs/drain"; method: "POST" }
  | { path: "/api/watchlists-run"; method: "GET" }
  | { path: "/api/jobs/engagement"; method: "POST" };

async function invokeSideByCronEndpoint(
  env: Env,
  target: CronTarget,
): Promise<{ path: string; status: number; ok: boolean; body: unknown; durationMs: number }> {
  const baseUrl = (env.SIDEBY_BASE_URL || "https://sideby.ink").replace(/\/+$/, "");
  const secret = env.CRON_SECRET?.trim();
  if (!secret) {
    throw new Error("CRON_SECRET is not configured on sideby-cron-worker.");
  }

  const start = Date.now();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secret}`,
    "User-Agent": "sideby-cloudflare-cron/1.0",
  };
  if (target.method === "POST") {
    headers["Content-Type"] = "application/json";
  }
  const response = await fetch(`${baseUrl}${target.path}`, {
    method: target.method,
    headers,
  });

  const text = await response.text();
  let parsed: unknown = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // keep raw text
  }

  return {
    path: target.path,
    status: response.status,
    ok: response.ok,
    body: parsed,
    durationMs: Date.now() - start,
  };
}

const log = (event: string, controller: ScheduledController) => (res: unknown) => {
  console.log(JSON.stringify({ event, cron: controller.cron, ...(res as object) }));
};

export default {
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const tasks: Array<Promise<unknown>> = [];

    // Run all maintenance endpoints on one 3-hour slot so Neon wakes once per
    // window instead of every 15 minutes (4-48h reminder windows remain covered).
    // Ignore legacy/unrecognized ticks during trigger propagation.
    if (controller.cron === "0 */3 * * *") {
      tasks.push(
        invokeSideByCronEndpoint(env, { path: "/api/jobs/drain", method: "POST" }).then(log("cron.drain", controller)),
      );
      tasks.push(
        invokeSideByCronEndpoint(env, { path: "/api/jobs/engagement", method: "POST" }).then(
          log("cron.engagement", controller),
        ),
      );
      tasks.push(
        invokeSideByCronEndpoint(env, { path: "/api/watchlists-run", method: "GET" }).then(
          log("cron.watchlists", controller),
        ),
      );
    }

    ctx.waitUntil(
      Promise.allSettled(tasks).then((outcomes) => {
        for (const outcome of outcomes) {
          if (outcome.status === "rejected") {
            console.error(
              JSON.stringify({
                event: "cron.error",
                cron: controller.cron,
                error: outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason),
              }),
            );
          }
        }
      }),
    );
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/health" && request.method === "GET") {
      return Response.json({
        ok: true,
        worker: "sideby-cron-worker",
        target: env.SIDEBY_BASE_URL || "https://sideby.ink",
        secretConfigured: Boolean(env.CRON_SECRET?.trim()),
      });
    }

    if (url.pathname === "/trigger" && request.method === "POST") {
      const secret = env.CRON_SECRET?.trim();
      const authHeader = request.headers.get("authorization") || "";
      const token = authHeader.replace(/^Bearer\s+/i, "").trim();

      if (!secret || !constantTimeEquals(token, secret)) {
        return Response.json({ error: "Not found" }, { status: 404 });
      }

      const job = url.searchParams.get("job");
      const target: CronTarget =
        job === "watchlists"
          ? { path: "/api/watchlists-run", method: "GET" }
          : job === "engagement"
            ? { path: "/api/jobs/engagement", method: "POST" }
            : { path: "/api/jobs/drain", method: "POST" };

      const result = await invokeSideByCronEndpoint(env, target);
      return Response.json(result, { status: result.ok ? 200 : 502 });
    }

    return Response.json({ error: "Not found" }, { status: 404 });
  },
};
