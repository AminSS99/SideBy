import { describe, expect, it } from "vitest";
import { localizeServerMessage } from "../serverMessages";
import { en } from "../locales/en";
import { az } from "../locales/az";
import { ru } from "../locales/ru";
import type { Lang, TFunction } from "../index";
import { ApiError, shouldReportApiError } from "@/lib/api";
import { DAILY_LIMIT_REACHED_CODE, DAILY_LIMIT_REACHED_MESSAGE } from "../../../api/_lib/route-guard";

const makeT = (lang: Lang): TFunction => {
  const dict = lang === "az" ? az : lang === "ru" ? ru : en;
  return (key) => dict[key] ?? en[key] ?? key;
};

describe("global daily limit (founder decision 2026-11-28)", () => {
  it("shows a clear 'try again tomorrow' message in every shipped locale", () => {
    expect(localizeServerMessage(makeT("en"), DAILY_LIMIT_REACHED_MESSAGE)).toBe(
      "SideBy has reached today's usage limit. Please try again tomorrow.",
    );
    expect(localizeServerMessage(makeT("az"), DAILY_LIMIT_REACHED_MESSAGE)).toBe(
      "SideBy bugünkü istifadə limitinə çatıb. Zəhmət olmasa, sabah yenidən cəhd edin.",
    );
    expect(localizeServerMessage(makeT("ru"), DAILY_LIMIT_REACHED_MESSAGE)).toBe(
      "SideBy исчерпал дневной лимит использования. Пожалуйста, попробуйте завтра.",
    );
  });

  it("is never the generic 'Something went wrong' text", () => {
    for (const lang of ["en", "az", "ru"] as const) {
      expect(localizeServerMessage(makeT(lang), DAILY_LIMIT_REACHED_MESSAGE)).not.toMatch(/something went wrong/i);
    }
  });

  it("is not reported to Sentry, while a counter-store outage (503) still is", () => {
    expect(shouldReportApiError(new ApiError(DAILY_LIMIT_REACHED_MESSAGE, 429, DAILY_LIMIT_REACHED_CODE, 3_600_000))).toBe(false);
    expect(shouldReportApiError(new ApiError("SideBy is at capacity right now. Please try again later.", 503, "AT_CAPACITY"))).toBe(true);
  });
});
