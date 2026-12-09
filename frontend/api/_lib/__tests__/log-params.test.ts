import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DrizzleQueryError } from "drizzle-orm";

/**
 * L-4: the shared logger must not ship Drizzle bound params (user ids, IPs,
 * user agents) to Better Stack or the Vercel function log.
 */
const USER_ID = "user_LogPII9x";
const IP = "198.51.100.61";
const UA = "Mozilla/5.0 (LogPII Device)";

const betterStackCalls: Array<{ level: string; message: string; payload: unknown }> = [];

vi.mock("@logtail/node", () => ({
  Logtail: class {
    private record(level: string, message: string, payload: unknown) {
      betterStackCalls.push({ level, message, payload });
      return Promise.resolve();
    }
    debug(message: string, payload: unknown) { return this.record("debug", message, payload); }
    info(message: string, payload: unknown) { return this.record("info", message, payload); }
    warn(message: string, payload: unknown) { return this.record("warn", message, payload); }
    error(message: string, payload: unknown) { return this.record("error", message, payload); }
  },
}));

async function loadLogger(env: Record<string, string>) {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  return (await import("../log.js")).logger;
}

function drizzleError() {
  return new DrizzleQueryError(
    'insert into "consent_records" ("user_id", "ip_address", "user_agent") values ($1, $2, $3)',
    [USER_ID, IP, UA],
    Object.assign(new Error(`duplicate key value violates unique constraint "consent_pk" Key (user_id)=(${USER_ID})`), { code: "23505" }),
  );
}

describe("logger params scrubbing (L-4)", () => {
  let consoleOutput: string[];

  beforeEach(() => {
    betterStackCalls.length = 0;
    consoleOutput = [];
    const capture = (...args: unknown[]) => {
      consoleOutput.push(args.map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg))).join(" "));
    };
    vi.spyOn(console, "log").mockImplementation(capture);
    vi.spyOn(console, "error").mockImplementation(capture);
    vi.spyOn(console, "warn").mockImplementation(capture);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("keeps params out of Better Stack and the production JSON log", async () => {
    const logger = await loadLogger({
      BETTER_STACK_SOURCE_TOKEN: "test-token",
      BETTER_STACK_INGESTING_HOST: "in.example.invalid",
      VERCEL: "1",
      NODE_ENV: "production",
    });
    logger.error("Webhook failed", drizzleError(), {
      detail: `Failed query: select 1\nparams: ${USER_ID},${IP},${UA}`,
      nested: { note: `Key (ip_address)=(${IP}) already exists` },
    });

    expect(betterStackCalls).toHaveLength(1);
    const shipped = JSON.stringify(betterStackCalls[0].payload) + consoleOutput.join("\n");
    expect(shipped).toContain("Failed query: insert into"); // SQL text kept for debugging
    expect(shipped).toContain("Webhook failed");
    for (const secret of [USER_ID, IP, UA]) expect(shipped).not.toContain(secret);
  });

  it("keeps params out of the development console output too", async () => {
    const logger = await loadLogger({ VERCEL: "0", NODE_ENV: "development" });
    logger.error("Chat API error", drizzleError(), { detail: `params: ${USER_ID}` });
    const printed = consoleOutput.join("\n");
    expect(printed).toContain("Chat API error");
    for (const secret of [USER_ID, IP, UA]) expect(printed).not.toContain(secret);
  });

  it("redacts IP and user-agent context keys recursively in Better Stack and console", async () => {
    const logger = await loadLogger({
      BETTER_STACK_SOURCE_TOKEN: "test-token", BETTER_STACK_INGESTING_HOST: "in.example.invalid",
      VERCEL: "1", NODE_ENV: "production",
    });
    logger.info("Safe context", {
      ip: IP, ipAddress: IP, ip_address: IP, userAgent: UA, user_agent: UA,
      nested: [{ IPADDRESS: IP, USER_AGENT: UA }], provider: "test-provider",
    });
    expect(betterStackCalls).toHaveLength(1);
    const shipped = JSON.stringify(betterStackCalls[0].payload) + consoleOutput.join("\n");
    expect(shipped).toContain("test-provider");
    expect(shipped).toContain("[REDACTED]");
    for (const secret of [IP, UA]) expect(shipped).not.toContain(secret);
  });

});
