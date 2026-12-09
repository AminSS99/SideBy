import { COMPARISON_DIRECTORY } from "./comparisonDirectory.js";

type PageMetadata = {
  title: string;
  description: string;
};

const directoryPages: Record<string, PageMetadata> = Object.fromEntries(
  COMPARISON_DIRECTORY.map((category) => [
    `/explore/${category.slug}`,
    {
      title: `${category.headline} | SideBy`,
      description: category.summary,
    },
  ]),
);

const directoryIntros: Record<string, { heading: string; answer: string }> = Object.fromEntries(
  COMPARISON_DIRECTORY.map((category) => [
    `/explore/${category.slug}`,
    {
      heading: category.headline,
      answer: `${category.summary} Popular matchups: ${category.matchups
        .slice(0, 4)
        .map((m) => `${m.entityA} vs ${m.entityB}`)
        .join(", ")}.`,
    },
  ]),
);

export const publicPages: Record<string, PageMetadata> = {
  "/": {
    title: "SideBy.ink | AI Comparison Tool with Cited Sources",
    description:
      "Compare options with cited sources, scored criteria, and an auditable AI verdict.",
  },
  "/explore": {
    title: "Comparison Directory & Categories | SideBy",
    description:
      "Browse 28 SideBy comparison categories across cities, frameworks, websites, books, AI models, hardware, and finance.",
  },
  ...directoryPages,
  "/features": {
    title: "Features | SideBy",
    description:
      "Explore SideBy's source-backed research, evidence extraction, adaptive scoring, refreshes, and comparison sharing.",
  },
  "/changelog": {
    title: "Changelog | SideBy",
    description: "Verified release notes for the SideBy comparison workspace.",
  },
  "/pricing": {
    title: "SnapSolve Ecosystem Pricing | SideBy",
    description:
      "See the shared Flow, Pulse, Core, and Orbit plans that cover SideBy and the SnapSolve product ecosystem.",
  },
  "/docs": {
    title: "Documentation | SideBy",
    description:
      "Learn how to research, score, verify, export, and share source-backed comparisons with SideBy.",
  },
  "/ios": {
    title: "SideBy for iPhone and iPad | Coming Soon",
    description: "The native SideBy app for iPhone and iPad is in development. Join the TestFlight waitlist or install the web app from Safari today.",
  },
  "/about": {
    title: "About | SideBy",
    description:
      "Learn how SideBy turns research into transparent, source-backed decisions.",
  },
  "/blog": {
    title: "Field Notes | SideBy",
    description:
      "Practical notes on comparison research, source quality, scoring, and auditable AI decisions.",
  },
  "/contact": {
    title: "Contact | SideBy",
    description:
      "Contact SideBy about product questions, beta access, support, privacy, or security.",
  },
  "/legal/privacy": {
    title: "Privacy Policy | SideBy",
    description: "Read the SideBy privacy policy.",
  },
  "/legal/terms": {
    title: "Terms of Service | SideBy",
    description: "Read the SideBy terms of service.",
  },
  "/legal/cookies": {
    title: "Cookie Policy | SideBy",
    description: "Learn how SideBy uses cookies and similar technologies.",
  },
  "/legal/refund": {
    title: "Refund Policy | SideBy",
    description: "Read how shared SnapSolve subscriptions, cancellations, and refund requests apply to SideBy.",
  },
  "/legal/security": {
    title: "Security | SideBy",
    description:
      "Review SideBy's identity, data, secrets, and browser security controls.",
  },
};

export const canonicalOrigin = "https://sideby.ink";

export function normalizePublicPath(pathname: string): string {
  return pathname.replace(/\/+$/, "") || "/";
}

/** Plain-text versions of content already offered on each public page. */
export const publicPageIntros: Record<string, { heading: string; answer: string }> = {
  "/explore": {
    heading: "SideBy Comparison Directory (28 Categories)",
    answer:
      "Browse source-backed comparison categories across cities, countries, frameworks, programming languages, databases, websites, books, AI models, hardware, careers, and educational finance.",
  },
  ...directoryIntros,
  "/features": { heading: "How SideBy compares options", answer: "SideBy researches two options against the criteria you supply. It puts scored criteria and cited claims next to each other, so you can check the evidence behind the verdict." },
  "/pricing": { heading: "SideBy and SnapSolve pricing", answer: "SideBy is part of the shared SnapSolve subscription. The plans are Flow, Pulse, Core, and Orbit. Compare the plans to see their included usage and choose one for your workflow." },
  "/docs": { heading: "How to run a source-backed comparison", answer: "Name two options, give SideBy your decision context, and review the proposed criteria. After the run, open the evidence drawer to check the sources behind important claims." },
  "/changelog": { heading: "SideBy changelog", answer: "Visit the SideBy changelog for updates to the comparison workspace." },
  "/ios": { heading: "SideBy for iPhone and iPad is coming", answer: "The native iOS and iPadOS apps are still in development. Join the TestFlight waitlist for early access, or install the existing SideBy web app from Safari." },
  "/about": { heading: "About SideBy", answer: "SideBy is a source-backed comparison tool from SnapSolve. It shows the evidence and decision criteria behind a verdict, so you can check how the conclusion was reached." },
  "/blog": { heading: "SideBy Field Notes", answer: "Read about comparison research, evaluating source quality, and interpreting AI-generated scores and verdicts." },
  "/contact": { heading: "Contact SideBy", answer: "Use SideBy's contact page for product questions, access, support, privacy, or security concerns." },
  "/legal/privacy": { heading: "SideBy Privacy Policy", answer: "Read the SideBy privacy policy for information on how SideBy handles personal data." },
  "/legal/terms": { heading: "SideBy Terms of Service", answer: "Read the terms that apply when using SideBy." },
  "/legal/cookies": { heading: "SideBy Cookie Policy", answer: "Read how SideBy uses cookies and similar technologies." },
  "/legal/refund": { heading: "SideBy Refund Policy", answer: "Read how shared SnapSolve subscriptions, cancellations, and refund requests apply to SideBy." },
  "/legal/security": { heading: "SideBy security overview", answer: "Read about the controls SideBy uses for identity, data, secrets, and browser security." },
};
