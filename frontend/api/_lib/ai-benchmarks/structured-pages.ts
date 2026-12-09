/** Decode data-only framework payloads. Never eval provider JavaScript. */
export function decodeHtmlAttribute(value: string): string {
  return value.replace(/&(?:quot|amp|apos|lt|gt|#\d+|#x[\da-f]+);/gi, entity => {
    const named: Record<string, string> = { '&quot;': '"', '&amp;': '&', '&apos;': "'", '&lt;': '<', '&gt;': '>' };
    if (named[entity]) return named[entity];
    const code = entity.toLowerCase().startsWith('&#x') ? parseInt(entity.slice(3, -1), 16) : parseInt(entity.slice(2, -1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}
export function nextFlightRecords(html: string): unknown[] {
  const chunks: string[] = [];
  for (const match of html.matchAll(/self\.__next_f\.push\((\[[\s\S]*?\])\)<\/script>/g)) {
    try {
      const chunk: unknown = JSON.parse(match[1]);
      if (Array.isArray(chunk) && chunk[0] === 1 && typeof chunk[1] === 'string') chunks.push(chunk[1]);
    } catch { /* A changed script contract is not executable data. */ }
  }
  return chunks.join('').split('\n').flatMap(line => {
    const colon = line.indexOf(':');
    if (colon < 1) return [];
    try { return [JSON.parse(line.slice(colon + 1)) as unknown]; } catch { return []; }
  });
}
export function findObjectsWithKey(value: unknown, key: string, depth = 0): Record<string, unknown>[] {
  if (depth > 15 || !value || typeof value !== 'object') return [];
  if (Array.isArray(value)) return value.flatMap(child => findObjectsWithKey(child, key, depth + 1));
  const object = value as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(object, key)) return [object];
  return Object.values(object).flatMap(child => findObjectsWithKey(child, key, depth + 1));
}

function decodeAstro(value: unknown, depth = 0): unknown {
  if (depth > 40) throw new Error('Unsupported benchmark serialization depth.');
  if (Array.isArray(value)) {
    if (value[0] === 0) return value.length > 1 ? decodeAstro(value[1], depth + 1) : null;
    if (value[0] === 1 && Array.isArray(value[1])) return value[1].map(child => decodeAstro(child, depth + 1));
    throw new Error('Unsupported benchmark serialization tag.');
  }
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, decodeAstro(child, depth + 1)]));
  return value;
}
export function astroProps(html: string): Record<string, unknown>[] {
  const props: Record<string, unknown>[] = [];
  for (const match of html.matchAll(/<astro-island\b[^>]*>/g)) {
    const attr = /\bprops="([^"]*)"/.exec(match[0]);
    if (!attr) continue;
    try {
      const decoded = decodeAstro(JSON.parse(decodeHtmlAttribute(attr[1])));
      if (decoded && typeof decoded === 'object' && !Array.isArray(decoded)) props.push(decoded as Record<string, unknown>);
    } catch { /* A bad unrelated island cannot provide benchmark evidence. */ }
  }
  return props;
}
