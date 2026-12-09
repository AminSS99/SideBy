/** Fixed official targets only. Comparison citations are never requested here. */
export const ARTIFICIAL_ANALYSIS_API_URL = 'https://artificialanalysis.ai/api/v2/language/models/free';
export const DESIGN_ARENA_URL = 'https://www.designarena.ai/leaderboard';
export const VALS_URL = 'https://www.vals.ai/home';
export const MAX_PROVIDER_BYTES = 2 * 1024 * 1024;
export const MAX_AA_PAGES = 3;
const allowed = new Set([DESIGN_ARENA_URL, VALS_URL, ARTIFICIAL_ANALYSIS_API_URL,
  ...Array.from({ length: MAX_AA_PAGES }, (_, index) => `${ARTIFICIAL_ANALYSIS_API_URL}?page=${index + 1}`)]);
export type BenchmarkFetch = typeof fetch;
export class BenchmarkHttpError extends Error {
  constructor(public readonly status: number) { super(`Benchmark provider returned HTTP ${status}.`); }
}
export async function fetchOfficialText(url: string, options: { fetcher?: BenchmarkFetch; apiKey?: string; signal?: AbortSignal; maxBytes?: number } = {}): Promise<string> {
  if (!allowed.has(url)) throw new Error('Unapproved benchmark URL.');
  if (options.apiKey && !url.startsWith(ARTIFICIAL_ANALYSIS_API_URL)) throw new Error('Credentials are restricted to Artificial Analysis.');
  const signal = options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(5000)]) : AbortSignal.timeout(5000);
  const response = await (options.fetcher ?? fetch)(url, {
    method: 'GET', redirect: 'error', signal,
    headers: { 'User-Agent': 'SideBy-Benchmark/1.0', Accept: url.startsWith(ARTIFICIAL_ANALYSIS_API_URL) ? 'application/json' : 'text/html', ...(options.apiKey ? { 'x-api-key': options.apiKey } : {}) },
  });
  if (!response.ok) { await response.body?.cancel(); throw new BenchmarkHttpError(response.status); }
  const limit = Math.min(options.maxBytes ?? MAX_PROVIDER_BYTES, MAX_PROVIDER_BYTES);
  const length = Number(response.headers.get('content-length'));
  if (Number.isFinite(length) && length > limit) { await response.body?.cancel(); throw new Error('Benchmark response is too large.'); }
  if (!response.body) throw new Error('Benchmark provider returned an empty body.');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) { await reader.cancel(); throw new Error('Benchmark response is too large.'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks).toString('utf8');
}
