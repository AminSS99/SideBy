import { test, expect } from "@playwright/test";
import { comparisonJobCompletedResponse, seedTestAuth } from "./fixtures";

test("current decision report is unavailable while viewing historical evidence", async ({ page }) => {
  await seedTestAuth(page);
  const job = comparisonJobCompletedResponse("cmp_history_report");
  await page.route("**/api/comparisons/cmp_history_report", route => route.fulfill({ json: job }));
  await page.route("**/api/comparisons/cmp_history_report/versions", route => route.fulfill({
    json: { versions: [{
      id: "historical_report_v1",
      versionNumber: 1,
      result: job.result,
      sourceCount: 2,
      overallConfidence: 0.9,
      changeSummary: {},
      createdAt: "2026-12-01T12:00:00Z",
    }] },
  }));
  await page.goto("/app/comparisons/cmp_history_report");
  const report = page.getByRole("link", { name: "Report", exact: true });
  await expect(report).toBeVisible();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await page.getByText("V1", { exact: true }).click();
  await page.getByRole("button", { name: "Close version history", exact: true }).click();
  await expect(report).toHaveCount(0);
  await page.getByRole("button", { name: "Return to latest", exact: true }).click();
  await expect(report).toHaveAttribute("href", "/app/comparisons/cmp_history_report/report");
});
