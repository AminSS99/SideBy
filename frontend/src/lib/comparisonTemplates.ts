/**
 * Built-in comparison templates. A template is a reusable research setup: a
 * query pattern with {a}/{b} slots, the criteria that matter for the
 * decision, and suggested priority weights (keys from PRIORITY_SYNONYMS so
 * they map onto whatever dimensions the research produces).
 */
export type ComparisonTemplate = {
  id: string;
  name: string;
  description: string;
  category: string;
  queryPattern: string;
  criteria: string[];
  weights: Record<string, number>;
  mustHaves: string[];
  example: { a: string; b: string };
  builtIn?: boolean;
};

export const BUILT_IN_TEMPLATES: ComparisonTemplate[] = [
  {
    id: "builtin-smartphone",
    name: "Smartphone upgrade",
    description: "Camera, battery and long-term software support for your next phone.",
    category: "consumer_electronics",
    queryPattern: "{a} vs {b}: camera, battery life, performance, software update policy and price",
    criteria: ["Camera", "Battery", "Performance", "Software support", "Price"],
    weights: { camera: 8, battery: 8, performance: 6, support: 7, price: 7 },
    mustHaves: [],
    example: { a: "Google Pixel 9", b: "iPhone 16" },
  },
  {
    id: "builtin-laptop",
    name: "Laptop for work",
    description: "Portability, battery, performance and repairability for a work machine.",
    category: "consumer_electronics",
    queryPattern: "{a} vs {b} laptop: performance, battery life, weight, display, ports and price",
    criteria: ["Performance", "Battery", "Weight", "Display", "Price"],
    weights: { performance: 8, battery: 9, design: 5, display: 6, price: 7 },
    mustHaves: [],
    example: { a: "MacBook Air M3", b: "Dell XPS 13" },
  },
  {
    id: "builtin-saas",
    name: "SaaS tool evaluation",
    description: "Pricing per seat, integrations, security posture and admin controls for a team rollout.",
    category: "software",
    queryPattern: "{a} vs {b} for teams: pricing per seat, integrations, security and compliance, admin features, support",
    criteria: ["Pricing", "Integrations", "Security", "Usability", "Support"],
    weights: { price: 7, ecosystem: 8, security: 9, usability: 7, support: 6, scalability: 6 },
    mustHaves: ["SSO"],
    example: { a: "Notion", b: "Confluence" },
  },
  {
    id: "builtin-framework",
    name: "Developer framework",
    description: "Performance, ecosystem maturity, learning curve and long-term maintenance.",
    category: "software",
    queryPattern: "{a} vs {b}: performance, ecosystem, learning curve, tooling, maintenance and community adoption",
    criteria: ["Performance", "Ecosystem", "Learning curve", "Tooling", "Maturity"],
    weights: { performance: 7, ecosystem: 9, usability: 7, reliability: 8 },
    mustHaves: ["TypeScript"],
    example: { a: "React", b: "Vue" },
  },
  {
    id: "builtin-ai-model",
    name: "AI model or API",
    description: "Quality, latency, context window and price per million tokens.",
    category: "software",
    queryPattern: "{a} vs {b} API: benchmark quality, latency, context window, price per million tokens, rate limits",
    criteria: ["Quality", "Latency", "Context window", "Price", "Reliability"],
    weights: { quality: 9, performance: 7, price: 8, reliability: 7, features: 6 },
    mustHaves: [],
    example: { a: "GPT-4o", b: "Claude Sonnet" },
  },
  {
    id: "builtin-car",
    name: "Car purchase",
    description: "Running costs, safety ratings, range or fuel economy and reliability.",
    category: "automotive",
    queryPattern: "{a} vs {b}: price, safety ratings, fuel economy or range, reliability, running costs",
    criteria: ["Price", "Safety", "Efficiency", "Reliability", "Features"],
    weights: { price: 8, security: 9, reliability: 8, performance: 5, features: 5 },
    mustHaves: [],
    example: { a: "Tesla Model 3", b: "Hyundai Ioniq 6" },
  },
  {
    id: "builtin-city",
    name: "City to live in",
    description: "Cost of living, safety, transport, climate and job market.",
    category: "places",
    queryPattern: "{a} vs {b} to live in: cost of living, safety, public transport, climate, job market",
    criteria: ["Cost of living", "Safety", "Transport", "Climate", "Jobs"],
    weights: { price: 8, security: 8, location: 7, scalability: 5 },
    mustHaves: [],
    example: { a: "Lisbon", b: "Barcelona" },
  },
  {
    id: "builtin-course",
    name: "Course or degree",
    description: "Curriculum, cost, credential recognition and time commitment.",
    category: "education",
    queryPattern: "{a} vs {b}: curriculum, total cost, credential recognition, time commitment, outcomes",
    criteria: ["Curriculum", "Cost", "Recognition", "Time", "Outcomes"],
    weights: { features: 8, price: 7, reliability: 7, usability: 5 },
    mustHaves: [],
    example: { a: "Google Data Analytics Certificate", b: "IBM Data Analyst Certificate" },
  },
];

export const TEMPLATE_SLOT = /\{(a|b)\}/g;

/** Render a template pattern; returns null until both slots are filled. */
export const renderTemplateQuery = (pattern: string, values: { a: string; b: string }): string | null => {
  const a = values.a.trim();
  const b = values.b.trim();
  if (!a || !b) return null;
  return pattern.replace(TEMPLATE_SLOT, (_match, slot: "a" | "b") => (slot === "a" ? a : b)).replace(/\s+/g, " ").trim().slice(0, 300);
};

export const isValidTemplatePattern = (pattern: string): boolean => pattern.includes("{a}") && pattern.includes("{b}");
