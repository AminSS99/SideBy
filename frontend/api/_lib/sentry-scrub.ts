/**
 * Server Sentry privacy guards (no @sentry/node import, so routes and tests can
 * use them without loading the SDK).
 *
 * drizzle-orm >= 0.44 wraps driver errors in DrizzleQueryError whose message is
 * "Failed query: <sql>\nparams: <bound values>". Bound values carry personal
 * data (Clerk user ids, client IPs, user agents, emails), so they must never
 * reach Sentry: not in exception values, messages, breadcrumbs (console
 * breadcrumbs echo logged errors), extra, or contexts (ExtraErrorData copies
 * error own-properties such as `params` and `cause`).
 */

/**
 * Every regex here runs on attacker-influenced text (provider errors, page
 * titles, URLs) and must stay linear: no unbounded quantifier may sit before
 * a part that can fail at every start position. The timing suite
 * (scrubber-regex-timing.test.ts) checks each regex literal in this file.
 *
 * Deliberately matches any "params:" word, not just Drizzle's "\nparams:"
 * line: over-scrubbing a debug message is the fail-safe direction.
 */
const PARAMS_TAIL = /\bparams:[\s\S]*$/i;
const MAX_DEPTH = 6;

/**
 * Postgres detail text such as `Key (clerk_user_id)=(user_123)` echoes row
 * values. Scanned linearly with `indexOf("Key (")` to avoid regex rescans on
 * adversarial input with repeated `Key (` prefixes and no `)=(`.
 */
const KEY_DETAIL_MARKER = "Key (";
const KEY_DETAIL_MAX_COLUMNS_LEN = 200;

const BEARER_TOKEN = /\bbearer\s+[^\s"',]+/gi;

function isWordChar(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95
  );
}

function dropParamsTail(text: string): string {
  const stripped = text.replace(PARAMS_TAIL, "");
  // Also drop the whitespace that separated the tail ("...select 1\nparams:").
  return stripped.length === text.length ? text : stripped.trimEnd();
}

/**
 * Replaces each key-detail value, balanced parentheses included, with
 * `([redacted])`. An unterminated value is redacted to the end of its line.
 */
function redactKeyDetails(text: string): string {
  let output = "";
  let copiedUpTo = 0;
  let matched = false;
  let searchFrom = 0;
  while (searchFrom < text.length) {
    const start = text.indexOf(KEY_DETAIL_MARKER, searchFrom);
    if (start === -1) break;
    if (start > 0 && isWordChar(text.charCodeAt(start - 1))) {
      searchFrom = start + 1;
      continue;
    }
    const colsStart = start + KEY_DETAIL_MARKER.length;
    const colsEndLimit = Math.min(text.length, colsStart + KEY_DETAIL_MAX_COLUMNS_LEN);
    let colsEnd = colsStart;
    while (colsEnd < colsEndLimit) {
      const ch = text.charCodeAt(colsEnd);
      if (ch === 41 || ch === 10) break; // ')' or '\n'
      colsEnd += 1;
    }
    if (
      colsEnd >= text.length ||
      text.charCodeAt(colsEnd) !== 41 ||
      text.charCodeAt(colsEnd + 1) !== 61 || // '='
      text.charCodeAt(colsEnd + 2) !== 40 // '('
    ) {
      // Advance past only the marker so a nested/later `Key (col)=(val)` inside
      // an unterminated or overlong `Key (` span is never skipped.
      searchFrom = start + KEY_DETAIL_MARKER.length;
      continue;
    }
    matched = true;
    const valueStart = colsEnd + 3;
    let depth = 1;
    let index = valueStart;
    for (; index < text.length && text[index] !== "\n"; index += 1) {
      if (text[index] === "(") depth += 1;
      else if (text[index] === ")" && --depth === 0) break;
    }
    output += `${text.slice(copiedUpTo, valueStart - 1)}([redacted])`;
    copiedUpTo = depth === 0 ? index + 1 : index;
    searchFrom = copiedUpTo;
  }
  return matched ? output + text.slice(copiedUpTo) : text;
}

