/**
 * Turns a sentence such as "Should I buy an iPhone or a Samsung for photos?"
 * into options and context. It only proposes a split; the person confirms it.
 */
export interface ParsedRequest {
  options: string[];
  context: string;
}

const LEAD_INS = [
  /^(?:please\s+)?(?:help me\s+(?:to\s+)?)?(?:choose|decide|pick)\s+(?:between\s+)?/i,
  /^(?:should|shall|can)\s+i\s+(?:buy|get|choose|use|pick|learn|take|visit|study at|study in|move to|live in|switch to|go with|go to)\s+/i,
  /^(?:which|what)(?:\s+one)?(?:\s+is|'s|\s+should i (?:buy|use|choose|pick|get))?\s+(?:better|best)?\s*[:,-]?\s*/i,
  /^(?:what(?:'s| is)\s+the\s+)?difference\s+between\s+/i,
  /^compare\s+(?:between\s+)?/i,
  /^(?:что лучше|что выбрать|сравни(?:ть)?|какой лучше|какая лучше)\s*[:,—-]?\s*/iu,
  /^(?:müqayisə et|hansı yaxşıdır)\s*[:,—-]?\s*/iu,
];

const VERSUS = /\s+(?:vs\.?|v\.s\.|versus|против|qarşı)\s+/iu;
const ALTERNATIVE = /\s+(?:or|или|yoxsa|və ya)\s+/iu;
const CONJUNCTION = /\s+(?:and|и|və)\s+/iu;
const CONTEXT = /\s+(?:for|для)\s+(.+)$/iu;
// "Is X or Y better?" wraps the options in a question rather than leading into them.
const VERDICT_TAIL = /\s+(?:(?:a|the)\s+)?(?:better|best|cheaper|faster|safer|stronger|лучше|дешевле|(?:daha\s+)?yaxşıdır)(?:\s+(?:choice|option|buy|one))?$/iu;
const QUESTION_VERB = /^(?:is|are|would)\s+/i;

const tidy = (value: string) =>
  value
    .replace(/^(?:a|an|the)\s+/i, "")
    .replace(/^["'“«]+|["'”»]+$/g, "")
    .replace(/[?!.,;:]+$/g, "")
    .trim();

export function parseRequest(input: string): ParsedRequest | null {
  let text = input.trim().replace(/\s+/g, " ").replace(/[?!]+$/g, "");
  if (text.length < 4 || text.length > 300) return null;

  let ledIn = false;
  for (const pattern of LEAD_INS) {
    const next = text.replace(pattern, "");
    if (next !== text) {
      text = next;
      ledIn = true;
      break;
    }
  }

  let context = "";
  const tail = text.match(CONTEXT);
  if (tail) {
    context = tail[1].replace(/[?!.,;:]+$/g, "").trim();
    text = text.slice(0, tail.index);
  }

  if (ALTERNATIVE.test(text) && VERDICT_TAIL.test(text)) {
    text = text.replace(VERDICT_TAIL, "").replace(QUESTION_VERB, "");
  }

  // Commas list options only once another separator shows this is a comparison.
  let parts: string[];
  if (VERSUS.test(text)) {
    parts = text.split(new RegExp(`${VERSUS.source}|\\s*,\\s*`, "iu"));
  } else if (ALTERNATIVE.test(text)) {
    parts = text.split(new RegExp(`${ALTERNATIVE.source}|\\s*,\\s*`, "iu"));
  } else if (ledIn && CONJUNCTION.test(text)) {
    // "and" separates options only after "compare" or "between".
    parts = text.split(new RegExp(`${CONJUNCTION.source}|\\s*,\\s*`, "iu"));
  } else {
    return null;
  }

  const options = parts.map(tidy).filter(Boolean);
  if (options.length < 2 || options.length > 4) return null;
  if (options.some((option) => option.length > 60 || option.split(" ").length > 6)) return null;
  if (new Set(options.map((option) => option.toLocaleLowerCase())).size !== options.length) return null;
  return { options, context };
}
