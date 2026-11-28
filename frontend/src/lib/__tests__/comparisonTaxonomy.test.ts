import { describe, expect, it } from "vitest";
import {
  SUPPORTED_COMPARISON_CATEGORIES,
  analyzeComparisonQuery,
  canonicalizeComparisonQuery,
  extractDomain,
  getComparisonMode,
} from "../comparisonTaxonomy";

describe("comparison taxonomy eligibility", () => {
  it.each([
    "Astra vs Astro for a web project",
    "Astro vs Vue.js",
    "Supabase vs Firebase",
  ])("accepts technical decision options: %s", (query) => {
    const intent = analyzeComparisonQuery(query);
    expect(intent.canStart).toBe(true);
    expect(["software", "developer_tool"]).toContain(intent.category);
  });

  it.each([
    "capitalism vs socialism",
    "Democrats vs Republicans",
    "height vs intelligence",
    "Elon Musk vs Jeff Bezos",
  ])("blocks political and personal subjects: %s", (query) => {
    const intent = analyzeComparisonQuery(query);
    expect(intent.canStart).toBe(false);
    expect(intent.status).toBe("sensitive");
  });

  it("requires exactly two distinct options", () => {
    expect(analyzeComparisonQuery("React vs Vue vs Angular").canStart).toBe(false);
    expect(analyzeComparisonQuery("React vs React").status).toBe("incomparable");
  });

  it.each(["Supabassee", "Supabassseee"])("blocks %s as a Supabase misspelling", (typo) => {
    const intent = analyzeComparisonQuery(`Supabase vs ${typo} for a SaaS`);

    expect(intent.canStart).toBe(false);
    expect(intent.status).toBe("incomparable");
    expect(intent.message).toMatch(/same option/i);
    expect(intent.resolvedEntity).toBe("Supabase");
  });

  it("keeps explicit variants of one product eligible for comparison", () => {
    const intent = analyzeComparisonQuery("Supabase Cloud vs self-hosted Supabase for a SaaS");

    expect(intent.canStart).toBe(true);
    expect(intent.category).toBe("developer_tool");
  });

  it("does not advertise political comparisons as supported", () => {
    expect(SUPPORTED_COMPARISON_CATEGORIES.map((category) => category.id))
      .not.toContain("politics_policy");
  });

  it("does not infer a product category from a partial name collision", () => {
    expect(analyzeComparisonQuery("sun vs son").category).toBe("general_research");
    expect(analyzeComparisonQuery("Sage vs Stripe").status).not.toBe("sensitive");
  });
});

describe("people and war scope policy", () => {
  const blocked = [
    "Ukraine war vs Vietnam war",
    "World War 1 vs World War 2",
    "Israel vs Palestine conflict",
    "Hitler vs Stalin",
    "Messi vs Ronaldo height",
    "Real Madrid vs Barcelona betting odds",
    "Napoleon vs Alexander the Great",
    "ISIS vs Al Qaeda",
    "Nuclear weapons vs conventional weapons",
    "Elon Musk vs Jeff Bezos",
  ];
  const allowed = [
    "Next.js vs Remix",
    "Star Wars Battlefront vs Call of Duty",
    "Warp vs iTerm2",
    "Total War Warhammer vs Civilization VI",
    "Modify vs Mercurial",
    "iPhone vs Pixel",
    "Messi vs Ronaldo",
    "Real Madrid vs Manchester United",
  ];
  it.each(blocked)("blocks %s", (query) => {
    expect(analyzeComparisonQuery(query).canStart).toBe(false);
  });
  it.each(allowed)("allows %s", (query) => {
    expect(analyzeComparisonQuery(query).canStart).toBe(true);
  });
});


describe("launch category coverage", () => {
  it.each([
    "LG C4 vs Samsung S90D for a bright living room",
    "iPhone 16 vs Google Pixel 9 for photography",
    "Tesla Model 3 vs BMW i4 for daily commuting",
    "Portugal vs Spain for remote work",
    "MIT vs Stanford for computer science",
    "Rice University vs MIT for engineering",
    "Notion vs Obsidian for personal notes",
    "Next.js vs Remix for an ecommerce site",
    "Apple Watch vs Samsung Galaxy Watch for running",
    "Apple vs Samsung for smartphones",
  ])("allows a concrete decision: %s", (query) => {
    expect(analyzeComparisonQuery(query).canStart).toBe(true);
  });
  it.each([
    "Pizza vs sushi", "apple vs orange nutrition", "Coffee vs tea",
    "Chicken vs beef for dinner", "Pasta vs rice", "Salmon vs tuna",
  ])("supports everyday food and drink: %s", (query) => {
    const intent = analyzeComparisonQuery(query);
    expect(intent.canStart).toBe(true);
    expect(intent.category).toBe("food_drink");
  });

  it("still blocks food framed as medical care", () => {
    expect(analyzeComparisonQuery("Coffee vs tea for anxiety").canStart).toBe(false);
    expect(analyzeComparisonQuery("Rice vs quinoa for my condition").canStart).toBe(false);
  });
});