/**
 * Drops a Drizzle "params:" tail, redacts Postgres key-detail values and bearer
 * tokens; keeps SQL text, SQLSTATE and constraint names.
 */
export function stripQueryParams(text: string): string {
  return redactKeyDetails(dropParamsTail(text)).replace(BEARER_TOKEN, "Bearer [redacted]");
}

/**
 * Attribute keys whose values identify the requester: user agent, client IP
 * (any proxy/CDN spelling), Vercel geo headers, cookies and query strings.
 * Matched against context, breadcrumb, span and extra keys (M-2).
 */
const SENSITIVE_ATTRIBUTE_KEY =
  /^(?:ip|geo)$|user[_.-]?agent|client[_.-]?ip|client\.address|peer\.(?:ip|address|name)|remote[_.-]?addr|ip[_.-]?address|x[_-]forwarded|^forwarded$|x[_-]real[_-]ip|cf[_-]connecting[_-]ip|true[_-]client[_-]ip|x[_-]vercel[_-]ip|x[_-]vercel[_-]forwarded|cookie|query[_.-]?string|(?:^|\.)query$|(?:^|\.)fragment$/i;

/** OpenTelemetry span attributes that copy request/response headers. */
const HEADER_ATTRIBUTE_KEY = /^http\.(?:request|response)\.header\.(.+)$/i;

/** Keys whose string values are URLs: their query and fragment are dropped. */
const URL_ATTRIBUTE_KEY = /url|target|^(?:from|to|transaction|name|description)$/i;

/** Request headers that may reach Sentry; every other header is dropped. */
const ALLOWED_REQUEST_HEADERS = new Set([
  "accept",
  "accept-encoding",
  "content-length",
  "content-type",
  "host",
  "x-vercel-id",
]);

/** Removes `?query` and `#fragment` from a URL or path; other text is unchanged. */
export function stripUrlQuery(value: string): string {
  return value.replace(/[?#][\s\S]*$/, "");
}

function scrubValue(value: unknown, depth: number): unknown {
  if (typeof value === "string") return stripQueryParams(value);
  if (!value || typeof value !== "object" || depth >= MAX_DEPTH) return value;
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) value[index] = scrubValue(value[index], depth + 1);
    return value;
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    const headerAttribute = HEADER_ATTRIBUTE_KEY.exec(key);
    const headerAllowed = headerAttribute
      ? ALLOWED_REQUEST_HEADERS.has(headerAttribute[1].toLowerCase().replace(/_/g, "-"))
      : true;
    if (key === "params" || !headerAllowed || SENSITIVE_ATTRIBUTE_KEY.test(key)) {
      delete record[key];
      continue;
    }
    const scrubbed = scrubValue(record[key], depth + 1);
    record[key] = typeof scrubbed === "string" && URL_ATTRIBUTE_KEY.test(key) ? stripUrlQuery(scrubbed) : scrubbed;
  }
  return value;
}

type ScrubbableRequest = {
  url?: string;
  query_string?: unknown;
  cookies?: unknown;
  data?: unknown;
  env?: unknown;
  headers?: Record<string, string>;
};

type ScrubbableEvent = {
  message?: string;
  transaction?: string;
  logentry?: { message?: string; params?: unknown[] };
  exception?: { values?: Array<{ value?: string }> };
  breadcrumbs?: Array<{ message?: string; data?: Record<string, unknown> }>;
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
  request?: ScrubbableRequest;
  user?: Record<string, unknown>;
  spans?: Array<{ description?: string; data?: Record<string, unknown> }>;
};

