import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import worker from "./index.ts";

test("scheduled maintenance shares a single 3-hour tick, uses GET for watchlists-run, and ignores legacy ticks", async (t) => {
  const calls: [string, string?, string?][] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push([new URL(url).pathname, init.method, new Headers(init.headers).get("authorization") ?? undefined]);
    return Response.json({ ok: true });
  });
  const env = { SIDEBY_BASE_URL: "https://example.invalid", CRON_SECRET: "fixture" };
  const config = JSON.parse(await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
  assert.deepEqual(config.triggers.crons, ["0 */3 * * *"]);
  for (const [cron, expected] of [
    [
      "0 */3 * * *",
      [
        ["/api/jobs/drain", "POST"],
        ["/api/jobs/engagement", "POST"],
        ["/api/watchlists-run", "GET"],
      ],
    ],
    ["*/15 * * * *", []],
    ["0 * * * *", []],
    ["*/2 * * * *", []],
  ] as const) {
    const tasks: Promise<unknown>[] = [];
    calls.length = 0;
    await worker.scheduled({ cron, scheduledTime: 0 }, env, { waitUntil: (p) => { tasks.push(p); } });
    await Promise.all(tasks);
    assert.deepEqual(calls, expected.map(([path, method]) => [path, method, "Bearer fixture"]));
  }
  calls.length = 0;
  const res = await worker.fetch(new Request("https://example.invalid/trigger", {
    method: "POST", headers: { Authorization: "Bearer fixture" },
  }), env);
  assert.equal(res.status, 200);
  assert.deepEqual(calls, [["/api/jobs/drain", "POST", "Bearer fixture"]]);

  calls.length = 0;
  const wlRes = await worker.fetch(new Request("https://example.invalid/trigger?job=watchlists", {
    method: "POST", headers: { Authorization: "Bearer fixture" },
  }), env);
  assert.equal(wlRes.status, 200);
  assert.deepEqual(calls, [["/api/watchlists-run", "GET", "Bearer fixture"]]);
});
