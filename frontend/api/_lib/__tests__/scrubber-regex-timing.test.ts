import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import { scrubServerEvent, stripQueryParams, stripUrlQuery } from "../sentry-scrub.js";

/**
 * Round 6 (SnapReview M1/L1): scrubbers run on attacker-influenced text
 * (third-party page titles, provider errors, URLs), so every regex in them
 * must stay linear. Each check gets a generous wall-clock budget: linear
 * passes over these inputs take a few milliseconds, the quadratic patterns
 * they replace took seconds.
 */
const SIZE = 200_000;
const BUDGET_MS = 250;

function timeMs(run: () => unknown): number {
  const started = performance.now();
  run();
  return performance.now() - started;
}

describe("server scrubber regex timing", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("M1: stripQueryParams is linear on whitespace runs with no params tail", () => {
    for (const input of [" ".repeat(SIZE), `a${" \t\n".repeat(SIZE / 3)}b`, "\n".repeat(SIZE)]) {
      let output = "";
      expect(timeMs(() => { output = stripQueryParams(input); })).toBeLessThan(BUDGET_MS);
      expect(output).toBe(input);
    }
  });

  it("M1: keeps the Drizzle params-tail output unchanged", () => {
    expect(stripQueryParams("Failed query: select 1\nparams: a,b")).toBe("Failed query: select 1");
    expect(stripQueryParams("Failed query: select 1  \n  params: user_1")).toBe("Failed query: select 1");
    expect(stripQueryParams("Failed query: select 1")).toBe("Failed query: select 1");
    expect(stripQueryParams("trailing space kept ")).toBe("trailing space kept ");
    expect(stripQueryParams("params: only")).toBe("");
    expect(stripQueryParams("myparams: not a tail")).toBe("myparams: not a tail");
  });

  it("M1: the logger path stays fast for a huge third-party page title", async () => {
    vi.stubEnv("VERCEL", "0");
    vi.stubEnv("NODE_ENV", "development");
    vi.resetModules();
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { logger } = await import("../log.js");
    const title = `Title${" ".repeat(SIZE)}end`;
    expect(timeMs(() => logger.info("Firecrawl extraction completed", { title }))).toBeLessThan(BUDGET_MS);
  });

  it("L1: Postgres key-detail redaction is linear on repeated 'Key (' with no ')='", () => {
    for (const input of ["Key (".repeat(SIZE / 5), "Key (a)=(".repeat(SIZE / 9), `Key (a)=(${"(".repeat(SIZE)}`, `Key (${"a".repeat(SIZE)}`]) {
      expect(timeMs(() => stripQueryParams(input))).toBeLessThan(BUDGET_MS);
    }
  });

  it("L1: still redacts key-detail values, including nested and unterminated ones", () => {
    expect(stripQueryParams('violates "fk_users" Key (id)=(user_1) is not present')).toBe(
      'violates "fk_users" Key (id)=([redacted]) is not present',
    );
    expect(stripQueryParams("Key (a, b)=(x(1), y) already exists")).toBe("Key (a, b)=([redacted]) already exists");
    expect(stripQueryParams("Key (a)=(1) and Key (b)=(2)")).toBe("Key (a)=([redacted]) and Key (b)=([redacted])");
    // Unterminated value: the rest of the line is dropped, never echoed.
    expect(stripQueryParams("Key (email)=(user@example.com\nnext line")).toBe("Key (email)=([redacted])\nnext line");
  });

  it("scrubServerEvent stays fast on huge keys, URLs and bearer runs", () => {
    const event = {
      request: { url: `/api${"?".repeat(SIZE)}`, headers: { ["x".repeat(SIZE)]: "v" } },
      transaction: "#".repeat(SIZE),
      message: `bearer${" ".repeat(SIZE)}`,
      extra: {
        ["user_".repeat(SIZE / 5)]: "v",
        ["http.request.header.".repeat(SIZE / 20)]: "v",
        [`url${"a".repeat(SIZE)}`]: `x${"?".repeat(SIZE)}`,
      },
    };
    expect(timeMs(() => scrubServerEvent(event))).toBeLessThan(BUDGET_MS);
    expect(timeMs(() => stripUrlQuery("?#".repeat(SIZE / 2)))).toBeLessThan(BUDGET_MS);
  });
});

/**
 * Generic guard: every regex literal in the scrubber sources is run against
 * adversarial inputs built from its own literal fragments, so a new
 * super-linear regex fails the suite. `new RegExp(...)` is forbidden in these
 * files because this scan cannot see it.
 */
const ROOT = path.resolve(__dirname, "../../..");
const SCRUBBER_SOURCES = ["api/_lib/sentry-scrub.ts", "api/_lib/log.ts", "src/lib/sentry.ts"];
const GENERIC_SIZE = 100_000;

function regexLiterals(file: string): RegExp[] {
  const source = ts.createSourceFile(file, readFileSync(path.join(ROOT, file), "utf8"), ts.ScriptTarget.Latest, true);
  const found: RegExp[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isRegularExpressionLiteral(node)) {
      const text = node.text;
      const end = text.lastIndexOf("/");
      found.push(new RegExp(text.slice(1, end), text.slice(end + 1)));
    }
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "RegExp") {
      throw new Error(`${file}: dynamic RegExp is not covered by the timing scan`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** Literal runs of a pattern ("Key (", "params:", "bearer ") used as attack tokens. */
function literalRuns(pattern: string): string[] {
  const runs: string[] = [];
  let current = "";
  const flush = () => {
    if (current) runs.push(current);
    current = "";
  };
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index];
    if (char === "\\") {
      const next = pattern[index + 1] ?? "";
      index += 1;
      if (next === "s") current += " ";
      else if (next === "n") current += "\n";
      else if (/[A-Za-z0-9]/.test(next)) flush();
      else current += next;
    } else if ("()[]{}.*+?^$|".includes(char)) {
      flush();
    } else {
      current += char;
    }
  }
  flush();
  return runs;
}

function adversarialInputs(regex: RegExp): string[] {
  const tokens = new Set([...literalRuns(regex.source), " ", "\n", "\t", "a", "(", ")", "?", "#", "=", ":", "-", "_", "Key (", "params", "bearer "]);
  const inputs: string[] = [];
  for (const token of tokens) {
    const times = Math.ceil(GENERIC_SIZE / token.length);
    inputs.push(token.repeat(times), `${token}${" ".repeat(GENERIC_SIZE)}`, `${token} `.repeat(times / 2), `${token}(`.repeat(times / 2));
  }
  return inputs;
}

describe("every scrubber regex is linear on adversarial input", () => {
  for (const file of SCRUBBER_SOURCES) {
    const regexes = regexLiterals(file);

    it(`${file} has regex literals to check`, () => {
      expect(regexes.length).toBeGreaterThan(0);
    });

    for (const regex of regexes) {
      it(`${file} ${regex}`, () => {
        for (const input of adversarialInputs(regex)) {
          const elapsed = timeMs(() => input.replace(new RegExp(regex.source, regex.flags), ""));
          expect(elapsed, `input starting ${JSON.stringify(input.slice(0, 24))}`).toBeLessThan(BUDGET_MS);
        }
      });
    }
  }
});