function scrubRequest(request: ScrubbableRequest) {
  // Parsed cookies hold Clerk's `__session` JWT; bodies hold consent choices
  // and emails; the query string can carry ids. None of it is needed to debug.
  delete request.cookies;
  delete request.data;
  delete request.query_string;
  delete request.env;
  if (typeof request.url === "string") request.url = stripUrlQuery(request.url);
  if (request.headers) {
    const headers = request.headers;
    for (const key of Object.keys(headers)) {
      if (!ALLOWED_REQUEST_HEADERS.has(key.toLowerCase())) delete headers[key];
    }
  }
}

/**
 * Server `beforeSend` / `beforeSendTransaction`: drops requester identity
 * (cookies, IP, geo, user agent, query strings, bodies) and every bound query
 * parameter.
 */
export function scrubServerEvent<T>(event: T): T {
  const target = event as unknown as ScrubbableEvent;
  if (target.request) scrubRequest(target.request);
  if (target.user) {
    delete target.user.ip_address;
    delete target.user.geo;
  }
  if (typeof target.transaction === "string") target.transaction = stripUrlQuery(target.transaction);
  if (typeof target.message === "string") target.message = stripQueryParams(target.message);
  if (target.logentry) {
    if (typeof target.logentry.message === "string") target.logentry.message = stripQueryParams(target.logentry.message);
    delete target.logentry.params;
  }
  for (const value of target.exception?.values ?? []) {
    if (typeof value.value === "string") value.value = stripQueryParams(value.value);
  }
  for (const crumb of target.breadcrumbs ?? []) {
    if (typeof crumb.message === "string") crumb.message = stripQueryParams(crumb.message);
    if (crumb.data) scrubValue(crumb.data, 0);
  }
  for (const span of target.spans ?? []) {
    if (typeof span.description === "string") span.description = stripUrlQuery(span.description);
    if (span.data) scrubValue(span.data, 0);
  }
  if (target.extra) scrubValue(target.extra, 0);
  if (target.contexts) scrubValue(target.contexts, 0);
  return event;
}

/** Server `beforeBreadcrumb`: no params tails, query strings or requester identity. */
export function scrubServerBreadcrumb<T extends { message?: string; data?: Record<string, unknown> }>(breadcrumb: T): T {
  if (typeof breadcrumb.message === "string") breadcrumb.message = stripQueryParams(breadcrumb.message);
  if (breadcrumb.data) scrubValue(breadcrumb.data, 0);
  return breadcrumb;
}

/**
 * Server `beforeSendSpan` (Sentry v11 streamed spans): drops requester
 * identity, headers, IP, UA, query/fragment attributes, and URL query tails
 * from streamed span names and attributes.
 */
export function scrubServerSpan<T extends { name?: string; attributes?: Record<string, unknown> }>(span: T): T {
  if (typeof span.name === "string") span.name = stripUrlQuery(span.name);
  if (span.attributes) scrubValue(span.attributes, 0);
  return span;
}

/**
 * Turns a database failure into an error that is safe to send to Sentry: only
 * a fixed label, the Postgres SQLSTATE and the constraint name survive. The
 * raw error (SQL, bound params, driver message) is never captured.
 */
export function toSanitizedDbError(label: string, error: unknown): {
  error: Error;
  tags: Record<string, string>;
} {
  let pgCode: string | undefined;
  let constraint: string | undefined;
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current && typeof current === "object"; depth += 1) {
    const candidate = current as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (!pgCode && typeof candidate.code === "string" && /^[0-9A-Z]{5}$/.test(candidate.code)) pgCode = candidate.code;
    if (!constraint && typeof candidate.constraint === "string" && /^[\w.]{1,63}$/.test(candidate.constraint)) {
      constraint = candidate.constraint;
    }
    current = candidate.cause;
  }
  const sanitized = new Error(label);
  sanitized.name = "SanitizedDbError";
  return {
    error: sanitized,
    tags: {
      ...(pgCode ? { pg_code: pgCode } : {}),
      ...(constraint ? { pg_constraint: constraint } : {}),
      error_type: error instanceof Error ? error.constructor.name.slice(0, 64) : typeof error,
    },
  };
}
