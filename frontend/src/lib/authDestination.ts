const VALID_HANDOFF_PATH_RE = /^\/handoff\/[0-9a-f-]{16,64}\.[A-Za-z0-9_-]{16,128}$/i;

/** Keep authentication inside the app or validated handoff flow, preserving the destination. */
export function authDestination(requested: string | null | undefined): string {
  if (!requested || [...requested].some((character) => character === "\\" || character.charCodeAt(0) < 32)) return "/app";
  try {
    const url = new URL(requested, "https://sideby.invalid");
    if (!requested.startsWith("/") || url.origin !== "https://sideby.invalid") return "/app";
    if (VALID_HANDOFF_PATH_RE.test(url.pathname)) return url.pathname;
    if (url.pathname !== "/app" && !url.pathname.startsWith("/app/")) return "/app";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/app";
  }
}
