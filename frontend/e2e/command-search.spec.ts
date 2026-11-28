import { test, expect } from "@playwright/test";
import { seedTestAuth } from "./fixtures";
test.use({ serviceWorkers: "block" });
test("command palette searches the comparison library", async ({ page }, info) => {
  await seedTestAuth(page);
  let calls = 0;
  await page.route("**/api/search?**", (r) => { calls++; return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: [
    { id: "c1", query: "Real Madrid vs Barcelona", sourceCount: 14, owned: true },
    { id: "c2", query: "Supabase vs Firebase for a SaaS", sourceCount: 22, owned: false },
  ] }) }); });
  await page.goto("/app");
  await page.waitForTimeout(1500);
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder("Search comparisons or jump to a page…").fill("madrid");
  await expect(page.getByText("Real Madrid vs Barcelona")).toBeVisible();
  await expect(page.getByText("Compare “madrid”")).toBeVisible();
  expect(calls).toBeLessThanOrEqual(2);
  await page.getByText("Real Madrid vs Barcelona").click();
  await expect(page).toHaveURL(/\/app\/comparisons\/c1$/);
});
