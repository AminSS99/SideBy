import { describe, expect, it, vi } from "vitest";
import { buildComparisonCompletedPayload, notifyUserOfComparisonEvent, removeAllSubscriptions } from "../push.js";
import type { ApnsConfig, ApnsSendFn } from "../apns.js";
import type { DbClient } from "../../../src/db/index.js";

const apnsConfig: ApnsConfig = {
  keyId: "ABC123DEF4",
  teamId: "62J9Y9AMVX",
  privateKey: "unused-with-injected-send",
  bundleId: "ink.snapsolve.sideby",
};

function makeFakeDb(options: {
  allowResults?: boolean;
  subscriptions?: Array<Record<string, unknown>>;
  apnsDevices?: Array<Record<string, unknown>>;
  liveActivities?: Array<Record<string, unknown>>;
}) {
  const insertedLogs: Array<Record<string, unknown>> = [];
  const updatedLogs: Array<Record<string, unknown>> = [];
  const deletedLogs: number[] = [];
  const deletedWebSubs: number[] = [];
  const deletedApnsDevices: number[] = [];

  const getTableName = (table: unknown) =>
    String((table as Record<symbol, unknown> | undefined)?.[Symbol.for("drizzle:Name")] ?? "");

  const db = {
    select: () => ({
      from: (table: unknown) => ({
        where: () => {
          const tableName = getTableName(table);
          const rows =
            tableName === "push_engagement_state"
              ? options.allowResults === undefined
                ? []
                : [{ allowResults: options.allowResults }]
              : tableName === "push_subscriptions"
                ? (options.subscriptions ?? [])
                : tableName === "apns_devices"
                  ? (options.apnsDevices ?? [])
                  : tableName === "apns_live_activities"
                    ? (options.liveActivities ?? [])
                    : [];
          const resultPromise = Promise.resolve(rows) as Promise<unknown[]> & {
            limit: () => Promise<unknown[]>;
          };
          resultPromise.limit = async () => rows;
          return resultPromise;
        },
      }),
    }),
    insert: () => ({
      values: (row: Record<string, unknown>) => {
        insertedLogs.push(row);
        return {
          returning: async () => [{ id: "log-native-1" }],
        };
      },
    }),
    update: () => ({
      set: (patch: Record<string, unknown>) => {
        updatedLogs.push(patch);
        return {
          where: async () => undefined,
        };
      },
    }),
    delete: (table: unknown) => ({
      where: () => {
        const tableName = String((table as Record<symbol, unknown> | undefined)?.[Symbol.for("drizzle:Name")] ?? "");
        const executeDelete = async () => {
          if (tableName === "push_subscriptions") {
            deletedWebSubs.push(1);
            return [{ id: "web-1" }];
          }
          if (tableName === "apns_devices") {
            deletedApnsDevices.push(1);
            return [{ id: "apns-1" }, { id: "apns-2" }];
          }
          deletedLogs.push(1);
          return [];
        };
        let memo: Promise<unknown[]> | null = null;
        const runOnce = () => (memo ??= executeDelete());
        return {
          then: (onFulfilled?: (v: unknown[]) => unknown, onRejected?: (e: unknown) => unknown) =>
            runOnce().then(onFulfilled, onRejected),
          returning: runOnce,
        };
      },
    }),
  } as unknown as DbClient;

  return { db, insertedLogs, updatedLogs, deletedLogs, deletedWebSubs, deletedApnsDevices };
}

describe("Unified Web + APNs delivery bookkeeping & global unsubscribe", () => {
  it("records delivery logs and returns delivered count when only a native Apple device exists", async () => {
    const fake = makeFakeDb({
      apnsDevices: [
        {
          token: "a".repeat(64),
          environment: "production",
          bundleId: "ink.snapsolve.sideby",
          showContent: true,
        },
      ],
    });
    const apnsSend: ApnsSendFn = vi.fn().mockResolvedValue({ status: 200 });

    const summary = await notifyUserOfComparisonEvent({
      userId: "user_ios_only",
      db: fake.db,
      apnsConfig,
      apnsSend,
      payload: {
        type: "engage.welcome",
        title: "Welcome",
        body: "Start your first research",
        url: "/app",
      },
    });

    expect(summary).toEqual({ sent: 1, failed: 0, expiredEndpoints: [] });
    expect(apnsSend).toHaveBeenCalledTimes(1);
    expect(fake.insertedLogs).toHaveLength(1);
    expect(fake.insertedLogs[0]?.kind).toBe("engage.welcome");
    expect(fake.updatedLogs).toEqual([{ devicesReached: 1 }]);
    expect(fake.deletedLogs).toHaveLength(0);
  });

  it("removes delivery log and reports zero sent when native delivery fails permanently", async () => {
    const fake = makeFakeDb({
      allowResults: true,
      apnsDevices: [
        {
          token: "b".repeat(64),
          environment: "production",
          bundleId: "ink.snapsolve.sideby",
          showContent: false,
        },
      ],
    });
    const apnsSend: ApnsSendFn = vi.fn().mockResolvedValue({ status: 410, reason: "Unregistered" });

    const summary = await notifyUserOfComparisonEvent({
      userId: "user_ios_dead",
      db: fake.db,
      apnsConfig,
      apnsSend,
      payload: buildComparisonCompletedPayload({
        comparisonId: "cmp-9",
        query: "iPhone 16 vs Pixel 9",
      }),
    });

    expect(summary).toEqual({ sent: 0, failed: 1, expiredEndpoints: [] });
    expect(fake.deletedLogs).toHaveLength(1);
    expect(fake.updatedLogs).toHaveLength(0);
    expect(fake.deletedApnsDevices).toHaveLength(1);
  });

  it("removeAllSubscriptions deletes both Web Push subscriptions and APNs device registrations", async () => {
    const fake = makeFakeDb({});
    const removed = await removeAllSubscriptions(fake.db, "user_all_off");
    expect(removed).toBe(3); // 1 web + 2 native from mock
    expect(fake.deletedWebSubs).toHaveLength(1);
    expect(fake.deletedApnsDevices).toHaveLength(1);
  });
});
