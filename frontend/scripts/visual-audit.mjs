/**
 * Screenshots and lab web-vitals for the signed-in app, against mocked APIs.
 *
 *   BASE_URL=http://localhost:4173 OUT_DIR=/tmp/shots node scripts/visual-audit.mjs
 *
 * Requires a build made with VITE_ENABLE_TEST_AUTH=true. Nothing here talks to
 * a real backend: every /api call is answered from the fixtures below. Numbers
 * are lab measurements on this machine, not real-user metrics.
 */
import { chromium, devices } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE_URL = process.env.BASE_URL || "http://localhost:4173";
const OUT_DIR = process.env.OUT_DIR || "output/visual-audit";
const FIXTURES = JSON.parse(await readFile(new URL("./visual-audit.fixtures.json", import.meta.url), "utf8"));
const ONLY = process.env.ONLY?.split(",");

const VIEWPORTS = {
  "375": { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  "390": { ...devices["iPhone 14"], defaultBrowserType: undefined },
  "430": { viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  "768": { viewport: { width: 768, height: 1024 }, hasTouch: true },
  "1280": { viewport: { width: 1280, height: 800 } },
  "1440": { viewport: { width: 1440, height: 900 } },
};

const PAGES = [
  { name: "composer", path: "/app/comparisons" },
  { name: "result", path: "/app/comparisons/cmp_12345" },
  { name: "running", path: "/app/comparisons/cmp_running" },
  { name: "history", path: "/app" },
];

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

async function mock(context) {
  await context.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    for (const [pattern, body] of Object.entries(FIXTURES.routes)) {
      if (new RegExp(`^${pattern}$`).test(p)) return json(route, body);
    }
    return json(route, {});
  });
  await context.addInitScript((consent) => {
    localStorage.setItem("sideby.cookie-consent", consent);
    localStorage.setItem("sideby.test.auth", "true");
    localStorage.setItem("sideby.activeWorkspaceId", "ws_123");
  }, JSON.stringify({ version: 1, policyVersion: "2026-07-14", analytics: "rejected", source: "banner", updatedAt: "2026-07-14T00:00:00.000Z" }));
}

const VITALS = () => {
  window.__vitals = { lcp: 0, cls: 0, longTasks: 0 };
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) window.__vitals.lcp = entry.startTime;
  }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__vitals.cls += entry.value;
  }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) window.__vitals.longTasks += Math.max(0, entry.duration - 50);
  }).observe({ type: "longtask", buffered: true });
};

await mkdir(OUT_DIR, { recursive: true });
const browser = await chromium.launch();
const report = [];

await Promise.all(
  Object.entries(VIEWPORTS)
    .filter(([name]) => !ONLY || ONLY.includes(name))
    .map(async ([size, options]) => {
      const context = await browser.newContext({ ...options, serviceWorkers: "block", reducedMotion: "no-preference" });
      await mock(context);
      for (const target of PAGES) {
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.addInitScript(VITALS);
        await page.goto(`${BASE_URL}${target.path}`, { waitUntil: "networkidle" });
        await page.waitForTimeout(1500);
        const metrics = await page.evaluate(() => ({
          ...window.__vitals,
          overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          jsKb: Math.round(
            performance.getEntriesByType("resource")
              .filter((r) => r.name.endsWith(".js"))
              .reduce((sum, r) => sum + r.decodedBodySize, 0) / 1024,
          ),
        }));
        await page.screenshot({ path: path.join(OUT_DIR, `${target.name}-${size}.png`), fullPage: true });
        report.push({ size, page: target.name, ...metrics, errors });
        await page.close();
      }
      await context.close();
    }),
);

await browser.close();
report.sort((a, b) => Number(a.size) - Number(b.size) || a.page.localeCompare(b.page));
await writeFile(path.join(OUT_DIR, "metrics.json"), JSON.stringify(report, null, 2));
console.table(
  report.map((r) => ({
    size: r.size,
    page: r.page,
    lcp: Math.round(r.lcp),
    cls: r.cls.toFixed(3),
    blocking: Math.round(r.longTasks),
    jsKb: r.jsKb,
    overflowX: r.overflowX,
    errors: r.errors.length,
  })),
);
