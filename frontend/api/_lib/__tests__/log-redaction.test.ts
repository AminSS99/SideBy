import { afterEach, expect, it, vi } from "vitest";
vi.mock("@logtail/node", () => ({ Logtail: vi.fn() }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

it.each(["1", "0"])("redacts secrets in error objects and messages when VERCEL=%s", async vercel => {
  vi.resetModules();
  vi.stubEnv("VERCEL", vercel);
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("BETTER_STACK_SOURCE_TOKEN", "");
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const { logger } = await import("../log.js");
  const secret = "sk-FAKEKEY000000000000000000000000";
  logger.error(`Provider ${secret}`, new Error(`Bearer DUMMYTOKEN and ${secret}`), { apiKey: "DUMMYVALUE" });
  const output = JSON.stringify([...log.mock.calls, ...error.mock.calls]);
  expect(output).not.toContain(secret);
  expect(output).not.toContain("DUMMYTOKEN");
  expect(output).not.toContain("DUMMYVALUE");
  expect(output).toContain("REDACTED");
});