describe("everyday category coverage", () => {
  it.each([
    ["Real Madrid vs Manchester United", "sports"],
    ["Djokovic vs Nadal career record", "sports"],
    ["Arsenal vs Chelsea match", "sports"],
    ["Formula 1 vs MotoGP race", "sports"],
    ["Dune vs Foundation", "entertainment_media"],
    ["Breaking Bad vs The Wire", "entertainment_media"],
    ["Oatmeal vs eggs for breakfast", "food_drink"],
    ["Plov vs Dolma", "food_drink"],
    ["Lion vs tiger", "science_nature"],
    ["Titanium vs aluminum", "science_nature"],
    ["Golden Retriever vs Labrador for families", "home_lifestyle"],
    ["Cast iron vs stainless steel pans", "home_lifestyle"],
    ["Baku vs Tbilisi for a weekend", "place"],
  ])("routes %s to %s", (query, category) => {
    const intent = analyzeComparisonQuery(query);
    expect(intent.canStart).toBe(true);
    expect(intent.category).toBe(category);
  });
});

describe("websites and domains", () => {
  it("compares two domains as a neutral scope comparison", () => {
    const intent = analyzeComparisonQuery("winoma.app vs snapsolve.ink");
    expect(intent.canStart).toBe(true);
    expect(intent.category).toBe("website");
    expect(intent.entityA).toBe("winoma.app");
    expect(intent.entityB).toBe("snapsolve.ink");
    expect(getComparisonMode(intent.category)).toBe("scope");
  });

  it("reduces full URLs to their host", () => {
    const intent = analyzeComparisonQuery("https://www.notion.so/pricing vs coda.io");
    expect(intent.entityA).toBe("notion.so");
    expect(intent.category).toBe("website");
  });

  it("keeps catalog products that happen to be domains in their own category", () => {
    expect(analyzeComparisonQuery("Fly.io vs Render").category).toBe("developer_tool");
    expect(analyzeComparisonQuery("Next.js vs Remix").category).toBe("software");
  });

  it.each([
    ["winoma.app", "winoma.app"],
    ["https://www.Snapsolve.ink/about", "snapsolve.ink"],
    ["next.js", null],
    ["React", null],
  ])("extractDomain(%s) → %s", (input, expected) => {
    expect(extractDomain(input)).toBe(expected);
  });
});

describe("everyday phrasing", () => {
  it.each([
    ["compare Python and Go", "Python", "Go"],
    ["difference between REST and GraphQL", "REST", "GraphQL"],
    ["Python versus Rust", "Python", "Rust"],
    ["Harry Potter or Lord of the Rings", "Harry Potter", "Lord Of The Rings"],
    ["React vs Vue popularity", "React", "Vue"],
  ])("understands %s", (query, a, b) => {
    const intent = analyzeComparisonQuery(query);
    expect(intent.entityA).toBe(a);
    expect(intent.entityB).toBe(b);
  });

  it("canonicalizes connectors without touching explicit vs queries", () => {
    expect(canonicalizeComparisonQuery("Kotlin or Swift?")).toBe("Kotlin vs Swift");
    expect(canonicalizeComparisonQuery("Rock or Roll vs Jazz")).toBe("Rock or Roll vs Jazz");
  });
});

describe("false-positive regressions", () => {
  it.each([
    "MacBook Air vs ThinkPad X1 weight",
    "Software Engineer vs Product Manager salary",
    "JWT token vs session cookies",
    "Options API vs Composition API",
    "Daikin vs Mitsubishi air conditioner",
    "Islamabad vs Lahore for travel",
    "Essex vs Kent for living",
    "Stock Android vs One UI",
  ])("allows %s", (query) => {
    expect(analyzeComparisonQuery(query).canStart).toBe(true);
  });

  it("does not let short keywords match inside longer words", () => {
    // "ev" (product) used to match "development"; "kia" matched "Nokia".
    expect(analyzeComparisonQuery("Svelte vs Solid for development").category).toBe("software");
  });
});

describe("brand casing", () => {
  it.each([
    ["iPhone 16 vs Google Pixel 9", "iPhone 16"],
    ["iphone 16 vs pixel 9", "iPhone 16"],
    ["macbook air vs thinkpad x1", "MacBook Air"],
    ["GitHub vs GitLab", "GitHub"],
  ])("keeps official casing in %s", (query, expected) => {
    expect(analyzeComparisonQuery(query).entityA).toBe(expected);
  });
});
