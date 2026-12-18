/** Research settings and measurements shared by the API and the app. */

export type ResearchDepth = "standard" | "deep";

export interface DepthProfile {
  queriesPerEntity: number;
  resultsPerQuery: number;
  sourcesPerEntity: number;
  pagesRead: number;
  pagesPerEntity: number;
  charsPerPage: number;
  factTokens: number;
  /** Floor for the per-job search budget. */
  searchCalls: number;
  /** Daily research credits one run uses. */
  credits: number;
}

export const RESEARCH_DEPTH: Record<ResearchDepth, DepthProfile> = {
  standard: {
    queriesPerEntity: 4, resultsPerQuery: 3, sourcesPerEntity: 8, pagesRead: 8, pagesPerEntity: 3,
    charsPerPage: 3000, factTokens: 4000, searchCalls: 12, credits: 1,
  },
  deep: {
    queriesPerEntity: 6, resultsPerQuery: 5, sourcesPerEntity: 12, pagesRead: 14, pagesPerEntity: 6,
    charsPerPage: 4000, factTokens: 7000, searchCalls: 22, credits: 2,
  },
};

export const toResearchDepth = (value: unknown): ResearchDepth => (value === "deep" ? "deep" : "standard");

/** Stored as the failure reason when the requester stops a run. */
export const RESEARCH_STOPPED_MESSAGE = "Research stopped at your request.";

/** Everything here is counted while the research runs; nothing is estimated. */
export interface ResearchStats {
  depth: ResearchDepth;
  durationMs: number;
  /** Search results returned, including repeats. */
  resultsReturned: number;
  /** Distinct pages among those results. */
  pagesDiscovered: number;
  /** Pages kept as sources for this comparison. */
  sourcesKept: number;
  domains: number;
  /** Pages read in full; the rest contributed their search snippet. */
  pagesRead: number;
  factsExtracted: number;
  /** Facts whose citation resolves to one of the kept sources. */
  factsCited: number;
  dimensionsCompared: number;
  /** Entity + dimension pairs backed by two or more independent domains. */
  corroboratedPoints: number;
}
