/**
 * GET /.well-known/apple-app-site-association (rewritten to this route)
 * Universal Links for the native iOS app. Served only when APPLE_TEAM_ID and
 * APNS_BUNDLE_ID (or IOS_BUNDLE_ID) are configured, so a wrong app ID is never
 * published.
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";

export function buildAppSiteAssociation(teamId: string, bundleId: string) {
  return {
    applinks: {
      details: [
        {
          appIDs: [`${teamId}.${bundleId}`],
          components: [
            { "/": "/app/comparisons/*", comment: "Owned comparison" },
            { "/": "/compare/*", comment: "Public comparison" },
            { "/": "/handoff/*", comment: "Desktop-to-iPhone handoff" },
            { "/": "/collections/*", comment: "Public collection" },
          ],
        },
      ],
    },
  };
}

export default function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.status(405).end();
    return;
  }
  const teamId = process.env.APPLE_TEAM_ID?.trim();
  const bundleId = (process.env.IOS_BUNDLE_ID || process.env.APNS_BUNDLE_ID)?.trim();
  if (!teamId || !bundleId || !/^[A-Z0-9]{10}$/.test(teamId)) {
    response.status(404).json({ error: "Not configured" });
    return;
  }
  response.setHeader("Content-Type", "application/json");
  response.setHeader("Cache-Control", "public, max-age=3600");
  response.status(200).send(JSON.stringify(buildAppSiteAssociation(teamId, bundleId)));
}
