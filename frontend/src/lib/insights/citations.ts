/**
 * Citation formatting for research sources.
 *
 * SideBy records a title, URL and retrieval time per source — not authors or
 * publication dates — so citations say "n.d." rather than inventing either.
 */
import { hostnameOf } from "./credibility.js";
import type { InsightSource } from "./types.js";

export type CitationStyle = "apa" | "mla" | "chicago" | "bibtex" | "ris" | "markdown";

export const CITATION_STYLES: readonly CitationStyle[] = ["apa", "mla", "chicago", "bibtex", "ris", "markdown"] as const;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTHS_SHORT = ["Jan.", "Feb.", "Mar.", "Apr.", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."];

const accessedDate = (source: InsightSource, now: Date): Date => {
  const parsed = source.fetchedAt ? new Date(source.fetchedAt) : null;
  return parsed && Number.isFinite(parsed.getTime()) ? parsed : now;
};

const siteName = (url: string) => {
  const host = hostnameOf(url);
  if (!host) return "Unknown site";
  return host;
};

const cleanTitle = (title: string, url: string) => (title || "").replace(/\s+/g, " ").trim() || siteName(url);

const bibtexEscape = (value: string) => value.replace(/([{}\\&%$#_^~])/g, "\\$1");

const bibtexKey = (source: InsightSource, index: number) => {
  const host = (hostnameOf(source.url) ?? "source").split(".")[0].replace(/[^a-z0-9]/gi, "");
  return `${host || "source"}${index + 1}`;
};

export const formatCitation = (source: InsightSource, style: CitationStyle, index = 0, now = new Date()): string => {
  const date = accessedDate(source, now);
  const title = cleanTitle(source.title, source.url);
  const site = siteName(source.url);
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth();
  const d = date.getUTCDate();
  const iso = date.toISOString().slice(0, 10);
  switch (style) {
    case "apa":
      return `${title}. (n.d.). ${site}. Retrieved ${MONTHS[m]} ${d}, ${y}, from ${source.url}`;
    case "mla":
      return `"${title}." ${site}, ${source.url}. Accessed ${d} ${MONTHS_SHORT[m]} ${y}.`;
    case "chicago":
      return `"${title}." ${site}. Accessed ${MONTHS[m]} ${d}, ${y}. ${source.url}.`;
    case "bibtex":
      return [
        `@misc{${bibtexKey(source, index)},`,
        `  title = {${bibtexEscape(title)}},`,
        `  howpublished = {\\url{${source.url}}},`,
        `  note = {Accessed: ${iso}},`,
        `  organization = {${bibtexEscape(site)}}`,
        `}`,
      ].join("\n");
    case "ris":
      return ["TY  - ELEC", `TI  - ${title}`, `UR  - ${source.url}`, `PB  - ${site}`, `Y2  - ${iso}`, "ER  - "].join("\n");
    case "markdown":
    default:
      return `[${title.replace(/([[\]])/g, "\\$1")}](${source.url}) — ${site}, accessed ${iso}`;
  }
};

export const formatBibliography = (sources: InsightSource[], style: CitationStyle, now = new Date()): string => {
  const unique = sources.filter((source, index, all) => source?.url && all.findIndex((other) => other.url === source.url) === index);
  const entries = unique.map((source, index) => formatCitation(source, style, index, now));
  if (style === "bibtex" || style === "ris") return entries.join("\n\n");
  if (style === "markdown") return entries.map((entry, index) => `${index + 1}. ${entry}`).join("\n");
  return [...entries].sort((x, y) => x.localeCompare(y)).join("\n\n");
};

export const citationFileMeta = (style: CitationStyle): { extension: string; mime: string } => {
  if (style === "bibtex") return { extension: "bib", mime: "application/x-bibtex;charset=utf-8" };
  if (style === "ris") return { extension: "ris", mime: "application/x-research-info-systems;charset=utf-8" };
  if (style === "markdown") return { extension: "md", mime: "text/markdown;charset=utf-8" };
  return { extension: "txt", mime: "text/plain;charset=utf-8" };
};
