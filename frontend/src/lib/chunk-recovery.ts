/**
 * Stale-deploy recovery (SIDEBY-C, SIDEBY-8).
 *
 * A tab still running the previous build asks for hashed chunks and CSS the
 * new deployment no longer serves. Browsers and Vite word that failure
 * differently (Safari: "Importing a module script failed"; Vite: "Unable to
 * preload CSS"), so match every known form, reload once into the current
 * build, and keep recovered errors out of Sentry.
 *
 * Loop guard: at most one automatic reload per tab session, recorded in
 * sessionStorage before reloading. If the guard cannot be stored, or dirty
 * drafts cannot be preserved, no automatic reload happens and the error UI
 * offers an explicit Reload instead.
 */
import { pwaUpdates } from "@/lib/pwa/register";
import { CHUNK_RELOAD_GUARD_KEY, reloadPage, safeSessionGet, safeSessionSet } from "@/lib/safe-storage";

const CHUNK_ERROR_PATTERN =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS|Loading chunk \S+ failed|Loading CSS chunk|ChunkLoadError/i;

let recoveryReloadPending = false;

const messageOf = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && typeof (error as { message?: unknown }).message === "string") {
    return (error as { message: string }).message;
  }
  return "";
};

export const isChunkLoadError = (error: unknown): boolean =>
  (error instanceof Error && error.name === "ChunkLoadError") || CHUNK_ERROR_PATTERN.test(messageOf(error));

/** True once a recovery reload was requested and the page is being replaced. */
export const isChunkRecoveryPending = () => recoveryReloadPending;

/** Sentry filter: a stale-asset error that already triggered recovery is expected, not a defect. */
export const shouldDropRecoveredChunkError = (error: unknown) => recoveryReloadPending && isChunkLoadError(error);

/**
 * Reloads once into the current deployment. Returns false (no reload) when
 * offline, when this tab already used its automatic reload, when the guard
 * cannot be persisted, or when dirty input could not be preserved.
 */
export function tryChunkRecoveryReload(): boolean {
  if (typeof window === "undefined") return false;
  if (recoveryReloadPending) return true;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  if (safeSessionGet(CHUNK_RELOAD_GUARD_KEY)) return false;
  if (!safeSessionSet(CHUNK_RELOAD_GUARD_KEY, "true")) return false;

  const saveResult = pwaUpdates.saveAllDrafts();
  if (!saveResult.ok && pwaUpdates.isDirty()) return false;

  recoveryReloadPending = true;
  reloadPage();
  return true;
}

/** Starts recovery for stale-asset errors; returns whether a reload is under way. */
export const recoverFromChunkError = (error: unknown) => isChunkLoadError(error) && tryChunkRecoveryReload();

type PreloadErrorEvent = Event & { payload?: unknown };

/**
 * Page-wide recovery for failures outside React rendering:
 * - `vite:preloadError`: Vite could not preload a chunk or CSS file.
 * - `unhandledrejection`: a dynamic import outside a lazy route failed.
 * Install before Sentry so a handled event is never reported.
 */
export function installChunkRecovery(target: Window | undefined = typeof window === "undefined" ? undefined : window): () => void {
  if (!target) return () => undefined;
  const onPreloadError = (event: Event) => {
    const payload = (event as PreloadErrorEvent).payload ?? new Error("Unable to preload CSS");
    if (recoverFromChunkError(payload)) event.preventDefault();
  };
  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    if (recoverFromChunkError(event.reason)) event.preventDefault();
  };
  target.addEventListener("vite:preloadError", onPreloadError);
  target.addEventListener("unhandledrejection", onUnhandledRejection);
  return () => {
    target.removeEventListener("vite:preloadError", onPreloadError);
    target.removeEventListener("unhandledrejection", onUnhandledRejection);
  };
}

/** Test-only: forget an in-flight recovery between cases. */
export const resetChunkRecoveryForTests = () => {
  recoveryReloadPending = false;
};
