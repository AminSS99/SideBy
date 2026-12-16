/**
 * GET /.well-known/assetlinks.json (rewritten to this route)
 * Android App Links statement. Served only when ANDROID_PACKAGE_NAME and
 * ANDROID_SHA256_CERT_FINGERPRINTS are configured.
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";

export function buildAssetLinks(packageName: string, fingerprints: string[]) {
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: packageName,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ];
}

export default function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.status(405).end();
    return;
  }
  const packageName = process.env.ANDROID_PACKAGE_NAME?.trim();
  const rawFingerprints = process.env.ANDROID_SHA256_CERT_FINGERPRINTS?.trim() ?? "";
  const fingerprints = rawFingerprints
    .split(",")
    .map((fp) => fp.trim().toUpperCase())
    .filter((fp) => /^[0-9A-F]{2}(:[0-9A-F]{2}){31}$/.test(fp));

  if (!packageName || !/^[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+)+$/.test(packageName) || fingerprints.length === 0) {
    response.status(404).json({ error: "Not configured" });
    return;
  }

  response.setHeader("Content-Type", "application/json");
  response.setHeader("Cache-Control", "public, max-age=3600");
  response.status(200).send(JSON.stringify(buildAssetLinks(packageName, fingerprints)));
}
