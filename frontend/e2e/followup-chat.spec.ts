import { test, expect } from "@playwright/test";
import { seedTestAuth, comparisonJobCompletedResponse } from "./fixtures";

test.use({ serviceWorkers: "block" });

for (const width of [390, 1440]) {
  test(`comparison follow-up retains evidence and conversation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await seedTestAuth(page);
    await page.route("**/api/comparisons/cmp_followup", route => route.fulfill({ json: comparisonJobCompletedResponse("cmp_followup") }));
    let questions = 0;
    await page.route("**/api/comparisons/cmp_followup/actions**", async route => {
      const payload = route.request().postDataJSON();
      if (payload.action !== "follow-up") return route.fulfill({ json: {} });
      questions++;
      expect(payload.question).toContain("Supabase");
      await new Promise(resolve => setTimeout(resolve, 200));
      await route.fulfill({ json: { answer: "The saved evidence supports this score [1].", type: "grounded", confidence: 0.91, citations: ["1"], evidence: [{ id: "1", label: "Score evidence", value: "Saved comparison fact", confidence: 0.91, similarity: 0.8, sourceTitle: "Official source", sourceUrl: "https://example.com/evidence" }] } });
    });
    await page.goto("/app/comparisons/cmp_followup");
    if (width < 1024) await page.getByRole("button", { name: "Ask about results", exact: true }).click();
    const chat = page.getByRole("region", { name: "Ask about results", exact: true });
    await expect(chat).toBeVisible();
    await chat.getByRole("button", { name: "What evidence explains the scores for Supabase?" }).click();
    await expect(chat.getByRole("status")).toBeVisible();
    await expect(chat.getByText("The saved evidence supports this score [1].", { exact: true })).toBeVisible();
    await chat.locator("summary").click();
    await expect(chat.getByRole("link", { name: "Official source" })).toHaveAttribute("href", "https://example.com/evidence");
    await expect(chat.getByText("91% confidence")).toBeVisible();
    if (width < 1024) {
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: "Ask about results", exact: true })).toBeFocused();
      await page.getByRole("button", { name: "Ask about results", exact: true }).click();
      await expect(chat.getByText("The saved evidence supports this score [1].", { exact: true })).toBeVisible();
    }
    expect(questions).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width < 1024) await expect.poll(async () => (await chat.boundingBox())?.y ?? 900).toBeLessThan(150);
    const composerBounds = await chat.getByRole("textbox").boundingBox();
    expect(composerBounds!.y + composerBounds!.height).toBeLessThanOrEqual(900);
    await page.screenshot({ path: `output/playwright/followup-${width}.png`, fullPage: false });
    if (width === 1440) {
      await page.setViewportSize({ width: 390, height: 900 });
      await page.getByRole("button", { name: "Ask about results", exact: true }).click();
      await expect(chat.getByText("The saved evidence supports this score [1].", { exact: true })).toBeVisible();
    }
  });
}

test("failed follow-up restores the question and supports retry", async ({ page }) => {
  await seedTestAuth(page);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.route("**/api/comparisons/cmp_followup", route => route.fulfill({ json: comparisonJobCompletedResponse("cmp_followup") }));
  await page.route("**/api/comparisons/cmp_followup/actions", route => route.fulfill({ status: 503, json: { error: "Research temporarily unavailable" } }));
  await page.goto("/app/comparisons/cmp_followup");
  await page.getByRole("button", { name: "Ask about results", exact: true }).click();
  const chat = page.getByRole("region", { name: "Ask about results", exact: true });
  await chat.getByRole("textbox").fill("Why is this score higher?");
  await chat.getByRole("button", { name: "Send follow-up question" }).click();
  await expect(chat.getByRole("alert")).toBeVisible();
  await expect(chat.getByRole("textbox")).toHaveValue("Why is this score higher?");
  await expect(chat.getByRole("button", { name: "Send follow-up question" })).toBeEnabled();
});
