import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import { useI18n } from "@/i18n";
import type { ComparisonData } from "@/components/Comparison/types";

type Status = "idle" | "loading" | "done" | "error" | "limit";

const PREF_KEY = "sideby.translate.results";

const readPref = (): boolean => {
  try {
    return window.localStorage.getItem(PREF_KEY) !== "0";
  } catch {
    return true;
  }
};
const writePref = (on: boolean) => {
  try {
    window.localStorage.setItem(PREF_KEY, on ? "1" : "0");
  } catch {
    /* preference is a convenience only */
  }
};

/**
 * Translate finished research into the selected UI language by default.
 * The English original is always available, and that choice is remembered.
 */
export function useResultTranslation(comparisonId: string | undefined, original: ComparisonData | null | undefined) {
  const { lang } = useI18n();
  const supported = lang === "az" || lang === "ru";
  const [wanted, setWanted] = useState<boolean>(readPref);
  const [status, setStatus] = useState<Status>("idle");
  const [attempt, setAttempt] = useState(0);
  const cache = useRef(new Map<string, ComparisonData>());
  const [translated, setTranslated] = useState<{ key: string; result: ComparisonData } | null>(null);

  const cacheKey = useMemo(
    () => (comparisonId && original ? `${comparisonId}:${lang}:${original.updatedAt}:${original.verdict.summary}` : null),
    [comparisonId, lang, original],
  );

  useEffect(() => {
    if (!supported || !wanted || !comparisonId || !cacheKey) {
      setTranslated(null);
      setStatus("idle");
      return;
    }
    const hit = cache.current.get(cacheKey);
    if (hit) {
      setTranslated({ key: cacheKey, result: hit });
      setStatus("done");
      return;
    }
    const controller = new AbortController();
    setStatus("loading");
    void (async () => {
      try {
        const response = await apiFetch(buildApiUrl(`/api/comparisons/${comparisonId}/translate`), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language: lang }),
          signal: controller.signal,
        });
        const data = (await response.json()) as { result?: ComparisonData; translated?: boolean };
        if (controller.signal.aborted) return;
        if (!response.ok || !data.result || data.translated === false) {
          throw new ApiError("translate failed", response.status);
        }
        cache.current.set(cacheKey, data.result);
        setTranslated({ key: cacheKey, result: data.result });
        setStatus("done");
      } catch (error) {
        if (controller.signal.aborted) return;
        setTranslated(null);
        setStatus(error instanceof ApiError && error.status === 429 ? "limit" : "error");
      }
    })();
    return () => controller.abort();
  }, [supported, wanted, comparisonId, cacheKey, lang, attempt]);

  const enable = useCallback(() => {
    writePref(true);
    setWanted(true);
    setAttempt((value) => value + 1);
  }, []);
  const disable = useCallback(() => {
    writePref(false);
    setWanted(false);
  }, []);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  const activeTranslation = translated && translated.key === cacheKey ? translated.result : null;
  const displayed = useMemo(
    () => supported && wanted && status === "done" && activeTranslation && original
      ? {
          ...activeTranslation,
          imagesCheckedAt: original.imagesCheckedAt,
          entities: {
            a: { ...activeTranslation.entities.a, images: original.entities.a.images },
            b: { ...activeTranslation.entities.b, images: original.entities.b.images },
          },
        }
      : original ?? null,
    [supported, wanted, status, activeTranslation, original],
  );

  return {
    supported,
    lang,
    status,
    wanted,
    enable,
    disable,
    retry,
    displayed,
    isTranslated: supported && wanted && status === "done" && Boolean(activeTranslation),
  };
}
