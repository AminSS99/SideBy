/** Fired after a comparison job is created, refreshed or retried, so the research island starts watching right away. */
export const RESEARCH_STARTED_EVENT = "sideby:research-started";

export const notifyResearchStarted = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(RESEARCH_STARTED_EVENT));
};
