import { buildApiUrl } from "@/config/env";

const localLogos: ReadonlyMap<string, string> = new Map([
  ["snapsolve", "/snapsolve-mark.png"],
  ["snapsolve ink", "/snapsolve-mark.png"],
  ["snapsolve.ink", "/snapsolve-mark.png"],
  ["sideby", "/sideby-mark.png"],
  ["sideby.ink", "/sideby-mark.png"],
]);

/**
 * Where a name's logo comes from. Our own marks ship with the app; every other
 * one is found, checked and saved by the server, so there is no list to keep.
 */
export function logoSrc(name: string, other?: string): string {
  const trimmed = name.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, 80);
  const local = localLogos.get(trimmed.toLowerCase());
  if (local) return local;
  const query = new URLSearchParams({ name: trimmed });
  if (other?.trim()) query.set("with", other.replace(/\s+/g, " ").trim().slice(0, 80));
  return buildApiUrl(`/api/logos?${query}`);
}
