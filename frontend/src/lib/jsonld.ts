/**
 * Safely serializes schema.org JSON-LD payloads by escaping "<" so untrusted
 * comparison text cannot close the enclosing script tag.
 */
export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
