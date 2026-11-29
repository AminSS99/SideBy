import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { DrizzleQueryError } from "drizzle-orm";
import { consentRecords, users } from "../../src/db/schema.js";

/**
 * SIDEBY-6: 167 × POST /api/consent → 500 "Something went wrong on our side".
 * consent_records.clerk_user_id references users(id); a new Clerk user can hit
 * the cookie banner before the webhook creates their users row, so the insert
 * failed on the foreign key. The fake DB enforces that FK.
 */
const db = vi.hoisted(() => ({
  users: new Set<string>(),
  consents: [] as Array<Record<string, unknown>>,
  failConsentInsert: false,
  drizzleFailure: false,
}));
const sentry = vi.hoisted(() => ({ captureException: vi.fn(), flush: vi.fn(async () => true) }));

vi.mock("../_lib/auth.js", () => ({ requireAuth: vi.fn(async () => ({ userId: "user_new", orgId: null })) }));
vi.mock("../_lib/sentry.js", () => ({ Sentry: sentry }));
vi.mock("../../src/db/index.js", () => ({
  createDbClient: () => ({
    insert: (table: unknown) => ({
      values: (row: Record<string, unknown>) => ({
        onConflictDoNothing: async () => {
          if (table === users) db.users.add(String(row.id));
        },
        returning: async () => {
          if (table !== consentRecords) throw new Error("unexpected insert");
          if (db.failConsentInsert) throw new Error("Failed query: insert into \"consent_records\" ... params: user_new");
          if (db.drizzleFailure) {
            // Exactly what drizzle-orm >= 0.44 throws: bound values in the message and on .params.
            const params = Object.values(row);
            throw new DrizzleQueryError(
              "insert into \"consent_records\" (\"clerk_user_id\", \"analytics\", \"ip_address\", \"user_agent\") values ($1, $2, $3, $4) returning *",
              params,
              Object.assign(new Error("check constraint violated"), { code: "23514", constraint: "consent_records_source_check" }),
            );
          }
          if (!db.users.has(String(row.clerkUserId))) {
            throw Object.assign(
              new Error("Failed query: insert into \"consent_records\" (...) values (...)"),
              { cause: { code: "23503", message: "violates foreign key constraint \"consent_records_clerk_user_id_fkey\"" } },
            );
          }
          const record = { id: "c1", ...row };
          db.consents.push(record);
          return [record];
        },
      }),
    }),
  }),
}));

import handler from "./consent.js";

const PII_IP = "203.0.113.77";
const PII_UA = "Mozilla/5.0 (PII-Agent; Secret Device 42)";

const call = async (body: unknown, headers: Record<string, string> = { "user-agent": "vitest" }) => {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    hasHeader(name: string) { return name in this.headers; },
    setHeader(name: string, value: string) { this.headers[name] = value; return this; },
    status(code: number) { this.statusCode = code; return this; },
    json(payload: unknown) { this.body = payload; return this; },
  };
  await handler(
    { method: "POST", body, headers } as unknown as VercelRequest,
    res as unknown as VercelResponse,
  );
  return res;
};

const validBody = { analytics: false, policyVersion: "2026-07-14", source: "banner", globalPrivacyControl: false };

describe("POST /api/consent", () => {
  beforeEach(() => {
    db.users.clear();
    db.consents.length = 0;
    db.failConsentInsert = false;
    db.drizzleFailure = false;
    vi.clearAllMocks();
  });

  it("records consent for a brand-new user whose users row does not exist yet", async () => {
    const res = await call(validBody);
    expect(res.statusCode).toBe(201);
    expect(db.users.has("user_new")).toBe(true);
    expect(db.consents).toHaveLength(1);
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid body without reporting it", async () => {
    const res = await call({ ...validBody, source: "nope" });
    expect(res.statusCode).toBe(400);
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  it("reports a real 5xx cause to server Sentry and still hides SQL from the client", async () => {
    db.users.add("user_new");
    db.failConsentInsert = true;
    const res = await call(validBody);
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "Something went wrong on our side. Please try again in a moment." });
    expect(sentry.captureException).toHaveBeenCalledTimes(1);
    expect(sentry.flush).toHaveBeenCalled();
  });

  it("M-1: never sends a DrizzleQueryError's user id, IP or user agent to Sentry", async () => {
    db.users.add("user_new");
    db.drizzleFailure = true;
    const res = await call(validBody, { "user-agent": PII_UA, "x-vercel-forwarded-for": PII_IP });
    expect(res.statusCode).toBe(500);
    expect(sentry.captureException).toHaveBeenCalledTimes(1);

    const [captured, context] = sentry.captureException.mock.calls[0] as [Error, { tags: Record<string, string> }];
    expect(captured).toBeInstanceOf(Error);
    expect(captured).not.toBeInstanceOf(DrizzleQueryError);
    expect(captured.message).toBe("consent_db_error");
    expect(context.tags).toMatchObject({ route: "consent", method: "POST", pg_code: "23514", pg_constraint: "consent_records_source_check" });

    const everything = JSON.stringify(sentry.captureException.mock.calls, (_key, value) =>
      value instanceof Error ? { ...value, message: value.message, stack: value.stack, cause: value.cause } : value);
    for (const secret of ["user_new", PII_IP, PII_UA, "params"]) {
      expect(everything).not.toContain(secret);
    }
    expect(JSON.stringify(res.body)).not.toContain(PII_IP);
  });
});
