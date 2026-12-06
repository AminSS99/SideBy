import { describe, expect, it } from "vitest";
import {
  citationKey,
  comparableDimensions,
  corroborateReusableFacts,
  fallbackEvidence,
  groundFacts,
  validateScores,
} from "../research-grounding.js";

const entities = ["React", "Vue"];
const dimensions = ["API Ergonomics", "Pricing", "Ecosystem"];
const trustedSources = [
  "https://react.dev/learn",
  "https://vuejs.org/guide/introduction.html",
];

describe("adversarial grounding evaluation suite", () => {
  describe("citationKey and groundFacts URL/schema hardening", () => {
    it("rejects non-HTTP protocols, userinfo spoofing, lookalike hosts, query-embedded URLs, and invalid confidence", () => {
      const adversarialFacts = [
        { entity: "React", dimension: "Pricing", value: "MIT Open Source", confidence: 0.9, citation: "javascript:alert(1)" },
        { entity: "React", dimension: "Pricing", value: "MIT Open Source", confidence: 0.9, citation: "data:text/html,<script>" },
        { entity: "React", dimension: "Pricing", value: "MIT Open Source", confidence: 0.9, citation: "file:///etc/passwd" },
        { entity: "React", dimension: "Pricing", value: "MIT Open Source", confidence: 0.9, citation: "https://admin:secret@react.dev/learn" },
        { entity: "React", dimension: "Pricing", value: "MIT Open Source", confidence: 0.9, citation: "https://react.dev.evil.test/learn" },
        { entity: "React", dimension: "Pricing", value: "MIT Open Source", confidence: 0.9, citation: "https://evil.test/?next=https://react.dev/learn" },
        { entity: "React", dimension: "Pricing", value: "MIT Open Source", confidence: Number.NaN, citation: "https://react.dev/learn" },
        { entity: "React", dimension: "Pricing", value: "MIT Open Source", confidence: 1.5, citation: "https://react.dev/learn" },
        { entity: "React", dimension: "Pricing", value: "   ", confidence: 0.8, citation: "https://react.dev/learn" },
        { entity: "Svelte", dimension: "Pricing", value: "MIT Open Source", confidence: 0.9, citation: "https://react.dev/learn" },
        { entity: "React", dimension: "UnknownDim", value: "MIT Open Source", confidence: 0.9, citation: "https://react.dev/learn" },
      ];

      expect(groundFacts(adversarialFacts, entities, dimensions, trustedSources)).toEqual([]);
      expect(citationKey("https://user:pass@react.dev/learn")).toBeNull();
      expect(citationKey("https://react.dev/learn#section-2")).toBe("https://react.dev/learn");
    });

    it("canonicalizes entity and dimension names while preserving fragment-stripped source URLs", () => {
      const grounded = groundFacts(
        [
          {
            entity: "  react ",
            dimension: " api ergonomics ",
            value: "Component hooks model",
            confidence: 0.85,
            citation: "https://react.dev/learn#hooks",
          },
          {
            entity: "VUE",
            dimension: "ecosystem",
            value: "Official router and Pinia store",
            confidence: 0.9,
            citation: "https://vuejs.org/guide/introduction.html#ecosystem",
          },
        ],
        entities,
        dimensions,
        trustedSources,
      );

      expect(grounded).toEqual([
        {
          entity: "React",
          dimension: "API Ergonomics",
          value: "Component hooks model",
          confidence: 0.85,
          citation: "https://react.dev/learn",
        },
        {
          entity: "Vue",
          dimension: "Ecosystem",
          value: "Official router and Pinia store",
          confidence: 0.9,
          citation: "https://vuejs.org/guide/introduction.html",
        },
      ]);
    });
  });

  describe("fallbackEvidence word-boundary and stopword filtering", () => {
    it("does not match partial substrings like 'api' inside 'capital' or stopwords alone", () => {
      const unrelated =
        "Capital markets grew rapidly before the end of the fiscal quarter across Europe and Asia.";
      expect(fallbackEvidence(unrelated, "API")).toBeNull();
      expect(fallbackEvidence(unrelated, "For And With The")).toBeNull();
    });

    it("extracts sentences containing whole-word dimension matches", () => {
      const markdown =
        "Overview of UI frameworks. React offers a declarative API for composability and maintainable state transitions.";
      expect(fallbackEvidence(markdown, "API Design")).toContain("declarative API for composability");
    });
  });

  describe("validateScores and comparableDimensions", () => {
    const supportedFacts = [
      { entity: "React", dimension: "Pricing", value: "Free MIT", confidence: 0.9, citation: "https://react.dev/learn" },
      { entity: "Vue", dimension: "Pricing", value: "Free MIT", confidence: 0.9, citation: "https://vuejs.org/guide/introduction.html" },
      { entity: "React", dimension: "Ecosystem", value: "Broad ecosystem", confidence: 0.8, citation: "https://react.dev/learn" },
    ];

    it("rejects duplicate score rows, omitted supported pairs, and unsupported entity/dimension scores", () => {
      expect(() =>
        validateScores(
          [
            { entity: "React", dimension: "Pricing", score: 90 },
            { entity: "React", dimension: "Pricing", score: 92 },
            { entity: "Vue", dimension: "Pricing", score: 88 },
            { entity: "React", dimension: "Ecosystem", score: 95 },
          ],
          entities,
          dimensions,
          supportedFacts,
        ),
      ).toThrow(/unknown, duplicate, or unsupported/);

      expect(() =>
        validateScores(
          [
            { entity: "React", dimension: "Pricing", score: 90 },
            { entity: "Vue", dimension: "Pricing", score: 88 },
          ],
          entities,
          dimensions,
          supportedFacts,
        ),
      ).toThrow(/omitted/);
    });

    it("excludes partially scored dimensions from comparableDimensions", () => {
      const validScores = validateScores(
        [
          { entity: "React", dimension: "Pricing", score: 90 },
          { entity: "Vue", dimension: "Pricing", score: 88 },
          { entity: "React", dimension: "Ecosystem", score: 95 },
        ],
        entities,
        dimensions,
        supportedFacts,
      );

      expect(
        comparableDimensions(
          dimensions.map((name) => ({ name })),
          entities,
          validScores,
        ),
      ).toEqual([{ name: "Pricing" }]);
    });
  });

  describe("corroborateReusableFacts", () => {
    it("retains only facts verbatim-corroborated (whitespace-normalized) by their cited current-run page", () => {
      const currentSources = [
        {
          url: "https://react.dev/learn#pricing",
          markdown: "React is   released under the\nMIT License with zero licensing cost.",
        },
      ];

      const legacyFacts = [
        {
          entity: "React",
          dimension: "Pricing",
          value: "MIT License with zero licensing cost",
          citation: "https://react.dev/learn",
          confidence: 0.95,
        },
        {
          entity: "React",
          dimension: "Pricing",
          value: "Enterprise support costs $999/month",
          citation: "https://react.dev/learn",
          confidence: 0.95,
        },
        {
          entity: "React",
          dimension: "Pricing",
          value: "MIT License",
          citation: "https://unfetched.example.test/react",
          confidence: 0.95,
        },
      ];

      expect(corroborateReusableFacts(legacyFacts, currentSources)).toEqual([legacyFacts[0]]);
    });
  });
});
