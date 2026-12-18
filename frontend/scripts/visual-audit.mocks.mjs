/** API and sign-in mocks shared by the audit scripts. No real backend is called. */
import { readFile } from "node:fs/promises";

const FIXTURES = JSON.parse(await readFile(new URL("./visual-audit.fixtures.json", import.meta.url), "utf8"));

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

export async function mock(context) {
  await context.route("**/api/**", (route) => {
    const p = new URL(route.request().url()).pathname;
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
