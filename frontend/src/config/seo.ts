import { brand } from "./brand.js";

export const canonicalOrigin = brand.url;

/** Public routes shared by metadata, build-time HTML, and both sitemaps. */
export const publicPages: Record<string, {
  title: string;
  description: string;
  label: string;
  heading: string;
  source: string;
}> = {
  "/": {
    title: "SideBy — AI Comparisons with Sources",
    description: "SideBy compares products, software, places, and more with cited sources, scored criteria, and an AI verdict you can verify.",
    label: "Home", heading: "Compare your options. Find your fit.", source: "src/pages/Index.tsx",
  },
  "/features": {
    title: "AI Comparison Features | SideBy",
    description: "Explore SideBy's source-backed research, evidence extraction, adaptive scoring, refreshes, and comparison sharing.",
    label: "Features", heading: "From open question to inspectable answer.", source: "src/pages/Features.tsx",
  },
  "/pricing": {
    title: "SideBy Pricing — SnapSolve Ecosystem Plans",
    description: "See the shared Flow, Pulse, Core, and Orbit plans that cover SideBy and the SnapSolve product ecosystem.",
    label: "Pricing", heading: "Plans for SideBy and the SnapSolve ecosystem", source: "src/pages/Pricing.tsx",
  },
  "/docs": {
    title: "SideBy Documentation — Compare, Score, and Verify",
    description: "Learn how to research, score, verify, export, and share source-backed comparisons with SideBy.",
    label: "Documentation", heading: "The SideBy field guide", source: "src/pages/Docs.tsx",
  },
  "/ios": {
    title: "SideBy for iOS — iPhone and iPad App Preview",
    description: "Preview the upcoming SideBy app for iPhone and iPad, with plans for offline comparison briefs, research notifications, and quick verdict lookup.",
    label: "iOS app", heading: "SideBy for iOS is on the way.", source: "src/pages/IosApp.tsx",
  },
  "/about": {
    title: "About SideBy — Source-Backed AI Research",
    description: "SideBy turns a comparison question into a structured research trail: options, dimensions, evidence, scores, and a verdict you can challenge. Made by SnapSolve Ink.",
    label: "About", heading: "Decisions deserve more than a confident paragraph.", source: "src/pages/About.tsx",
  },
  "/blog": {
    title: "SideBy Field Notes — Better Comparison Research",
    description: "Practical notes on comparison research, source quality, scoring, and auditable AI decisions.",
    label: "Field notes", heading: "Better research habits for hard choices.", source: "src/pages/Blog.tsx",
  },
  "/changelog": {
    title: "SideBy Changelog — Release Notes",
    description: "Release notes for SideBy's comparison workspace.",
    label: "Changelog", heading: "SideBy changelog", source: "src/pages/Changelog.tsx",
  },
  "/contact": {
    title: "Contact SideBy — Support and Product Questions",
    description: "Contact SideBy about product questions, beta access, support, privacy, or security.",
    label: "Contact", heading: "Contact SideBy", source: "src/pages/Contact.tsx",
  },
  "/legal/privacy": {
    title: "Privacy Policy | SideBy", description: "Read the SideBy privacy policy.",
    label: "Privacy policy", heading: "SideBy privacy policy", source: "src/pages/legal/PrivacyPolicy.tsx",
  },
  "/legal/terms": {
    title: "Terms of Service | SideBy", description: "Read the SideBy terms of service.",
    label: "Terms of service", heading: "SideBy terms of service", source: "src/pages/legal/TermsOfService.tsx",
  },
  "/legal/cookies": {
    title: "Cookie Policy | SideBy", description: "Learn how SideBy uses cookies and similar technologies.",
    label: "Cookie policy", heading: "SideBy cookie policy", source: "src/pages/legal/CookiesPolicy.tsx",
  },
  "/legal/refund": {
    title: "Refund Policy | SideBy", description: "Read how shared SnapSolve subscriptions, cancellations, and refund requests apply to SideBy.",
    label: "Refund policy", heading: "SideBy refund policy", source: "src/pages/legal/RefundPolicy.tsx",
  },
  "/legal/security": {
    title: "Security | SideBy", description: "Review SideBy's identity, data, secrets, and browser security controls.",
    label: "Security", heading: "SideBy security overview", source: "src/pages/legal/SecurityOverview.tsx",
  },
};

export const normalizePublicPath = (pathname: string) => pathname.replace(/\/+$/, "") || "/";
