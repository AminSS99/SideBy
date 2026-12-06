import type { InsightResult } from "../types";

export const phoneComparison: InsightResult = {
  query: "Pixel 9 vs iPhone 16",
  entities: { a: { name: "Google Pixel 9" }, b: { name: "Apple iPhone 16" } },
  dimensions: [
    { subject: "Battery", a: 8.5, b: 7.5, fullMark: 10 },
    { subject: "Camera", a: 8, b: 8.5, fullMark: 10 },
    { subject: "Price & value", a: 8, b: 6.5, fullMark: 10 },
  ],
  verdict: { bestOverall: "Google Pixel 9", bestValue: "Google Pixel 9", summary: "Pixel wins on battery and price." },
  contradictions: ["Sources disagree on iPhone 16 charging speed."],
  categories: [
    {
      name: "Battery",
      winner: "a",
      verdict: "Pixel lasts longer.",
      facts: [
        { entity: "a", label: "Battery capacity", value: "4,700 mAh", sourceUrl: "https://store.google.com/pixel_9", sourceTitle: "Pixel 9 tech specs", confidence: 0.92 },
        { entity: "b", label: "Battery capacity", value: "3561 mAh", sourceUrl: "https://www.gsmarena.com/apple_iphone_16", sourceTitle: "GSMArena iPhone 16", confidence: 0.8 },
        { entity: "a", label: "Weight", value: "198 g", sourceUrl: "https://store.google.com/pixel_9", sourceTitle: "Pixel 9 tech specs", confidence: 0.9 },
        { entity: "b", label: "Weight", value: "170 g", sourceUrl: "https://www.apple.com/iphone-16/specs/", sourceTitle: "iPhone 16 specs", confidence: 0.95 },
        { entity: "a", label: "Connectivity", value: "5G, Wi-Fi 7", sourceUrl: "https://store.google.com/pixel_9", sourceTitle: "Pixel 9 tech specs", confidence: 0.9 },
      ],
    },
    {
      name: "Price",
      winner: "a",
      verdict: "Pixel is cheaper at launch.",
      facts: [
        { entity: "a", label: "Starting price", value: "$799", sourceUrl: "https://store.google.com/pixel_9", sourceTitle: "Pixel 9 tech specs", confidence: 0.9 },
        { entity: "b", label: "Starting price", value: "$829 (128 GB)", sourceUrl: "https://www.apple.com/iphone-16/specs/", sourceTitle: "iPhone 16 specs", confidence: 0.9 },
      ],
    },
    {
      name: "Camera",
      winner: "b",
      verdict: "iPhone video is steadier.",
      facts: [
        { entity: "b", label: "Main camera", value: "48 MP", sourceUrl: "https://www.apple.com/iphone-16/specs/", sourceTitle: "iPhone 16 specs", confidence: 0.95 },
        { entity: "a", label: "Main camera", value: "50 MP", sourceUrl: "https://store.google.com/pixel_9", sourceTitle: "Pixel 9 tech specs", confidence: 0.9 },
        { entity: "a", label: "Main camera", value: "50 MP", sourceUrl: "https://www.gsmarena.com/google_pixel_9", sourceTitle: "GSMArena Pixel 9", confidence: 0.8 },
      ],
    },
    { name: "Ecosystem", winner: "tie", verdict: "", facts: [{ entity: "b", label: "Ecosystem", value: "Works best with Mac and Apple Watch", sourceUrl: "", confidence: 0.4 }] },
  ],
  sources: [
    { title: "Pixel 9 tech specs", url: "https://store.google.com/pixel_9", fetchedAt: "2026-11-20T00:00:00Z", confidence: 0.9, summary: "Pixel 9 with 4,700 mAh battery" },
    { title: "iPhone 16 specs", url: "https://www.apple.com/iphone-16/specs/", fetchedAt: "2026-11-20T00:00:00Z", confidence: 0.95 },
    { title: "GSMArena iPhone 16", url: "https://www.gsmarena.com/apple_iphone_16", fetchedAt: "2026-11-20T00:00:00Z", summary: "Apple iPhone 16 weighs 170 g and has a 3561 mAh battery." },
    { title: "GSMArena Pixel 9", url: "https://www.gsmarena.com/google_pixel_9", fetchedAt: "2026-11-20T00:00:00Z", summary: "Pixel 9: 4700 mAh, 50 MP main camera." },
    { title: "Reddit thread", url: "http://www.reddit.com/r/Android/comments/x", fetchedAt: "2023-01-01T00:00:00Z" },
  ],
};

export const saasComparison: InsightResult = {
  entities: { a: { name: "Notion" }, b: { name: "Confluence" } },
  categories: [
    {
      name: "Pricing",
      winner: "a",
      verdict: "Notion is cheaper per seat.",
      facts: [
        { entity: "a", label: "Plus plan", value: "$10 per user/month billed annually", sourceUrl: "https://www.notion.com/pricing", confidence: 0.9 },
        { entity: "a", label: "Free plan", value: "Free plan for individuals", sourceUrl: "https://www.notion.com/pricing", confidence: 0.9 },
        { entity: "b", label: "Standard plan", value: "€5.16 per user per month", sourceUrl: "https://www.atlassian.com/software/confluence/pricing", confidence: 0.9 },
        { entity: "b", label: "Annual revenue", value: "Atlassian revenue was $4.4B", sourceUrl: "https://www.reuters.com/x", confidence: 0.9 },
      ],
    },
  ],
  sources: [],
};
