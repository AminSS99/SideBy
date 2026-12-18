import { describe, expect, it } from "vitest";
import { findEntity, peersOf, searchCatalog, suggestCorrection } from "../catalog";
import { parseRequest } from "../naturalQuery";
import { getEntityLogo } from "@/lib/logos";

describe("entity catalog", () => {
  it("matches names, aliases and other scripts", () => {
    expect(findEntity("react.js")?.name).toBe("React");
    expect(findEntity("Мюнхен")?.name).toBe("Munich");
    expect(findEntity("münchen")?.name).toBe("Munich");
    expect(searchCatalog("sup")[0].name).toBe("Supabase");
    expect(searchCatalog("neon", { exclude: "Neon" })).toEqual([]);
  });

  it("corrects near misses but not names still being typed", () => {
    expect(suggestCorrection("Svelt")).toBeNull();
    expect(suggestCorrection("Sveltte")?.name).toBe("Svelte");
    expect(suggestCorrection("Supabsae")?.name).toBe("Supabase");
    expect(suggestCorrection("My own product")).toBeNull();
  });

  it("offers rivals of the same kind", () => {
    const peers = peersOf("Neon").map((item) => item.name);
    expect(peers).toContain("Supabase");
    expect(peers).not.toContain("Neon");
  });

  it("does not give a brand logo to a name that merely contains its letters", () => {
    expect(getEntityLogo("Google Pixel")).not.toContain("/go/");
    expect(getEntityLogo("Go")).toContain("/go/");
  });
});

describe("natural requests", () => {
  it.each([
    ["Should I buy an iPhone or a Samsung for photography?", ["iPhone", "Samsung"], "photography"],
    ["compare Neon and Supabase and Turso", ["Neon", "Supabase", "Turso"], ""],
    ["React vs Vue vs Svelte for a dashboard", ["React", "Vue", "Svelte"], "a dashboard"],
    ["Что лучше: Берлин или Мюнхен для студента?", ["Берлин", "Мюнхен"], "студента"],
    ["TU Berlin yoxsa Saarland University", ["TU Berlin", "Saarland University"], ""],
  ])("splits %s", (input, options, context) => {
    expect(parseRequest(input)).toEqual({ options, context });
  });

  it.each([
    ["Is an iPhone or a Samsung Galaxy better for photography?", ["iPhone", "Samsung Galaxy"], "photography"],
    ["Is Neon or Supabase the better choice", ["Neon", "Supabase"], ""],
    ["Berlin or Munich cheaper for students?", ["Berlin", "Munich"], "students"],
    ["React или Vue лучше", ["React", "Vue"], ""],
  ])("unwraps the question %s", (input, options, context) => {
    expect(parseRequest(input)).toEqual({ options, context });
  });

  it("keeps a name that merely starts like a verdict", () => {
    expect(parseRequest("Best Buy or Amazon")?.options).toEqual(["Best Buy", "Amazon"]);
  });

  it.each(["MacBook Air", "Dungeons and Dragons", "why is the sky blue"])("leaves %s alone", (input) => {
    expect(parseRequest(input)).toBeNull();
  });
});
