import { useEffect } from "react";
import { serializeJsonLd } from "@/lib/jsonld";

interface JsonLdProps {
  id: string;
  data: Record<string, unknown> | null;
}

/**
 * Injects or updates a managed <script type="application/ld+json"> element in
 * document.head and removes it when unmounted or when data becomes null.
 */
export function JsonLd({ id, data }: JsonLdProps) {
  const serialized = data ? serializeJsonLd(data) : null;

  useEffect(() => {
    const existing = document.getElementById(id);
    if (!serialized) {
      existing?.remove();
      return;
    }

    const script =
      existing instanceof HTMLScriptElement
        ? existing
        : document.createElement("script");
    script.id = id;
    script.type = "application/ld+json";
    script.textContent = serialized;
    if (!script.parentNode) {
      document.head.appendChild(script);
    }

    return () => {
      document.getElementById(id)?.remove();
    };
  }, [id, serialized]);

  return null;
}
